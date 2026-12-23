import type { AssetClass } from '../../../shared/types.ts';
import { addDays, daysInMonth } from './dates.ts';
import { cleanInvestmentName, cleanIssuerName, isNubankCaixinha } from './investment-names.ts';
import { normalizeText } from './money.ts';
import type {
  BenchmarkPoint,
  InvestmentRecord,
  InvestmentSnapshotRecord,
  InvestmentTxRecord,
} from './types.ts';

export const FGC_ELIGIBLE_SUBTYPES = new Set(['CDB', 'LCI', 'LCA', 'LC', 'RDB', 'DPGE']);

export function isFgcEligible(inv: Pick<InvestmentRecord, 'type' | 'subtype' | 'name'>): boolean {
  if (inv.type !== 'FIXED_INCOME') return false;
  const sub = (inv.subtype ?? '').toUpperCase();
  if (FGC_ELIGIBLE_SUBTYPES.has(sub)) return true;
  const n = normalizeText(inv.name);
  if (/\b(cri|cra|debenture|tesouro|lf|letra financeira)\b/.test(n)) return false;
  return /\b(cdb|lci|lca|rdb|lc |dpge)\b/.test(n);
}

export function mapAssetClass(type: string, subtype: string | null | undefined, name: string): AssetClass {
  const t = type.toUpperCase();
  const s = (subtype ?? '').toUpperCase();
  const n = normalizeText(name);
  if (t === 'FIXED_INCOME' || t === 'TREASURY' || /\b(cdb|lci|lca|rdb|tesouro|cri|cra|debenture)\b/.test(n)) {
    return 'Renda fixa';
  }
  if (t === 'MUTUAL_FUND' || s.includes('FUND')) return 'Fundos';
  if (t === 'COE') return 'Outros';
  if (t === 'EQUITY') {
    if (s.includes('ETF') || /\betf\b/.test(n) || /\b(ivvb11|bova11|smal11|hash11|voo|vt|qqq)\b/.test(n)) {
      return 'ETFs';
    }
    if (s.includes('REAL_ESTATE') || (/11$/.test(name.trim()) && /fii|imob/.test(n))) return 'FIIs';
    return 'Ações';
  }
  if (t === 'ETF') return 'ETFs';
  if (t === 'REAL_ESTATE_FUND' || s === 'REAL_ESTATE_FUND') return 'FIIs';
  if (t === 'SECURITY' || s.includes('RETIREMENT') || /\b(pgbl|vgbl|previdencia)\b/.test(n))
    return 'Previdência';
  return 'Outros';
}

export function formatRateLabel(
  inv: Pick<InvestmentRecord, 'rate' | 'rateType' | 'fixedAnnualRate'>,
): string | null {
  const rt = (inv.rateType ?? '').toUpperCase();
  if (inv.rate !== null && inv.rate !== undefined && inv.rate > 0) {
    const val = Number.isInteger(inv.rate) ? `${inv.rate}` : inv.rate.toFixed(2).replace('.', ',');
    if (rt === 'CDI') return `${val}% CDI`;
    if (rt === 'IPCA') {
      const fix =
        inv.fixedAnnualRate !== null && inv.fixedAnnualRate > 0
          ? ` + ${inv.fixedAnnualRate.toFixed(2).replace('.', ',')}%`
          : '';
      return `IPCA${fix}`;
    }
    if (rt === 'SELIC') return `Selic + ${val}%`;
    return `${val}% a.a.`;
  }
  if (inv.fixedAnnualRate !== null && inv.fixedAnnualRate !== undefined && inv.fixedAnnualRate > 0) {
    return `${inv.fixedAnnualRate.toFixed(2).replace('.', ',')}% a.a.`;
  }
  return null;
}

export interface GroupedPosition {
  positionId: string;
  name: string;
  assetClass: AssetClass;
  institution: string;
  issuer: string;
  type: string;
  subtype: string | null;
  rateLabel: string | null;
  dueDate: string | null;
  balanceCents: number;
  count: number;
  taxExempt: boolean;
  members: InvestmentRecord[];
}

