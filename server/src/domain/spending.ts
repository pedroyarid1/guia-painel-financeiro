import type { SpendingBasis } from '../../../shared/types.ts';
import { extractInstallmentFromText } from './cards.ts';
import { isMovementParent, parentOf } from './categories.ts';
import { addDays, addMonths, cutoffDate, diffDays, monthSequence } from './dates.ts';
import { median, normalizeText } from './money.ts';
import type { CategoryRecord, TxRecord } from './types.ts';

export function monthKeyForBasis(
  tx: Pick<TxRecord, 'statementMonth' | 'date'>,
  basis: SpendingBasis,
): string {
  return basis === 'purchase' ? tx.date.slice(0, 7) : tx.statementMonth;
}

/**
 * Single definition of monthly spending:
 * parent categories that are NOT movement parents (03/04 or kind='movement')
 * and whose net balance in the month is strictly positive (> 0).
 */
export function countedParents(
  txs: TxRecord[],
  month: string,
  basis: SpendingBasis,
  categoriesById: Map<string, CategoryRecord>,
): {
  totalCents: number;
  counted: Map<string, number>;
  outside: Map<string, number>;
} {
  const byParent = new Map<string, number>();
  for (const tx of txs) {
    if (tx.flow !== 'expense' || tx.isRemoved || tx.isDuplicate) continue;
    if (monthKeyForBasis(tx, basis) !== month) continue;
    const p = parentOf(tx.categoryId);
    byParent.set(p, (byParent.get(p) ?? 0) + tx.spendCents);
  }

  const counted = new Map<string, number>();
  const outside = new Map<string, number>();
  let totalCents = 0;

  for (const [parentId, sum] of byParent) {
    const cat = categoriesById.get(parentId);
    const movement = isMovementParent(parentId) || Boolean(cat?.isMovement);
    if (!movement && sum > 0) {
      counted.set(parentId, sum);
      totalCents += sum;
    } else {
      outside.set(parentId, sum);
    }
  }
  return { totalCents, counted, outside };
}

export function spendingTotals(
  txs: TxRecord[],
  months: string[],
  basis: SpendingBasis,
  categoriesById: Map<string, CategoryRecord>,
): Map<string, number> {
  const map = new Map<string, number>();
  for (const m of months) {
    map.set(m, countedParents(txs, m, basis, categoriesById).totalCents);
  }
  return map;
}

/**
 * Computes average cumulative spending up to cutoffDate(histMonth, dayOfMonth)
 * across the previous N months with positive spending.
 * Comparing full dates (tx.date <= cutoffDate) prevents duplicating bill-cycle purchases
 * from the preceding month under basis=bill.
 */
export function avgUpToDay(
  txs: TxRecord[],
  currentMonth: string,
  dayOfMonth: number,
  monthsCount: number,
  basis: SpendingBasis,
  categoriesById: Map<string, CategoryRecord>,
  filterParentId?: string,
  cutoffMonthOffset = 0,
): { avgTotalCents: number; avgUpToCutoffCents: number; avgRemainingCents: number; sampleCount: number } {
  const prevMonths = monthSequence(addMonths(currentMonth, -1), monthsCount);
  let sumTotal = 0;
  let sumUpTo = 0;
  let sumRemaining = 0;
  let count = 0;

  for (const m of prevMonths) {
    const { counted } = countedParents(txs, m, basis, categoriesById);
    const total = filterParentId
      ? (counted.get(filterParentId) ?? 0)
      : [...counted.values()].reduce((s, v) => s + v, 0);
    if (total <= 0) continue;

    const cutoffMonth = cutoffMonthOffset === 0 ? m : addMonths(m, cutoffMonthOffset);
    const cutoff = cutoffDate(cutoffMonth, dayOfMonth);
    let upTo = 0;
    for (const tx of txs) {
      if (tx.flow !== 'expense' || tx.isRemoved || tx.isDuplicate) continue;
      if (monthKeyForBasis(tx, basis) !== m) continue;
      const p = parentOf(tx.categoryId);
      if (filterParentId ? p !== filterParentId : !counted.has(p)) continue;
      if (tx.date <= cutoff) upTo += tx.spendCents;
    }
    const clampedUpTo = Math.max(0, Math.min(total, upTo));
    sumTotal += total;
    sumUpTo += clampedUpTo;
    sumRemaining += Math.max(0, total - clampedUpTo);
    count += 1;
  }

  if (count === 0) {
    return { avgTotalCents: 0, avgUpToCutoffCents: 0, avgRemainingCents: 0, sampleCount: 0 };
  }
  return {
    avgTotalCents: Math.round(sumTotal / count),
    avgUpToCutoffCents: Math.round(sumUpTo / count),
    avgRemainingCents: Math.round(sumRemaining / count),
    sampleCount: count,
  };
}

