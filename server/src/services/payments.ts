import crypto from 'node:crypto';
import type {
  BrCodeResponse,
  InsightThresholds,
  PaymentEventDto,
  PaymentIntentDto,
  PaymentKind,
  PaymentRecipientDto,
  PaymentStatus,
  PaymentsResponse,
  PixKeyType,
} from '../../../shared/types.ts';
import type { SqliteDb } from '../db/index.ts';
import { loadAccounts } from '../db/rows.ts';
import { friendlyAccountName } from '../domain/institutions.ts';
import {
  buildPixBrCode,
  canTransitionPayment,
  checkDailyPaymentLimit,
  detectPixKeyType,
  normalizePixKey,
  parsePixBrCode,
} from '../domain/payments.ts';
import type { PaymentProvider } from '../payments/types.ts';
import { deriveTransactions } from '../sync/derive.ts';
import { computeAndSaveInsights, storeTransactions } from '../sync/sync.ts';
import { HttpError } from './common.ts';

function recordEvent(
  db: SqliteDb,
  paymentId: string,
  actor: 'user' | 'provider' | 'system',
  eventType: string,
  detail: Record<string, unknown> | null = null,
): void {
  db.prepare(
    'INSERT INTO payment_events (payment_id, actor, event_type, detail_json, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(paymentId, actor, eventType, detail ? JSON.stringify(detail) : null, new Date().toISOString());
}

function getDailyUsedCents(db: SqliteDb, today: string): number {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(amount_cents), 0) AS total
       FROM payment_intents
       WHERE substr(created_at, 1, 10) = ? AND status IN ('awaiting_bank_auth', 'authorized', 'completed')`,
    )
    .get(today) as { total: number };
  return row?.total ?? 0;
}

function mapPaymentDto(
  db: SqliteDb,
  row: Record<string, any>,
  accNames: Map<string, string>,
): PaymentIntentDto {
  const events = (
    db
      .prepare(
        'SELECT id, actor, event_type, detail_json, created_at FROM payment_events WHERE payment_id = ? ORDER BY id',
      )
      .all(row.id) as Array<Record<string, any>>
  ).map(
    (e): PaymentEventDto => ({
      id: e.id,
      actor: e.actor,
      eventType: e.event_type,
      detail: e.detail_json ? JSON.parse(e.detail_json) : null,
      createdAt: e.created_at,
    }),
  );

  return {
    id: row.id,
    idempotencyKey: row.idempotency_key,
    provider: row.provider,
    externalId: row.external_id ?? null,
    kind: row.kind,
    status: row.status,
    amountCents: row.amount_cents,
    description: row.description,
    sourceAccountId: row.source_account_id ?? null,
    sourceAccountName: row.source_account_id
      ? (accNames.get(row.source_account_id) ?? row.source_account_id)
      : null,
    recipientName: row.recipient_name,
    recipientKey: row.recipient_key ?? null,
    recipientKeyType: row.recipient_key_type ?? null,
    recipientCity: row.recipient_city ?? null,
    brcodePayload: row.brcode_payload ?? null,
    authUrl: row.auth_url ?? null,
    linkedTxLocalKey: row.linked_tx_local_key ?? null,
    errorMessage: row.error_message ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    authorizedAt: row.authorized_at ?? null,
    completedAt: row.completed_at ?? null,
    events,
  };
}

export function listPayments(
  db: SqliteDb,
  provider: PaymentProvider,
  dailyLimitCents: number,
  today: string,
): PaymentsResponse {
  const accNames = new Map(loadAccounts(db, false).map((a) => [a.accountId, friendlyAccountName(a)]));
  const rows = db.prepare('SELECT * FROM payment_intents ORDER BY created_at DESC LIMIT 100').all() as Array<
    Record<string, any>
  >;
  const recipients = (
    db.prepare('SELECT * FROM payment_recipients ORDER BY name').all() as Array<Record<string, any>>
  ).map(
    (r): PaymentRecipientDto => ({
      id: r.id,
      name: r.name,
      pixKey: r.pix_key,
      keyType: r.key_type,
      bankName: r.bank_name ?? null,
      city: r.city,
      createdAt: r.created_at,
    }),
  );

  return {
    provider: provider.kind,
    dailyUsedCents: getDailyUsedCents(db, today),
    dailyLimitCents,
    items: rows.map((r) => mapPaymentDto(db, r, accNames)),
    recipients,
  };
}

export function createRecipient(
  db: SqliteDb,
  input: { name: string; pixKey: string; bankName?: string | null; city?: string },
): PaymentRecipientDto {
  const name = (input.name ?? '').trim();
  const keyType = detectPixKeyType(input.pixKey ?? '');
  if (!name) throw new HttpError(400, 'INVALID_BODY', 'Informe o nome do favorecido.');
  if (!keyType)
    throw new HttpError(
      400,
      'INVALID_BODY',
      'Chave Pix inválida (CPF, CNPJ, e-mail, telefone ou aleatória).',
    );
  const pixKey = normalizePixKey(input.pixKey, keyType);
  const city = (input.city ?? 'SAO PAULO').trim().slice(0, 15).toUpperCase() || 'SAO PAULO';
  const id = `rec_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO payment_recipients (id, name, pix_key, key_type, bank_name, city, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(id, name, pixKey, keyType, input.bankName?.trim() || null, city, now);
  return { id, name, pixKey, keyType, bankName: input.bankName?.trim() || null, city, createdAt: now };
}

export function deleteRecipient(db: SqliteDb, id: string): void {
  const info = db.prepare('DELETE FROM payment_recipients WHERE id = ?').run(id);
  if (info.changes === 0) throw new HttpError(404, 'NOT_FOUND', 'Favorecido não encontrado.');
}

export function handleBrCode(input: {
  payload?: string;
  pixKey?: string;
  merchantName?: string;
  merchantCity?: string;
  amountCents?: number | null;
  description?: string | null;
  txId?: string | null;
}): BrCodeResponse {
  if (input.payload && input.payload.trim()) {
    const parsed = parsePixBrCode(input.payload);
    return { payload: input.payload.trim(), ...parsed };
  }
  if (!input.pixKey || !input.merchantName) {
    throw new HttpError(400, 'INVALID_BODY', 'Informe payload BR Code ou pixKey + merchantName.');
  }
  const built = buildPixBrCode({
    pixKey: input.pixKey,
    merchantName: input.merchantName,
    merchantCity: input.merchantCity,
    amountCents: input.amountCents ?? null,
    description: input.description ?? null,
    txId: input.txId ?? null,
  });
  return { payload: built, ...parsePixBrCode(built) };
}

export function createPaymentIntent(
  db: SqliteDb,
  provider: PaymentProvider,
  dailyLimitCents: number,
  today: string,
  input: {
    idempotencyKey?: string;
    kind: PaymentKind;
    amountCents: number;
    description: string;
    sourceAccountId?: string | null;
    recipientName: string;
    recipientKey?: string | null;
    recipientCity?: string | null;
    brcodePayload?: string | null;
  },
): PaymentIntentDto {
  const idempotencyKey = (input.idempotencyKey || crypto.randomUUID()).trim();
  const accNames = new Map(loadAccounts(db, false).map((a) => [a.accountId, friendlyAccountName(a)]));

  // Idempotency return existing intent if key already seen
  const existing = db
    .prepare('SELECT * FROM payment_intents WHERE idempotency_key = ?')
    .get(idempotencyKey) as Record<string, any> | undefined;
  if (existing) return mapPaymentDto(db, existing, accNames);

  const amountCents = Math.round(input.amountCents ?? 0);
  if (amountCents <= 0)
    throw new HttpError(400, 'INVALID_BODY', 'O valor do pagamento deve ser maior que zero.');
  const limitCheck = checkDailyPaymentLimit(getDailyUsedCents(db, today), amountCents, dailyLimitCents);
  if (!limitCheck.allowed) {
    throw new HttpError(
      400,
      'DAILY_LIMIT_EXCEEDED',
      'Este pagamento ultrapassa o limite diário configurado.',
    );
  }

  let recipientName = (input.recipientName ?? '').trim();
  let recipientKey: string | null = input.recipientKey?.trim() || null;
  let recipientKeyType: PixKeyType | null = null;
  let recipientCity = (input.recipientCity ?? 'SAO PAULO').trim().slice(0, 15).toUpperCase() || 'SAO PAULO';
  let brcodePayload = input.brcodePayload?.trim() || null;

  if (input.kind === 'brcode') {
    if (!brcodePayload) throw new HttpError(400, 'INVALID_BODY', 'Informe o código Pix Copia e Cola.');
    const parsed = parsePixBrCode(brcodePayload);
    if (!parsed.valid)
      throw new HttpError(400, 'INVALID_BODY', 'Código Pix BR Code inválido (falha no CRC16).');
    recipientName = recipientName || parsed.merchantName;
    recipientKey = parsed.pixKey;
    recipientKeyType = parsed.keyType;
    recipientCity = parsed.merchantCity || recipientCity;
  } else if (input.kind === 'pix_key') {
    if (!recipientKey) throw new HttpError(400, 'INVALID_BODY', 'Informe a chave Pix.');
    recipientKeyType = detectPixKeyType(recipientKey);
    if (!recipientKeyType) throw new HttpError(400, 'INVALID_BODY', 'Chave Pix inválida.');
    recipientKey = normalizePixKey(recipientKey, recipientKeyType);
    if (!recipientName) throw new HttpError(400, 'INVALID_BODY', 'Informe o nome do favorecido.');
    brcodePayload = buildPixBrCode({
      pixKey: recipientKey,
      merchantName: recipientName,
      merchantCity: recipientCity,
      amountCents,
      description: input.description,
    });
  } else if (!recipientName) {
    recipientName = 'Pagamento de fatura / conta';
  }

  const id = `pay_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO payment_intents (
      id, idempotency_key, provider, kind, status, amount_cents, description,
      source_account_id, recipient_name, recipient_key, recipient_key_type,
      recipient_city, brcode_payload, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    idempotencyKey,
    provider.kind,
    input.kind,
    amountCents,
    (input.description ?? '').trim() || recipientName,
    input.sourceAccountId || null,
    recipientName,
    recipientKey,
    recipientKeyType,
    recipientCity,
    brcodePayload,
    now,
    now,
  );
  recordEvent(db, id, 'user', 'created', { kind: input.kind, amountCents, provider: provider.kind });

  const created = db.prepare('SELECT * FROM payment_intents WHERE id = ?').get(id) as Record<string, any>;
  return mapPaymentDto(db, created, accNames);
}

export async function startPaymentAuthorization(
  db: SqliteDb,
  provider: PaymentProvider,
  dailyLimitCents: number,
  today: string,
  id: string,
): Promise<PaymentIntentDto> {
  const row = db.prepare('SELECT * FROM payment_intents WHERE id = ?').get(id) as
    | Record<string, any>
    | undefined;
  if (!row) throw new HttpError(404, 'NOT_FOUND', 'Pagamento não encontrado.');
  if (!canTransitionPayment(row.status as PaymentStatus, 'awaiting_bank_auth')) {
    throw new HttpError(409, 'INVALID_STATE', 'Este pagamento não pode iniciar autorização no estado atual.');
  }
  const limitCheck = checkDailyPaymentLimit(getDailyUsedCents(db, today), row.amount_cents, dailyLimitCents);
  if (!limitCheck.allowed) {
    throw new HttpError(400, 'DAILY_LIMIT_EXCEEDED', 'Limite diário atingido.');
  }

  const res = await provider.startAuthorization({
    paymentId: row.id,
    idempotencyKey: row.idempotency_key,
    kind: row.kind,
    amountCents: row.amount_cents,
    description: row.description,
    recipientName: row.recipient_name,
    recipientKey: row.recipient_key,
    recipientKeyType: row.recipient_key_type,
    brcodePayload: row.brcode_payload,
  });

  const now = new Date().toISOString();
  db.prepare(
    'UPDATE payment_intents SET external_id = ?, status = ?, auth_url = ?, updated_at = ? WHERE id = ?',
  ).run(res.externalId, res.status, res.authUrl, now, id);
  recordEvent(db, id, 'provider', 'authorization_started', {
    externalId: res.externalId,
    provider: provider.kind,
  });

  const accNames = new Map(loadAccounts(db, false).map((a) => [a.accountId, friendlyAccountName(a)]));
  const updated = db.prepare('SELECT * FROM payment_intents WHERE id = ?').get(id) as Record<string, any>;
  return mapPaymentDto(db, updated, accNames);
}

export function decideMockPayment(
  db: SqliteDb,
  provider: PaymentProvider,
  id: string,
  decision: 'approve' | 'reject',
  today: string,
  thresholds: InsightThresholds,
): PaymentIntentDto {
  if (provider.kind !== 'mock') {
    throw new HttpError(400, 'INVALID_PROVIDER', 'Simulação só está disponível com PAYMENT_PROVIDER=mock.');
  }
  const row = db.prepare('SELECT * FROM payment_intents WHERE id = ?').get(id) as
    | Record<string, any>
    | undefined;
  if (!row) throw new HttpError(404, 'NOT_FOUND', 'Pagamento não encontrado.');
  const target: PaymentStatus = decision === 'approve' ? 'completed' : 'rejected';
  if (!canTransitionPayment(row.status as PaymentStatus, target)) {
    throw new HttpError(409, 'INVALID_STATE', 'Este pagamento não está aguardando autorização.');
  }

  const now = new Date().toISOString();
  let linkedKey: string | null = null;
  if (decision === 'approve') {
    // Reconcile into local checking account if present
    const acc = row.source_account_id
      ? loadAccounts(db, false).find((a) => a.accountId === row.source_account_id)
      : loadAccounts(db, true).find((a) => a.kind === 'BANK');
    if (acc) {
      const txId = `paytx_${row.id}`;
      storeTransactions(
        db,
        acc.accountId,
        [
          {
            id: txId,
            providerId: txId,
            accountId: acc.accountId,
            date: today,
            description: `${row.kind === 'bill' ? 'Pagamento fatura' : 'Pix enviado'} ${row.recipient_name}`,
            amount: -(row.amount_cents / 100),
            type: 'DEBIT',
            status: 'POSTED',
            categoryId: row.kind === 'bill' ? '05100000' : '05070000',
            paymentData: { receiver: { name: row.recipient_name } },
          },
        ],
        today,
        now,
        false,
      );
      const inserted = db.prepare('SELECT local_key FROM transactions WHERE pluggy_id = ?').get(txId) as
        | { local_key: string }
        | undefined;
      linkedKey = inserted?.local_key ?? null;
      db.prepare('UPDATE accounts SET balance_cents = balance_cents - ? WHERE account_id = ?').run(
        row.amount_cents,
        acc.accountId,
      );
      deriveTransactions(db, today);
      computeAndSaveInsights(db, today, thresholds);
    }
    db.prepare(
      `UPDATE payment_intents SET status = 'completed', authorized_at = ?, completed_at = ?, linked_tx_local_key = ?, updated_at = ? WHERE id = ?`,
    ).run(now, now, linkedKey, now, id);
    recordEvent(db, id, 'provider', 'bank_authorized_completed', { linkedTxLocalKey: linkedKey });
  } else {
    db.prepare(
      `UPDATE payment_intents SET status = 'rejected', error_message = 'Recusado pelo usuário no banco simulado.', updated_at = ? WHERE id = ?`,
    ).run(now, id);
    recordEvent(db, id, 'user', 'bank_rejected', null);
  }

  const accNames = new Map(loadAccounts(db, false).map((a) => [a.accountId, friendlyAccountName(a)]));
  const updated = db.prepare('SELECT * FROM payment_intents WHERE id = ?').get(id) as Record<string, any>;
  return mapPaymentDto(db, updated, accNames);
}

export async function refreshPaymentStatus(
  db: SqliteDb,
  provider: PaymentProvider,
  id: string,
): Promise<PaymentIntentDto> {
  const row = db.prepare('SELECT * FROM payment_intents WHERE id = ?').get(id) as
    | Record<string, any>
    | undefined;
  if (!row) throw new HttpError(404, 'NOT_FOUND', 'Pagamento não encontrado.');
  if (row.external_id && ['awaiting_bank_auth', 'authorized'].includes(row.status)) {
    const status = await provider.fetchStatus(row.external_id);
    if (status.status !== row.status && canTransitionPayment(row.status, status.status)) {
      const now = new Date().toISOString();
      db.prepare(
        "UPDATE payment_intents SET status = ?, error_message = ?, updated_at = ?, completed_at = CASE WHEN ? = 'completed' THEN ? ELSE completed_at END WHERE id = ?",
      ).run(status.status, status.errorMessage ?? null, now, status.status, now, id);
      recordEvent(db, id, 'provider', `status_${status.status}`, {
        errorMessage: status.errorMessage ?? null,
      });
    }
  }
  const accNames = new Map(loadAccounts(db, false).map((a) => [a.accountId, friendlyAccountName(a)]));
  const updated = db.prepare('SELECT * FROM payment_intents WHERE id = ?').get(id) as Record<string, any>;
  return mapPaymentDto(db, updated, accNames);
}

export async function cancelPayment(
  db: SqliteDb,
  provider: PaymentProvider,
  id: string,
): Promise<PaymentIntentDto> {
  const row = db.prepare('SELECT * FROM payment_intents WHERE id = ?').get(id) as
    | Record<string, any>
    | undefined;
  if (!row) throw new HttpError(404, 'NOT_FOUND', 'Pagamento não encontrado.');
  if (!canTransitionPayment(row.status as PaymentStatus, 'canceled')) {
    throw new HttpError(409, 'INVALID_STATE', 'Este pagamento já foi finalizado e não pode ser cancelado.');
  }
  if (row.external_id) await provider.cancel(row.external_id);
  db.prepare("UPDATE payment_intents SET status = 'canceled', updated_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    id,
  );
  recordEvent(db, id, 'user', 'canceled', { previousStatus: row.status });
  const accNames = new Map(loadAccounts(db, false).map((a) => [a.accountId, friendlyAccountName(a)]));
  const updated = db.prepare('SELECT * FROM payment_intents WHERE id = ?').get(id) as Record<string, any>;
  return mapPaymentDto(db, updated, accNames);
}

function findMatchingDebitTx(
  db: SqliteDb,
  amountCents: number,
  refDate: string,
  sourceAccountId: string | null,
  excludePaymentId: string,
): string | null {
  const usedKeys = new Set(
    (
      db
        .prepare(
          'SELECT linked_tx_local_key FROM payment_intents WHERE linked_tx_local_key IS NOT NULL AND id != ?',
        )
        .all(excludePaymentId) as Array<{ linked_tx_local_key: string }>
    ).map((r) => r.linked_tx_local_key),
  );

  const candidates = db
    .prepare(
      `SELECT local_key, account_id, date
       FROM transactions
       WHERE is_removed = 0
         AND spend_cents = ?
         AND abs(julianday(date) - julianday(?)) <= 3
       ORDER BY
         CASE WHEN account_id = COALESCE(?, '') THEN 0 ELSE 1 END,
         abs(julianday(date) - julianday(?)) ASC,
         date DESC
       LIMIT 10`,
    )
    .all(amountCents, refDate, sourceAccountId, refDate) as Array<{
    local_key: string;
    account_id: string;
    date: string;
  }>;

  for (const c of candidates) {
    if (!usedKeys.has(c.local_key)) return c.local_key;
  }
  return null;
}

export function markPaymentPaidLocally(db: SqliteDb, id: string, today: string): PaymentIntentDto {
  const row = db.prepare('SELECT * FROM payment_intents WHERE id = ?').get(id) as
    | Record<string, any>
    | undefined;
  if (!row) throw new HttpError(404, 'NOT_FOUND', 'Pagamento não encontrado.');
  if (row.status === 'completed') {
    const accNames = new Map(loadAccounts(db, false).map((a) => [a.accountId, friendlyAccountName(a)]));
    return mapPaymentDto(db, row, accNames);
  }
  if (!['draft', 'awaiting_bank_auth', 'authorized'].includes(row.status)) {
    throw new HttpError(409, 'INVALID_STATE', 'Este pagamento não pode ser marcado como pago neste estado.');
  }

  const now = new Date().toISOString();
  const matchedKey =
    row.linked_tx_local_key ??
    findMatchingDebitTx(db, row.amount_cents, today, row.source_account_id ?? null, id);

  db.prepare(
    `UPDATE payment_intents
     SET status = 'completed',
         completed_at = ?,
         linked_tx_local_key = COALESCE(?, linked_tx_local_key),
         error_message = NULL,
         updated_at = ?
     WHERE id = ?`,
  ).run(now, matchedKey, now, id);
  recordEvent(db, id, 'user', 'user_marked_paid', {
    previousStatus: row.status,
    linkedTxLocalKey: matchedKey,
  });

  const accNames = new Map(loadAccounts(db, false).map((a) => [a.accountId, friendlyAccountName(a)]));
  const updated = db.prepare('SELECT * FROM payment_intents WHERE id = ?').get(id) as Record<string, any>;
  return mapPaymentDto(db, updated, accNames);
}

export function reopenPayment(
  db: SqliteDb,
  id: string,
  targetStatus: 'draft' | 'awaiting_bank_auth' = 'draft',
): PaymentIntentDto {
  const row = db.prepare('SELECT * FROM payment_intents WHERE id = ?').get(id) as
    | Record<string, any>
    | undefined;
  if (!row) throw new HttpError(404, 'NOT_FOUND', 'Pagamento não encontrado.');
  if (!['completed', 'canceled'].includes(row.status)) {
    throw new HttpError(
      409,
      'INVALID_STATE',
      'Apenas pagamentos concluídos manualmente ou cancelados podem ser reabertos.',
    );
  }
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE payment_intents
     SET status = ?,
         completed_at = NULL,
         linked_tx_local_key = NULL,
         updated_at = ?
     WHERE id = ?`,
  ).run(targetStatus, now, id);
  recordEvent(db, id, 'user', 'reopened_undo', { previousStatus: row.status, restoredStatus: targetStatus });

  const accNames = new Map(loadAccounts(db, false).map((a) => [a.accountId, friendlyAccountName(a)]));
  const updated = db.prepare('SELECT * FROM payment_intents WHERE id = ?').get(id) as Record<string, any>;
  return mapPaymentDto(db, updated, accNames);
}

