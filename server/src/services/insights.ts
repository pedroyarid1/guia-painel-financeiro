import type { InsightDto, InsightsResponse, InsightType } from '../../../shared/types.ts';
import { getSetting, type SqliteDb, setSetting } from '../db/index.ts';
import { splitInsightText } from '../domain/insights.ts';
import { HttpError } from './common.ts';

function getMutedTypes(db: SqliteDb): InsightType[] {
  const raw = getSetting(db, 'muted_insight_types');
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? (arr as InsightType[]) : [];
  } catch {
    return [];
  }
}

export function listInsights(db: SqliteDb, includeDismissed = false): InsightsResponse {
  const mutedTypes = getMutedTypes(db);
  const mutedSet = new Set(mutedTypes);
  const sql = includeDismissed
    ? 'SELECT * FROM insights WHERE active = 1 ORDER BY dismissed_at IS NOT NULL, relevance DESC'
    : 'SELECT * FROM insights WHERE active = 1 AND dismissed_at IS NULL ORDER BY relevance DESC';
  const rows = db.prepare(sql).all() as Array<Record<string, any>>;

  const items: InsightDto[] = rows
    .filter((r) => includeDismissed || !mutedSet.has(r.type as InsightType))
    .map((r) => ({
      id: r.id,
      type: r.type as InsightType,
      severity: r.severity,
      title: r.title,
      body: r.body,
      titleParts: splitInsightText(r.title),
      bodyParts: splitInsightText(r.body),
      amountCents: r.amount_cents ?? null,
      relevance: r.relevance,
      link: r.link ?? null,
      createdAt: r.created_at,
      dismissedAt: r.dismissed_at ?? null,
    }));

  return { items, mutedTypes };
}

export function dismissInsight(db: SqliteDb, id: string, scope: 'one' | 'type' = 'one'): InsightsResponse {
  const row = db.prepare('SELECT id, type FROM insights WHERE id = ?').get(id) as
    | { id: string; type: InsightType }
    | undefined;
  if (!row) throw new HttpError(404, 'NOT_FOUND', 'Sugestão não encontrada.');
  if (scope === 'type') {
    const muted = new Set(getMutedTypes(db));
    muted.add(row.type);
    setSetting(db, 'muted_insight_types', JSON.stringify([...muted]));
  } else {
    db.prepare('UPDATE insights SET dismissed_at = ? WHERE id = ?').run(new Date().toISOString(), id);
  }
  return listInsights(db, false);
}

export function restoreInsight(db: SqliteDb, id: string): InsightsResponse {
  const info = db.prepare('UPDATE insights SET dismissed_at = NULL WHERE id = ?').run(id);
  if (info.changes === 0) throw new HttpError(404, 'NOT_FOUND', 'Sugestão não encontrada.');
  return listInsights(db, false);
}

export function unmuteInsightType(db: SqliteDb, type: InsightType): InsightsResponse {
  const muted = getMutedTypes(db).filter((t) => t !== type);
  setSetting(db, 'muted_insight_types', JSON.stringify(muted));
  return listInsights(db, false);
}
