import { addDays, addMonths, daysInMonth, diffDays, financialMonthForDate, isValidMonth } from './dates.ts';
import { median, normalizeText } from './money.ts';
import type { AccountRecord, BillRecord, TxRecord } from './types.ts';

export interface BillCycle {
  closingDate: string;
  dueDate: string;
  month: string;
  estimated: boolean;
}

export function extractInstallmentFromText(description: string): { number: number; total: number } | null {
  const m = description.match(/\b(?:parc(?:ela)?\.?\s*)?(\d{1,2})\s*\/\s*(\d{1,2})\b/i);
  if (!m) return null;
  const num = Number(m[1]);
  const total = Number(m[2]);
  if (total < 2 || total > 60 || num < 1 || num > total) return null;
  return { number: num, total };
}

function clampDay(month: string, day: number): string {
  const d = Math.max(1, Math.min(day, daysInMonth(month)));
  return `${month}-${String(d).padStart(2, '0')}`;
}

export function cycleFor(refDate: string, closeDay: number, dueDay: number): BillCycle {
  const month = refDate.slice(0, 7);
  let closingDate = clampDay(month, closeDay);
  // Purchases made on the closing date itself roll into the next cycle
  if (refDate >= closingDate) {
    closingDate = clampDay(addMonths(month, 1), closeDay);
  }
  const closeMonth = closingDate.slice(0, 7);
  let dueDate = clampDay(closeMonth, dueDay);
  if (dueDate <= closingDate) {
    dueDate = clampDay(addMonths(closeMonth, 1), dueDay);
  }
  return { closingDate, dueDate, month: dueDate.slice(0, 7), estimated: false };
}