/**
 * Groups repeated deposits of the same product (e.g. 150 Nubank Caixinha CDBs)
 * WITHOUT including dueDate in the grouping key.
 */
export function groupPositions(investments: InvestmentRecord[]): GroupedPosition[] {
  const groups = new Map<string, GroupedPosition>();

  for (const inv of investments) {
    if (inv.isRemoved || (inv.status ?? '').toUpperCase() === 'TOTAL_WITHDRAWAL') continue;
    const isCaixinha = isNubankCaixinha(inv);
    const displayName = cleanInvestmentName(inv);
    const issuer = cleanIssuerName(inv.issuer, inv.institution);
    const rateLabel = formatRateLabel(inv);
    const key = [
      inv.type,
      inv.subtype ?? '',
      normalizeText(displayName),
      normalizeText(issuer),
      normalizeText(inv.institution),
      inv.rate ?? '',
      inv.rateType ?? '',
      inv.fixedAnnualRate ?? '',
    ].join('|');

    const existing = groups.get(key);
    if (existing) {
      existing.balanceCents += inv.balanceCents;
      existing.count += 1;
      existing.members.push(inv);
      if (!isCaixinha && inv.dueDate && (!existing.dueDate || inv.dueDate < existing.dueDate)) {
        existing.dueDate = inv.dueDate;
      }
      if (inv.taxExempt) existing.taxExempt = true;
    } else {
      groups.set(key, {
        positionId: inv.investmentId,
        name: displayName,
        assetClass: inv.assetClass,
        institution: inv.institution,
        issuer,
        type: inv.type,
        subtype: inv.subtype,
        rateLabel,
        dueDate: isCaixinha ? null : inv.dueDate,
        balanceCents: inv.balanceCents,
        count: 1,
        taxExempt: inv.taxExempt,
        members: [inv],
      });
    }
  }

  return [...groups.values()].sort((a, b) => b.balanceCents - a.balanceCents);
}

export interface TwrPoint {
  date: string;
  portfolio: number;
  cdi: number | null;
  ipca: number | null;
}

/**
 * Computes hardened Time-Weighted Return (base 100 at t0):
 * - Guards V_{t-1} <= 0
 * - Treats first snapshot of newly connected investment_id after t0 without BUY as implicit inflow
 * - Compounds CDI (SGS 12 daily %) and IPCA (SGS 433 monthly % pro-rata) across multi-day snapshot gaps
 * - INTEREST/DIVIDEND movements have flow = 0 (count as return)
 */
