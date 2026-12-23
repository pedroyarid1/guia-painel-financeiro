import type { AccountRecord } from './types.ts';

export interface AccountActivity {
  accountId: string;
  recentTxCount: number;
  totalTxCount: number;
  nonZeroBills: number;
}

/**
 * Returns IDs of ghost/unused or zero-activity twin accounts that should be auto-hidden
 * without ever deleting records from SQLite.
 */
export function autoHiddenAccounts(
  accounts: AccountRecord[],
  activityById: Map<string, AccountActivity>,
): Set<string> {
  const hidden = new Set<string>();
  const activeWithActivity = new Set<string>();

  for (const acc of accounts) {
    if (acc.isRemoved) continue;
    const act = activityById.get(acc.accountId) ?? {
      accountId: acc.accountId,
      recentTxCount: 0,
      totalTxCount: 0,
      nonZeroBills: 0,
    };
    if (acc.balanceCents !== 0 || act.recentTxCount > 0 || act.nonZeroBills > 0) {
      activeWithActivity.add(acc.accountId);
    } else {
      hidden.add(acc.accountId);
    }
  }

  // Twin accounts with same itemId + non-empty account number: hide empty twin if another twin has activity
  const byNumber = new Map<string, AccountRecord[]>();
  for (const acc of accounts) {
    if (acc.isRemoved || !acc.number || !acc.number.trim()) continue;
    const key = `${acc.itemId}|${acc.kind}|${acc.number.trim()}`;
    const list = byNumber.get(key);
    if (list) list.push(acc);
    else byNumber.set(key, [acc]);
  }

  for (const group of byNumber.values()) {
    if (group.length < 2) continue;
    const hasBusySibling = group.some((a) => {
      const act = activityById.get(a.accountId);
      return (act?.totalTxCount ?? 0) > 0 || (act?.nonZeroBills ?? 0) > 0;
    });
    if (!hasBusySibling) continue;
    for (const acc of group) {
      const act = activityById.get(acc.accountId);
      if ((act?.totalTxCount ?? 0) === 0 && (act?.nonZeroBills ?? 0) === 0) {
        hidden.add(acc.accountId);
      }
    }
  }

  return hidden;
}
