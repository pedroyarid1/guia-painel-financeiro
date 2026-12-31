import type { Firestore } from 'firebase-admin/firestore';
import type { DataSourceKind } from '../../../shared/types.ts';
import type { SqliteDb } from '../db/index.ts';
import { getFirebaseAdmin } from './firebase-admin.ts';

export type PersistScope = 'overrides' | 'rules' | 'manual' | 'payments' | 'insights' | 'accounts' | 'sync';

export interface StoredPluggyConnection {
  ownerId: string;
  dataSource: DataSourceKind;
  clientId: string;
  clientSecret: string;
  itemIds: string[];
  authorizedAt: string | null;
  paymentsSandbox: boolean;
  updatedAt: string;
}

interface OwnedRecordDoc {
  ownerId: string;
  key: string;
  data: Record<string, unknown>;
  updatedAt: string;
}

const COLLECTIONS = {
  items: 'financial_items',
  accounts: 'financial_accounts',
  bills: 'financial_bills',
  transactions: 'financial_transactions',
  investments: 'financial_investments',
  manualInvestments: 'manual_investments',
  overrides: 'transaction_overrides',
  rules: 'category_rules',
  recipients: 'payment_recipients',
  payments: 'payment_intents',
  insights: 'financial_insights',
  syncLogs: 'sync_logs',
  snapshots: 'financial_snapshots',
} as const;

const BATCH_LIMIT = 400;

function docIdFor(uid: string, key: string): string {
  const safe = key.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 140);
  return `${uid}__${safe}`;
}

function getDb(): Firestore {
  return getFirebaseAdmin().db;
}

async function replaceOwnedCollection(
  db: Firestore,
  collectionName: string,
  uid: string,
  entries: Array<{ key: string; data: Record<string, unknown> }>,
): Promise<void> {
  const col = db.collection(collectionName);
  const existingSnap = await col.where('ownerId', '==', uid).get();
  const nextIds = new Set(entries.map((e) => docIdFor(uid, e.key)));
  const now = new Date().toISOString();

  const ops: Array<(batch: FirebaseFirestore.WriteBatch) => void> = [];
  for (const doc of existingSnap.docs) {
    if (!nextIds.has(doc.id)) {
      ops.push((b) => b.delete(doc.ref));
    }
  }
  for (const e of entries) {
    const id = docIdFor(uid, e.key);
    const payload: OwnedRecordDoc = {
      ownerId: uid,
      key: e.key,
      data: e.data,
      updatedAt: now,
    };
    ops.push((b) => b.set(col.doc(id), payload));
  }

  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const batch = db.batch();
    for (const op of ops.slice(i, i + BATCH_LIMIT)) op(batch);
    await batch.commit();
  }
}

async function loadOwnedCollection(
  firestore: Firestore,
  collectionName: string,
  uid: string,
): Promise<OwnedRecordDoc[]> {
  const snap = await firestore.collection(collectionName).where('ownerId', '==', uid).get();
  return snap.docs.map((d) => d.data() as OwnedRecordDoc);
}

export async function loadPluggyConnection(uid: string): Promise<StoredPluggyConnection | null> {
  const snap = await getDb().collection('pluggy_connections').doc(uid).get();
  if (!snap.exists) return null;
  const data = snap.data() as Partial<StoredPluggyConnection>;
  if (!data.clientId || !data.clientSecret || !Array.isArray(data.itemIds)) return null;
  return {
    ownerId: uid,
    dataSource: data.dataSource === 'pluggy' ? 'pluggy' : 'mock',
    clientId: data.clientId,
    clientSecret: data.clientSecret,
    itemIds: data.itemIds,
    authorizedAt: data.authorizedAt ?? null,
    paymentsSandbox: Boolean(data.paymentsSandbox),
    updatedAt: data.updatedAt ?? new Date().toISOString(),
  };
}

export async function savePluggyConnection(
  uid: string,
  input: Omit<StoredPluggyConnection, 'ownerId' | 'updatedAt'>,
): Promise<StoredPluggyConnection> {
  const record: StoredPluggyConnection = {
    ownerId: uid,
    dataSource: input.dataSource,
    clientId: input.clientId,
    clientSecret: input.clientSecret,
    itemIds: input.itemIds,
    authorizedAt: input.authorizedAt,
    paymentsSandbox: input.paymentsSandbox,
    updatedAt: new Date().toISOString(),
  };
  await getDb().collection('pluggy_connections').doc(uid).set(record);
  return record;
}

