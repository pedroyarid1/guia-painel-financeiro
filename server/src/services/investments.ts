import type {
  AllocationSlice,
  BenchmarksResponse,
  InvestmentHistoryResponse,
  InvestmentMovementsResponse,
  InvestmentsResponse,
  MaturityItemDto,
  PerformanceResponse,
  PositionDto,
} from '../../../shared/types.ts';
import type { SqliteDb } from '../db/index.ts';
import { loadBenchmarks, loadInvestmentSnapshots, loadInvestments, loadInvestmentTxs } from '../db/rows.ts';
import { diffDays } from '../domain/dates.ts';
import { isNubankCaixinha } from '../domain/investment-names.ts';
import { computePerformanceTwr, groupPositions } from '../domain/investments.ts';
import { listManualInvestments } from './manual-investments.ts';

function buildAllocation(
  items: Array<{ key: string; cents: number }>,
  totalCents: number,
): AllocationSlice[] {
  const map = new Map<string, { cents: number; count: number }>();
  for (const it of items) {
    const k = it.key || 'Outros';
    const cur = map.get(k) ?? { cents: 0, count: 0 };
    cur.cents += it.cents;
    cur.count += 1;
    map.set(k, cur);
  }
  const sorted = [...map.entries()].sort((a, b) => b[1].cents - a[1].cents);
  const top = sorted.slice(0, 8);
  const rest = sorted.slice(8);
  if (rest.length > 0) {
    top.push([
      'Outros',
      {
        cents: rest.reduce((s, r) => s + r[1].cents, 0),
        count: rest.reduce((s, r) => s + r[1].count, 0),
      },
    ]);
  }
  return top.map(([name, info]) => ({
    name,
    amountCents: info.cents,
    share: totalCents > 0 ? info.cents / totalCents : 0,
    count: info.count,
  }));
}

export function getInvestments(db: SqliteDb, today: string): InvestmentsResponse {
  const synced = loadInvestments(db, true);
  const grouped = groupPositions(synced);
  const manual = listManualInvestments(db, today);

  const positionsRaw: PositionDto[] = [
    ...grouped.map((g) => ({
      positionId: g.positionId,
      name: g.name,
      assetClass: g.assetClass,
      institution: g.institution,
      issuer: g.issuer,
      type: g.type,
      subtype: g.subtype,
      rateLabel: g.rateLabel,
      dueDate: g.dueDate,
      balanceCents: g.balanceCents,
      share: 0,
      count: g.count,
      taxExempt: g.taxExempt,
      manual: false,
      manualId: null,
      manualKind: null,
      ticker: null,
      currency: 'BRL' as const,
      originalBalanceCents: null,
      fxRate: null,
      fxDate: null,
      referenceDate: null,
      stale: false,
      members: g.members.map((m) => ({
        investmentId: m.investmentId,
        name: m.name,
        balanceCents: m.balanceCents,
        dueDate: isNubankCaixinha(m) ? null : m.dueDate,
        issueDate: m.issueDate,
        rateLabel: g.rateLabel,
        quantity: m.quantity,
        unitValue: m.unitValue,
      })),
    })),
    ...manual.map((m) => ({
      positionId: `man_${m.id}`,
      name: m.name,
      assetClass: m.assetClass,
      institution: m.institution,
      issuer: m.institution,
      type: 'MANUAL',
      subtype: m.kind,
      rateLabel: m.ticker,
      dueDate: null,
      balanceCents: m.brlValueCents,
      share: 0,
      count: 1,
      taxExempt: false,
      manual: true,
      manualId: m.id,
      manualKind: m.kind,
      ticker: m.ticker,
      currency: m.currency,
      originalBalanceCents: m.valueCents,
      fxRate: m.fxRate,
      fxDate: m.fxDate,
      referenceDate: m.referenceDate,
      stale: m.kind === 'value' && diffDays(m.referenceDate, today) > 30,
      members: [],
    })),
  ].sort((a, b) => b.balanceCents - a.balanceCents);

  const totalCents = positionsRaw.reduce((s, p) => s + p.balanceCents, 0);
  const positions = positionsRaw.map((p) => ({
    ...p,
    share: totalCents > 0 ? p.balanceCents / totalCents : 0,
  }));

  const maturities: MaturityItemDto[] = synced
    .filter((i) => !isNubankCaixinha(i) && i.dueDate && i.dueDate >= today && i.balanceCents > 0)
    .map((i) => ({
      investmentId: i.investmentId,
      name: i.name,
      institution: i.institution,
      issuer: i.issuer ?? i.institution,
      dueDate: i.dueDate!,
      daysToMaturity: diffDays(today, i.dueDate!),
      balanceCents: i.balanceCents,
      rateLabel: i.rate ? `${i.rate}% ${i.rateType ?? ''}`.trim() : null,
    }))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const firstSnap = db.prepare('SELECT MIN(date) AS minDate FROM investment_snapshots').get() as {
    minDate: string | null;
  };

  return {
    totalCents,
    historyStartsAt: firstSnap?.minDate ?? null,
    allocation: {
      byClass: buildAllocation(
        positions.map((p) => ({ key: p.assetClass, cents: p.balanceCents })),
        totalCents,
      ),
      byInstitution: buildAllocation(
        positions.map((p) => ({ key: p.institution, cents: p.balanceCents })),
        totalCents,
      ),
      byIssuer: buildAllocation(
        positions.map((p) => ({ key: p.issuer, cents: p.balanceCents })),
        totalCents,
      ),
    },
    positions,
    maturities,
  };
}

