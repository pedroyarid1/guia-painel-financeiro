import type {
  CategoryRuleDto,
  ConfirmReviewResponse,
  InsightThresholds,
  RecategorizeResponse,
  ReviewSnapshot,
  RulePreviewResponse,
  TransactionDto,
  TransactionListResponse,
} from '../../../shared/types.ts';
import { getMonthCutoffDay, type SqliteDb, setSetting } from '../db/index.ts';
import { knownCategoryIds, loadAccounts, loadCategories, loadOverrides, loadRules } from '../db/rows.ts';
import { validateRulePattern } from '../domain/categorize.ts';
import { financialMonthForDate, isValidDate, isValidMonth } from '../domain/dates.ts';
import { normalizeText } from '../domain/money.ts';
import { deriveTransactions } from '../sync/derive.ts';
import { computeAndSaveInsights } from '../sync/sync.ts';
import {
  categoriesById,
  getTransactionDtoByKey,
  HttpError,
  loadReviewCount,
  NEEDS_REVIEW_SQL,
  toTransactionDto,
} from './common.ts';

export interface ListTxParams {
  month?: string;
  from?: string;
  to?: string;
  accountId?: string;
  categoryId?: string;
  categoryExact?: boolean;
  billId?: string;
  type?: string;
  q?: string;
  review?: boolean;
  includeRemoved?: boolean;
  page?: number;
  pageSize?: number;
}

function parseMoneyQueryCents(q: string): number | null {
  const cleaned = q
    .trim()
    .replace(/^r\$\s*/i, '')
    .replace(/\./g, '')
    .replace(',', '.');
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
  const val = Number(cleaned);
  return Number.isFinite(val) ? Math.round(val * 100) : null;
}

function buildFilters(p: ListTxParams): {
  sql: string;
  params: unknown[];
  periodSql: string;
  periodParams: unknown[];
} {
  const clauses: string[] = [];
  const params: unknown[] = [];
  const periodClauses: string[] = [];
  const periodParams: unknown[] = [];

  if (!p.includeRemoved) clauses.push('t.is_removed = 0');

  if (p.from || p.to) {
    if (p.from) {
      if (!isValidDate(p.from)) throw new HttpError(400, 'INVALID_DATE', 'Data inicial inválida.');
      clauses.push('t.date >= ?');
      params.push(p.from);
      periodClauses.push('t.date >= ?');
      periodParams.push(p.from);
    }
    if (p.to) {
      if (!isValidDate(p.to)) throw new HttpError(400, 'INVALID_DATE', 'Data final inválida.');
      clauses.push('t.date <= ?');
      params.push(p.to);
      periodClauses.push('t.date <= ?');
      periodParams.push(p.to);
    }
  } else if (p.month) {
    if (!isValidMonth(p.month)) throw new HttpError(400, 'INVALID_MONTH', 'Mês inválido.');
    clauses.push('t.statement_month = ?');
    params.push(p.month);
    periodClauses.push('t.statement_month = ?');
    periodParams.push(p.month);
  }

  if (p.accountId) {
    clauses.push('t.account_id = ?');
    params.push(p.accountId);
  }
  if (p.billId) {
    clauses.push('t.bill_id = ?');
    params.push(p.billId);
  }
  if (p.categoryId) {
    const clean = p.categoryId.replace(/:own$/, '');
    if (p.categoryExact || p.categoryId.endsWith(':own')) {
      clauses.push('t.category_id = ?');
      params.push(clean);
    } else if (clean.endsWith('000000')) {
      clauses.push('t.category_id LIKE ?');
      params.push(`${clean.slice(0, 2)}%`);
    } else {
      clauses.push('t.category_id = ?');
      params.push(clean);
    }
  }
  if (p.type && p.type !== 'all') {
    if (!['expense', 'income', 'movement', 'excluded'].includes(p.type)) {
      throw new HttpError(400, 'INVALID_TYPE', 'Tipo de transação inválido.');
    }
    clauses.push('t.flow = ?');
    params.push(p.type);
  }
  if (p.review) clauses.push(NEEDS_REVIEW_SQL);

  if (p.q && p.q.trim()) {
    const rawQ = p.q.trim();
    const normQ = normalizeText(rawQ);
    const cents = parseMoneyQueryCents(rawQ);
    if (cents !== null && normQ.length > 0 && /^\d[\d\s]*$/.test(normQ)) {
      clauses.push(
        "(ABS(t.spend_cents) = ? OR (ABS(t.spend_cents) BETWEEN ? AND ?) OR COALESCE(t.search_text, '') LIKE ?)",
      );
      params.push(cents, cents - 99, cents + 99, `%${normQ}%`);
    } else if (cents !== null) {
      clauses.push('ABS(t.spend_cents) = ?');
      params.push(cents);
    } else if (normQ) {
      const tokens = normQ.split(' ').filter(Boolean);
      for (const tok of tokens) {
        clauses.push("COALESCE(t.search_text, '') LIKE ?");
        params.push(`%${tok}%`);
      }
    }
  }

  return {
    sql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '',
    params,
    periodSql: periodClauses.join(' AND '),
    periodParams,
  };
}