export async function deletePluggyConnection(uid: string): Promise<void> {
  await getDb().collection('pluggy_connections').doc(uid).delete();
}

export async function clearUserFinancialData(uid: string): Promise<void> {
  const firestore = getDb();
  await Promise.all(
    Object.values(COLLECTIONS).map((colName) => replaceOwnedCollection(firestore, colName, uid, [])),
  );
}

function stripRaw(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === 'raw_json' || k === 'status_detail_json') continue;
    out[k] = v ?? null;
  }
  return out;
}

function insertRows(db: SqliteDb, table: string, rows: Array<Record<string, unknown>>): void {
  if (rows.length === 0) return;
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const placeholders = cols.map(() => '?').join(', ');
  const stmt = db.prepare(`INSERT OR REPLACE INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`);
  for (const r of rows) {
    stmt.run(...cols.map((c) => (r[c] === undefined ? null : r[c])));
  }
}

export async function hydrateSqliteFromFirestore(uid: string, db: SqliteDb): Promise<{ hasData: boolean }> {
  const firestore = getDb();
  const [
    items,
    accounts,
    bills,
    transactions,
    investments,
    manualInvestments,
    overrides,
    rules,
    recipients,
    payments,
    insights,
    syncLogs,
    snapshots,
  ] = await Promise.all([
    loadOwnedCollection(firestore, COLLECTIONS.items, uid),
    loadOwnedCollection(firestore, COLLECTIONS.accounts, uid),
    loadOwnedCollection(firestore, COLLECTIONS.bills, uid),
    loadOwnedCollection(firestore, COLLECTIONS.transactions, uid),
    loadOwnedCollection(firestore, COLLECTIONS.investments, uid),
    loadOwnedCollection(firestore, COLLECTIONS.manualInvestments, uid),
    loadOwnedCollection(firestore, COLLECTIONS.overrides, uid),
    loadOwnedCollection(firestore, COLLECTIONS.rules, uid),
    loadOwnedCollection(firestore, COLLECTIONS.recipients, uid),
    loadOwnedCollection(firestore, COLLECTIONS.payments, uid),
    loadOwnedCollection(firestore, COLLECTIONS.insights, uid),
    loadOwnedCollection(firestore, COLLECTIONS.syncLogs, uid),
    loadOwnedCollection(firestore, COLLECTIONS.snapshots, uid),
  ]);

  const hasData =
    items.length > 0 ||
    accounts.length > 0 ||
    transactions.length > 0 ||
    manualInvestments.length > 0 ||
    payments.length > 0;
  if (!hasData) return { hasData: false };

  db.transaction(() => {
    insertRows(
      db,
      'items',
      items.map((d) => d.data),
    );
    insertRows(
      db,
      'accounts',
      accounts.map((d) => d.data),
    );
    insertRows(
      db,
      'bills',
      bills.map((d) => d.data),
    );
    insertRows(
      db,
      'transactions',
      transactions.map((d) => d.data),
    );
    insertRows(
      db,
      'investments',
      investments.map((d) => d.data),
    );

    // Manual investments + embedded flows
    for (const d of manualInvestments) {
      const { flows, ...row } = d.data as Record<string, unknown> & {
        flows?: Array<Record<string, unknown>>;
      };
      insertRows(db, 'manual_investments', [row]);
      if (Array.isArray(flows) && flows.length > 0) {
        insertRows(db, 'manual_investment_flows', flows);
      }
    }

    insertRows(
      db,
      'category_rules',
      rules.map((d) => d.data),
    );
    insertRows(
      db,
      'manual_overrides',
      overrides.map((d) => d.data),
    );
    insertRows(
      db,
      'payment_recipients',
      recipients.map((d) => d.data),
    );

    // Payment intents + embedded events
    for (const d of payments) {
      const { events, ...row } = d.data as Record<string, unknown> & {
        events?: Array<Record<string, unknown>>;
      };
      insertRows(db, 'payment_intents', [row]);
      if (Array.isArray(events) && events.length > 0) {
        insertRows(db, 'payment_events', events);
      }
    }

    insertRows(
      db,
      'insights',
      insights.map((d) => d.data),
    );

    for (const d of syncLogs) {
      if (d.key === 'settings') {
        const kv = d.data as Record<string, string>;
        const stmt = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
        for (const [k, v] of Object.entries(kv)) {
          if (typeof v === 'string') stmt.run(k, v);
        }
      } else {
        insertRows(db, 'sync_log', [d.data]);
      }
    }

    for (const d of snapshots) {
      const rec = d.data as { kind?: string; row?: Record<string, unknown> };
      if (!rec.row) continue;
      if (rec.kind === 'acc_snap') insertRows(db, 'account_snapshots', [rec.row]);
      else if (rec.kind === 'inv_snap') insertRows(db, 'investment_snapshots', [rec.row]);
      else if (rec.kind === 'inv_tx') insertRows(db, 'investment_transactions', [rec.row]);
    }
  })();

  return { hasData: true };
}

