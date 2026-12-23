import type { SqliteDb } from '../db/index.ts';
import { addDays } from '../domain/dates.ts';
import { generateMockBenchmarks } from '../sources/mock-benchmarks.ts';

const SGS_SERIES: Record<string, number> = {
  cdi: 12,
  ipca: 433,
  selic: 11,
  usd: 1,
  eur: 21619,
};

function toBcbDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function fromBcbDate(br: string): string {
  const [d, m, y] = br.split('/');
  return `${y}-${m}-${d}`;
}

async function fetchBcbChunk(
  code: number,
  from: string,
  to: string,
): Promise<Array<{ date: string; value: number }>> {
  const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${code}/dados?formato=json&dataInicial=${toBcbDate(from)}&dataFinal=${toBcbDate(to)}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'painel-financeiro/0.1' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`BCB SGS ${code} HTTP ${res.status}`);
  const rows = (await res.json()) as Array<{ data: string; valor: string }>;
  if (!Array.isArray(rows)) return [];
  return rows
    .map((r) => ({ date: fromBcbDate(r.data), value: Number(r.valor) }))
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && Number.isFinite(r.value));
}

export async function refreshBenchmarks(
  db: SqliteDb,
  today: string,
  mode: 'mock' | 'pluggy',
): Promise<string[]> {
  const warnings: string[] = [];
  const upsert = db.prepare(
    'INSERT INTO benchmarks (series, date, value) VALUES (?, ?, ?) ON CONFLICT(series, date) DO UPDATE SET value = excluded.value',
  );

  if (mode === 'mock') {
    const start = addDays(today, -450);
    const points = generateMockBenchmarks(start, today);
    db.transaction(() => {
      for (const p of points) upsert.run(p.series, p.date, p.value);
    })();
    return warnings;
  }

  for (const [series, code] of Object.entries(SGS_SERIES)) {
    const latest = db.prepare('SELECT MAX(date) AS maxDate FROM benchmarks WHERE series = ?').get(series) as {
      maxDate: string | null;
    };
    let cursor = latest?.maxDate ? addDays(latest.maxDate, 1) : addDays(today, -730);
    if (cursor > today) continue;

    while (cursor <= today) {
      // BCB SGS limits daily series requests to max 10y; query in safe <= 5y chunks
      const chunkEnd = addDays(cursor, 1800) < today ? addDays(cursor, 1800) : today;
      let ok = false;
      for (let attempt = 0; attempt < 2 && !ok; attempt++) {
        try {
          const rows = await fetchBcbChunk(code, cursor, chunkEnd);
          db.transaction(() => {
            for (const r of rows) upsert.run(series, r.date, r.value);
          })();
          ok = true;
        } catch (err) {
          if (attempt === 1) {
            warnings.push(
              `Série ${series} (BCB ${code}) indisponível; usando cache local (${err instanceof Error ? err.message : String(err)}).`,
            );
          }
        }
      }
      if (!ok) break;
      cursor = addDays(chunkEnd, 1);
    }
  }
  return warnings;
}