export function computePerformanceTwr(
  snapshots: InvestmentSnapshotRecord[],
  movements: InvestmentTxRecord[],
  benchmarks: BenchmarkPoint[],
  extraFlowsByDate: Map<string, number> = new Map(),
): TwrPoint[] {
  if (snapshots.length === 0) return [];

  const totalsByDate = new Map<string, number>();
  const firstSeenByInv = new Map<string, { date: string; balanceCents: number }>();

  const sortedSnaps = [...snapshots].sort((a, b) => a.date.localeCompare(b.date));
  for (const s of sortedSnaps) {
    totalsByDate.set(s.date, (totalsByDate.get(s.date) ?? 0) + s.balanceCents);
    if (!firstSeenByInv.has(s.investmentId)) {
      firstSeenByInv.set(s.investmentId, { date: s.date, balanceCents: s.balanceCents });
    }
  }

  const dates = [...totalsByDate.keys()].sort();
  if (dates.length < 2) return [];
  const t0 = dates[0];

  // Net flows per date: BUY positive, SELL negative; INTEREST/DIVIDEND/TAX = 0
  const flowByDate = new Map<string, number>();
  const hasBuyOnDate = new Set<string>();
  for (const m of movements) {
    const type = (m.type ?? '').toUpperCase();
    const mov = (m.movementType ?? '').toUpperCase();
    const amt = Math.abs(m.netAmountCents ?? m.amountCents ?? 0);
    if (amt === 0) continue;
    if (
      type === 'INTEREST' ||
      type === 'DIVIDEND' ||
      type === 'TAX' ||
      /JURO|DIVID|RENDIM|PROVENT/.test(type)
    ) {
      continue;
    }
    if (type === 'BUY' || mov === 'CREDIT') {
      flowByDate.set(m.date, (flowByDate.get(m.date) ?? 0) + amt);
      hasBuyOnDate.add(`${m.investmentId}|${m.date}`);
    } else if (type === 'SELL' || mov === 'DEBIT') {
      flowByDate.set(m.date, (flowByDate.get(m.date) ?? 0) - amt);
    }
  }
  for (const [d, f] of extraFlowsByDate) {
    flowByDate.set(d, (flowByDate.get(d) ?? 0) + f);
  }

  // Implicit inflow for new investment_ids appearing strictly after t0 without explicit BUY
  for (const [invId, first] of firstSeenByInv) {
    if (first.date <= t0) continue;
    if (invId.startsWith('man_')) continue;
    if (hasBuyOnDate.has(`${invId}|${first.date}`)) continue;
    if (first.balanceCents > 0) {
      flowByDate.set(first.date, (flowByDate.get(first.date) ?? 0) + first.balanceCents);
    }
  }

  const cdiMap = new Map<string, number>();
  const ipcaMonthMap = new Map<string, number>();
  for (const b of benchmarks) {
    if (b.series === 'cdi') cdiMap.set(b.date, b.value);
    if (b.series === 'ipca') ipcaMonthMap.set(b.date.slice(0, 7), b.value);
  }
  const hasCdi = cdiMap.size > 0;
  const hasIpca = ipcaMonthMap.size > 0;

  let portfolioIdx = 100;
  let cdiIdx = 100;
  let ipcaIdx = 100;
  const points: TwrPoint[] = [
    { date: t0, portfolio: 100, cdi: hasCdi ? 100 : null, ipca: hasIpca ? 100 : null },
  ];

  for (let i = 1; i < dates.length; i++) {
    const prevDate = dates[i - 1];
    const date = dates[i];
    const prevVal = totalsByDate.get(prevDate) ?? 0;
    const val = totalsByDate.get(date) ?? 0;
    const netFlow = flowByDate.get(date) ?? 0;

    if (prevVal > 0) {
      const r = (val - prevVal - netFlow) / prevVal;
      // Clamp extreme bad-data spikes while keeping realistic returns intact
      const safeR = Number.isFinite(r) ? Math.max(-0.95, Math.min(2.0, r)) : 0;
      portfolioIdx *= 1 + safeR;
    }

    // Compound CDI & IPCA across every calendar day in (prevDate, date]
    let cur = addDays(prevDate, 1);
    while (cur <= date) {
      if (hasCdi) {
        const dailyPct = cdiMap.get(cur);
        if (dailyPct !== undefined && Number.isFinite(dailyPct)) {
          cdiIdx *= 1 + dailyPct / 100;
        }
      }
      if (hasIpca) {
        const m = cur.slice(0, 7);
        const monthlyPct = ipcaMonthMap.get(m);
        if (monthlyPct !== undefined && Number.isFinite(monthlyPct)) {
          const factor = (1 + monthlyPct / 100) ** (1 / daysInMonth(m));
          ipcaIdx *= factor;
        }
      }
      cur = addDays(cur, 1);
    }

    points.push({
      date,
      portfolio: Math.round(portfolioIdx * 100) / 100,
      cdi: hasCdi ? Math.round(cdiIdx * 100) / 100 : null,
      ipca: hasIpca ? Math.round(ipcaIdx * 100) / 100 : null,
    });
  }

  return points;
}
