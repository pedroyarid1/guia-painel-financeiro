import type { CurrencyCode } from '../../../shared/types.ts';
import type { SqliteDb } from '../db/index.ts';
import { addDays } from '../domain/dates.ts';
import { generateMockTickerHistory } from '../sources/mock-benchmarks.ts';

export interface TickerHistoryResult {
  ticker: string;
  name: string;
  currency: CurrencyCode;
  exchange: string | null;
  instrumentType: string | null;
  points: Array<{ date: string; close: number }>;
}

const VALID_TICKER = /^[A-Z0-9][A-Z0-9.-]{0,14}$/;

export function normalizeTicker(raw: string): string {
  return raw.trim().toUpperCase();
}

export function isValidTicker(raw: string): boolean {
  return VALID_TICKER.test(normalizeTicker(raw));
}

async function fetchYahooChart(ticker: string): Promise<TickerHistoryResult | null> {
  const hosts = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];
  for (const host of hosts) {
    try {
      const url = `${host}/v8/finance/chart/${encodeURIComponent(ticker)}?range=1y&interval=1d`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; painel-financeiro/0.1)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as any;
      const result = json?.chart?.result?.[0];
      if (!result) continue;
      const meta = result.meta ?? {};
      const timestamps: number[] = result.timestamp ?? [];
      const closes: Array<number | null> = result.indicators?.quote?.[0]?.close ?? [];
      const points: Array<{ date: string; close: number }> = [];
      for (let i = 0; i < timestamps.length; i++) {
        const close = closes[i];
        if (typeof close !== 'number' || !Number.isFinite(close) || close <= 0) continue;
        const date = new Date(timestamps[i] * 1000).toISOString().slice(0, 10);
        points.push({ date, close });
      }
      if (points.length === 0) continue;
      const curRaw = String(meta.currency ?? 'USD').toUpperCase();
      const currency: CurrencyCode = curRaw === 'BRL' || curRaw === 'EUR' ? curRaw : 'USD';
      return {
        ticker,
        name: String(meta.longName || meta.shortName || ticker),
        currency,
        exchange: meta.exchangeName ? String(meta.exchangeName) : null,
        instrumentType: meta.instrumentType ? String(meta.instrumentType) : null,
        points,
      };
    } catch {
      // Try next host
    }
  }
  return null;
}

export async function fetchTickerHistory(
  db: SqliteDb,
  rawTicker: string,
  today: string,
  mode: 'mock' | 'pluggy',
): Promise<TickerHistoryResult | null> {
  const ticker = normalizeTicker(rawTicker);
  if (!isValidTicker(ticker)) return null;

  let result: TickerHistoryResult | null = null;
  if (mode === 'mock') {
    const mock = generateMockTickerHistory(ticker, addDays(today, -400), today);
    if (mock) {
      result = {
        ticker: mock.meta.ticker,
        name: mock.meta.name,
        currency: mock.meta.currency,
        exchange: mock.meta.exchange,
        instrumentType: mock.meta.instrumentType,
        points: mock.points,
      };
    }
  } else {
    result = await fetchYahooChart(ticker);
  }

  if (!result) return null;

  const series = `px:${ticker}`;
  const upsertBench = db.prepare(
    'INSERT INTO benchmarks (series, date, value) VALUES (?, ?, ?) ON CONFLICT(series, date) DO UPDATE SET value = excluded.value',
  );
  const upsertAsset = db.prepare(`
    INSERT INTO asset_info (ticker, name, currency, exchange, instrument_type, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(ticker) DO UPDATE SET
      name = excluded.name,
      currency = excluded.currency,
      exchange = excluded.exchange,
      instrument_type = excluded.instrument_type,
      updated_at = excluded.updated_at
  `);
  db.transaction(() => {
    upsertAsset.run(
      ticker,
      result!.name,
      result!.currency,
      result!.exchange,
      result!.instrumentType,
      new Date().toISOString(),
    );
    for (const p of result!.points) {
      upsertBench.run(series, p.date, p.close);
    }
  })();

  return result;
}

export async function refreshTrackedTickers(
  db: SqliteDb,
  today: string,
  mode: 'mock' | 'pluggy',
): Promise<string[]> {
  const warnings: string[] = [];
  const rows = db
    .prepare(
      "SELECT DISTINCT ticker FROM manual_investments WHERE deleted_at IS NULL AND kind = 'asset' AND ticker IS NOT NULL",
    )
    .all() as Array<{ ticker: string }>;

  for (const r of rows) {
    const hit = await fetchTickerHistory(db, r.ticker, today, mode);
    if (!hit) warnings.push(`Cotação indisponível para ${r.ticker}; usando último cache.`);
  }
  return warnings;
}
