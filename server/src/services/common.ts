import type { ConnectionState, ReviewReason, TransactionDto } from '../../../shared/types.ts';
import type { SqliteDb } from '../db/index.ts';
import { loadAccounts, loadCategories, loadOverrides, loadRules } from '../db/rows.ts';
import { parentOf } from '../domain/categories.ts';
import { userRuleCategory } from '../domain/categorize.ts';
import { diffDays } from '../domain/dates.ts';
import { friendlyAccountName } from '../domain/institutions.ts';
import type { AccountRecord, CategoryRecord, ItemRecord, RuleRecord, TxRecord } from '../domain/types.ts';

export class HttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const REVIEW_REASON_SQL = `
  CASE
    WHEN t.category_source = 'none' AND t.flow IN ('expense', 'income') THEN 'uncategorized'
    WHEN mo.reviewed_at IS NOT NULL THEN NULL
    WHEN t.review_flag IS NOT NULL THEN 'ambiguous'
    WHEN t.is_new = 1 THEN 'new'
    WHEN t.category_source = 'pluggy' AND t.flow IN ('expense', 'income') THEN 'bank_suggested'
    ELSE NULL
  END
`;

export const NEEDS_REVIEW_SQL = `(${REVIEW_REASON_SQL}) IS NOT NULL`;

export function categoriesById(db: SqliteDb): Map<string, CategoryRecord> {
  return new Map(loadCategories(db).map((c) => [c.id, c]));
}

export function accountsByIdMap(db: SqliteDb): Map<string, AccountRecord> {
  return new Map(loadAccounts(db, false).map((a) => [a.accountId, a]));
}

export function explainTransaction(
  tx: TxRecord,
  catName: string,
  rules: RuleRecord[],
  knownIds: Set<string>,
): string {
  if (tx.isDuplicate) return 'Marcada como duplicada de uma compra parcelada no mesmo período.';
  if (tx.isMovement) {
    if (tx.movementReason === 'bill_payment')
      return 'Movimentação automática: pagamento de fatura de cartão.';
    if (tx.movementReason === 'own_transfer')
      return 'Movimentação automática: transferência entre contas próprias.';
    if (tx.movementReason === 'investment')
      return 'Movimentação automática: aplicação ou resgate de investimento.';
    return 'Marcada manualmente como movimentação (fora de gastos e receitas).';
  }
  if (tx.reviewFlag === 'ambiguous_bill_payment') {
    return 'O banco marcou como pagamento de cartão, mas o texto indica compra no débito — revise.';
  }
  if (tx.categorySource === 'manual') return `Categoria definida manualmente por você (${catName}).`;
  if (tx.categorySource === 'rule') {
    const hit = userRuleCategory(tx, rules, knownIds);
    return hit
      ? `Regra automática "${hit.pattern}" → ${catName}.`
      : `Classificada por regra sua → ${catName}.`;
  }
  if (tx.categorySource === 'refund') return `Estorno pareado com a compra original (${catName}).`;
  if (tx.categorySource === 'pluggy') return `Sugestão do banco/Open Finance (${catName}).`;
  if (tx.categorySource === 'keyword')
    return `Classificação automática por marca/palavra-chave (${catName}).`;
  return 'Sem categoria definida — escolha uma para completar os gráficos.';
}

export function toTransactionDto(
  tx: TxRecord,
  acc: AccountRecord | undefined,
  cats: Map<string, CategoryRecord>,
  override:
    | {
        reviewedAt: string | null;
        isMovement: boolean | null;
        note: string | null;
        statementMonth?: string | null;
      }
    | undefined,
  rules: RuleRecord[],
  knownIds: Set<string>,
): TransactionDto {
  const cat = cats.get(tx.categoryId);
  const parentId = parentOf(tx.categoryId);
  let reviewReason: ReviewReason | null = null;
  if (tx.categorySource === 'none' && (tx.flow === 'expense' || tx.flow === 'income')) {
    reviewReason = 'uncategorized';
  } else if (!override?.reviewedAt) {
    if (tx.reviewFlag) reviewReason = 'ambiguous';
    else if (tx.isNew) reviewReason = 'new';
    else if (tx.categorySource === 'pluggy' && (tx.flow === 'expense' || tx.flow === 'income')) {
      reviewReason = 'bank_suggested';
    }
  }
  const catName = cat?.name ?? 'Sem categoria';
  return {
    localKey: tx.localKey,
    accountId: tx.accountId,
    accountName: acc ? friendlyAccountName(acc) : tx.accountId,
    accountKind: acc?.kind ?? 'BANK',
    institution: acc?.institution ?? 'Instituição',
    date: tx.date,
    purchaseDate: tx.purchaseDate,
    statementMonth: tx.statementMonth,
    statementMonthOverridden: Boolean(override?.statementMonth),
    description: tx.description,
    descriptionRaw: tx.descriptionRaw,
    amountCents: tx.spendCents,
    originalAmountCents: tx.amountOriginalCents,
    currency: tx.currency,
    type: tx.type,
    status: tx.status,
    categoryId: tx.categoryId,
    categoryName: catName,
    categoryColor: cat?.color ?? '#9E9E9E',
    categoryIcon: cat?.icon ?? null,
    categorySource: tx.categorySource,
    parentCategoryId: parentId,
    flow: tx.flow,
    inTotals: tx.inTotals,
    isMovement: tx.isMovement,
    movementReason: tx.movementReason,
    movementOverridden: override?.isMovement !== null && override?.isMovement !== undefined,
    isDuplicate: tx.isDuplicate,
    isRemoved: tx.isRemoved,
    isNew: tx.isNew,
    billId: tx.billId,
    installmentNumber: tx.installmentNumber,
    totalInstallments: tx.totalInstallments,
    counterpartName: tx.counterpartName,
    reviewReason,
    needsReview: reviewReason !== null && !tx.isRemoved,
    note: override?.note ?? null,
    explainReason: explainTransaction(tx, catName, rules, knownIds),
  };
}