export async function persistScopesToFirestore(
  uid: string,
  db: SqliteDb,
  scopes: Set<PersistScope>,
): Promise<void> {
  if (scopes.size === 0) return;
  const firestore = getDb();
  const tasks: Array<Promise<void>> = [];

  if (scopes.has('sync')) {
    const items = db.prepare('SELECT * FROM items').all() as Array<Record<string, unknown>>;
    const accounts = db.prepare('SELECT * FROM accounts').all() as Array<Record<string, unknown>>;
    const bills = db.prepare('SELECT * FROM bills').all() as Array<Record<string, unknown>>;
    const txs = db.prepare('SELECT * FROM transactions').all() as Array<Record<string, unknown>>;
    const invs = db.prepare('SELECT * FROM investments').all() as Array<Record<string, unknown>>;
    const logs = db.prepare('SELECT * FROM sync_log ORDER BY id DESC LIMIT 30').all() as Array<
      Record<string, unknown>
    >;
    const settingsRows = db.prepare('SELECT key, value FROM settings').all() as Array<{
      key: string;
      value: string;
    }>;
    const settingsObj: Record<string, string> = {};
    for (const s of settingsRows) settingsObj[s.key] = s.value;

    const accSnaps = db
      .prepare('SELECT * FROM account_snapshots ORDER BY date DESC LIMIT 400')
      .all() as Array<Record<string, unknown>>;
    const invSnaps = db
      .prepare('SELECT * FROM investment_snapshots ORDER BY date DESC LIMIT 400')
      .all() as Array<Record<string, unknown>>;
    const invTxs = db
      .prepare('SELECT * FROM investment_transactions ORDER BY date DESC LIMIT 500')
      .all() as Array<Record<string, unknown>>;

    const snapEntries: Array<{ key: string; data: Record<string, unknown> }> = [
      ...accSnaps.map((row) => ({
        key: `acc__${String(row.account_id)}__${String(row.date)}`,
        data: { kind: 'acc_snap', row: stripRaw(row) },
      })),
      ...invSnaps.map((row) => ({
        key: `inv__${String(row.investment_id)}__${String(row.date)}`,
        data: { kind: 'inv_snap', row: stripRaw(row) },
      })),
      ...invTxs.map((row) => ({
        key: `invtx__${String(row.id)}`,
        data: { kind: 'inv_tx', row: stripRaw(row) },
      })),
    ];

    tasks.push(
      replaceOwnedCollection(
        firestore,
        COLLECTIONS.items,
        uid,
        items.map((r) => ({ key: String(r.item_id), data: stripRaw(r) })),
      ),
      replaceOwnedCollection(
        firestore,
        COLLECTIONS.accounts,
        uid,
        accounts.map((r) => ({ key: String(r.account_id), data: stripRaw(r) })),
      ),
      replaceOwnedCollection(
        firestore,
        COLLECTIONS.bills,
        uid,
        bills.map((r) => ({ key: String(r.bill_id), data: stripRaw(r) })),
      ),
      replaceOwnedCollection(
        firestore,
        COLLECTIONS.transactions,
        uid,
        txs.map((r) => ({ key: String(r.local_key), data: stripRaw(r) })),
      ),
      replaceOwnedCollection(
        firestore,
        COLLECTIONS.investments,
        uid,
        invs.map((r) => ({ key: String(r.investment_id), data: stripRaw(r) })),
      ),
      replaceOwnedCollection(firestore, COLLECTIONS.syncLogs, uid, [
        { key: 'settings', data: settingsObj },
        ...logs.map((r) => ({ key: String(r.id), data: r })),
      ]),
      replaceOwnedCollection(firestore, COLLECTIONS.snapshots, uid, snapEntries),
    );
  } else {
    if (scopes.has('accounts')) {
      const accounts = db.prepare('SELECT * FROM accounts').all() as Array<Record<string, unknown>>;
      tasks.push(
        replaceOwnedCollection(
          firestore,
          COLLECTIONS.accounts,
          uid,
          accounts.map((r) => ({ key: String(r.account_id), data: stripRaw(r) })),
        ),
      );
    }
    if (scopes.has('overrides')) {
      const overrides = db.prepare('SELECT * FROM manual_overrides').all() as Array<Record<string, unknown>>;
      const txs = db.prepare('SELECT * FROM transactions').all() as Array<Record<string, unknown>>;
      tasks.push(
        replaceOwnedCollection(
          firestore,
          COLLECTIONS.overrides,
          uid,
          overrides.map((r) => ({ key: String(r.local_key), data: r })),
        ),
        replaceOwnedCollection(
          firestore,
          COLLECTIONS.transactions,
          uid,
          txs.map((r) => ({ key: String(r.local_key), data: stripRaw(r) })),
        ),
      );
    }
  }

  if (scopes.has('rules')) {
    const rules = db.prepare('SELECT * FROM category_rules').all() as Array<Record<string, unknown>>;
    tasks.push(
      replaceOwnedCollection(
        firestore,
        COLLECTIONS.rules,
        uid,
        rules.map((r) => ({ key: String(r.id), data: r })),
      ),
    );
  }

  if (scopes.has('manual')) {
    const manuals = db.prepare('SELECT * FROM manual_investments').all() as Array<Record<string, unknown>>;
    const flows = db.prepare('SELECT * FROM manual_investment_flows').all() as Array<Record<string, unknown>>;
    const byManual = new Map<number, Array<Record<string, unknown>>>();
    for (const f of flows) {
      const mid = Number(f.manual_id);
      const list = byManual.get(mid) ?? [];
      list.push(f);
      byManual.set(mid, list);
    }
    tasks.push(
      replaceOwnedCollection(
        firestore,
        COLLECTIONS.manualInvestments,
        uid,
        manuals.map((r) => ({
          key: String(r.id),
          data: { ...r, flows: byManual.get(Number(r.id)) ?? [] },
        })),
      ),
    );
  }

  if (scopes.has('payments')) {
    const recs = db.prepare('SELECT * FROM payment_recipients').all() as Array<Record<string, unknown>>;
    const intents = db.prepare('SELECT * FROM payment_intents').all() as Array<Record<string, unknown>>;
    const events = db.prepare('SELECT * FROM payment_events ORDER BY id').all() as Array<
      Record<string, unknown>
    >;
    const byPay = new Map<string, Array<Record<string, unknown>>>();
    for (const ev of events) {
      const pid = String(ev.payment_id);
      const list = byPay.get(pid) ?? [];
      list.push(ev);
      byPay.set(pid, list);
    }
    tasks.push(
      replaceOwnedCollection(
        firestore,
        COLLECTIONS.recipients,
        uid,
        recs.map((r) => ({ key: String(r.id), data: r })),
      ),
      replaceOwnedCollection(
        firestore,
        COLLECTIONS.payments,
        uid,
        intents.map((r) => ({
          key: String(r.id),
          data: { ...r, events: byPay.get(String(r.id)) ?? [] },
        })),
      ),
    );
  }

  if (scopes.has('insights') || scopes.has('sync')) {
    const insights = db.prepare('SELECT * FROM insights').all() as Array<Record<string, unknown>>;
    tasks.push(
      replaceOwnedCollection(
        firestore,
        COLLECTIONS.insights,
        uid,
        insights.map((r) => ({ key: String(r.id), data: r })),
      ),
    );
    if (!scopes.has('sync')) {
      const logs = db.prepare('SELECT * FROM sync_log ORDER BY id DESC LIMIT 30').all() as Array<
        Record<string, unknown>
      >;
      const settingsRows = db.prepare('SELECT key, value FROM settings').all() as Array<{
        key: string;
        value: string;
      }>;
      const settingsObj: Record<string, string> = {};
      for (const s of settingsRows) settingsObj[s.key] = s.value;
      tasks.push(
        replaceOwnedCollection(firestore, COLLECTIONS.syncLogs, uid, [
          { key: 'settings', data: settingsObj },
          ...logs.map((r) => ({ key: String(r.id), data: r })),
        ]),
      );
    }
  }

  await Promise.all(tasks);
}
