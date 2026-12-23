import { describe, expect, it } from 'vitest';
import { loadInsightThresholds } from '../src/config.ts';
import { openDatabase } from '../src/db/index.ts';
import { MockDataSource } from '../src/sources/mock.ts';
import type { DataSource, ItemBundle } from '../src/sources/types.ts';
import { runSync, storeTransactions } from '../src/sync/sync.ts';

describe('sync engine safeguards', () => {
  it('migrates manual_overrides when PENDING becomes POSTED with changed description', () => {
    const db = openDatabase(':memory:');
    db.prepare("INSERT INTO items (item_id, institution) VALUES ('i1', 'Nubank')").run();
    db.prepare(
      "INSERT INTO accounts (account_id, item_id, kind, name, institution) VALUES ('a1', 'i1', 'BANK', 'Conta', 'Nubank')",
    ).run();

    storeTransactions(
      db,
      'a1',
      [
        {
          id: 'pluggy-1',
          accountId: 'a1',
          date: '2026-11-10',
          description: 'PEND*Restaurante',
          amount: -89.9,
          type: 'DEBIT',
          status: 'PENDING',
        },
      ],
      '2026-10-01',
      '2026-11-10T10:00:00Z',
      true,
    );
    const oldRow = db.prepare('SELECT local_key FROM transactions').get() as { local_key: string };
    db.prepare(
      "INSERT INTO manual_overrides (local_key, category_id, updated_at, note) VALUES (?, '11010000', '2026-11-10T11:00:00Z', 'Almoço equipe')",
    ).run(oldRow.local_key);

    storeTransactions(
      db,
      'a1',
      [
        {
          id: 'pluggy-1',
          accountId: 'a1',
          date: '2026-11-11',
          description: 'Restaurante Villa Nova',
          amount: -89.9,
          type: 'DEBIT',
          status: 'POSTED',
        },
      ],
      '2026-10-01',
      '2026-11-11T10:00:00Z',
      false,
    );

    const newRow = db.prepare('SELECT local_key FROM transactions WHERE is_removed = 0').get() as {
      local_key: string;
    };
    expect(newRow.local_key).not.toBe(oldRow.local_key);
    const ov = db
      .prepare('SELECT category_id, note FROM manual_overrides WHERE local_key = ?')
      .get(newRow.local_key) as {
      category_id: string;
      note: string;
    };
    expect(ov.category_id).toBe('11010000');
    expect(ov.note).toBe('Almoço equipe');
    db.close();
  });

  it('preserves local data and flags auth_expired when source returns empty read', async () => {
    const db = openDatabase(':memory:');
    const mock = new MockDataSource('2026-11-18');
    const thresholds = loadInsightThresholds();
    await runSync(db, mock, { today: '2026-11-18', thresholds, skipMarket: true });

    const beforeCount = (
      db.prepare('SELECT COUNT(*) AS cnt FROM transactions WHERE is_removed = 0').get() as { cnt: number }
    ).cnt;
    expect(beforeCount).toBeGreaterThan(50);

    const emptyExpired: DataSource = {
      kind: 'pluggy',
      listItemIds: () => ['mock-aurora'],
      async fetchItemBundle(itemId): Promise<ItemBundle> {
        return {
          item: { id: itemId, connector: { name: 'MeuPluggy' }, consentExpiresAt: '2026-11-01' },
          accounts: [],
          bills: [],
          transactionsByAccount: new Map(),
          investments: [],
          investmentTxsById: new Map(),
        };
      },
    };

    await runSync(db, emptyExpired, { today: '2026-11-18', thresholds, skipMarket: true });
    const afterCount = (
      db.prepare('SELECT COUNT(*) AS cnt FROM transactions WHERE is_removed = 0').get() as { cnt: number }
    ).cnt;
    expect(afterCount).toBe(beforeCount);
    const item = db.prepare("SELECT alert_kind FROM items WHERE item_id = 'mock-aurora'").get() as {
      alert_kind: string;
    };
    expect(item.alert_kind).toBe('auth_expired');
    db.close();
  });
});