export function getInvestmentMovements(db: SqliteDb, investmentId: string): InvestmentMovementsResponse {
  const items = loadInvestmentTxs(db, investmentId);
  return { investmentId, items };
}

export function getInvestmentHistory(db: SqliteDb, from?: string, to?: string): InvestmentHistoryResponse {
  const snaps = loadInvestmentSnapshots(db, from);
  const byDate = new Map<string, number>();
  for (const s of snaps) {
    if (to && s.date > to) continue;
    byDate.set(s.date, (byDate.get(s.date) ?? 0) + s.balanceCents);
  }
  const points = [...byDate.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, balanceCents]) => ({ date, balanceCents }));
  return { points };
}

export function getInvestmentPerformance(db: SqliteDb, from?: string, to?: string): PerformanceResponse {
  const snaps = loadInvestmentSnapshots(db, from).filter((s) => !to || s.date <= to);
  const movs = loadInvestmentTxs(db);
  const benchmarks = loadBenchmarks(db);
  const manualFlows = db
    .prepare('SELECT date, COALESCE(flow_brl_cents, flow_cents) AS cents FROM manual_investment_flows')
    .all() as Array<{ date: string; cents: number }>;
  const extraFlows = new Map<string, number>();
  for (const f of manualFlows) {
    extraFlows.set(f.date, (extraFlows.get(f.date) ?? 0) + f.cents);
  }

  const points = computePerformanceTwr(snaps, movs, benchmarks, extraFlows);
  const last = points[points.length - 1];
  return {
    from: points[0]?.date ?? null,
    to: last?.date ?? null,
    points,
    portfolioPct: last ? Math.round((last.portfolio - 100) * 100) / 100 : null,
    cdiPct: last && last.cdi !== null ? Math.round((last.cdi - 100) * 100) / 100 : null,
    ipcaPct: last && last.ipca !== null ? Math.round((last.ipca - 100) * 100) / 100 : null,
  };
}

export function getBenchmarksSeries(
  db: SqliteDb,
  series: string,
  from?: string,
  to?: string,
): BenchmarksResponse {
  const points = loadBenchmarks(db, series)
    .filter((p) => (!from || p.date >= from) && (!to || p.date <= to))
    .map((p) => ({ date: p.date, value: p.value }));
  return { series, points };
}
