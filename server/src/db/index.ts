import fs from 'node:fs';
import path from 'node:path';
import type { Database as SqliteDb } from 'better-sqlite3';
import Database from 'better-sqlite3';
import { type CustomCategoryInput, flatCategories, parseCustomCategories } from '../domain/categories.ts';
import { MIGRATIONS } from './migrations.ts';

export type { SqliteDb };

export function migrate(db: SqliteDb): void {
  const currentVersion = db.pragma('user_version', { simple: true }) as number;
  for (let i = currentVersion; i < MIGRATIONS.length; i++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[i]);
      db.pragma(`user_version = ${i + 1}`);
    })();
  }
}

export function loadCustomCategoriesFile(dataDir?: string): {
  categories: CustomCategoryInput[];
  warning: string | null;
} {
  const candidates = [
    dataDir ? path.join(dataDir, 'custom-categories.json') : null,
    dataDir ? path.join(path.dirname(dataDir), 'custom-categories.json') : null,
    path.resolve('local-data/custom-categories.json'),
  ].filter((p): p is string => Boolean(p));

  const file = candidates.find((p) => fs.existsSync(p));
  if (!file) return { categories: [], warning: null };
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { categories: parseCustomCategories(raw), warning: null };
  } catch (err) {
    return {
      categories: [],
      warning: `Não foi possível ler ${file}: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export function seedCategories(db: SqliteDb, custom: CustomCategoryInput[] = []): void {
  const rows = flatCategories(custom);
  const upsert = db.prepare(`
    INSERT INTO categories (id, name, parent_id, color, sort, is_movement, icon, kind)
    VALUES (@id, @name, @parentId, @color, @sort, @isMovement, @icon, @kind)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      parent_id = excluded.parent_id,
      color = excluded.color,
      sort = excluded.sort,
      is_movement = excluded.is_movement,
      icon = excluded.icon,
      kind = excluded.kind
  `);
  db.transaction(() => {
    for (const r of rows) {
      upsert.run({
        id: r.id,
        name: r.name,
        parentId: r.parentId,
        color: r.color,
        sort: r.sort,
        isMovement: r.isMovement ? 1 : 0,
        icon: r.icon,
        kind: r.kind,
      });
    }
  })();
}

export function openDatabase(
  dbPath: string,
  options: { customCategories?: CustomCategoryInput[] } = {},
): SqliteDb {
  const isMemory = dbPath === ':memory:';
  if (!isMemory) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new Database(dbPath);
  if (!isMemory) {
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = NORMAL');
  }
  db.pragma('busy_timeout = 5000');
  db.pragma('foreign_keys = ON');
  migrate(db);

  const custom =
    options.customCategories ?? (isMemory ? [] : loadCustomCategoriesFile(path.dirname(dbPath)).categories);
  seedCategories(db, custom);
  return db;
}

export function getSetting(db: SqliteDb, key: string): string | null {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
}

export function setSetting(db: SqliteDb, key: string, value: string): void {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run(key, value);
}

export const DEFAULT_MONTH_CUTOFF_DAY = 25;

export function getMonthCutoffDay(db: SqliteDb): number {
  const raw = getSetting(db, 'month_cutoff_day');
  if (!raw) return DEFAULT_MONTH_CUTOFF_DAY;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 31) return DEFAULT_MONTH_CUTOFF_DAY;
  return n;
}

export function markInterruptedSyncs(db: SqliteDb): void {
  db.prepare(`UPDATE sync_log SET status = 'interrupted', finished_at = ? WHERE status = 'running'`).run(
    new Date().toISOString(),
  );
}
