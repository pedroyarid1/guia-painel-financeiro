import type {
  AccountDto,
  ConnectionAccountDto,
  ConnectionItemDto,
  ConnectionsResponse,
  DataSourceKind,
  SyncLogResponse,
  SyncRunDto,
} from '../../../shared/types.ts';
import type { SqliteDb } from '../db/index.ts';
import { loadAccounts, loadItems } from '../db/rows.ts';
import { addDays, diffDays } from '../domain/dates.ts';
import { friendlyAccountName } from '../domain/institutions.ts';
import { deriveConnectionState, HttpError } from './common.ts';

export function listVisibleAccounts(db: SqliteDb): AccountDto[] {
  return loadAccounts(db, true).map((acc) => ({
    accountId: acc.accountId,
    itemId: acc.itemId,
    kind: acc.kind,
    subtype: acc.subtype,
    name: acc.name,
    displayName: friendlyAccountName(acc),
    number: acc.number,
    institution: acc.institution,
    currency: acc.currency,
    balanceCents: acc.balanceCents,
    creditLimitCents: acc.creditLimitCents,
    availableLimitCents: acc.availableLimitCents,
    brand: acc.brand,
    level: acc.level,
    lastSyncAt: acc.lastSyncAt,
  }));
}

export function getSyncLog(db: SqliteDb, limit = 20): SyncLogResponse {
  const safe = Math.max(1, Math.min(100, Math.round(limit)));
  const rows = db.prepare('SELECT * FROM sync_log ORDER BY id DESC LIMIT ?').all(safe) as Array<
    Record<string, any>
  >;
  const runs: SyncRunDto[] = rows.map((r) => ({
    id: r.id,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
    trigger: r.trigger,
    status: r.status,
    summary: r.summary_json ? JSON.parse(r.summary_json) : null,
    warnings: r.warnings_json ? JSON.parse(r.warnings_json) : [],
    error: r.error ?? null,
  }));
  return { runs };
}

export function getConnections(
  db: SqliteDb,
  dataSource: DataSourceKind,
  today: string,
  staleDays = 3,
): ConnectionsResponse {
  const items = loadItems(db);
  const accounts = loadAccounts(db, false);
  const cutoff = addDays(today, -365);
  const stats = db
    .prepare(
      `SELECT account_id, COUNT(*) AS total, SUM(CASE WHEN date >= ? THEN 1 ELSE 0 END) AS recent
       FROM transactions WHERE is_removed = 0 GROUP BY account_id`,
    )
    .all(cutoff) as Array<{ account_id: string; total: number; recent: number }>;
  const statMap = new Map(stats.map((s) => [s.account_id, s]));

  const itemDtos: ConnectionItemDto[] = items.map((item) => {
    const itemAccs: ConnectionAccountDto[] = accounts
      .filter((a) => a.itemId === item.itemId)
      .map((a) => {
        const st = statMap.get(a.accountId);
        const effHidden = a.hiddenOverride !== null ? a.hiddenOverride : a.autoHidden;
        return {
          accountId: a.accountId,
          itemId: a.itemId,
          kind: a.kind,
          subtype: a.subtype,
          name: a.name,
          displayName: friendlyAccountName(a),
          number: a.number,
          institution: a.institution,
          currency: a.currency,
          balanceCents: a.balanceCents,
          creditLimitCents: a.creditLimitCents,
          availableLimitCents: a.availableLimitCents,
          brand: a.brand,
          level: a.level,
          lastSyncAt: a.lastSyncAt,
          autoHidden: a.autoHidden,
          hiddenOverride: a.hiddenOverride,
          effectiveHidden: effHidden,
          recentTxCount: st?.recent ?? 0,
          totalTxCount: st?.total ?? 0,
        };
      });
    const daysUntilExpiry = item.consentExpiresAt
      ? diffDays(today, item.consentExpiresAt.slice(0, 10))
      : null;
    return {
      itemId: item.itemId,
      institution: item.institution,
      connectorName: item.connectorName,
      status: item.status,
      state: deriveConnectionState(item, today, staleDays),
      sourceUpdatedAt: item.sourceUpdatedAt,
      consentExpiresAt: item.consentExpiresAt,
      daysUntilExpiry,
      lastSyncAt: item.lastSyncAt,
      alert: item.alert,
      accounts: itemAccs,
    };
  });

  const lastSync = getSyncLog(db, 1).runs[0] ?? null;
  const expiries = itemDtos.map((i) => i.daysUntilExpiry).filter((d): d is number => d !== null);
  const consentDaysRemaining = expiries.length > 0 ? Math.min(...expiries) : null;

  return { dataSource, items: itemDtos, lastSync, consentDaysRemaining };
}

export function setAccountVisibility(
  db: SqliteDb,
  accountId: string,
  hidden: boolean | null,
  today: string,
): ConnectionAccountDto {
  const acc = loadAccounts(db, false).find((a) => a.accountId === accountId);
  if (!acc) throw new HttpError(404, 'NOT_FOUND', 'Conta não encontrada.');
  const val = hidden === null ? null : hidden ? 1 : 0;
  db.prepare('UPDATE accounts SET hidden_override = ? WHERE account_id = ?').run(val, accountId);
  const updated = getConnections(db, 'mock', today)
    .items.flatMap((i) => i.accounts)
    .find((a) => a.accountId === accountId)!;
  return updated;
}