export function forecastMonthEnd(
  txs: TxRecord[],
  currentMonth: string,
  today: string,
  spentSoFarCents: number,
  basis: SpendingBasis,
  categoriesById: Map<string, CategoryRecord>,
): number {
  const day = Number(today.slice(8, 10));
  const todayMonth = today.slice(0, 7);
  const offset = todayMonth < currentMonth ? -1 : 0;
  const hist = avgUpToDay(txs, currentMonth, day, 6, basis, categoriesById, undefined, offset);
  if (hist.sampleCount === 0) return spentSoFarCents;
  return spentSoFarCents + hist.avgRemainingCents;
}

export function isInstallmentTx(tx: Pick<TxRecord, 'totalInstallments' | 'description'>): boolean {
  if ((tx.totalInstallments ?? 0) > 1) return true;
  return extractInstallmentFromText(tx.description) !== null;
}

export function isConsumptionExpense(tx: TxRecord): boolean {
  if (tx.flow !== 'expense' || tx.isRemoved || tx.isDuplicate || tx.isMovement) return false;
  if (tx.spendCents <= 0) return false;
  const p = parentOf(tx.categoryId);
  if (p === '03000000' || p === '04000000' || p === '05000000' || p === '15000000' || p === '16000000') {
    return false;
  }
  return !isInstallmentTx(tx);
}

export interface DetectedRecurring {
  key: string;
  description: string;
  accountId: string;
  categoryId: string;
  averageCents: number;
  lastCents: number;
  previousCents: number | null;
  lastDate: string;
  nextExpectedDate: string;
  overdue: boolean;
  occurrences: number;
  status: 'active' | 'new' | 'increased';
  changePct: number | null;
}

function merchantKey(description: string): string {
  return normalizeText(description)
    .replace(/\bparc(?:ela)?\s*\d+\s*\d+\b/g, '')
    .replace(/\b\d+\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectRecurring(
  txs: TxRecord[],
  today: string,
  increaseThresholdPct = 5,
): DetectedRecurring[] {
  const cutoff = addDays(today, -400);
  const groups = new Map<string, TxRecord[]>();

  for (const tx of txs) {
    if (tx.flow !== 'expense' || tx.isRemoved || tx.isDuplicate || tx.spendCents <= 0) continue;
    // Ignore future installments (e.g. Nubank) and parcelled purchases
    if (tx.date > today || tx.date < cutoff) continue;
    if (isInstallmentTx(tx)) continue;
    const mk = merchantKey(tx.description);
    if (mk.length < 3) continue;
    const key = `${tx.accountId}|${mk}`;
    const list = groups.get(key);
    if (list) list.push(tx);
    else groups.set(key, [tx]);
  }

  const out: DetectedRecurring[] = [];
  for (const [key, list] of groups) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
    const intervals: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
      intervals.push(diffDays(sorted[i - 1].date, sorted[i].date));
    }
    const medInterval = median(intervals);
    if (medInterval < 25 || medInterval > 35) continue;

    const last = sorted[sorted.length - 1];
    if (diffDays(last.date, today) > 55) continue;

    const amounts = sorted.map((t) => t.spendCents);
    const avg = Math.round(amounts.reduce((s, v) => s + v, 0) / amounts.length);
    const medAmt = median(amounts);
    const stableEnough = amounts.every((a) => Math.abs(a - medAmt) / Math.max(1, medAmt) <= 0.35);
    if (!stableEnough) continue;

    const prev = sorted.length >= 2 ? sorted[sorted.length - 2] : null;
    const changePct =
      prev && prev.spendCents > 0
        ? Math.round(((last.spendCents - prev.spendCents) / prev.spendCents) * 1000) / 10
        : null;
    const nextExpectedDate = addDays(last.date, 30);
    const overdue = nextExpectedDate < today;

    let status: DetectedRecurring['status'] = 'active';
    if (sorted.length === 2 && diffDays(last.date, today) <= 45) {
      status = 'new';
    } else if (changePct !== null && changePct > increaseThresholdPct) {
      status = 'increased';
    }

    out.push({
      key,
      description: last.description,
      accountId: last.accountId,
      categoryId: last.categoryId,
      averageCents: avg,
      lastCents: last.spendCents,
      previousCents: prev?.spendCents ?? null,
      lastDate: last.date,
      nextExpectedDate,
      overdue,
      occurrences: sorted.length,
      status,
      changePct,
    });
  }

  return out.sort((a, b) => b.lastCents - a.lastCents);
}

