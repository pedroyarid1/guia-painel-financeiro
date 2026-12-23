import type { CurrencyCode } from '../../../shared/types.ts';
import type { BenchmarkPoint } from './types.ts';

export function fxSeriesFor(currency: CurrencyCode): string | null {
  if (currency === 'USD') return 'usd';
  if (currency === 'EUR') return 'eur';
  return null;
}

export function latestFxRate(
  points: BenchmarkPoint[],
  currency: CurrencyCode,
  asOfDate: string,
): { rate: number; date: string } | null {
  if (currency === 'BRL') return { rate: 1, date: asOfDate };
  const series = fxSeriesFor(currency);
  if (!series) return null;
  let best: BenchmarkPoint | null = null;
  for (const p of points) {
    if (p.series !== series || p.date > asOfDate) continue;
    if (!best || p.date > best.date) best = p;
  }
  return best ? { rate: best.value, date: best.date } : null;
}

export function convertToBrlCents(
  amountCents: number,
  currency: CurrencyCode,
  fxRate: number | null,
): number {
  if (currency === 'BRL') return Math.round(amountCents);
  if (fxRate === null || fxRate <= 0) return 0;
  return Math.round(amountCents * fxRate);
}
