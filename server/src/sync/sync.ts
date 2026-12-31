import type { InsightThresholds, SyncRunDto } from '../../../shared/types.ts';
import {
  getMonthCutoffDay,
  getSetting,
  loadCustomCategoriesFile,
  type SqliteDb,
  seedCategories,
  setSetting,
} from '../db/index.ts';
import {
  loadAccountSnapshots,
  loadAccounts,
  loadBills,
  loadCategories,
  loadInvestments,
  loadTransactions,
} from '../db/rows.ts';
import { addDays, diffDays, financialMonthForDate, todayBrasilia } from '../domain/dates.ts';
import { assignLocalKeys } from '../domain/identity.ts';
import { generateInsights } from '../domain/insights.ts';
import { friendlyAccountName, inferItemInstitution } from '../domain/institutions.ts';
import { groupPositions } from '../domain/investments.ts';
import { normalizeText } from '../domain/money.ts';
import { reconcilePendingPayments } from '../services/payments.ts';
import {
  mapAccountRow,
  mapBillRow,
  mapInvestmentRow,
  mapInvestmentTxRow,
  mapTransactionInput,
} from '../sources/mapping.ts';
import type { DataSource, SourceTransactionLike } from '../sources/types.ts';
import { recomputeAutoHiddenAccounts } from './accounts.ts';
import { refreshBenchmarks } from './benchmarks.ts';
import { deriveTransactions } from './derive.ts';
import { refreshTrackedTickers } from './prices.ts';

let activeSync = false;
let activeMarketPromise: Promise<string[]> | null = null;

export function isSyncRunning(): boolean {
  return activeSync;
}

function asIsoString(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString() : null;
  return typeof value === 'string' ? value : null;
}

export function refreshMarketDataSingleFlight(
  db: SqliteDb,
  today: string,
  mode: 'mock' | 'pluggy',
  force = false,
): Promise<string[]> {
  if (activeMarketPromise) return activeMarketPromise;
  const last = getSetting(db, 'market_refreshed_at');
  if (!force && last && Date.now() - Date.parse(last) < 6 * 3_600_000) {
    return Promise.resolve([]);
  }
  activeMarketPromise = (async () => {
    try {
      const w1 = await refreshBenchmarks(db, today, mode);
      const w2 = await refreshTrackedTickers(db, today, mode);
      setSetting(db, 'market_refreshed_at', new Date().toISOString());
      return [...w1, ...w2];
    } finally {
      activeMarketPromise = null;
    }
  })();
  return activeMarketPromise;
}

export interface StoreTxResult {
  added: number;
  updated: number;
  removed: number;
  emptyRead: boolean;
}

/**
 * Stores fetched transactions for one account with:
 * - empty_read safety guard (never wipes local records if source returns [])
 * - reversible soft-removal for missing keys inside fetched window
 * - PENDING -> POSTED local_key reconciliation migrating manual_overrides and first_seen_at
 */
