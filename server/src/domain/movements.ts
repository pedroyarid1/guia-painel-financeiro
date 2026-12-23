import type { MovementReason } from '../../../shared/types.ts';
import { BILL_PAYMENT_ID } from './categories.ts';
import { diffDays } from './dates.ts';
import { normalizeText, onlyDigits } from './money.ts';
import type { AccountRecord, BillRecord, TxRecord } from './types.ts';

function txText(tx: Pick<TxRecord, 'description' | 'descriptionRaw' | 'counterpartName'>): string {
  return normalizeText(`${tx.description} ${tx.descriptionRaw ?? ''} ${tx.counterpartName ?? ''}`);
}

export function isDebitCardPurchase(tx: Pick<TxRecord, 'description' | 'descriptionRaw'>): boolean {
  const t = normalizeText(`${tx.description} ${tx.descriptionRaw ?? ''}`);
  return /\bcompras? no debito\b/.test(t);
}

export function isRefundText(
  tx: Pick<TxRecord, 'description' | 'descriptionRaw' | 'operationType'>,
): boolean {
  if (tx.operationType && /ESTORNO|REFUND|CHARGEBACK/i.test(tx.operationType)) return true;
  const t = normalizeText(`${tx.description} ${tx.descriptionRaw ?? ''}`);
  return /\b(estorno|reembolso|devolucao|chargeback|credito em loja)\b/.test(t);
}

export function isRefund(tx: TxRecord, pairedRefundKeys?: Set<string>): boolean {
  if (tx.type !== 'CREDIT') return false;
  if (pairedRefundKeys?.has(tx.localKey)) return true;
  return isRefundText(tx);
}

export function isInvestmentIncome(
  tx: Pick<TxRecord, 'type' | 'description' | 'descriptionRaw' | 'operationType'>,
): boolean {
  if (tx.type !== 'CREDIT') return false;
  const op = (tx.operationType ?? '').toUpperCase();
  if (/DIVIDEND|RENDIMENT|JCP|JUROS_SOBRE_CAPITAL|PROVENTO/.test(op)) return true;
  const t = normalizeText(`${tx.description} ${tx.descriptionRaw ?? ''}`);
  return /\b(dividendos?|jcp|juros sobre capital|rendimento|rendimentos|provento|proventos|amortizacao fii|resgate jcp)\b/.test(
    t,
  );
}

export function isInvestmentMovement(tx: TxRecord, account: AccountRecord): boolean {
  if (account.kind !== 'BANK') return false;
  if (isInvestmentIncome(tx)) return false;
  const op = (tx.operationType ?? '').toUpperCase();
  if (op === 'RESGATE_APLIC_FINANCEIRA' || op === 'APLIC_FINANCEIRA') return true;
  if (tx.pluggyCategoryId?.startsWith('03')) return true;
  const t = txText(tx);
  return /\b(aplicacao|resgate|tesouro direto|investimento|cdb|lci|lca|rdb|previdencia|aporte)\b/.test(t);
}

export function isBillPayment(tx: TxRecord, account: AccountRecord, bills: BillRecord[]): boolean {
  const t = txText(tx);
  const abs = Math.abs(tx.spendCents);

  if (account.kind === 'CREDIT') {
    if (tx.type !== 'CREDIT') return false;
    if ((tx.operationType ?? '').toUpperCase() === 'PAGAMENTO_FATURA') return true;
    if (/\b(pagamento|pagto|pgto).*(fatura|cartao)\b/.test(t) || /\bpagamento recebido\b/.test(t))
      return true;
    if (isRefundText(tx)) return false;
    return bills.some(
      (b) =>
        b.accountId === account.accountId &&
        b.totalCents > 0 &&
        Math.abs(b.totalCents) === abs &&
        Math.abs(diffDays(b.dueDate, tx.date)) <= 20,
    );
  }

  // BANK account
  if (tx.type !== 'DEBIT') return false;
  if (isDebitCardPurchase(tx)) return false;
  if (/\b(pagamento|pagto|pgto|deb aut|debito automatico).*(fatura|cartao)\b/.test(t)) return true;
  if (tx.pluggyCategoryId === BILL_PAYMENT_ID) return true;
  return bills.some(
    (b) => b.totalCents > 0 && Math.abs(b.totalCents) === abs && Math.abs(diffDays(b.dueDate, tx.date)) <= 3,
  );
}

export function isAmbiguousBillPayment(tx: TxRecord, account: AccountRecord): boolean {
  if (account.kind !== 'BANK' || tx.type !== 'DEBIT') return false;
  if (tx.pluggyCategoryId !== BILL_PAYMENT_ID) return false;
  const t = txText(tx);
  if (isDebitCardPurchase(tx)) return true;
  return !/\b(fatura|cartao)\b/.test(t);
}

export function mentionsOwner(tx: TxRecord, owners: string[], taxDocs: string[]): boolean {
  const t = txText(tx);
  for (const owner of owners) {
    const norm = normalizeText(owner);
    if (norm.length >= 5 && t.includes(norm)) return true;
  }
  const combinedDigits = `${onlyDigits(tx.description)} ${onlyDigits(tx.descriptionRaw)} ${onlyDigits(tx.counterpartDoc)}`;
  for (const doc of taxDocs) {
    const clean = onlyDigits(doc);
    if (clean.length === 11 && combinedDigits.includes(clean)) return true;
  }
  return false;
}

/**
 * Pairs opposite-sign transactions with the exact same absolute amount across
 * distinct BANK accounts within 2 days. Closest date difference pairs first.
 */