export function cycleFromBills(refDate: string, bills: BillRecord[]): BillCycle {
  const withClosing = bills
    .filter((b) => b.closingDate !== null)
    .sort((a, b) => a.closingDate!.localeCompare(b.closingDate!));

  const nextKnown = withClosing.find((b) => b.closingDate! > refDate);
  if (nextKnown) {
    return {
      closingDate: nextKnown.closingDate!,
      dueDate: nextKnown.dueDate,
      month: nextKnown.dueDate.slice(0, 7),
      estimated: false,
    };
  }

  const recent = withClosing.slice(-6);
  if (recent.length > 0) {
    const dueCounts = new Map<number, number>();
    const gaps: number[] = [];
    for (const b of recent) {
      const dd = Number(b.dueDate.slice(8, 10));
      dueCounts.set(dd, (dueCounts.get(dd) ?? 0) + 1);
      gaps.push(Math.max(1, diffDays(b.closingDate!, b.dueDate)));
    }
    const dueDay = [...dueCounts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
    const gap = Math.round(median(gaps));
    let dueDate = clampDay(refDate.slice(0, 7), dueDay);
    let closingDate = addDays(dueDate, -gap);
    while (closingDate <= refDate) {
      dueDate = clampDay(addMonths(dueDate.slice(0, 7), 1), dueDay);
      closingDate = addDays(dueDate, -gap);
    }
    return { closingDate, dueDate, month: dueDate.slice(0, 7), estimated: true };
  }

  // Fallback: close on 25th, due on 2nd of next month
  const c = cycleFor(refDate, 25, 2);
  return { ...c, estimated: true };
}

export function statementMonthFor(
  tx: TxRecord,
  account: AccountRecord,
  bills: BillRecord[],
  monthCutoffDay = 1,
  manualStatementMonth: string | null = null,
): string {
  if (manualStatementMonth && isValidMonth(manualStatementMonth)) {
    return manualStatementMonth;
  }
  if (account.kind !== 'CREDIT') return financialMonthForDate(tx.date, monthCutoffDay);
  if (tx.billId) {
    const bill = bills.find((b) => b.billId === tx.billId);
    if (bill) return bill.dueDate.slice(0, 7);
  }
  if (tx.billForecastMonth && /^\d{4}-\d{2}$/.test(tx.billForecastMonth)) {
    return tx.billForecastMonth;
  }
  const accBills = bills.filter((b) => b.accountId === account.accountId);
  if (account.closeDate && account.dueDate) {
    const closeDay = Number(account.closeDate.slice(8, 10));
    const dueDay = Number(account.dueDate.slice(8, 10));
    if (closeDay >= 1 && closeDay <= 31 && dueDay >= 1 && dueDay <= 31) {
      return cycleFor(tx.date, closeDay, dueDay).month;
    }
  }
  if (accBills.length > 0) {
    return cycleFromBills(tx.date, accBills).month;
  }
  return tx.date.slice(0, 7);
}

function basePurchaseDesc(description: string): string {
  return normalizeText(description)
    .replace(/\bparc(?:ela)?\s*\d+\s*\d+\b/g, '')
    .replace(/\b\d{1,2}\s*de\s*\d{1,2}\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Detects full-purchase rows emitted alongside monthly installments (common in XP cards).
 */
export function findFullPurchaseDuplicates(
  txs: TxRecord[],
  accountsById: Map<string, AccountRecord>,
): Map<string, string> {
  const dupes = new Map<string, string>();
  const creditByAccount = new Map<string, TxRecord[]>();

  for (const tx of txs) {
    if (tx.isRemoved || tx.type !== 'DEBIT') continue;
    const acc = accountsById.get(tx.accountId);
    if (acc?.kind !== 'CREDIT') continue;
    const list = creditByAccount.get(tx.accountId);
    if (list) list.push(tx);
    else creditByAccount.set(tx.accountId, [tx]);
  }

  for (const list of creditByAccount.values()) {
    const installments = list.filter((tx) => (tx.totalInstallments ?? 0) > 1);
    if (installments.length === 0) continue;

    // Group installments by normalized base description + totalInstallments + purchaseDate
    const groups = new Map<string, TxRecord[]>();
    for (const inst of installments) {
      const base = basePurchaseDesc(inst.description);
      const pDate = inst.purchaseDate ?? inst.date;
      const key = `${base}|${inst.totalInstallments}|${pDate}`;
      const g = groups.get(key);
      if (g) g.push(inst);
      else groups.set(key, [inst]);
    }

    const candidates = list.filter((tx) => !tx.billId && (tx.totalInstallments ?? 0) <= 1);
    for (const cand of candidates) {
      const candBase = basePurchaseDesc(cand.description);
      if (!candBase) continue;
      for (const group of groups.values()) {
        const sample = group[0];
        const sampleBase = basePurchaseDesc(sample.description);
        if (candBase !== sampleBase) continue;
        const pDate = sample.purchaseDate ?? sample.date;
        if (Math.abs(diffDays(cand.date, pDate)) > 5) continue;
        const total = sample.totalInstallments!;
        const expected =
          group.length === total
            ? group.reduce((s, r) => s + r.spendCents, 0)
            : Math.round(sample.spendCents * total);
        if (Math.abs(cand.spendCents - expected) <= Math.max(50, total * 2)) {
          dupes.set(cand.localKey, sample.localKey);
          break;
        }
      }
    }
  }
  return dupes;
}

export function cardDebtCents(account: AccountRecord): number {
  if (account.kind !== 'CREDIT') return 0;
  if (account.balanceCents > 0) return account.balanceCents;
  if (account.creditLimitCents !== null && account.availableLimitCents !== null) {
    return Math.max(0, account.creditLimitCents - account.availableLimitCents);
  }
  return Math.max(0, account.balanceCents);
}

export interface ProjectedCommitmentItem {
  accountId: string;
  accountName: string;
  description: string;
  installmentNumber: number;
  totalInstallments: number;
  amountCents: number;
  projected: boolean;
}

export interface ProjectedCommitmentMonth {
  month: string;
  postedCents: number;
  projectedCents: number;
  totalCents: number;
  items: ProjectedCommitmentItem[];
}

export function projectInstallments(
  txs: TxRecord[],
  accountsById: Map<string, AccountRecord>,
  startMonth: string,
  monthsCount: number,
): ProjectedCommitmentMonth[] {
  const monthKeys: string[] = [];
  for (let i = 0; i < monthsCount; i++) monthKeys.push(addMonths(startMonth, i));
  const map = new Map<string, ProjectedCommitmentMonth>(
    monthKeys.map((m) => [m, { month: m, postedCents: 0, projectedCents: 0, totalCents: 0, items: [] }]),
  );

  // Track which (accountId, baseDesc, totalInstallments, installmentNumber) are already posted
  const postedSet = new Set<string>();
  const latestBySeries = new Map<string, { tx: TxRecord; num: number; total: number }>();

  for (const tx of txs) {
    if (tx.isRemoved || tx.isDuplicate || tx.type !== 'DEBIT') continue;
    const acc = accountsById.get(tx.accountId);
    if (acc?.kind !== 'CREDIT') continue;
    const parsed =
      tx.installmentNumber && tx.totalInstallments && tx.totalInstallments > 1
        ? { number: tx.installmentNumber, total: tx.totalInstallments }
        : extractInstallmentFromText(tx.description);
    if (!parsed) continue;
    const base = basePurchaseDesc(tx.description);
    const seriesKey = `${tx.accountId}|${base}|${parsed.total}`;
    postedSet.add(`${seriesKey}|${parsed.number}`);

    const bucket = map.get(tx.statementMonth);
    if (bucket) {
      bucket.postedCents += tx.spendCents;
      bucket.totalCents += tx.spendCents;
      bucket.items.push({
        accountId: tx.accountId,
        accountName: acc.name,
        description: tx.description,
        installmentNumber: parsed.number,
        totalInstallments: parsed.total,
        amountCents: tx.spendCents,
        projected: false,
      });
    }

    const prev = latestBySeries.get(seriesKey);
    if (!prev || parsed.number > prev.num) {
      latestBySeries.set(seriesKey, { tx, num: parsed.number, total: parsed.total });
    }
  }

  for (const [seriesKey, { tx, num, total }] of latestBySeries) {
    const acc = accountsById.get(tx.accountId);
    if (!acc) continue;
    for (let next = num + 1; next <= total; next++) {
      if (postedSet.has(`${seriesKey}|${next}`)) continue;
      const offset = next - num;
      const targetMonth = addMonths(tx.statementMonth, offset);
      const bucket = map.get(targetMonth);
      if (!bucket) continue;
      bucket.projectedCents += tx.spendCents;
      bucket.totalCents += tx.spendCents;
      bucket.items.push({
        accountId: tx.accountId,
        accountName: acc.name,
        description: tx.description,
        installmentNumber: next,
        totalInstallments: total,
        amountCents: tx.spendCents,
        projected: true,
      });
    }
  }

  return monthKeys.map((m) => map.get(m)!);
}
