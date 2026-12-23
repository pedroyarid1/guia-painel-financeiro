import type {
  CashflowDay,
  CashflowResponse,
  CategorySpending,
  MonthlySpendingResponse,
  RecurringResponse,
  SpendingBasis,
  SpendingResponse,
  SubcategorySpending,
} from '../../../shared/types.ts';
import type { SqliteDb } from '../db/index.ts';
import { loadAccounts, loadBills, loadCategories, loadTransactions } from '../db/rows.ts';
import { parentOf } from '../domain/categories.ts';
import { addMonths, daysInMonth, isValidMonth, monthSequence } from '../domain/dates.ts';
import { friendlyAccountName } from '../domain/institutions.ts';
import { countedParents, detectRecurring, monthKeyForBasis } from '../domain/spending.ts';
import { HttpError } from './common.ts';

function assertMonth(month: string): void {
  if (!isValidMonth(month)) throw new HttpError(400, 'INVALID_MONTH', 'Mês inválido. Use AAAA-MM.');
}

function buildCategoryBreakdown(
  db: SqliteDb,
  month: string,
  basis: SpendingBasis,
): { totalCents: number; categories: CategorySpending[]; outside: CategorySpending[] } {
  const txs = loadTransactions(db, false);
  const cats = loadCategories(db);
  const catsById = new Map(cats.map((c) => [c.id, c]));
  const prevMonth = addMonths(month, -1);

  const cur = countedParents(txs, month, basis, catsById);
  const prev = countedParents(txs, prevMonth, basis, catsById);

  const subSums = new Map<string, Map<string, { cents: number; count: number }>>();
  const parentCounts = new Map<string, number>();

  for (const tx of txs) {
    if (tx.flow !== 'expense' || tx.isRemoved || tx.isDuplicate) continue;
    if (monthKeyForBasis(tx, basis) !== month) continue;
    const p = parentOf(tx.categoryId);
    parentCounts.set(p, (parentCounts.get(p) ?? 0) + 1);
    let m = subSums.get(p);
    if (!m) {
      m = new Map();
      subSums.set(p, m);
    }
    const existing = m.get(tx.categoryId) ?? { cents: 0, count: 0 };
    existing.cents += tx.spendCents;
    existing.count += 1;
    m.set(tx.categoryId, existing);
  }

  const toDto = (parentId: string, amountCents: number, inTotal: boolean): CategorySpending => {
    const pCat = catsById.get(parentId);
    const parentName = pCat?.name ?? 'Sem categoria';
    const subMap = subSums.get(parentId) ?? new Map();
    const subcategories: SubcategorySpending[] = [...subMap.entries()]
      .map(([catId, info]) => {
        const sCat = catsById.get(catId);
        const isOwn = catId === parentId;
        return {
          categoryId: catId,
          name: isOwn ? parentName : (sCat?.name ?? catId),
          color: pCat?.color ?? '#9E9E9E',
          icon: sCat?.icon ?? pCat?.icon ?? null,
          amountCents: info.cents,
          share: amountCents !== 0 ? info.cents / amountCents : 0,
          count: info.count,
          isOwn,
        };
      })
      .sort((a, b) => b.amountCents - a.amountCents);

    return {
      categoryId: parentId,
      name: parentName,
      color: pCat?.color ?? '#9E9E9E',
      icon: pCat?.icon ?? null,
      amountCents,
      share: inTotal && cur.totalCents > 0 ? amountCents / cur.totalCents : 0,
      count: parentCounts.get(parentId) ?? 0,
      previousAmountCents: prev.counted.get(parentId) ?? 0,
      subcategories,
    };
  };

  const categories = [...cur.counted.entries()]
    .map(([pid, cents]) => toDto(pid, cents, true))
    .sort((a, b) => b.amountCents - a.amountCents);

  const outside = [...cur.outside.entries()]
    .map(([pid, cents]) => toDto(pid, cents, false))
    .sort((a, b) => Math.abs(b.amountCents) - Math.abs(a.amountCents));

  return { totalCents: cur.totalCents, categories, outside };
}

export function getSpending(db: SqliteDb, month: string, basis: SpendingBasis = 'bill'): SpendingResponse {
  assertMonth(month);
  const prev = buildCategoryBreakdown(db, addMonths(month, -1), basis);
  const cur = buildCategoryBreakdown(db, month, basis);
  return {
    month,
    basis,
    totalCents: cur.totalCents,
    previousTotalCents: prev.totalCents,
    categories: cur.categories,
    outside: cur.outside,
  };
}

