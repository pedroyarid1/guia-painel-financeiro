import type {
  NetWorthPoint,
  NextBillSummary,
  OverviewResponse,
  SpendingBasis,
} from '../../../shared/types.ts';
import { getMonthCutoffDay, type SqliteDb } from '../db/index.ts';
import {
  loadAccountSnapshots,
  loadAccounts,
  loadCategories,
  loadInvestmentSnapshots,
  loadItems,
  loadTransactions,
} from '../db/rows.ts';
import { cardDebtCents } from '../domain/cards.ts';
import {
  addDays,
  addMonths,
  diffDays,
  financialMonthForDate,
  isValidMonth,
  monthSequence,
} from '../domain/dates.ts';
import { friendlyAccountName } from '../domain/institutions.ts';
import { forecastMonthEnd } from '../domain/spending.ts';
import { getCards } from './cards.ts';
import { deriveConnectionState, HttpError } from './common.ts';
import { listInsights } from './insights.ts';
import { getInvestments } from './investments.ts';
import { getMonthlySpending, getSpending } from './spending.ts';

export function getOverview(
  db: SqliteDb,
  month: string,
  today: string,
  basis: SpendingBasis = 'bill',
): OverviewResponse {
  if (!isValidMonth(month)) throw new HttpError(400, 'INVALID_MONTH', 'Mês inválido.');
  const currentMonth = financialMonthForDate(today, getMonthCutoffDay(db));
  const isCurrentMonth = month === currentMonth;

  const accounts = loadAccounts(db, true);
  const accountsCents = accounts.filter((a) => a.kind === 'BANK').reduce((s, a) => s + a.balanceCents, 0);
  const cardDebt = accounts.filter((a) => a.kind === 'CREDIT').reduce((s, a) => s + cardDebtCents(a), 0);
  const investments = getInvestments(db, today);
  const investmentsCents = investments.totalCents;
  const totalNetWorth = accountsCents + investmentsCents - cardDebt;

  const seriesFrom = addDays(today, -90);
  const accSnaps = loadAccountSnapshots(db, seriesFrom);
  const invSnaps = loadInvestmentSnapshots(db, seriesFrom);

  const accByDate = new Map<string, { bank: number; debt: number }>();
  for (const s of accSnaps) {
    const cur = accByDate.get(s.date) ?? { bank: 0, debt: 0 };
    if (s.liabilityCents !== null) cur.debt += Math.max(0, s.liabilityCents);
    else cur.bank += s.balanceCents;
    accByDate.set(s.date, cur);
  }
  const invByDate = new Map<string, number>();
  for (const s of invSnaps) {
    invByDate.set(s.date, (invByDate.get(s.date) ?? 0) + s.balanceCents);
  }

  const allDates = [...new Set([...accByDate.keys(), ...invByDate.keys()])].sort();
  const series: NetWorthPoint[] = allDates.map((date) => {
    const a = accByDate.get(date) ?? { bank: accountsCents, debt: cardDebt };
    const inv = invByDate.get(date) ?? investmentsCents;
    return {
      date,
      accountsCents: a.bank,
      investmentsCents: inv,
      cardDebtCents: a.debt,
      totalCents: a.bank + inv - a.debt,
    };
  });

  const monthStart = `${currentMonth}-01`;
  const startPoint = series.find((p) => p.date >= monthStart) ?? series[0];
  const changeInMonthCents = startPoint ? totalNetWorth - startPoint.totalCents : 0;

  const sp = getSpending(db, month, basis);
  const avgMonths = monthSequence(addMonths(month, -1), 6);
  const monthly6 = getMonthlySpending(db, addMonths(month, -1), 6, basis);
  const valid6 = monthly6.series.filter((m) => m.totalCents > 0);
  const average6mCents =
    valid6.length > 0 ? Math.round(valid6.reduce((s, m) => s + m.totalCents, 0) / valid6.length) : 0;

  const txs = loadTransactions(db, false);
  const cats = new Map(loadCategories(db).map((c) => [c.id, c]));
  const forecastCents = isCurrentMonth
    ? forecastMonthEnd(txs, month, today, sp.totalCents, basis, cats)
    : sp.totalCents;

  const cards = getCards(db, today).cards;
  const nextBills: NextBillSummary[] = cards.map((c) => {
    const upcomingClosed = c.previousBills.find((b) => b.dueDate >= today);
    const chosen = upcomingClosed ?? c.currentBill;
    const dueDays = diffDays(today, chosen.dueDate);
    return {
      accountId: c.accountId,
      accountName: c.displayName,
      institution: c.institution,
      dueDate: chosen.dueDate,
      closingDate: chosen.closingDate,
      amountCents: chosen.purchasesCents,
      status: chosen.status,
      datesEstimated: chosen.datesEstimated,
      dueSoon: dueDays >= 0 && dueDays <= 3,
    };
  });

  // Up to 3 top insights, max 1 per type
  const seenTypes = new Set<string>();
  const topInsights = listInsights(db, false).items.filter((ins) => {
    if (seenTypes.has(ins.type) || seenTypes.size >= 3) return false;
    seenTypes.add(ins.type);
    return true;
  });

  const itemMap = new Map(loadItems(db).map((i) => [i.itemId, i]));
  const sync = accounts.map((acc) => {
    const item = itemMap.get(acc.itemId);
    return {
      accountId: acc.accountId,
      displayName: friendlyAccountName(acc),
      institution: acc.institution,
      kind: acc.kind,
      lastSyncAt: acc.lastSyncAt,
      state: item ? deriveConnectionState(item, today) : 'ok',
    };
  });

  return {
    month,
    basis,
    netWorth: {
      totalCents: totalNetWorth,
      accountsCents,
      investmentsCents,
      cardDebtCents: cardDebt,
      changeInMonthCents,
      series,
    },
    spending: {
      monthCents: sp.totalCents,
      previousMonthCents: sp.previousTotalCents,
      average6mCents,
      averageFrom: avgMonths[0],
      averageTo: avgMonths[avgMonths.length - 1],
      forecastCents,
      isCurrentMonth,
    },
    topCategories: sp.categories.slice(0, 5),
    nextBills,
    insights: topInsights,
    sync,
  };
}