export function listTransactions(db: SqliteDb, params: ListTxParams): TransactionListResponse {
  const page = Math.max(1, Math.round(params.page ?? 1));
  const pageSize = Math.max(1, Math.min(500, Math.round(params.pageSize ?? 50)));
  const offset = (page - 1) * pageSize;
  const f = buildFilters(params);

  const agg = db
    .prepare(
      `
      SELECT COUNT(*) AS cnt, COALESCE(SUM(t.spend_cents), 0) AS totalCents
      FROM transactions t
      LEFT JOIN manual_overrides mo ON mo.local_key = t.local_key
      ${f.sql}
    `,
    )
    .get(...f.params) as { cnt: number; totalCents: number };

  const rows = db
    .prepare(
      `
      SELECT t.*
      FROM transactions t
      LEFT JOIN manual_overrides mo ON mo.local_key = t.local_key
      ${f.sql}
      ORDER BY t.date DESC, t.local_key DESC
      LIMIT ? OFFSET ?
    `,
    )
    .all(...f.params, pageSize, offset) as Array<Record<string, any>>;

  const accMap = new Map(loadAccounts(db, false).map((a) => [a.accountId, a]));
  const cats = categoriesById(db);
  const overrides = loadOverrides(db);
  const rules = loadRules(db);
  const known = new Set(cats.keys());

  const items: TransactionDto[] = rows.map((r) =>
    toTransactionDto(
      {
        localKey: r.local_key,
        pluggyId: r.pluggy_id,
        providerId: r.provider_id,
        accountId: r.account_id,
        date: r.date,
        description: r.description,
        descriptionRaw: r.description_raw,
        amountOriginalCents: r.amount_original_cents,
        currency: r.currency || 'BRL',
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
        categorySource: r.category_source,
        isMovement: Boolean(r.is_movement),
        movementReason: r.movement_reason || null,
        isDuplicate: Boolean(r.is_duplicate),
        duplicateOf: r.duplicate_of,
        isRemoved: Boolean(r.is_removed),
        removedAt: r.removed_at,
        inTotals: Boolean(r.in_totals),
        flow: r.flow,
        refundOf: r.refund_of,
        isNew: Boolean(r.is_new),
        reviewFlag: r.review_flag ?? null,
        searchText: r.search_text ?? null,
        firstSeenAt: r.first_seen_at,
        lastSeenAt: r.last_seen_at,
      },
      accMap.get(r.account_id),
      cats,
      overrides.get(r.local_key),
      rules,
      known,
    ),
  );

  return {
    page,
    pageSize,
    total: agg?.cnt ?? 0,
    totalAmountCents: agg?.totalCents ?? 0,
    reviewCount: loadReviewCount(db, f.periodSql, f.periodParams),
    items,
  };
}

