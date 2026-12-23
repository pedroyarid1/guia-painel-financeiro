import { describe, expect, it } from 'vitest';
import { openDatabase } from '../src/db/index.ts';
import {
  buildPixBrCode,
  canTransitionPayment,
  checkDailyPaymentLimit,
  crc16Ccitt,
  detectPixKeyType,
  normalizePixKey,
  parsePixBrCode,
} from '../src/domain/payments.ts';
import { MockPaymentProvider } from '../src/payments/mock-provider.ts';
import {
  createPaymentIntent,
  markPaymentPaidLocally,
  reconcilePendingPayments,
  reopenPayment,
} from '../src/services/payments.ts';
import { storeTransactions } from '../src/sync/sync.ts';

describe('payments domain (Pix BR Code EMVCo & controls)', () => {
  it('detects and normalizes all Brazilian Pix key types', () => {
    expect(detectPixKeyType('123.456.789-01')).toBe('cpf');
    expect(normalizePixKey('123.456.789-01', 'cpf')).toBe('12345678901');
    expect(detectPixKeyType('12.345.678/0001-99')).toBe('cnpj');
    expect(detectPixKeyType('Teste@Exemplo.com')).toBe('email');
    expect(normalizePixKey('Teste@Exemplo.com', 'email')).toBe('teste@exemplo.com');
    expect(detectPixKeyType('(11) 98765-4321')).toBe('phone');
    expect(normalizePixKey('(11) 98765-4321', 'phone')).toBe('+5511987654321');
    expect(detectPixKeyType('550e8400-e29b-41d4-a716-446655440000')).toBe('evp');
  });

  it('builds and parses official BR Code Pix with valid CRC16-CCITT', () => {
    expect(crc16Ccitt('123456789')).toBe('29B1'); // Standard CRC16-CCITT-FALSE vector

    const payload = buildPixBrCode({
      pixKey: 'pagamentos@exemplo.com.br',
      merchantName: 'Padaria Central LTDA',
      merchantCity: 'São Paulo',
      amountCents: 18740,
      txId: 'PEDIDO123',
      description: 'Cafe e pao',
    });
    const parsed = parsePixBrCode(payload);
    expect(parsed.valid).toBe(true);
    expect(parsed.pixKey).toBe('pagamentos@exemplo.com.br');
    expect(parsed.amountCents).toBe(18740);
    expect(parsed.txId).toBe('PEDIDO123');
    expect(parsed.merchantCity).toBe('SAO PAULO');

    // Tampered payload must fail CRC verification
    const tampered = `${payload.slice(0, -1)}${payload.endsWith('0') ? '1' : '0'}`;
    expect(parsePixBrCode(tampered).valid).toBe(false);
  });

  it('enforces valid state transitions and daily spending ceiling', () => {
    expect(canTransitionPayment('draft', 'awaiting_bank_auth')).toBe(true);
    expect(canTransitionPayment('draft', 'completed')).toBe(false);
    expect(canTransitionPayment('completed', 'canceled')).toBe(false);

    expect(checkDailyPaymentLimit(400000, 100000, 500000).allowed).toBe(true);
    expect(checkDailyPaymentLimit(400000, 100001, 500000).allowed).toBe(false);
  });

  it('supports marking a Pix draft paid locally, real Undo reopen, and auto-reconciliation on sync', () => {
    const db = openDatabase(':memory:');
    db.prepare("INSERT INTO items (item_id, institution) VALUES ('i1', 'Nubank')").run();
    db.prepare(
      "INSERT INTO accounts (account_id, item_id, kind, name, institution) VALUES ('a1', 'i1', 'BANK', 'Conta', 'Nubank')",
    ).run();

    const provider = new MockPaymentProvider();
    const today = '2026-12-23';
    const intent = createPaymentIntent(db, provider, 500000, today, {
      idempotencyKey: 'idem-reconcile-1',
      kind: 'pix_key',
      amountCents: 12550,
      description: 'Aluguel vaga',
      sourceAccountId: 'a1',
      recipientName: 'Carlos Silva',
      recipientKey: 'carlos@exemplo.com',
    });
    expect(intent.status).toBe('draft');
    expect(intent.brcodePayload).toBeTruthy();

    // Mark paid before bank transaction lands -> completed without linked tx
    const paid = markPaymentPaidLocally(db, intent.id, today);
    expect(paid.status).toBe('completed');
    expect(paid.linkedTxLocalKey).toBeNull();
    expect(paid.events.some((e) => e.eventType === 'user_marked_paid')).toBe(true);

    // Undo reopen restores draft
    const reopened = reopenPayment(db, intent.id, 'draft');
    expect(reopened.status).toBe('draft');
    expect(reopened.completedAt).toBeNull();

    // Sync lands real bank debit with matching amount on same day -> auto-reconciles & promotes to completed
    db.prepare("UPDATE payment_intents SET created_at = '2026-12-23T10:00:00.000Z' WHERE id = ?").run(
      intent.id,
    );
    storeTransactions(
      db,
      'a1',
      [
        {
          id: 'bank-pix-99',
          providerId: 'prov-pix-99',
          accountId: 'a1',
          date: '2026-12-23',
          description: 'Pix enviado Carlos Silva',
          amount: -125.5,
          type: 'DEBIT',
          status: 'POSTED',
        },
      ],
      '2026-12-01',
      '2026-12-23T12:00:00.000Z',
      false,
    );

    const reconciledCount = reconcilePendingPayments(db);
    expect(reconciledCount).toBe(1);
    const finalRow = db
      .prepare('SELECT status, linked_tx_local_key FROM payment_intents WHERE id = ?')
      .get(intent.id) as { status: string; linked_tx_local_key: string | null };
    expect(finalRow.status).toBe('completed');
    expect(finalRow.linked_tx_local_key).toMatch(/^p_/);

    db.close();
  });
});