export function getMonthlySpending(
  db: SqliteDb,
  end: string,
  months = 12,
  basis: SpendingBasis = 'bill',
): MonthlySpendingResponse {
  assertMonth(end);
  const safeMonths = Math.max(1, Math.min(36, Math.round(months)));
  const txs = loadTransactions(db, false);
  const cats = loadCategories(db);
  const catsById = new Map(cats.map((c) => [c.id, c]));
  const seq = monthSequence(end, safeMonths);
  const usedCatIds = new Set<string>();

  const series = seq.map((month) => {
    const { totalCents, counted } = countedParents(txs, month, basis, catsById);
    const byCategory: Record<string, number> = {};
    for (const [pid, cents] of counted) {
      byCategory[pid] = cents;
      usedCatIds.add(pid);
    }
    return { month, totalCents, byCategory };
  });

  const categories = [...usedCatIds]
    .map((id) => {
      const c = catsById.get(id);
      return { id, name: c?.name ?? id, color: c?.color ?? '#9E9E9E', icon: c?.icon ?? null };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  return { end, basis, series, categories };
}

export function getRecurring(db: SqliteDb, today: string, increasePct = 5): RecurringResponse {
  const txs = loadTransactions(db, false);
  const cats = new Map(loadCategories(db).map((c) => [c.id, c]));
  const accs = new Map(loadAccounts(db, false).map((a) => [a.accountId, a]));
  const detected = detectRecurring(txs, today, increasePct);

  const items = detected.map((d) => {
    const cat = cats.get(d.categoryId);
    const acc = accs.get(d.accountId);
    return {
      ...d,
      accountName: acc ? friendlyAccountName(acc) : d.accountId,
      categoryName: cat?.name ?? 'Sem categoria',
      categoryColor: cat?.color ?? '#9E9E9E',
      categoryIcon: cat?.icon ?? null,
    };
  });
  return {
    monthlyTotalCents: items.reduce((s, i) => s + i.lastCents, 0),
    items,
  };
}

export function getCashflow(db: SqliteDb, month: string, basis: SpendingBasis = 'bill'): CashflowResponse {
  assertMonth(month);
  const txs = loadTransactions(db, false);
  const cats = new Map(loadCategories(db).map((c) => [c.id, c]));
  const billsById = new Map(loadBills(db).map((b) => [b.billId, b]));
  const { totalCents: expenseCents, counted } = countedParents(txs, month, basis, cats);

  const nDays = daysInMonth(month);
  const dayMap = new Map<string, CashflowDay>();
  for (let d = 1; d <= nDays; d++) {
    const date = `${month}-${String(d).padStart(2, '0')}`;
    dayMap.set(date, { date, incomeCents: 0, expenseCents: 0, netCents: 0 });
  }

  const plotDateFor = (txDate: string, billId: string | null): string => {
    if (txDate.slice(0, 7) === month && dayMap.has(txDate)) return txDate;
    if (basis === 'bill' && billId) {
      const bill = billsById.get(billId);
      if (bill && bill.dueDate.slice(0, 7) === month && dayMap.has(bill.dueDate)) {
        return bill.dueDate;
      }
    }
    return `${month}-01`;
  };

  let incomeCents = 0;
  let investmentIncomeCents = 0;
  let transfersInCents = 0;
  let otherIncomeCents = 0;
  let movementsInCents = 0;
  let movementsOutCents = 0;

  for (const tx of txs) {
    if (tx.isRemoved || tx.isDuplicate) continue;
    const mKey = monthKeyForBasis(tx, basis);
    if (mKey !== month) continue;

    if (tx.flow === 'movement') {
      if (tx.spendCents < 0) movementsInCents += Math.abs(tx.spendCents);
      else movementsOutCents += tx.spendCents;
      continue;
    }

    if (tx.flow === 'income') {
      const abs = Math.abs(tx.spendCents);
      incomeCents += abs;
      if (tx.categoryId === '01060000') investmentIncomeCents += abs;
      else if (parentOf(tx.categoryId) === '05000000') transfersInCents += abs;
      else otherIncomeCents += abs;
      const dayKey = plotDateFor(tx.date, tx.billId);
      const slot = dayMap.get(dayKey)!;
      slot.incomeCents += abs;
      continue;
    }

    if (tx.flow === 'expense' && counted.has(parentOf(tx.categoryId))) {
      const dayKey = plotDateFor(tx.date, tx.billId);
      const slot = dayMap.get(dayKey)!;
      slot.expenseCents += tx.spendCents;
    }
  }

  const days = [...dayMap.values()].map((d) => ({ ...d, netCents: d.incomeCents - d.expenseCents }));
  return {
    month,
    basis,
    incomeCents,
    investmentIncomeCents,
    transfersInCents,
    otherIncomeCents,
    expenseCents,
    netCents: incomeCents - expenseCents,
    movementsInCents,
    movementsOutCents,
    days,
  };
}