export function exportTransactionsCsv(db: SqliteDb, params: ListTxParams): string {
  const res = listTransactions(db, { ...params, page: 1, pageSize: 500 });
  const esc = (v: string | number | null | undefined) => {
    const s = String(v ?? '');
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = [
    'Data',
    'MesFatura',
    'Conta',
    'Instituicao',
    'Descricao',
    'Categoria',
    'Tipo',
    'ValorBRL',
    'Nota',
  ].join(';');
  const lines = res.items.map((tx) =>
    [
      tx.date,
      tx.statementMonth,
      esc(tx.accountName),
      esc(tx.institution),
      esc(tx.description),
      esc(tx.categoryName),
      tx.flow,
      (tx.amountCents / 100).toFixed(2).replace('.', ','),
      esc(tx.note),
    ].join(';'),
  );
  return `\uFEFF${header}\n${lines.join('\n')}`;
}

export function listRules(db: SqliteDb): CategoryRuleDto[] {
  const rules = loadRules(db);
  const cats = categoriesById(db);
  const txs = db
    .prepare('SELECT description, counterpart_name FROM transactions WHERE is_removed = 0')
    .all() as Array<{ description: string; counterpart_name: string | null }>;
  const hays = txs.map((t) => normalizeText(`${t.description} ${t.counterpart_name ?? ''}`));

  return rules.map((r) => {
    const pat = normalizeText(r.pattern);
    const matchCount = pat ? hays.filter((h) => h.includes(pat)).length : 0;
    const cat = cats.get(r.categoryId);
    return {
      id: r.id,
      pattern: r.pattern,
      matchType: r.matchType,
      categoryId: r.categoryId,
      categoryName: cat?.name ?? r.categoryId,
      categoryColor: cat?.color ?? '#9E9E9E',
      categoryIcon: cat?.icon ?? null,
      matchCount,
      createdAt: r.createdAt,
    };
  });
}

export function previewRule(db: SqliteDb, rawPattern: string): RulePreviewResponse {
  const v = validateRulePattern(rawPattern);
  if (!v.allowed) {
    return { pattern: v.normalized, allowed: false, reason: v.reason, matchCount: 0, sampleDescriptions: [] };
  }
  const txs = db
    .prepare('SELECT description, counterpart_name FROM transactions WHERE is_removed = 0 ORDER BY date DESC')
    .all() as Array<{ description: string; counterpart_name: string | null }>;
  const matched: string[] = [];
  for (const t of txs) {
    const hay = normalizeText(`${t.description} ${t.counterpart_name ?? ''}`);
    if (hay.includes(v.normalized)) matched.push(t.description);
  }
  return {
    pattern: v.normalized,
    allowed: true,
    reason: null,
    matchCount: matched.length,
    sampleDescriptions: [...new Set(matched)].slice(0, 5),
  };
}

export function createRule(
  db: SqliteDb,
  body: { pattern: string; categoryId: string; id?: number; createdAt?: string },
  today: string,
  thresholds: InsightThresholds,
): CategoryRuleDto {
  const v = validateRulePattern(body.pattern ?? '');
  if (!v.allowed) throw new HttpError(400, 'INVALID_PATTERN', v.reason ?? 'Padrão inválido.');
  if (!knownCategoryIds(db).has(body.categoryId)) {
    throw new HttpError(400, 'INVALID_CATEGORY', 'Categoria inválida.');
  }
  const now = body.createdAt ?? new Date().toISOString();
  let ruleId: number;
  if (body.id) {
    db.prepare(
      `INSERT INTO category_rules (id, pattern, match_type, category_id, created_at)
       VALUES (?, ?, 'contains', ?, ?)
       ON CONFLICT(pattern, match_type) DO UPDATE SET category_id = excluded.category_id`,
    ).run(body.id, v.normalized, body.categoryId, now);
    ruleId = (
      db
        .prepare("SELECT id FROM category_rules WHERE pattern = ? AND match_type = 'contains'")
        .get(v.normalized) as {
        id: number;
      }
    ).id;
  } else {
    db.prepare(
      `INSERT INTO category_rules (pattern, match_type, category_id, created_at)
       VALUES (?, 'contains', ?, ?)
       ON CONFLICT(pattern, match_type) DO UPDATE SET category_id = excluded.category_id`,
    ).run(v.normalized, body.categoryId, now);
    ruleId = (
      db
        .prepare("SELECT id FROM category_rules WHERE pattern = ? AND match_type = 'contains'")
        .get(v.normalized) as {
        id: number;
      }
    ).id;
  }
  deriveTransactions(db, today);
  computeAndSaveInsights(db, today, thresholds);
  return listRules(db).find((r) => r.id === ruleId)!;
}

export function deleteRule(db: SqliteDb, id: number, today: string, thresholds: InsightThresholds): void {
  const info = db.prepare('DELETE FROM category_rules WHERE id = ?').run(id);
  if (info.changes === 0) throw new HttpError(404, 'NOT_FOUND', 'Regra não encontrada.');
  deriveTransactions(db, today);
  computeAndSaveInsights(db, today, thresholds);
}

export function recategorizeTransaction(
  db: SqliteDb,
  localKey: string,
  body: { categoryId: string; createRule?: boolean; rulePattern?: string },
  today: string,
  thresholds: InsightThresholds,
): RecategorizeResponse {
  if (!knownCategoryIds(db).has(body.categoryId)) {
    throw new HttpError(400, 'INVALID_CATEGORY', 'Categoria inválida.');
  }
  const txRow = db
    .prepare('SELECT local_key, description, counterpart_name, is_new FROM transactions WHERE local_key = ?')
    .get(localKey) as
    | { local_key: string; description: string; counterpart_name: string | null; is_new: number }
    | undefined;
  if (!txRow) throw new HttpError(404, 'NOT_FOUND', 'Transação não encontrada.');

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO manual_overrides (local_key, category_id, reviewed_at, prev_is_new, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(local_key) DO UPDATE SET
       category_id = excluded.category_id,
       reviewed_at = excluded.reviewed_at,
       prev_is_new = COALESCE(manual_overrides.prev_is_new, excluded.prev_is_new),
       updated_at = excluded.updated_at`,
  ).run(localKey, body.categoryId, now, txRow.is_new, now);
  db.prepare('UPDATE transactions SET is_new = 0 WHERE local_key = ?').run(localKey);

  let rule: CategoryRuleDto | null = null;
  let ruleCreated = false;
  let previousRuleCategoryId: string | null = null;

  if (body.createRule && body.rulePattern) {
    const v = validateRulePattern(body.rulePattern);
    if (!v.allowed) throw new HttpError(400, 'INVALID_PATTERN', v.reason ?? 'Padrão inválido.');
    const existingRule = db
      .prepare("SELECT id, category_id FROM category_rules WHERE pattern = ? AND match_type = 'contains'")
      .get(v.normalized) as { id: number; category_id: string } | undefined;
    if (existingRule) {
      previousRuleCategoryId = existingRule.category_id;
    } else {
      ruleCreated = true;
    }
    db.prepare(
      `INSERT INTO category_rules (pattern, match_type, category_id, created_at)
       VALUES (?, 'contains', ?, ?)
       ON CONFLICT(pattern, match_type) DO UPDATE SET category_id = excluded.category_id`,
    ).run(v.normalized, body.categoryId, now);
    const derived = deriveTransactions(db, today);
    computeAndSaveInsights(db, today, thresholds);
    rule = listRules(db).find((r) => r.pattern === v.normalized) ?? null;
    return {
      transaction: getTransactionDtoByKey(db, localKey),
      rule,
      affectedCount: Math.max(1, derived.updatedCount),
      ruleCreated,
      previousRuleCategoryId,
    };
  }

  deriveTransactions(db, today);
  computeAndSaveInsights(db, today, thresholds);
  return {
    transaction: getTransactionDtoByKey(db, localKey),
    rule: null,
    affectedCount: 1,
    ruleCreated: false,
    previousRuleCategoryId: null,
  };
}

export function clearTransactionCategory(
  db: SqliteDb,
  localKey: string,
  today: string,
  thresholds: InsightThresholds,
): TransactionDto {
  const ov = db.prepare('SELECT * FROM manual_overrides WHERE local_key = ?').get(localKey) as
    | Record<string, any>
    | undefined;
  if (ov) {
    if (ov.prev_is_new !== null && ov.prev_is_new !== undefined) {
      db.prepare('UPDATE transactions SET is_new = ? WHERE local_key = ?').run(ov.prev_is_new, localKey);
    }
    if (ov.is_movement === null && ov.note === null) {
      db.prepare('DELETE FROM manual_overrides WHERE local_key = ?').run(localKey);
    } else {
      db.prepare(
        'UPDATE manual_overrides SET category_id = NULL, reviewed_at = NULL, prev_is_new = NULL, updated_at = ? WHERE local_key = ?',
      ).run(new Date().toISOString(), localKey);
    }
  }
  deriveTransactions(db, today);
  computeAndSaveInsights(db, today, thresholds);
  return getTransactionDtoByKey(db, localKey);
}

export function setTransactionMovement(
  db: SqliteDb,
  localKey: string,
  isMovement: boolean | null,
  today: string,
  thresholds: InsightThresholds,
): TransactionDto {
  const exists = db.prepare('SELECT local_key FROM transactions WHERE local_key = ?').get(localKey);
  if (!exists) throw new HttpError(404, 'NOT_FOUND', 'Transação não encontrada.');
  const now = new Date().toISOString();
  const val = isMovement === null ? null : isMovement ? 1 : 0;
  db.prepare(
    `INSERT INTO manual_overrides (local_key, is_movement, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(local_key) DO UPDATE SET is_movement = excluded.is_movement, updated_at = excluded.updated_at`,
  ).run(localKey, val, now);
  deriveTransactions(db, today);
  computeAndSaveInsights(db, today, thresholds);
  return getTransactionDtoByKey(db, localKey);
}

export function setTransactionNote(
  db: SqliteDb,
  localKey: string,
  note: string | null,
  today: string,
): TransactionDto {
  const exists = db.prepare('SELECT local_key FROM transactions WHERE local_key = ?').get(localKey);
  if (!exists) throw new HttpError(404, 'NOT_FOUND', 'Transação não encontrada.');
  const clean = note && note.trim() ? note.trim().slice(0, 300) : null;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO manual_overrides (local_key, note, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(local_key) DO UPDATE SET note = excluded.note, updated_at = excluded.updated_at`,
  ).run(localKey, clean, now);
  deriveTransactions(db, today);
  return getTransactionDtoByKey(db, localKey);
}

export function setTransactionStatementMonth(
  db: SqliteDb,
  localKey: string,
  statementMonth: string | null,
  today: string,
  thresholds: InsightThresholds,
): { transaction: TransactionDto; previousStatementMonthOverride: string | null } {
  const exists = db.prepare('SELECT local_key FROM transactions WHERE local_key = ?').get(localKey);
  if (!exists) throw new HttpError(404, 'NOT_FOUND', 'Transação não encontrada.');
  let clean: string | null = null;
  if (statementMonth !== null && statementMonth !== '') {
    if (!isValidMonth(statementMonth)) {
      throw new HttpError(400, 'INVALID_MONTH', 'Mês de competência inválido. Use AAAA-MM.');
    }
    clean = statementMonth;
  }
  const prevRow = db
    .prepare('SELECT statement_month FROM manual_overrides WHERE local_key = ?')
    .get(localKey) as { statement_month: string | null } | undefined;
  const previousStatementMonthOverride = prevRow?.statement_month ?? null;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO manual_overrides (local_key, statement_month, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(local_key) DO UPDATE SET statement_month = excluded.statement_month, updated_at = excluded.updated_at`,
  ).run(localKey, clean, now);
  deriveTransactions(db, today);
  computeAndSaveInsights(db, today, thresholds);
  return {
    transaction: getTransactionDtoByKey(db, localKey),
    previousStatementMonthOverride,
  };
}

export function setMonthCutoffDaySetting(
  db: SqliteDb,
  day: number,
  today: string,
  thresholds: InsightThresholds,
): {
  monthCutoffDay: number;
  previousMonthCutoffDay: number;
  currentMonth: string;
  updatedCount: number;
} {
  if (!Number.isInteger(day) || day < 1 || day > 31) {
    throw new HttpError(400, 'INVALID_PARAM', 'Dia de virada inválido (use um número entre 1 e 31).');
  }
  const previousMonthCutoffDay = getMonthCutoffDay(db);
  setSetting(db, 'month_cutoff_day', String(day));
  const { updatedCount } = deriveTransactions(db, today);
  computeAndSaveInsights(db, today, thresholds);
  return {
    monthCutoffDay: day,
    previousMonthCutoffDay,
    currentMonth: financialMonthForDate(today, day),
    updatedCount,
  };
}

export function confirmReviewed(
  db: SqliteDb,
  input: { keys?: string[]; query?: ListTxParams },
  today: string,
  thresholds: InsightThresholds,
): ConfirmReviewResponse {
  let targetKeys: string[] = [];
  if (Array.isArray(input.keys) && input.keys.length > 0) {
    const placeholders = input.keys.map(() => '?').join(',');
    const rows = db
      .prepare(
        `SELECT local_key FROM transactions
         WHERE local_key IN (${placeholders}) AND is_removed = 0 AND NOT (category_source = 'none' AND flow IN ('expense','income'))`,
      )
      .all(...input.keys) as Array<{ local_key: string }>;
    targetKeys = rows.map((r) => r.local_key);
  } else {
    const f = buildFilters({ ...(input.query ?? {}), review: true });
    const rows = db
      .prepare(
        `SELECT t.local_key FROM transactions t
         LEFT JOIN manual_overrides mo ON mo.local_key = t.local_key
         ${f.sql} AND NOT (t.category_source = 'none' AND t.flow IN ('expense','income'))`,
      )
      .all(...f.params) as Array<{ local_key: string }>;
    targetKeys = rows.map((r) => r.local_key);
  }

  const now = new Date().toISOString();
  const previous: ReviewSnapshot[] = [];
  db.transaction(() => {
    for (const key of targetKeys) {
      const tx = db.prepare('SELECT is_new FROM transactions WHERE local_key = ?').get(key) as {
        is_new: number;
      };
      const ov = db
        .prepare('SELECT reviewed_at, prev_is_new FROM manual_overrides WHERE local_key = ?')
        .get(key) as { reviewed_at: string | null; prev_is_new: number | null } | undefined;
      previous.push({
        localKey: key,
        reviewedAt: ov?.reviewed_at ?? null,
        prevIsNew: ov?.prev_is_new ?? null,
        isNew: tx.is_new,
        hadOverride: Boolean(ov),
      });
      db.prepare(
        `INSERT INTO manual_overrides (local_key, reviewed_at, prev_is_new, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(local_key) DO UPDATE SET
           reviewed_at = excluded.reviewed_at,
           prev_is_new = COALESCE(manual_overrides.prev_is_new, excluded.prev_is_new),
           updated_at = excluded.updated_at`,
      ).run(key, now, tx.is_new, now);
      db.prepare('UPDATE transactions SET is_new = 0 WHERE local_key = ?').run(key);
    }
  })();

  computeAndSaveInsights(db, today, thresholds);
  return { confirmedCount: previous.length, previous };
}

export function undoConfirmReviewed(
  db: SqliteDb,
  previous: ReviewSnapshot[],
  today: string,
  thresholds: InsightThresholds,
): { restoredCount: number } {
  db.transaction(() => {
    for (const snap of previous) {
      db.prepare('UPDATE transactions SET is_new = ? WHERE local_key = ?').run(snap.isNew, snap.localKey);
      if (!snap.hadOverride) {
        db.prepare(
          'DELETE FROM manual_overrides WHERE local_key = ? AND category_id IS NULL AND is_movement IS NULL AND note IS NULL',
        ).run(snap.localKey);
      } else {
        db.prepare(
          'UPDATE manual_overrides SET reviewed_at = ?, prev_is_new = ?, updated_at = ? WHERE local_key = ?',
        ).run(snap.reviewedAt, snap.prevIsNew, new Date().toISOString(), snap.localKey);
      }
    }
  })();
  computeAndSaveInsights(db, today, thresholds);
  return { restoredCount: previous.length };
}

export function getCategoriesTree(db: SqliteDb) {
  return loadCategories(db);
}