export function storeTransactions(
  db: SqliteDb,
  accountId: string,
  rawTxs: SourceTransactionLike[],
  fromDate: string,
  nowIso: string,
  isInitialLoad: boolean,
): StoreTxResult {
  const existingInWindow = db
    .prepare(
      'SELECT local_key, pluggy_id, date, spend_cents, status, first_seen_at, is_removed FROM transactions WHERE account_id = ? AND date >= ?',
    )
    .all(accountId, fromDate) as Array<{
    local_key: string;
    pluggy_id: string;
    date: string;
    spend_cents: number;
    status: string;
    first_seen_at: string;
    is_removed: number;
  }>;

  if (rawTxs.length === 0) {
    const hasActive = existingInWindow.some((r) => r.is_removed === 0);
    return { added: 0, updated: 0, removed: 0, emptyRead: hasActive };
  }

  const mapped = assignLocalKeys(rawTxs.map(mapTransactionInput));
  const incomingKeys = new Set(mapped.map((m) => m.localKey));
  const existingAll = new Map(
    (
      db
        .prepare('SELECT local_key, first_seen_at, is_removed FROM transactions WHERE account_id = ?')
        .all(accountId) as Array<{ local_key: string; first_seen_at: string; is_removed: number }>
    ).map((r) => [r.local_key, r]),
  );

  // Build candidates of previously PENDING active rows missing from this batch (for reconciliation)
  const missingPending = existingInWindow.filter(
    (r) => r.is_removed === 0 && !incomingKeys.has(r.local_key) && r.status === 'PENDING',
  );
  const usedPending = new Set<string>();

  const migrateOverride = db.prepare(
    'UPDATE OR IGNORE manual_overrides SET local_key = ? WHERE local_key = ?',
  );
  const deleteOldOverride = db.prepare('DELETE FROM manual_overrides WHERE local_key = ?');
  const upsertTx = db.prepare(`
    INSERT INTO transactions (
      local_key, pluggy_id, provider_id, account_id, date, description, description_raw,
      amount_original_cents, currency, type, status, spend_cents, operation_type,
      pluggy_category_id, pluggy_category, bill_id, bill_forecast_month,
      installment_number, total_installments, purchase_date, mcc,
      counterpart_name, counterpart_doc, statement_month, is_removed, removed_at,
      is_new, first_seen_at, last_seen_at, search_text, raw_json
    ) VALUES (
      @localKey, @pluggyId, @providerId, @accountId, @date, @description, @descriptionRaw,
      @amountOriginalCents, @currency, @type, @status, @spendCents, @operationType,
      @pluggyCategoryId, @pluggyCategory, @billId, @billForecastMonth,
      @installmentNumber, @totalInstallments, @purchaseDate, @mcc,
      @counterpartName, @counterpartDoc, @statementMonth, 0, NULL,
      @isNew, @firstSeenAt, @lastSeenAt, @searchText, @rawJson
    )
    ON CONFLICT(local_key) DO UPDATE SET
      pluggy_id = excluded.pluggy_id,
      provider_id = excluded.provider_id,
      date = excluded.date,
      description = excluded.description,
      description_raw = excluded.description_raw,
      amount_original_cents = excluded.amount_original_cents,
      type = excluded.type,
      status = excluded.status,
      spend_cents = excluded.spend_cents,
      operation_type = excluded.operation_type,
      pluggy_category_id = excluded.pluggy_category_id,
      pluggy_category = excluded.pluggy_category,
      bill_id = excluded.bill_id,
      bill_forecast_month = excluded.bill_forecast_month,
      installment_number = excluded.installment_number,
      total_installments = excluded.total_installments,
      purchase_date = excluded.purchase_date,
      mcc = excluded.mcc,
      counterpart_name = excluded.counterpart_name,
      counterpart_doc = excluded.counterpart_doc,
      is_removed = 0,
      removed_at = NULL,
      last_seen_at = excluded.last_seen_at,
      raw_json = excluded.raw_json
  `);
  const softRemove = db.prepare(
    'UPDATE transactions SET is_removed = 1, removed_at = ?, in_totals = 0, flow = ? WHERE local_key = ?',
  );

  let added = 0;
  let updated = 0;
  let removed = 0;

  db.transaction(() => {
    for (const m of mapped) {
      const existed = existingAll.get(m.localKey);
      let firstSeenAt = existed?.first_seen_at ?? nowIso;

      if (!existed && m.localKey.startsWith('f_')) {
        const match = missingPending.find(
          (p) =>
            !usedPending.has(p.local_key) &&
            (p.pluggy_id === m.pluggyId ||
              (p.spend_cents === m.spendCents && Math.abs(diffDays(p.date, m.date)) <= 2)),
        );
        if (match) {
          usedPending.add(match.local_key);
          firstSeenAt = match.first_seen_at;
          migrateOverride.run(m.localKey, match.local_key);
          deleteOldOverride.run(match.local_key);
        }
      }

      upsertTx.run({
        ...m,
        statementMonth: m.billForecastMonth ?? m.date.slice(0, 7),
        isNew: !existed && !isInitialLoad ? 1 : 0,
        firstSeenAt,
        lastSeenAt: nowIso,
        searchText: normalizeText(`${m.description} ${m.descriptionRaw ?? ''} ${m.counterpartName ?? ''}`),
      });
      if (existed) updated += 1;
      else added += 1;
    }

    for (const row of existingInWindow) {
      if (row.is_removed === 0 && !incomingKeys.has(row.local_key)) {
        softRemove.run(nowIso, 'excluded', row.local_key);
        removed += 1;
      }
    }
  })();

  return { added, updated, removed, emptyRead: false };
}