/**
 * Reconciles unlinked recent payments against synced bank transactions (same amount within ±3 days).
 * Promotes draft/awaiting_bank_auth intents to completed once the real bank debit lands.
 */
export function reconcilePendingPayments(db: SqliteDb): number {
  const candidates = db
    .prepare(
      `SELECT id, status, amount_cents, source_account_id, substr(created_at, 1, 10) AS created_day
       FROM payment_intents
       WHERE linked_tx_local_key IS NULL
         AND status IN ('draft', 'awaiting_bank_auth', 'authorized', 'completed')
       ORDER BY created_at DESC
       LIMIT 50`,
    )
    .all() as Array<{
    id: string;
    status: string;
    amount_cents: number;
    source_account_id: string | null;
    created_day: string;
  }>;

  let reconciled = 0;
  const now = new Date().toISOString();
  for (const p of candidates) {
    const matchKey = findMatchingDebitTx(db, p.amount_cents, p.created_day, p.source_account_id, p.id);
    if (!matchKey) continue;
    const nextStatus = p.status === 'completed' ? 'completed' : 'completed';
    db.prepare(
      `UPDATE payment_intents
       SET status = ?,
           linked_tx_local_key = ?,
           completed_at = COALESCE(completed_at, ?),
           updated_at = ?
       WHERE id = ?`,
    ).run(nextStatus, matchKey, now, now, p.id);
    recordEvent(db, p.id, 'system', 'auto_reconciled_sync', {
      linkedTxLocalKey: matchKey,
      previousStatus: p.status,
    });
    reconciled += 1;
  }
  return reconciled;
}
