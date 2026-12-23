import type {
  AssetClass,
  CurrencyCode,
  ManualInvestmentDto,
  ManualInvestmentKind,
  TickerLookupResponse,
} from '../../../shared/types.ts';
import type { SqliteDb } from '../db/index.ts';
import { loadBenchmarks } from '../db/rows.ts';
import { dateRange, isValidDate } from '../domain/dates.ts';
import { convertToBrlCents, latestFxRate } from '../domain/fx.ts';
import { fetchTickerHistory, isValidTicker, normalizeTicker } from '../sync/prices.ts';
import { HttpError } from './common.ts';

interface ManualRow {
  id: number;
  name: string;
  institution: string;
  asset_class: AssetClass;
  kind: ManualInvestmentKind;
  ticker: string | null;
  currency: CurrencyCode;
  quantity: number | null;
  value_cents: number;
  invested_cents: number | null;
  reference_date: string;
  note: string | null;
  start_date: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

function latestPriceForTicker(
  benchmarks: Array<{ series: string; date: string; value: number }>,
  ticker: string,
  asOfDate: string,
): { price: number; date: string } | null {
  const series = `px:${ticker}`;
  let best: { date: string; value: number } | null = null;
  for (const b of benchmarks) {
    if (b.series !== series || b.date > asOfDate) continue;
    if (!best || b.date > best.date) best = b;
  }
  return best ? { price: best.value, date: best.date } : null;
}

function toDto(
  row: ManualRow,
  benchmarks: Array<{ series: string; date: string; value: number }>,
  today: string,
): ManualInvestmentDto {
  let effectiveCents = row.value_cents;
  if (row.kind === 'asset' && row.ticker && row.quantity && row.quantity > 0) {
    const px = latestPriceForTicker(benchmarks, row.ticker, today);
    if (px) effectiveCents = Math.round(px.price * row.quantity * 100);
  }
  const fx = latestFxRate(benchmarks, row.currency, today);
  const brlValueCents = convertToBrlCents(
    effectiveCents,
    row.currency,
    fx?.rate ?? (row.currency === 'BRL' ? 1 : null),
  );
  return {
    id: row.id,
    name: row.name,
    institution: row.institution,
    assetClass: row.asset_class,
    kind: row.kind,
    ticker: row.ticker,
    currency: row.currency,
    quantity: row.quantity,
    valueCents: effectiveCents,
    investedCents: row.invested_cents,
    referenceDate: row.reference_date,
    note: row.note,
    startDate: row.start_date,
    brlValueCents,
    fxRate: fx?.rate ?? null,
    fxDate: fx?.date ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function rebuildManualSnapshots(db: SqliteDb, manualId: number, today: string): void {
  const row = db.prepare('SELECT * FROM manual_investments WHERE id = ?').get(manualId) as
    | ManualRow
    | undefined;
  if (!row) return;
  const invKey = `man_${manualId}`;
  db.prepare('DELETE FROM investment_snapshots WHERE investment_id = ?').run(invKey);
  if (row.deleted_at) return;

  const benchmarks = loadBenchmarks(db);
  const start = row.start_date <= today ? row.start_date : today;
  const days = dateRange(start, today);
  const ins = db.prepare(
    'INSERT OR REPLACE INTO investment_snapshots (investment_id, date, balance_cents, amount_cents, quantity) VALUES (?, ?, ?, ?, ?)',
  );

  db.transaction(() => {
    for (const d of days) {
      let valCents = row.value_cents;
      if (row.kind === 'asset' && row.ticker && row.quantity && row.quantity > 0) {
        const px = latestPriceForTicker(benchmarks, row.ticker, d);
        if (px) valCents = Math.round(px.price * row.quantity * 100);
      }
      const fx = latestFxRate(benchmarks, row.currency, d);
      const brl = convertToBrlCents(valCents, row.currency, fx?.rate ?? (row.currency === 'BRL' ? 1 : null));
      ins.run(invKey, d, brl, brl, row.quantity);
    }
  })();
}

export async function seedMockManualInvestments(db: SqliteDb, today: string): Promise<void> {
  const cnt = (db.prepare('SELECT COUNT(*) AS cnt FROM manual_investments').get() as { cnt: number }).cnt;
  if (cnt > 0) return;
  await fetchTickerHistory(db, 'VOO', today, 'mock');
  const start = `${today.slice(0, 7)}-01`;
  const startBack = start > '2026-08-01' ? '2026-08-01' : start;
  const now = new Date().toISOString();
  const id1 = Number(
    db
      .prepare(
        `INSERT INTO manual_investments (name, institution, asset_class, kind, ticker, currency, quantity, value_cents, reference_date, note, start_date, created_at, updated_at)
         VALUES ('Vanguard S&P 500 ETF', 'Avenue', 'Exterior', 'asset', 'VOO', 'USD', 4, 216000, ?, 'Posição de demonstração no exterior', ?, ?, ?)`,
      )
      .run(today, startBack, now, now).lastInsertRowid,
  );
  const id2 = Number(
    db
      .prepare(
        `INSERT INTO manual_investments (name, institution, asset_class, kind, ticker, currency, quantity, value_cents, reference_date, note, start_date, created_at, updated_at)
         VALUES ('Caixa em dólar', 'Avenue', 'Exterior', 'value', NULL, 'USD', NULL, 125000, ?, 'Reserva em USD (exemplo manual)', ?, ?, ?)`,
      )
      .run(today, startBack, now, now).lastInsertRowid,
  );
  rebuildManualSnapshots(db, id1, today);
  rebuildManualSnapshots(db, id2, today);
}

export function listManualInvestments(db: SqliteDb, today: string): ManualInvestmentDto[] {
  const rows = db
    .prepare('SELECT * FROM manual_investments WHERE deleted_at IS NULL ORDER BY id DESC')
    .all() as ManualRow[];
  const benchmarks = loadBenchmarks(db);
  return rows.map((r) => toDto(r, benchmarks, today));
}

export async function lookupTicker(
  db: SqliteDb,
  rawTicker: string,
  today: string,
  mode: 'mock' | 'pluggy',
): Promise<TickerLookupResponse> {
  const ticker = normalizeTicker(rawTicker);
  if (!isValidTicker(ticker)) {
    throw new HttpError(400, 'INVALID_TICKER', 'Ticker inválido. Exemplos: VOO, AAPL, IVVB11.SA, BTC-USD.');
  }
  const hit = await fetchTickerHistory(db, ticker, today, mode);
  if (!hit || hit.points.length === 0) {
    throw new HttpError(503, 'PRICE_UNAVAILABLE', `Não foi possível obter cotação para ${ticker}.`);
  }
  const last = hit.points[hit.points.length - 1];
  const priceCents = Math.round(last.close * 100);
  const fx = latestFxRate(loadBenchmarks(db), hit.currency, today);
  return {
    ticker: hit.ticker,
    name: hit.name,
    currency: hit.currency,
    exchange: hit.exchange,
    instrumentType: hit.instrumentType,
    priceCents,
    priceDate: last.date,
    brlPriceCents: convertToBrlCents(
      priceCents,
      hit.currency,
      fx?.rate ?? (hit.currency === 'BRL' ? 1 : null),
    ),
    fxRate: fx?.rate ?? null,
  };
}

export interface CreateManualInput {
  name: string;
  institution: string;
  assetClass?: AssetClass;
  kind?: ManualInvestmentKind;
  ticker?: string | null;
  currency?: CurrencyCode;
  quantity?: number | null;
  valueCents?: number;
  investedCents?: number | null;
  referenceDate?: string;
  note?: string | null;
  startDate?: string;
}

export async function createManualInvestment(
  db: SqliteDb,
  input: CreateManualInput,
  today: string,
  mode: 'mock' | 'pluggy',
): Promise<ManualInvestmentDto> {
  const kind: ManualInvestmentKind = input.kind === 'asset' ? 'asset' : 'value';
  const name = (input.name ?? '').trim();
  const institution = (input.institution ?? '').trim() || 'Corretora externa';
  if (!name) throw new HttpError(400, 'INVALID_BODY', 'Informe o nome do investimento.');
  const currency: CurrencyCode =
    input.currency === 'USD' || input.currency === 'EUR' || input.currency === 'BRL' ? input.currency : 'USD';
  const refDate = input.referenceDate && isValidDate(input.referenceDate) ? input.referenceDate : today;
  const startDate = input.startDate && isValidDate(input.startDate) ? input.startDate : refDate;
  let valueCents = Math.round(input.valueCents ?? 0);
  let ticker: string | null = null;
  const quantity = input.quantity !== null && input.quantity !== undefined ? Number(input.quantity) : null;

  if (kind === 'asset') {
    ticker = normalizeTicker(input.ticker ?? '');
    if (!isValidTicker(ticker) || !quantity || quantity <= 0) {
      throw new HttpError(400, 'INVALID_BODY', 'Informe ticker válido e quantidade maior que zero.');
    }
    const hit = await fetchTickerHistory(db, ticker, today, mode);
    if (hit && hit.points.length > 0) {
      valueCents = Math.round(hit.points[hit.points.length - 1].close * quantity * 100);
    }
  } else if (valueCents <= 0) {
    throw new HttpError(400, 'INVALID_BODY', 'Informe um valor maior que zero.');
  }

  const now = new Date().toISOString();
  const id = Number(
    db
      .prepare(
        `INSERT INTO manual_investments (name, institution, asset_class, kind, ticker, currency, quantity, value_cents, invested_cents, reference_date, note, start_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        name,
        institution,
        input.assetClass ?? 'Exterior',
        kind,
        ticker,
        currency,
        quantity,
        valueCents,
        input.investedCents ?? null,
        refDate,
        input.note?.trim() || null,
        startDate,
        now,
        now,
      ).lastInsertRowid,
  );
  rebuildManualSnapshots(db, id, today);
  const row = db.prepare('SELECT * FROM manual_investments WHERE id = ?').get(id) as ManualRow;
  return toDto(row, loadBenchmarks(db), today);
}

export async function updateManualInvestment(
  db: SqliteDb,
  id: number,
  input: Partial<CreateManualInput>,
  today: string,
  mode: 'mock' | 'pluggy',
): Promise<ManualInvestmentDto> {
  const existing = db
    .prepare('SELECT * FROM manual_investments WHERE id = ? AND deleted_at IS NULL')
    .get(id) as ManualRow | undefined;
  if (!existing) throw new HttpError(404, 'NOT_FOUND', 'Investimento manual não encontrado.');

  const benchmarks = loadBenchmarks(db);
  const prevDto = toDto(existing, benchmarks, today);

  const name = input.name !== undefined ? input.name.trim() || existing.name : existing.name;
  const institution =
    input.institution !== undefined ? input.institution.trim() || existing.institution : existing.institution;
  const assetClass = input.assetClass ?? existing.asset_class;
  const quantity = input.quantity !== undefined ? input.quantity : existing.quantity;
  const refDate =
    input.referenceDate && isValidDate(input.referenceDate) ? input.referenceDate : existing.reference_date;
  const note = input.note !== undefined ? input.note?.trim() || null : existing.note;
  let valueCents = input.valueCents !== undefined ? Math.round(input.valueCents) : existing.value_cents;

  if (existing.kind === 'asset' && existing.ticker && input.quantity !== undefined && quantity !== null) {
    if (quantity <= 0) throw new HttpError(400, 'INVALID_BODY', 'Quantidade deve ser maior que zero.');
    const hit = await fetchTickerHistory(db, existing.ticker, today, mode);
    if (hit && hit.points.length > 0) {
      valueCents = Math.round(hit.points[hit.points.length - 1].close * quantity * 100);
    } else {
      const px = latestPriceForTicker(benchmarks, existing.ticker, today);
      if (px) valueCents = Math.round(px.price * quantity * 100);
    }
    const deltaQty = quantity - (existing.quantity ?? 0);
    if (Math.abs(deltaQty) > 1e-8) {
      const px = latestPriceForTicker(loadBenchmarks(db), existing.ticker, today);
      const flowCents = px ? Math.round(px.price * deltaQty * 100) : 0;
      const fx = latestFxRate(loadBenchmarks(db), existing.currency, today);
      const flowBrlCents = convertToBrlCents(
        flowCents,
        existing.currency,
        fx?.rate ?? (existing.currency === 'BRL' ? 1 : null),
      );
      db.prepare(
        'INSERT INTO manual_investment_flows (manual_id, date, flow_cents, currency, flow_brl_cents) VALUES (?, ?, ?, ?, ?)',
      ).run(id, today, flowCents, existing.currency, flowBrlCents);
    }
  } else if (existing.kind === 'value' && input.valueCents !== undefined) {
    const delta = valueCents - prevDto.valueCents;
    if (delta !== 0) {
      const fx = latestFxRate(benchmarks, existing.currency, today);
      const flowBrlCents = convertToBrlCents(
        delta,
        existing.currency,
        fx?.rate ?? (existing.currency === 'BRL' ? 1 : null),
      );
      db.prepare(
        'INSERT INTO manual_investment_flows (manual_id, date, flow_cents, currency, flow_brl_cents) VALUES (?, ?, ?, ?, ?)',
      ).run(id, today, delta, existing.currency, flowBrlCents);
    }
  }

  db.prepare(
    `UPDATE manual_investments
     SET name = ?, institution = ?, asset_class = ?, quantity = ?, value_cents = ?, reference_date = ?, note = ?, updated_at = ?
     WHERE id = ?`,
  ).run(name, institution, assetClass, quantity, valueCents, refDate, note, new Date().toISOString(), id);

  rebuildManualSnapshots(db, id, today);
  const updated = db.prepare('SELECT * FROM manual_investments WHERE id = ?').get(id) as ManualRow;
  return toDto(updated, loadBenchmarks(db), today);
}

export function deleteManualInvestment(db: SqliteDb, id: number): void {
  const info = db
    .prepare(
      'UPDATE manual_investments SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL',
    )
    .run(new Date().toISOString(), new Date().toISOString(), id);
  if (info.changes === 0) throw new HttpError(404, 'NOT_FOUND', 'Investimento manual não encontrado.');
}

export function restoreManualInvestment(db: SqliteDb, id: number, today: string): ManualInvestmentDto {
  const info = db
    .prepare('UPDATE manual_investments SET deleted_at = NULL, updated_at = ? WHERE id = ?')
    .run(new Date().toISOString(), id);
  if (info.changes === 0) throw new HttpError(404, 'NOT_FOUND', 'Investimento manual não encontrado.');
  rebuildManualSnapshots(db, id, today);
  const row = db.prepare('SELECT * FROM manual_investments WHERE id = ?').get(id) as ManualRow;
  return toDto(row, loadBenchmarks(db), today);
}
