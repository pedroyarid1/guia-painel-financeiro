import { addDays, dateRange } from '../domain/dates.ts';
import type { BenchmarkPoint } from '../domain/types.ts';

export interface MockTickerMeta {
  ticker: string;
  name: string;
  currency: 'USD' | 'BRL' | 'EUR';
  exchange: string;
  instrumentType: string;
  basePrice: number;
}

export const MOCK_TICKERS: Record<string, MockTickerMeta> = {
  VOO: {
    ticker: 'VOO',
    name: 'Vanguard S&P 500 ETF',
    currency: 'USD',
    exchange: 'NYSEARCA',
    instrumentType: 'ETF',
    basePrice: 540,
  },
  VT: {
    ticker: 'VT',
    name: 'Vanguard Total World Stock ETF',
    currency: 'USD',
    exchange: 'NYSEARCA',
    instrumentType: 'ETF',
    basePrice: 122,
  },
  AAPL: {
    ticker: 'AAPL',
    name: 'Apple Inc.',
    currency: 'USD',
    exchange: 'NASDAQ',
    instrumentType: 'EQUITY',
    basePrice: 235,
  },
  'IVVB11.SA': {
    ticker: 'IVVB11.SA',
    name: 'iShares S&P 500 FIC-FI',
    currency: 'BRL',
    exchange: 'SAO',
    instrumentType: 'ETF',
    basePrice: 380,
  },
  'BTC-USD': {
    ticker: 'BTC-USD',
    name: 'Bitcoin USD',
    currency: 'USD',
    exchange: 'CCC',
    instrumentType: 'CRYPTOCURRENCY',
    basePrice: 92000,
  },
};

export function generateMockBenchmarks(fromDate: string, toDate: string): BenchmarkPoint[] {
  const days = dateRange(fromDate, toDate);
  const out: BenchmarkPoint[] = [];
  const seenMonths = new Set<string>();
  let usd = 5.42;
  let eur = 5.95;

  for (let i = 0; i < days.length; i++) {
    const d = days[i];
    const wave = Math.sin(i / 14) * 0.04 + Math.cos(i / 31) * 0.02;
    // Daily CDI ~0.042% (~11.15% p.a. business-day equivalent smoothed across calendar days)
    out.push({ series: 'cdi', date: d, value: 0.031 });
    out.push({ series: 'selic', date: d, value: 11.25 });
    usd = Math.max(4.8, Math.min(6.4, usd + wave * 0.12));
    eur = Math.max(5.2, Math.min(7.1, eur + wave * 0.13));
    out.push({ series: 'usd', date: d, value: Math.round(usd * 10000) / 10000 });
    out.push({ series: 'eur', date: d, value: Math.round(eur * 10000) / 10000 });

    const m = d.slice(0, 7);
    if (!seenMonths.has(m)) {
      seenMonths.add(m);
      const ipca = 0.32 + ((seenMonths.size % 5) * 0.06);
      out.push({ series: 'ipca', date: `${m}-01`, value: Math.round(ipca * 100) / 100 });
    }
  }
  return out;
}

export function generateMockTickerHistory(
  ticker: string,
  fromDate: string,
  toDate: string,
): { meta: MockTickerMeta; points: Array<{ date: string; close: number }> } | null {
  const meta = MOCK_TICKERS[ticker.toUpperCase()];
  if (!meta) return null;
  const start = fromDate < addDays(toDate, -420) ? addDays(toDate, -420) : fromDate;
  const days = dateRange(start, toDate);
  const points: Array<{ date: string; close: number }> = [];
  for (let i = 0; i < days.length; i++) {
    const progress = days.length > 1 ? i / (days.length - 1) : 1;
    const growth = 0.88 + progress * 0.12;
    const noise = Math.sin(i / 7 + meta.ticker.length) * 0.018;
    const close = Math.round(meta.basePrice * (growth + noise) * 100) / 100;
    points.push({ date: days[i], close });
  }
  return { meta, points };
}
