import type { CardBillDto, CardDto, CardsResponse, CommitmentsResponse } from '../../../shared/types.ts';
import type { SqliteDb } from '../db/index.ts';
import { loadAccounts, loadBills, loadTransactions } from '../db/rows.ts';
import { cardDebtCents, cycleFor, cycleFromBills, projectInstallments } from '../domain/cards.ts';
import { friendlyAccountName } from '../domain/institutions.ts';

export function getCards(db: SqliteDb, today: string): CardsResponse {
  const accounts = loadAccounts(db, true).filter((a) => a.kind === 'CREDIT');
  const bills = loadBills(db);
  const txs = loadTransactions(db, false);
  const currentMonth = today.slice(0, 7);

  const cards: CardDto[] = accounts.map((acc) => {
    const accBills = bills
      .filter((b) => b.accountId === acc.accountId)
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
    const accTxs = txs.filter(
      (t) => t.accountId === acc.accountId && t.flow === 'expense' && !t.isRemoved && !t.isDuplicate,
    );

    let cycle = cycleFromBills(today, accBills);
    if (acc.closeDate && acc.dueDate) {
      const cd = Number(acc.closeDate.slice(8, 10));
      const dd = Number(acc.dueDate.slice(8, 10));
      if (cd >= 1 && cd <= 31 && dd >= 1 && dd <= 31) cycle = cycleFor(today, cd, dd);
    }

    const openTxs = accTxs.filter((t) => t.statementMonth === cycle.month && !t.billId);
    const openFallbackTxs =
      openTxs.length > 0 ? openTxs : accTxs.filter((t) => t.statementMonth === currentMonth);
    const currentBill: CardBillDto = {
      billId: null,
      month: cycle.month,
      dueDate: cycle.dueDate,
      closingDate: cycle.closingDate,
      purchasesCents: openFallbackTxs.reduce((s, t) => s + t.spendCents, 0),
      totalCents: null,
      differenceCents: null,
      hasMismatch: false,
      txCount: openFallbackTxs.length,
      status: 'open',
      datesEstimated: cycle.estimated,
    };

    let mismatchCount = 0;
    const previousBills: CardBillDto[] = accBills.slice(0, 12).map((b) => {
      const bTxs = accTxs.filter((t) => t.billId === b.billId);
      const purchasesCents = bTxs.reduce((s, t) => s + t.spendCents, 0);
      const diff = purchasesCents - b.totalCents;
      const hasMismatch = b.totalCents > 0 && Math.abs(diff) > 2000 && Math.abs(diff) / b.totalCents > 0.02;
      if (hasMismatch) mismatchCount += 1;
      return {
        billId: b.billId,
        month: b.dueDate.slice(0, 7),
        dueDate: b.dueDate,
        closingDate: b.closingDate ?? b.dueDate,
        purchasesCents,
        totalCents: b.totalCents,
        differenceCents: diff,
        hasMismatch,
        txCount: bTxs.length,
        status: 'closed',
        datesEstimated: b.closingDate === null,
      };
    });

    const billCheckAvailable =
      previousBills.length < 3 || mismatchCount / Math.max(1, previousBills.length) < 0.5;
    const limitCents = acc.creditLimitCents ?? 0;
    const usedCents = cardDebtCents(acc);
    const availableCents = Math.max(0, limitCents - usedCents);

    return {
      accountId: acc.accountId,
      displayName: friendlyAccountName(acc),
      institution: acc.institution,
      brand: acc.brand,
      level: acc.level,
      number: acc.number,
      creditLimitCents: limitCents,
      usedCents,
      availableCents,
      usedShare: limitCents > 0 ? usedCents / limitCents : 0,
      currentBill,
      previousBills,
      billCheckAvailable,
      lastSyncAt: acc.lastSyncAt,
    };
  });

  return { cards };
}

export function getCommitments(db: SqliteDb, today: string, months = 12): CommitmentsResponse {
  const safe = Math.max(1, Math.min(24, Math.round(months)));
  const accounts = loadAccounts(db, true);
  const accMap = new Map(accounts.map((a) => [a.accountId, a]));
  const txs = loadTransactions(db, false);
  const projected = projectInstallments(txs, accMap, today.slice(0, 7), safe);
  return {
    months: projected.map((m) => ({
      ...m,
      items: m.items.map((it) => {
        const acc = accMap.get(it.accountId);
        return { ...it, accountName: acc ? friendlyAccountName(acc) : it.accountName };
      }),
    })),
  };
}
