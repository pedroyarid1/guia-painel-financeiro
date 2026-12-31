import type {
  AccountKind,
  AssetClass,
  CategoryKind,
  CategorySource,
  CurrencyCode,
  FlowKind,
  MovementReason,
} from '../../../shared/types.ts';
import type {
  AccountRecord,
  AccountSnapshotRecord,
  BenchmarkPoint,
  BillRecord,
  CategoryRecord,
  InvestmentRecord,
  InvestmentSnapshotRecord,
  InvestmentTxRecord,
  ItemRecord,
  OverrideRecord,
  RuleRecord,
  TxRecord,
} from '../domain/types.ts';
import type { SqliteDb } from './index.ts';

export const VISIBLE_ACCOUNT_SQL = 'is_removed = 0 AND COALESCE(hidden_override, auto_hidden) = 0';
export const ACTIVE_INVESTMENT_SQL = "is_removed = 0 AND COALESCE(status, '') != 'TOTAL_WITHDRAWAL'";
export const COUNTED_SNAPSHOT_SQL = `EXISTS (SELECT 1 FROM accounts a WHERE a.account_id = account_snapshots.account_id AND a.${VISIBLE_ACCOUNT_SQL})`;

export function loadItems(db: SqliteDb): ItemRecord[] {
  const rows = db.prepare('SELECT * FROM items ORDER BY institution').all() as Array<Record<string, any>>;
  return rows.map((r) => ({
    itemId: r.item_id,
    institution: r.institution,
    connectorName: r.connector_name,
    status: r.status,
    executionStatus: r.execution_status,
    sourceUpdatedAt: r.source_updated_at,
    consentExpiresAt: r.consent_expires_at,
    lastSyncAt: r.last_sync_at,
    alert: r.alert,
    alertKind: r.alert_kind ?? null,
  }));
}

export function loadAccounts(db: SqliteDb, onlyVisible = false): AccountRecord[] {
  const sql = onlyVisible
    ? `SELECT * FROM accounts WHERE ${VISIBLE_ACCOUNT_SQL} ORDER BY kind, institution, name`
    : 'SELECT * FROM accounts WHERE is_removed = 0 ORDER BY kind, institution, name';
  const rows = db.prepare(sql).all() as Array<Record<string, any>>;
  return rows.map((r) => ({
    accountId: r.account_id,
    itemId: r.item_id,
    kind: r.kind as AccountKind,
    subtype: r.subtype,
    name: r.name,
    marketingName: r.marketing_name,
    number: r.number,
    institution: r.institution,
    owner: r.owner,
    taxNumber: r.tax_number,
    currency: (r.currency || 'BRL') as CurrencyCode,
    balanceCents: r.balance_cents,
    creditLimitCents: r.credit_limit_cents,
    availableLimitCents: r.available_limit_cents,
    closeDate: r.close_date,
    dueDate: r.due_date,
    brand: r.brand,
    level: r.level,
    lastTxSyncAt: r.last_tx_sync_at,
    lastSyncAt: r.last_sync_at,
    isRemoved: Boolean(r.is_removed),
    autoHidden: Boolean(r.auto_hidden),
    hiddenOverride:
      r.hidden_override === null || r.hidden_override === undefined ? null : Boolean(r.hidden_override),
  }));
}

export function loadBills(db: SqliteDb): BillRecord[] {
  const rows = db.prepare('SELECT * FROM bills ORDER BY due_date').all() as Array<Record<string, any>>;
  return rows.map((r) => ({
    billId: r.bill_id,
    accountId: r.account_id,
    dueDate: r.due_date,
    closingDate: r.closing_date,
    totalCents: r.total_cents,
    minimumCents: r.minimum_cents,
    financeChargesCents: r.finance_charges_cents,
  }));
}

export function loadTransactions(db: SqliteDb, includeRemoved = false): TxRecord[] {
  const sql = includeRemoved
    ? 'SELECT * FROM transactions'
    : 'SELECT * FROM transactions WHERE is_removed = 0';
  const rows = db.prepare(sql).all() as Array<Record<string, any>>;
  return rows.map((r) => ({
    localKey: r.local_key,
    pluggyId: r.pluggy_id,
    providerId: r.provider_id,
    accountId: r.account_id,
    date: r.date,
    description: r.description,
    descriptionRaw: r.description_raw,
    amountOriginalCents: r.amount_original_cents,
    currency: (r.currency || 'BRL') as CurrencyCode,
    type: r.type,
    status: r.status,
    spendCents: r.spend_cents,
    operationType: r.operation_type,
    pluggyCategoryId: r.pluggy_category_id,
    pluggyCategory: r.pluggy_category,
    billId: r.bill_id,
    billForecastMonth: r.bill_forecast_month,
    installmentNumber: r.installment_number,
    totalInstallments: r.total_installments,
    purchaseDate: r.purchase_date,
    mcc: r.mcc,
    counterpartName: r.counterpart_name,
    counterpartDoc: r.counterpart_doc,
    statementMonth: r.statement_month,
    categoryId: r.category_id,
    categorySource: r.category_source as CategorySource,
    isMovement: Boolean(r.is_movement),
    movementReason: (r.movement_reason || null) as MovementReason | null,
    isDuplicate: Boolean(r.is_duplicate),
    duplicateOf: r.duplicate_of,
    isRemoved: Boolean(r.is_removed),
    removedAt: r.removed_at,
    inTotals: Boolean(r.in_totals),
    flow: r.flow as FlowKind,
    refundOf: r.refund_of,
    isNew: Boolean(r.is_new),
    reviewFlag: r.review_flag ?? null,
    searchText: r.search_text ?? null,
    firstSeenAt: r.first_seen_at,
    lastSeenAt: r.last_seen_at,
  }));
}