export interface DuplicateChargePair {
  merchant: string;
  first: TxRecord;
  second: TxRecord;
  gapDays: number;
}

export function findDuplicateCharges(
  txs: TxRecord[],
  today: string,
  maxDays = 3,
  lookbackDays = 35,
): DuplicateChargePair[] {
  const minDate = addDays(today, -lookbackDays);
  const expenses = txs.filter((tx) => isConsumptionExpense(tx) && tx.date <= today);

  const countByMerchant = new Map<string, number>();
  const countByMerchantAmt = new Map<string, number>();
  const creditsByAmt = new Map<number, TxRecord[]>();

  for (const tx of txs) {
    if (tx.isRemoved || tx.isDuplicate) continue;
    if (tx.type === 'CREDIT') {
      const abs = Math.abs(tx.spendCents);
      const list = creditsByAmt.get(abs);
      if (list) list.push(tx);
      else creditsByAmt.set(abs, [tx]);
    }
  }

  for (const tx of expenses) {
    const mk = merchantKey(tx.description);
    if (!mk) continue;
    countByMerchant.set(mk, (countByMerchant.get(mk) ?? 0) + 1);
    const ma = `${mk}|${tx.spendCents}`;
    countByMerchantAmt.set(ma, (countByMerchantAmt.get(ma) ?? 0) + 1);
  }

  const recent = expenses
    .filter((tx) => tx.date >= minDate)
    .sort((a, b) => a.date.localeCompare(b.date) || a.localKey.localeCompare(b.localKey));

  const seenMerchants = new Set<string>();
  const results: DuplicateChargePair[] = [];

  for (let i = 0; i < recent.length; i++) {
    const first = recent[i];
    const mk = merchantKey(first.description);
    if (!mk || seenMerchants.has(mk)) continue;
    if ((countByMerchant.get(mk) ?? 0) >= 15) continue;
    if ((countByMerchantAmt.get(`${mk}|${first.spendCents}`) ?? 0) >= 3) continue;

    for (let j = i + 1; j < recent.length; j++) {
      const second = recent[j];
      if (second.accountId !== first.accountId || second.spendCents !== first.spendCents) continue;
      if (merchantKey(second.description) !== mk) continue;
      const gap = diffDays(first.date, second.date);
      if (gap > maxDays) break;

      const refunded = (creditsByAmt.get(first.spendCents) ?? []).some(
        (c) => Math.abs(diffDays(second.date, c.date)) <= 10,
      );
      if (refunded) continue;

      seenMerchants.add(mk);
      results.push({ merchant: first.description, first, second, gapDays: gap });
      break;
    }
  }

  return results;
}