export function deriveConnectionState(item: ItemRecord, today: string, staleDays = 3): ConnectionState {
  if (item.alertKind === 'auth_expired') return 'auth_expired';
  if (item.consentExpiresAt && item.consentExpiresAt.slice(0, 10) < today) return 'auth_expired';
  if (item.alertKind === 'empty_read') return 'empty_read';
  if (item.alertKind === 'error' || item.status === 'LOGIN_ERROR') return 'error';
  if (item.sourceUpdatedAt && diffDays(item.sourceUpdatedAt.slice(0, 10), today) >= staleDays) {
    return 'stale';
  }
  return 'ok';
}

export function worstHealth(states: ConnectionState[]): ConnectionState {
  const rank: Record<ConnectionState, number> = {
    ok: 0,
    stale: 1,
    empty_read: 2,
    auth_expired: 3,
    error: 4,
  };
  let worst: ConnectionState = 'ok';
  for (const s of states) {
    if (rank[s] > rank[worst]) worst = s;
  }
  return worst;
}

export function loadReviewCount(db: SqliteDb, whereClause: string, params: unknown[]): number {
  const row = db
    .prepare(
      `
      SELECT COUNT(*) AS cnt
      FROM transactions t
      LEFT JOIN manual_overrides mo ON mo.local_key = t.local_key
      WHERE t.is_removed = 0 AND ${NEEDS_REVIEW_SQL} ${whereClause ? `AND ${whereClause}` : ''}
    `,
    )
    .get(...params) as { cnt: number };
  return row?.cnt ?? 0;
}

export function getTransactionDtoByKey(db: SqliteDb, localKey: string) {
  const row = db.prepare('SELECT * FROM transactions WHERE local_key = ?').get(localKey) as
    | Record<string, any>
    | undefined;
  if (!row) throw new HttpError(404, 'NOT_FOUND', 'Transação não encontrada.');
  const tx: TxRecord = {
    localKey: row.local_key,
    pluggyId: row.pluggy_id,
    providerId: row.provider_id,
    accountId: row.account_id,
    date: row.date,
    description: row.description,
    descriptionRaw: row.description_raw,
    amountOriginalCents: row.amount_original_cents,
    currency: row.currency || 'BRL',
    type: row.type,
    status: row.status,
    spendCents: row.spend_cents,
    operationType: row.operation_type,
    pluggyCategoryId: row.pluggy_category_id,
    pluggyCategory: row.pluggy_category,
    billId: row.bill_id,
    billForecastMonth: row.bill_forecast_month,
    installmentNumber: row.installment_number,
    totalInstallments: row.total_installments,
    purchaseDate: row.purchase_date,
    mcc: row.mcc,
    counterpartName: row.counterpart_name,
    counterpartDoc: row.counterpart_doc,
    statementMonth: row.statement_month,
    categoryId: row.category_id,
    categorySource: row.category_source,
    isMovement: Boolean(row.is_movement),
    movementReason: row.movement_reason || null,
    isDuplicate: Boolean(row.is_duplicate),
    duplicateOf: row.duplicate_of,
    isRemoved: Boolean(row.is_removed),
    removedAt: row.removed_at,
    inTotals: Boolean(row.in_totals),
    flow: row.flow,
    refundOf: row.refund_of,
    isNew: Boolean(row.is_new),
    reviewFlag: row.review_flag ?? null,
    searchText: row.search_text ?? null,
    firstSeenAt: row.first_seen_at,
    lastSeenAt: row.last_seen_at,
  };
  const acc = accountsByIdMap(db).get(tx.accountId);
  const cats = categoriesById(db);
  const ov = loadOverrides(db).get(localKey);
  const rules = loadRules(db);
  return toTransactionDto(tx, acc, cats, ov, rules, new Set(cats.keys()));
}