export function loadCategories(db: SqliteDb): CategoryRecord[] {
  const rows = db.prepare('SELECT * FROM categories ORDER BY sort').all() as Array<Record<string, any>>;
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    parentId: r.parent_id,
    color: r.color,
    sort: r.sort,
    isMovement: Boolean(r.is_movement),
    icon: r.icon ?? null,
    kind: (r.kind || (r.is_movement ? 'movement' : 'expense')) as CategoryKind,
  }));
}

export function knownCategoryIds(db: SqliteDb): Set<string> {
  const rows = db.prepare('SELECT id FROM categories').all() as Array<{ id: string }>;
  return new Set(rows.map((r) => r.id));
}

export function loadRules(db: SqliteDb): RuleRecord[] {
  const rows = db.prepare('SELECT * FROM category_rules ORDER BY id').all() as Array<Record<string, any>>;
  return rows.map((r) => ({
    id: r.id,
    pattern: r.pattern,
    matchType: r.match_type,
    categoryId: r.category_id,
    createdAt: r.created_at,
  }));
}

export function loadOverrides(db: SqliteDb): Map<string, OverrideRecord> {
  const rows = db.prepare('SELECT * FROM manual_overrides').all() as Array<Record<string, any>>;
  const map = new Map<string, OverrideRecord>();
  for (const r of rows) {
    map.set(r.local_key, {
      localKey: r.local_key,
      categoryId: r.category_id ?? null,
      isMovement: r.is_movement === null || r.is_movement === undefined ? null : Boolean(r.is_movement),
      reviewedAt: r.reviewed_at ?? null,
      prevIsNew: r.prev_is_new ?? null,
      note: r.note ?? null,
      statementMonth: r.statement_month ?? null,
      updatedAt: r.updated_at,
    });
  }
  return map;
}

export function loadInvestments(db: SqliteDb, onlyActive = true): InvestmentRecord[] {
  const sql = onlyActive
    ? `SELECT * FROM investments WHERE ${ACTIVE_INVESTMENT_SQL} ORDER BY balance_cents DESC`
    : 'SELECT * FROM investments WHERE is_removed = 0 ORDER BY balance_cents DESC';
  const rows = db.prepare(sql).all() as Array<Record<string, any>>;
  return rows.map((r) => ({
    investmentId: r.investment_id,
    itemId: r.item_id,
    name: r.name,
    type: r.type,
    subtype: r.subtype,
    assetClass: r.asset_class as AssetClass,
    code: r.code,
    isin: r.isin,
    issuer: r.issuer,
    institution: r.institution,
    balanceCents: r.balance_cents,
    amountCents: r.amount_cents,
    amountOriginalCents: r.amount_original_cents,
    quantity: r.quantity,
    unitValue: r.unit_value,
    rate: r.rate,
    rateType: r.rate_type,
    fixedAnnualRate: r.fixed_annual_rate,
    dueDate: r.due_date,
    issueDate: r.issue_date,
    purchaseDate: r.purchase_date,
    taxExempt: Boolean(r.tax_exempt),
    status: r.status,
    referenceDate: r.reference_date,
    isRemoved: Boolean(r.is_removed),
    lastSyncAt: r.last_sync_at,
  }));
}

export function loadInvestmentTxs(db: SqliteDb, investmentId?: string): InvestmentTxRecord[] {
  const rows = (
    investmentId
      ? db
          .prepare('SELECT * FROM investment_transactions WHERE investment_id = ? ORDER BY date DESC')
          .all(investmentId)
      : db.prepare('SELECT * FROM investment_transactions ORDER BY date').all()
  ) as Array<Record<string, any>>;
  return rows.map((r) => ({
    id: r.id,
    investmentId: r.investment_id,
    date: r.date,
    type: r.type,
    movementType: r.movement_type,
    quantity: r.quantity,
    unitValue: r.unit_value,
    amountCents: r.amount_cents,
    netAmountCents: r.net_amount_cents,
    description: r.description,
  }));
}

export function loadAccountSnapshots(db: SqliteDb, fromDate?: string): AccountSnapshotRecord[] {
  const rows = (
    fromDate
      ? db
          .prepare(
            `SELECT * FROM account_snapshots WHERE date >= ? AND ${COUNTED_SNAPSHOT_SQL} ORDER BY date`,
          )
          .all(fromDate)
      : db.prepare(`SELECT * FROM account_snapshots WHERE ${COUNTED_SNAPSHOT_SQL} ORDER BY date`).all()
  ) as Array<Record<string, any>>;
  return rows.map((r) => ({
    accountId: r.account_id,
    date: r.date,
    balanceCents: r.balance_cents,
    liabilityCents: r.liability_cents,
  }));
}

export function loadInvestmentSnapshots(db: SqliteDb, fromDate?: string): InvestmentSnapshotRecord[] {
  const rows = (
    fromDate
      ? db.prepare('SELECT * FROM investment_snapshots WHERE date >= ? ORDER BY date').all(fromDate)
      : db.prepare('SELECT * FROM investment_snapshots ORDER BY date').all()
  ) as Array<Record<string, any>>;
  return rows.map((r) => ({
    investmentId: r.investment_id,
    date: r.date,
    balanceCents: r.balance_cents,
    amountCents: r.amount_cents,
    quantity: r.quantity,
  }));
}

export function loadBenchmarks(db: SqliteDb, series?: string): BenchmarkPoint[] {
  const rows = (
    series
      ? db.prepare('SELECT series, date, value FROM benchmarks WHERE series = ? ORDER BY date').all(series)
      : db.prepare('SELECT series, date, value FROM benchmarks ORDER BY series, date').all()
  ) as BenchmarkPoint[];
  return rows;
}
