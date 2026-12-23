import type { SqliteDb } from '../db/index.ts';
import { loadAccounts } from '../db/rows.ts';
import { addDays } from '../domain/dates.ts';
import { autoHiddenAccounts } from '../domain/visibility.ts';

export function recomputeAutoHiddenAccounts(db: SqliteDb, today: string): void {
  const accounts = loadAccounts(db, false);
  const cutoff = addDays(today, -365);

  const txStats = db
    .prepare(
      `
      SELECT account_id,
        COUNT(*) AS total_cnt,
        SUM(CASE WHEN date >= ? THEN 1 ELSE 0 END) AS recent_cnt
      FROM transactions
      WHERE is_removed = 0
      GROUP BY account_id
    `,
    )
    .all(cutoff) as Array<{ account_id: string; total_cnt: number; recent_cnt: number }>;

  const billStats = db
    .prepare(
      `
      SELECT account_id, SUM(CASE WHEN total_cents != 0 THEN 1 ELSE 0 END) AS nonzero_cnt
      FROM bills
      GROUP BY account_id
    `,
    )
    .all() as Array<{ account_id: string; nonzero_cnt: number }>;

  const activity = new Map<
    string,
    { accountId: string; recentTxCount: number; totalTxCount: number; nonZeroBills: number }
  >();
  for (const acc of accounts) {
    activity.set(acc.accountId, {
      accountId: acc.accountId,
      recentTxCount: 0,
      totalTxCount: 0,
      nonZeroBills: 0,
    });
  }
  for (const r of txStats) {
    const entry = activity.get(r.account_id);
    if (entry) {
      entry.totalTxCount = r.total_cnt;
      entry.recentTxCount = r.recent_cnt ?? 0;
    }
  }
  for (const r of billStats) {
    const entry = activity.get(r.account_id);
    if (entry) entry.nonZeroBills = r.nonzero_cnt ?? 0;
  }

  const hidden = autoHiddenAccounts(accounts, activity);
  const update = db.prepare('UPDATE accounts SET auto_hidden = ? WHERE account_id = ?');
  db.transaction(() => {
    for (const acc of accounts) {
      const next = hidden.has(acc.accountId) ? 1 : 0;
      if (next !== (acc.autoHidden ? 1 : 0)) {
        update.run(next, acc.accountId);
      }
    }
  })();
}