export function computeAndSaveInsights(db: SqliteDb, today: string, thresholds: InsightThresholds): void {
  const txs = loadTransactions(db, false);
  const cats = loadCategories(db);
  const categoriesById = new Map(cats.map((c) => [c.id, c]));
  const items = db
    .prepare('SELECT * FROM items')
    .all()
    .map((r: any) => ({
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
  const accountSnapshots = loadAccountSnapshots(db, addDays(today, -60));
  const investments = loadInvestments(db, true);
  const positions = groupPositions(investments);
  const currentMonth = financialMonthForDate(today, getMonthCutoffDay(db));
  const reviewRow = db
    .prepare(
      `
      SELECT COUNT(*) AS cnt FROM transactions t
      LEFT JOIN manual_overrides mo ON mo.local_key = t.local_key
      WHERE t.is_removed = 0 AND t.statement_month = ? AND (
        (t.category_source = 'none' AND t.flow IN ('expense','income'))
        OR (mo.reviewed_at IS NULL AND (t.review_flag IS NOT NULL OR t.is_new = 1 OR (t.category_source = 'pluggy' AND t.flow IN ('expense','income'))))
      )
    `,
    )
    .get(currentMonth) as { cnt: number };

  const manualValueItems = db
    .prepare(
      "SELECT id, name, reference_date FROM manual_investments WHERE deleted_at IS NULL AND kind = 'value'",
    )
    .all() as Array<{ id: number; name: string; reference_date: string }>;

  const creditAccounts = loadAccounts(db, true).filter((a) => a.kind === 'CREDIT');
  const bills = loadBills(db);
  const cardSummaries = creditAccounts.map((acc) => {
    const accBills = bills
      .filter((b) => b.accountId === acc.accountId)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    let mismatchCount = 0;
    const prevTotals: number[] = [];
    for (const b of accBills.slice(-6)) {
      const sum = txs
        .filter(
          (t) =>
            t.accountId === acc.accountId && t.billId === b.billId && t.flow === 'expense' && !t.isDuplicate,
        )
        .reduce((s, t) => s + t.spendCents, 0);
      prevTotals.push(sum);
      if (
        b.totalCents > 0 &&
        Math.abs(sum - b.totalCents) > 2000 &&
        Math.abs(sum - b.totalCents) / b.totalCents > 0.02
      ) {
        mismatchCount += 1;
      }
    }
    const openSum = txs
      .filter(
        (t) =>
          t.accountId === acc.accountId &&
          t.statementMonth === currentMonth &&
          t.flow === 'expense' &&
          !t.isDuplicate,
      )
      .reduce((s, t) => s + t.spendCents, 0);
    const billCheckAvailable = accBills.length < 3 || mismatchCount / Math.max(1, accBills.length) < 0.5;
    return {
      accountId: acc.accountId,
      displayName: friendlyAccountName(acc),
      currentBillCents: openSum,
      previousBillCents: prevTotals,
      billCheckAvailable,
    };
  });

  const candidates = generateInsights({
    today,
    currentMonth,
    thresholds,
    txs,
    categoriesById,
    items,
    accountSnapshots,
    investments,
    positions,
    manualValueItems: manualValueItems.map((m) => ({
      id: m.id,
      name: m.name,
      referenceDate: m.reference_date,
    })),
    cards: cardSummaries,
    reviewCount: reviewRow?.cnt ?? 0,
  });

  const nowIso = new Date().toISOString();
  const upsert = db.prepare(`
    INSERT INTO insights (id, type, severity, title, body, amount_cents, relevance, link, related_json, created_at, updated_at, active)
    VALUES (@id, @type, @severity, @title, @body, @amountCents, @relevance, @link, @relatedJson, @now, @now, 1)
    ON CONFLICT(id) DO UPDATE SET
      severity = excluded.severity,
      title = excluded.title,
      body = excluded.body,
      amount_cents = excluded.amount_cents,
      relevance = excluded.relevance,
      link = excluded.link,
      related_json = excluded.related_json,
      updated_at = excluded.updated_at,
      active = 1
  `);
  db.transaction(() => {
    db.prepare('UPDATE insights SET active = 0').run();
    for (const c of candidates) {
      upsert.run({ ...c, now: nowIso });
    }
  })();
}

export function recomputeLocal(
  db: SqliteDb,
  today: string,
  thresholds: InsightThresholds,
  dataDir?: string,
): void {
  if (dataDir) {
    const { categories } = loadCustomCategoriesFile(dataDir);
    if (categories.length > 0) seedCategories(db, categories);
  }
  deriveTransactions(db, today);
  recomputeAutoHiddenAccounts(db, today);
  computeAndSaveInsights(db, today, thresholds);
}

export async function runSync(
  db: SqliteDb,
  source: DataSource,
  options: {
    trigger?: string;
    today?: string;
    thresholds: InsightThresholds;
    authorizedAt?: string | null;
    dataDir?: string;
    skipMarket?: boolean;
  },
): Promise<SyncRunDto> {
  if (activeSync) {
    throw new Error('SYNC_RUNNING');
  }
  activeSync = true;
  const startedAt = new Date().toISOString();
  const today = options.today ?? todayBrasilia();
  const trigger = options.trigger ?? 'manual';
  const warnings: string[] = [];
  let added = 0;
  let updated = 0;
  let removed = 0;
  let accountsCount = 0;
  let investmentsCount = 0;

  const logId = Number(
    db
      .prepare('INSERT INTO sync_log (started_at, trigger, status) VALUES (?, ?, ?)')
      .run(startedAt, trigger, 'running').lastInsertRowid,
  );

  try {
    if (options.dataDir) {
      const custom = loadCustomCategoriesFile(options.dataDir);
      if (custom.warning) warnings.push(custom.warning);
      if (custom.categories.length > 0) seedCategories(db, custom.categories);
    }

    const itemIds = source.listItemIds();
    const isInitialGlobal =
      (db.prepare('SELECT COUNT(*) AS cnt FROM transactions').get() as { cnt: number }).cnt === 0;

    for (const itemId of itemIds) {
      try {
        // Compute dynamic incremental window per item (min(today-45d, last_tx_sync_at-7d), capped at 365d)
        const oldestSync = db
          .prepare(
            'SELECT MIN(last_tx_sync_at) AS minSync FROM accounts WHERE item_id = ? AND is_removed = 0',
          )
          .get(itemId) as { minSync: string | null };
        let fromDate = addDays(today, -45);
        if (isInitialGlobal || !oldestSync?.minSync) {
          fromDate = addDays(today, -540);
        } else {
          const dynamicFrom = addDays(oldestSync.minSync.slice(0, 10), -7);
          if (dynamicFrom < fromDate) fromDate = dynamicFrom;
          const cap = addDays(today, -365);
          if (fromDate < cap) fromDate = cap;
        }

        const bundle = await source.fetchItemBundle(itemId, { fromDate, today });
        const institution = inferItemInstitution(
          bundle.item.connector?.name ?? null,
          bundle.accounts.map((a) => ({ name: a.name, marketingName: a.marketingName })),
          bundle.investments.map((i) => i.issuer),
        );

        const rawConsent = asIsoString(bundle.item.consentExpiresAt);
        const consentExpiresAt =
          rawConsent ?? (options.authorizedAt ? addDays(options.authorizedAt, 365) : null);

        let alert: string | null = null;
        let alertKind: string | null = null;
        const consentExpired = consentExpiresAt ? consentExpiresAt.slice(0, 10) < today : false;

        // Guard against empty_read when authorization expires
        const prevAccCount = (
          db
            .prepare('SELECT COUNT(*) AS cnt FROM accounts WHERE item_id = ? AND is_removed = 0')
            .get(itemId) as {
            cnt: number;
          }
        ).cnt;
        const accountsEmptyRead = bundle.accounts.length === 0 && prevAccCount > 0;
        if (accountsEmptyRead) {
          alertKind = consentExpired ? 'auth_expired' : 'empty_read';
          alert = consentExpired
            ? 'Autorização expirada: leitura retornou vazia. Dados locais preservados.'
            : 'A fonte retornou lista vazia de contas. Dados locais preservados.';
          warnings.push(`${institution}: ${alert}`);
        }

        db.prepare(`
          INSERT INTO items (item_id, institution, connector_name, status, execution_status, status_detail_json, source_updated_at, consent_expires_at, last_sync_at, alert, alert_kind, raw_json)
          VALUES (@itemId, @institution, @connectorName, @status, @executionStatus, @statusDetailJson, @sourceUpdatedAt, @consentExpiresAt, @lastSyncAt, @alert, @alertKind, @rawJson)
          ON CONFLICT(item_id) DO UPDATE SET
            institution = excluded.institution,
            connector_name = excluded.connector_name,
            status = excluded.status,
            execution_status = excluded.execution_status,
            status_detail_json = excluded.status_detail_json,
            source_updated_at = excluded.source_updated_at,
            consent_expires_at = excluded.consent_expires_at,
            last_sync_at = excluded.last_sync_at,
            alert = excluded.alert,
            alert_kind = excluded.alert_kind,
            raw_json = excluded.raw_json
        `).run({
          itemId: bundle.item.id,
          institution,
          connectorName: bundle.item.connector?.name ?? null,
          status: bundle.item.status ?? null,
          executionStatus: bundle.item.executionStatus ?? null,
          statusDetailJson: bundle.item.statusDetail ? JSON.stringify(bundle.item.statusDetail) : null,
          sourceUpdatedAt: asIsoString(bundle.item.lastUpdatedAt),
          consentExpiresAt,
          lastSyncAt: startedAt,
          alert,
          alertKind,
          rawJson: JSON.stringify(bundle.item),
        });

        const upsertAccount = db.prepare(`
          INSERT INTO accounts (
            account_id, item_id, kind, subtype, name, marketing_name, number, institution,
            owner, tax_number, currency, balance_cents, credit_limit_cents, available_limit_cents,
            close_date, due_date, brand, level, last_sync_at, is_removed, raw_json
          ) VALUES (
            @accountId, @itemId, @kind, @subtype, @name, @marketingName, @number, @institution,
            @owner, @taxNumber, @currency, @balanceCents, @creditLimitCents, @availableLimitCents,
            @closeDate, @dueDate, @brand, @level, @lastSyncAt, 0, @rawJson
          )
          ON CONFLICT(account_id) DO UPDATE SET
            subtype = excluded.subtype,
            name = excluded.name,
            marketing_name = excluded.marketing_name,
            number = excluded.number,
            institution = excluded.institution,
            owner = excluded.owner,
            tax_number = excluded.tax_number,
            currency = excluded.currency,
            balance_cents = excluded.balance_cents,
            credit_limit_cents = excluded.credit_limit_cents,
            available_limit_cents = excluded.available_limit_cents,
            close_date = excluded.close_date,
            due_date = excluded.due_date,
            brand = excluded.brand,
            level = excluded.level,
            last_sync_at = excluded.last_sync_at,
            is_removed = 0,
            raw_json = excluded.raw_json
        `);

        const upsertBill = db.prepare(`
          INSERT INTO bills (bill_id, account_id, due_date, closing_date, total_cents, minimum_cents, finance_charges_cents, payments_json, raw_json)
          VALUES (@billId, @accountId, @dueDate, @closingDate, @totalCents, @minimumCents, @financeChargesCents, @paymentsJson, @rawJson)
          ON CONFLICT(bill_id) DO UPDATE SET
            due_date = excluded.due_date,
            closing_date = excluded.closing_date,
            total_cents = excluded.total_cents,
            minimum_cents = excluded.minimum_cents,
            finance_charges_cents = excluded.finance_charges_cents,
            payments_json = excluded.payments_json,
            raw_json = excluded.raw_json
        `);

        const upsertSnapAcc = db.prepare(`
          INSERT INTO account_snapshots (account_id, date, balance_cents, liability_cents)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(account_id, date) DO UPDATE SET balance_cents = excluded.balance_cents, liability_cents = excluded.liability_cents
        `);

        for (const acc of bundle.accounts) {
          const row = mapAccountRow(acc, institution, startedAt);
          upsertAccount.run(row);
          accountsCount += 1;
          upsertSnapAcc.run(
            row.accountId,
            today,
            row.balanceCents,
            row.kind === 'CREDIT' ? Math.max(0, row.balanceCents) : null,
          );

          const rawTxs = bundle.transactionsByAccount.get(acc.id) ?? [];
          const txRes = storeTransactions(db, acc.id, rawTxs, fromDate, startedAt, isInitialGlobal);
          added += txRes.added;
          updated += txRes.updated;
          removed += txRes.removed;
          if (txRes.emptyRead) {
            alertKind = consentExpired ? 'auth_expired' : 'empty_read';
            alert = consentExpired
              ? 'Autorização expirada: leitura de transações retornou vazia. Dados locais preservados.'
              : 'Leitura de transações retornou vazia. Dados locais preservados.';
            db.prepare('UPDATE items SET alert = ?, alert_kind = ? WHERE item_id = ?').run(
              alert,
              alertKind,
              itemId,
            );
            warnings.push(`${institution}: ${alert}`);
          } else {
            db.prepare('UPDATE accounts SET last_tx_sync_at = ? WHERE account_id = ?').run(startedAt, acc.id);
          }
        }

        for (const bill of bundle.bills) {
          upsertBill.run(mapBillRow(bill));
        }

        // Investments with investmentsSkipped & empty_read guards
        const prevInvCount = (
          db
            .prepare('SELECT COUNT(*) AS cnt FROM investments WHERE item_id = ? AND is_removed = 0')
            .get(itemId) as {
            cnt: number;
          }
        ).cnt;
        if (bundle.investmentsSkipped) {
          warnings.push(
            `${institution}: leitura de investimentos indisponível nesta instituição. Dados locais preservados.`,
          );
        } else if (bundle.investments.length === 0 && prevInvCount > 0) {
          const kind = consentExpired ? 'auth_expired' : 'empty_read';
          const msg = consentExpired
            ? 'Autorização expirada: investimentos vieram vazios. Dados locais preservados.'
            : 'Leitura de investimentos veio vazia. Dados locais preservados.';
          db.prepare('UPDATE items SET alert = ?, alert_kind = ? WHERE item_id = ?').run(msg, kind, itemId);
          warnings.push(`${institution}: ${msg}`);
        } else {
          const upsertInv = db.prepare(`
            INSERT INTO investments (
              investment_id, item_id, name, type, subtype, asset_class, code, isin, issuer,
              institution, balance_cents, amount_cents, amount_original_cents, quantity, unit_value,
              rate, rate_type, fixed_annual_rate, due_date, issue_date, purchase_date,
              tax_exempt, status, reference_date, is_removed, last_sync_at, raw_json
            ) VALUES (
              @investmentId, @itemId, @name, @type, @subtype, @assetClass, @code, @isin, @issuer,
              @institution, @balanceCents, @amountCents, @amountOriginalCents, @quantity, @unitValue,
              @rate, @rateType, @fixedAnnualRate, @dueDate, @issueDate, @purchaseDate,
              @taxExempt, @status, @referenceDate, 0, @lastSyncAt, @rawJson
            )
            ON CONFLICT(investment_id) DO UPDATE SET
              name = excluded.name,
              type = excluded.type,
              subtype = excluded.subtype,
              asset_class = excluded.asset_class,
              code = excluded.code,
              isin = excluded.isin,
              issuer = excluded.issuer,
              institution = excluded.institution,
              balance_cents = excluded.balance_cents,
              amount_cents = excluded.amount_cents,
              amount_original_cents = excluded.amount_original_cents,
              quantity = excluded.quantity,
              unit_value = excluded.unit_value,
              rate = excluded.rate,
              rate_type = excluded.rate_type,
              fixed_annual_rate = excluded.fixed_annual_rate,
              due_date = excluded.due_date,
              issue_date = excluded.issue_date,
              purchase_date = excluded.purchase_date,
              tax_exempt = excluded.tax_exempt,
              status = excluded.status,
              reference_date = excluded.reference_date,
              is_removed = 0,
              last_sync_at = excluded.last_sync_at,
              raw_json = excluded.raw_json
          `);
          const upsertInvTx = db.prepare(`
            INSERT INTO investment_transactions (id, investment_id, date, type, movement_type, quantity, unit_value, amount_cents, net_amount_cents, description, raw_json)
            VALUES (@id, @investmentId, @date, @type, @movementType, @quantity, @unitValue, @amountCents, @netAmountCents, @description, @rawJson)
            ON CONFLICT(id) DO UPDATE SET
              date = excluded.date,
              type = excluded.type,
              movement_type = excluded.movement_type,
              quantity = excluded.quantity,
              unit_value = excluded.unit_value,
              amount_cents = excluded.amount_cents,
              net_amount_cents = excluded.net_amount_cents,
              description = excluded.description,
              raw_json = excluded.raw_json
          `);
          const upsertSnapInv = db.prepare(`
            INSERT INTO investment_snapshots (investment_id, date, balance_cents, amount_cents, quantity)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(investment_id, date) DO UPDATE SET balance_cents = excluded.balance_cents, amount_cents = excluded.amount_cents, quantity = excluded.quantity
          `);

          for (const inv of bundle.investments) {
            const row = mapInvestmentRow(inv, institution, startedAt);
            upsertInv.run(row);
            investmentsCount += 1;
            if ((row.status ?? '').toUpperCase() !== 'TOTAL_WITHDRAWAL') {
              upsertSnapInv.run(row.investmentId, today, row.balanceCents, row.amountCents, row.quantity);
            }
            const movs = bundle.investmentTxsById.get(inv.id) ?? [];
            for (const m of movs) upsertInvTx.run(mapInvestmentTxRow(m));
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        warnings.push(`Falha ao sincronizar ${itemId}: ${msg}`);
        db.prepare('UPDATE items SET alert = ?, alert_kind = ? WHERE item_id = ?').run(msg, 'error', itemId);
      }
    }

    // Seed retroactive snapshots once in mock mode for rich initial charts
    const snapCount = (
      db.prepare('SELECT COUNT(*) AS cnt FROM investment_snapshots').get() as { cnt: number }
    ).cnt;
    if (source.seedInitialSnapshots && snapCount < 100) {
      const seed = source.seedInitialSnapshots();
      const insAcc = db.prepare(
        'INSERT OR IGNORE INTO account_snapshots (account_id, date, balance_cents, liability_cents) VALUES (?, ?, ?, ?)',
      );
      const insInv = db.prepare(
        'INSERT OR IGNORE INTO investment_snapshots (investment_id, date, balance_cents, amount_cents, quantity) VALUES (?, ?, ?, ?, ?)',
      );
      db.transaction(() => {
        for (const s of seed.accountSnapshots)
          insAcc.run(s.accountId, s.date, s.balanceCents, s.liabilityCents);
        for (const s of seed.investmentSnapshots)
          insInv.run(s.investmentId, s.date, s.balanceCents, s.amountCents, s.quantity);
      })();
    }

    if (!options.skipMarket) {
      const mWarn = await refreshMarketDataSingleFlight(db, today, source.kind, trigger === 'manual');
      warnings.push(...mWarn);
    }

    recomputeLocal(db, today, options.thresholds, options.dataDir);
    reconcilePendingPayments(db);
    setSetting(db, 'last_sync_at', startedAt);

    const finishedAt = new Date().toISOString();
    const summary = { added, updated, removed, accounts: accountsCount, investments: investmentsCount };
    const status = warnings.length > 0 ? 'warning' : 'ok';
    db.prepare(
      'UPDATE sync_log SET finished_at = ?, status = ?, summary_json = ?, warnings_json = ? WHERE id = ?',
    ).run(finishedAt, status, JSON.stringify(summary), JSON.stringify(warnings), logId);

    return { id: logId, startedAt, finishedAt, trigger, status, summary, warnings, error: null };
  } catch (err) {
    const finishedAt = new Date().toISOString();
    const msg = err instanceof Error ? err.message : String(err);
    db.prepare(
      'UPDATE sync_log SET finished_at = ?, status = ?, error = ?, warnings_json = ? WHERE id = ?',
    ).run(finishedAt, 'error', msg, JSON.stringify(warnings), logId);
    return {
      id: logId,
      startedAt,
      finishedAt,
      trigger,
      status: 'error',
      summary: null,
      warnings,
      error: msg,
    };
  } finally {
    activeSync = false;
  }
}