export function pairOwnTransfers(
  txs: TxRecord[],
  accountsById: Map<string, AccountRecord>,
): Map<string, string> {
  const bankTxs = txs.filter((tx) => {
    const acc = accountsById.get(tx.accountId);
    return acc?.kind === 'BANK' && !tx.isRemoved && !tx.isDuplicate;
  });
  const byAbs = new Map<number, TxRecord[]>();
  for (const tx of bankTxs) {
    const abs = Math.abs(tx.spendCents);
    if (abs === 0) continue;
    const list = byAbs.get(abs);
    if (list) list.push(tx);
    else byAbs.set(abs, [tx]);
  }

  const pairs = new Map<string, string>();
  const used = new Set<string>();

  for (const group of byAbs.values()) {
    const candidates: Array<{ a: TxRecord; b: TxRecord; gap: number }> = [];
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i];
        const b = group[j];
        if (a.accountId === b.accountId || a.type === b.type) continue;
        const gap = Math.abs(diffDays(a.date, b.date));
        if (gap <= 2) candidates.push({ a, b, gap });
      }
    }
    candidates.sort((x, y) => x.gap - y.gap || x.a.date.localeCompare(y.a.date));
    for (const c of candidates) {
      if (used.has(c.a.localKey) || used.has(c.b.localKey)) continue;
      used.add(c.a.localKey);
      used.add(c.b.localKey);
      pairs.set(c.a.localKey, c.b.localKey);
      pairs.set(c.b.localKey, c.a.localKey);
    }
  }
  return pairs;
}

/**
 * Matches credit refunds on the same account with an earlier purchase of the exact
 * same absolute amount and overlapping normalized merchant description (within 90 days).
 */
export function matchRefunds(txs: TxRecord[], accountsById: Map<string, AccountRecord>): Map<string, string> {
  const byAccount = new Map<string, TxRecord[]>();
  for (const tx of txs) {
    if (tx.isRemoved || tx.isDuplicate) continue;
    const list = byAccount.get(tx.accountId);
    if (list) list.push(tx);
    else byAccount.set(tx.accountId, [tx]);
  }

  const matches = new Map<string, string>();
  const usedPurchases = new Set<string>();

  for (const [accountId, list] of byAccount) {
    const acc = accountsById.get(accountId);
    if (!acc) continue;
    const purchases = list.filter((t) => t.type === 'DEBIT');
    const credits = list.filter((t) => t.type === 'CREDIT' && !isInvestmentIncome(t));

    for (const credit of credits) {
      if (
        /\b(pagamento|pagto|pgto).*(fatura|cartao)\b/.test(txText(credit)) ||
        /\bpagamento recebido\b/.test(txText(credit))
      ) {
        continue;
      }
      const abs = Math.abs(credit.spendCents);
      const cDesc = normalizeText(credit.description)
        .replace(/\b(estorno|reembolso|devolucao|chargeback)\b/g, '')
        .trim();
      const cTokens = new Set(cDesc.split(' ').filter((w) => w.length >= 3));
      const hintRefund = isRefundText(credit);

      let best: { p: TxRecord; gap: number } | null = null;
      for (const p of purchases) {
        if (usedPurchases.has(p.localKey)) continue;
        if (Math.abs(p.spendCents) !== abs) continue;
        const gap = diffDays(p.date, credit.date);
        if (gap < -2 || gap > 90) continue;
        const pDesc = normalizeText(p.description);
        const pTokens = pDesc.split(' ').filter((w) => w.length >= 3);
        const overlap = cTokens.size > 0 && pTokens.some((w) => cTokens.has(w));
        if (!hintRefund && !overlap) continue;
        if (!best || Math.abs(gap) < Math.abs(best.gap)) {
          best = { p, gap };
        }
      }
      if (best) {
        usedPurchases.add(best.p.localKey);
        matches.set(credit.localKey, best.p.localKey);
      }
    }
  }
  return matches;
}

export function detectMovement(
  tx: TxRecord,
  account: AccountRecord,
  bills: BillRecord[],
  ownPairs: Map<string, string>,
  owners: string[],
  taxDocs: string[],
): { isMovement: boolean; reason: MovementReason | null; reviewFlag: string | null } {
  const ambiguous = isAmbiguousBillPayment(tx, account);
  if (isBillPayment(tx, account, bills)) {
    return {
      isMovement: true,
      reason: 'bill_payment',
      reviewFlag: ambiguous ? 'ambiguous_bill_payment' : null,
    };
  }
  if (account.kind === 'BANK') {
    if (
      ownPairs.has(tx.localKey) ||
      tx.pluggyCategoryId?.startsWith('04') ||
      mentionsOwner(tx, owners, taxDocs)
    ) {
      return { isMovement: true, reason: 'own_transfer', reviewFlag: null };
    }
    if (isInvestmentMovement(tx, account)) {
      return { isMovement: true, reason: 'investment', reviewFlag: null };
    }
  }
  return {
    isMovement: false,
    reason: null,
    reviewFlag: ambiguous ? 'ambiguous_bill_payment' : null,
  };
}

export function applyMovementOverride(
  detected: { isMovement: boolean; reason: MovementReason | null },
  override: boolean | null | undefined,
): { isMovement: boolean; reason: MovementReason | null } {
  if (override === true) {
    return { isMovement: true, reason: detected.reason ?? 'manual' };
  }
  if (override === false) {
    return { isMovement: false, reason: null };
  }
  return detected;
}
