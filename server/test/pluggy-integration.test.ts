import { describe, expect, it, vi } from 'vitest';
import { loadInsightThresholds } from '../src/config.ts';
import { openDatabase } from '../src/db/index.ts';
import { loadInvestments } from '../src/db/rows.ts';
import { toCalendarDate } from '../src/domain/dates.ts';
import { groupPositions } from '../src/domain/investments.ts';
import {
  mapPluggyStatus,
  PluggyPaymentProvider,
  type PluggyPaymentsClientLike,
} from '../src/payments/pluggy-provider.ts';
import { normalizePluggyDates, type PluggyClientLike, PluggyDataSource } from '../src/sources/pluggy.ts';
import { runSync } from '../src/sync/sync.ts';

describe('Pluggy SDK 0.98 date handling', () => {
  it('preserves midnight-UTC Date instances as civil dates without shifting to the previous day', () => {
    expect(toCalendarDate(new Date('2026-12-10T00:00:00.000Z'))).toBe('2026-12-10');
    expect(toCalendarDate('2026-12-10T00:00:00.000Z')).toBe('2026-12-10');
    expect(toCalendarDate('2026-12-10')).toBe('2026-12-10');
    // Real timestamp 01:30 UTC is 22:30 the previous day in UTC-3 (Brasília)
    expect(toCalendarDate(new Date('2026-12-10T01:30:00.000Z'))).toBe('2026-12-09');
    expect(toCalendarDate(new Date('invalid'))).toBe('1970-01-01');
  });

  it('recursively converts Date instances to ISO strings', () => {
    const out = normalizePluggyDates({
      date: new Date('2026-12-10T00:00:00.000Z'),
      nested: [{ dueDate: new Date('2026-12-20T00:00:00.000Z') }],
      keep: 'text',
    });
    expect(out).toEqual({
      date: '2026-12-10T00:00:00.000Z',
      nested: [{ dueDate: '2026-12-20T00:00:00.000Z' }],
      keep: 'text',
    });
  });
});

describe('PluggyDataSource end-to-end sync with real SDK shapes', () => {
  it('infers MeuPluggy bank, paginates bills & 152 Caixinhas, converts USD spend, and skips failing /investments gracefully', async () => {
    const caixinhas = Array.from({ length: 152 }, (_, i) => ({
      id: `inv-cx-${i + 1}`,
      itemId: 'item-nu',
      name: 'CDB Caixinha Reserva',
      type: 'FIXED_INCOME',
      subtype: 'CDB',
      issuer: 'NU FINANCEIRA S.A.',
      balance: 100,
      amount: 100,
      rate: 100,
      rateType: 'CDI',
      dueDate: new Date(`2028-01-${String((i % 28) + 1).padStart(2, '0')}T00:00:00.000Z`),
      issueDate: new Date('2026-01-15T00:00:00.000Z'),
      status: 'ACTIVE',
      date: new Date('2026-12-20T00:00:00.000Z'),
    }));

    const withdrawnInv = {
      id: 'inv-old',
      itemId: 'item-nu',
      name: 'CDB Antigo Resgatado',
      type: 'FIXED_INCOME',
      subtype: 'CDB',
      issuer: 'NU FINANCEIRA S.A.',
      balance: 0,
      status: 'TOTAL_WITHDRAWAL',
      date: new Date('2025-05-01T00:00:00.000Z'),
    };

    const fetchAllInvestmentTransactions = vi.fn(async (invId: string) => [
      {
        id: `mov-${invId}`,
        date: new Date('2026-01-15T00:00:00.000Z'),
        type: 'BUY',
        amount: 100,
        description: 'Aplicação',
      },
    ]);

    const fakeClient: PluggyClientLike = {
      async fetchItem(id: string) {
        if (id === 'item-nu') {
          return {
            id: 'item-nu',
            connector: { name: 'MeuPluggy' },
            status: 'UPDATED',
            executionStatus: 'SUCCESS',
            lastUpdatedAt: new Date('2026-12-22T12:00:00.000Z'),
            consentExpiresAt: new Date('2027-12-22T00:00:00.000Z'),
          };
        }
        return {
          id: 'item-checking',
          connector: { name: 'MeuPluggy' },
          status: 'UPDATED',
          executionStatus: 'SUCCESS',
          lastUpdatedAt: new Date('2026-12-22T12:00:00.000Z'),
          consentExpiresAt: new Date('2027-12-22T00:00:00.000Z'),
        };
      },
      async fetchAccounts(itemId: string) {
        if (itemId === 'item-nu') {
          return {
            results: [
              {
                id: 'acc-nu-bank',
                itemId: 'item-nu',
                type: 'BANK',
                subtype: 'CHECKING_ACCOUNT',
                name: 'Nu Pagamentos S.A.',
                balance: 2500.5,
                currencyCode: 'BRL',
              },
              {
                id: 'acc-nu-card',
                itemId: 'item-nu',
                type: 'CREDIT',
                subtype: 'CREDIT_CARD',
                name: 'ultraviolet-black',
                balance: 540.25,
                currencyCode: 'BRL',
                creditData: {
                  creditLimit: 10000,
                  availableCreditLimit: 9459.75,
                  balanceCloseDate: null,
                  balanceDueDate: new Date('2026-12-10T00:00:00.000Z'),
                  brand: 'MASTERCARD',
                  level: 'BLACK',
                },
              },
            ],
          };
        }
        return {
          results: [
            {
              id: 'acc-inter-bank',
              itemId: 'item-checking',
              type: 'BANK',
              subtype: 'CHECKING_ACCOUNT',
              name: 'Banco Inter S.A.',
              balance: 1200,
              currencyCode: 'BRL',
            },
          ],
        };
      },
      async fetchAllTransactions(accountId: string) {
        if (accountId === 'acc-nu-card') {
          return [
            {
              id: 'tx-usd-1',
              providerId: null,
              accountId,
              date: new Date('2026-12-05T15:00:00.000Z'),
              description: 'OPENAI *CHATGPT SUBSCR',
              amount: 20,
              amountInAccountCurrency: 118.4,
              currencyCode: 'USD',
              type: 'DEBIT',
              status: 'POSTED',
              creditCardMetadata: {
                billId: 'bill-2',
                billForecastDate: '2026-12',
              },
            },
          ];
        }
        return [
          {
            id: `tx-bank-${accountId}`,
            providerId: null,
            accountId,
            date: new Date('2026-12-02T14:00:00.000Z'),
            description: 'Supermercado Central',
            amount: -150,
            currencyCode: 'BRL',
            type: 'DEBIT',
            status: 'POSTED',
          },
        ];
      },
      async fetchCreditCardBills(_accountId: string, options) {
        const page = options?.page ?? 1;
        if (page === 1) {
          return {
            page: 1,
            totalPages: 2,
            results: [
              {
                id: 'bill-1',
                dueDate: new Date('2026-11-10T00:00:00.000Z'),
                closingDate: new Date('2026-11-03T00:00:00.000Z'),
                totalAmount: 420.1,
              },
            ],
          };
        }
        return {
          page: 2,
          totalPages: 2,
          results: [
            {
              id: 'bill-2',
              dueDate: new Date('2026-12-10T00:00:00.000Z'),
              closingDate: new Date('2026-12-03T00:00:00.000Z'),
              totalAmount: 540.25,
            },
          ],
        };
      },
      async fetchInvestments(itemId: string, _type, options) {
        if (itemId === 'item-checking') {
          const err = new Error('Forbidden: investments product disabled') as Error & {
            response: { statusCode: number };
          };
          err.response = { statusCode: 403 };
          throw err;
        }
        const page = options?.page ?? 1;
        if (page === 1) {
          return { page: 1, totalPages: 2, results: caixinhas.slice(0, 100) };
        }
        return { page: 2, totalPages: 2, results: [...caixinhas.slice(100), withdrawnInv] };
      },
      fetchAllInvestmentTransactions,
    };

    const source = new PluggyDataSource('', '', ['item-nu', 'item-checking'], fakeClient);
    const db = openDatabase(':memory:');
    const result = await runSync(db, source, {
      today: '2026-12-22',
      thresholds: loadInsightThresholds(),
      skipMarket: true,
    });

    expect(result.error).toBeNull();
    expect(result.summary?.accounts).toBe(3);

    // Institution inferred from account names (not "MeuPluggy")
    const nuItem = db
      .prepare("SELECT institution, alert_kind FROM items WHERE item_id = 'item-nu'")
      .get() as {
      institution: string;
      alert_kind: string | null;
    };
    expect(nuItem.institution).toBe('Nubank');
    expect(nuItem.alert_kind).toBeNull();

    const checkingItem = db
      .prepare("SELECT institution, alert_kind FROM items WHERE item_id = 'item-checking'")
      .get() as { institution: string; alert_kind: string | null };
    expect(checkingItem.institution).toBe('Inter');
    expect(checkingItem.alert_kind).toBeNull(); // no false empty_read alert

    // Credit card bills paginated across 2 pages with exact civil due dates (no -1 day shift)
    const bills = db
      .prepare('SELECT bill_id, due_date, closing_date FROM bills ORDER BY bill_id')
      .all() as Array<{
      bill_id: string;
      due_date: string;
      closing_date: string;
    }>;
    expect(bills).toEqual([
      { bill_id: 'bill-1', due_date: '2026-11-10', closing_date: '2026-11-03' },
      { bill_id: 'bill-2', due_date: '2026-12-10', closing_date: '2026-12-03' },
    ]);

    // USD credit card charge uses amountInAccountCurrency (BRL) for spend_cents and preserves USD original
    const usdTx = db
      .prepare(
        "SELECT currency, amount_original_cents, spend_cents FROM transactions WHERE pluggy_id = 'tx-usd-1'",
      )
      .get() as { currency: string; amount_original_cents: number; spend_cents: number };
    expect(usdTx.currency).toBe('USD');
    expect(usdTx.amount_original_cents).toBe(2000);
    expect(usdTx.spend_cents).toBe(11840);

    // 152 Nubank Caixinhas grouped into 1 active position; TOTAL_WITHDRAWAL excluded from active list and tx fetch
    const activeInvestments = loadInvestments(db, true);
    expect(activeInvestments).toHaveLength(152);
    const grouped = groupPositions(activeInvestments);
    expect(grouped).toHaveLength(1);
    expect(grouped[0].count).toBe(152);
    expect(grouped[0].name).toBe('Caixinhas do Nubank');
    expect(grouped[0].dueDate).toBeNull();
    expect(fetchAllInvestmentTransactions).toHaveBeenCalledTimes(152);
    expect(fetchAllInvestmentTransactions).not.toHaveBeenCalledWith('inv-old');

    db.close();
  });

  it('fails fast with a clear pt-BR error when credentials are missing without override', () => {
    expect(() => new PluggyDataSource('', '', ['item-1'])).toThrow(/PLUGGY_CLIENT_ID/);
  });
});

describe('PluggyPaymentProvider aligned with pluggy-sdk 0.98', () => {
  it('maps all Pluggy payment statuses accurately', () => {
    expect(mapPluggyStatus('COMPLETED')).toBe('completed');
    expect(mapPluggyStatus('SETTLED')).toBe('completed');
    expect(mapPluggyStatus('AUTHORIZED')).toBe('authorized');
    expect(mapPluggyStatus('SCHEDULED')).toBe('authorized');
    expect(mapPluggyStatus('ERROR')).toBe('rejected');
    expect(mapPluggyStatus('REFUND_ERROR')).toBe('rejected');
    expect(mapPluggyStatus('FAILED')).toBe('rejected');
    expect(mapPluggyStatus('EXPIRED')).toBe('expired');
    expect(mapPluggyStatus('CANCELED')).toBe('canceled');
    expect(mapPluggyStatus('CANCELLED')).toBe('canceled');
    expect(mapPluggyStatus('REFUNDED')).toBe('canceled');
    expect(mapPluggyStatus('CREATED')).toBe('awaiting_bank_auth');
    expect(mapPluggyStatus('WAITING_PAYER_AUTHORIZATION')).toBe('awaiting_bank_auth');
    expect(mapPluggyStatus('IN_PROGRESS')).toBe('awaiting_bank_auth');
  });

  it('handles brcode via createPixQrPaymentRequest and pix_key via recipient + request in sandbox mode', async () => {
    const fakePayments: PluggyPaymentsClientLike = {
      createPixQrPaymentRequest: vi.fn(async () => ({
        id: 'pr-qr-1',
        paymentUrl: 'https://pay.pluggy.ai/pr-qr-1',
        status: 'CREATED',
      })),
      createPaymentRecipient: vi.fn(async () => ({ id: 'rec-1' })),
      createPaymentRequest: vi.fn(async () => ({
        id: 'pr-key-1',
        paymentUrl: 'https://pay.pluggy.ai/pr-key-1',
        status: 'WAITING_PAYER_AUTHORIZATION',
      })),
      fetchPaymentRequest: vi.fn(async (id: string) => ({
        status: id === 'pr-err' ? 'ERROR' : 'COMPLETED',
      })),
      deletePaymentRequest: vi.fn(async () => {}),
    };

    const provider = new PluggyPaymentProvider('cid', 'csec', {
      isSandbox: true,
      paymentsClient: fakePayments,
    });

    const qrRes = await provider.startAuthorization({
      paymentId: 'pay_1',
      idempotencyKey: 'idem-1',
      kind: 'brcode',
      amountCents: 15000,
      description: 'QR teste',
      recipientName: 'Loja',
      recipientKey: null,
      recipientKeyType: null,
      brcodePayload: '000201010211',
    });
    expect(qrRes).toEqual({
      externalId: 'pr-qr-1',
      status: 'awaiting_bank_auth',
      authUrl: 'https://pay.pluggy.ai/pr-qr-1',
    });
    expect(fakePayments.createPixQrPaymentRequest).toHaveBeenCalledWith({
      pixQrCode: '000201010211',
      isSandbox: true,
    });

    const keyRes = await provider.startAuthorization({
      paymentId: 'pay_2',
      idempotencyKey: 'idem-2',
      kind: 'pix_key',
      amountCents: 2599,
      description: 'Almoço',
      recipientName: 'João',
      recipientKey: 'joao@example.com',
      recipientKeyType: 'email',
      brcodePayload: null,
    });
    expect(keyRes.externalId).toBe('pr-key-1');
    expect(fakePayments.createPaymentRecipient).toHaveBeenCalledWith({ pixKey: 'joao@example.com' });
    expect(fakePayments.createPaymentRequest).toHaveBeenCalledWith({
      amount: 25.99,
      description: 'Almoço',
      recipientId: 'rec-1',
      clientPaymentId: 'pay_2',
      isSandbox: true,
    });

    expect(await provider.fetchStatus('pr-key-1')).toEqual({
      status: 'completed',
      errorMessage: null,
    });
    expect(await provider.fetchStatus('pr-err')).toEqual({
      status: 'rejected',
      errorMessage: 'Pagamento recusado ou com erro na instituição.',
    });

    await provider.cancel('pr-key-1');
    expect(fakePayments.deletePaymentRequest).toHaveBeenCalledWith('pr-key-1');
  });

  it('wraps HTTP 403 errors with a helpful pt-BR message mentioning free local BR Code Pix', async () => {
    const fakePayments: PluggyPaymentsClientLike = {
      createPixQrPaymentRequest: vi.fn(async () => {
        const err = new Error('Response code 403 (Forbidden)') as Error & {
          response: { statusCode: number };
        };
        err.response = { statusCode: 403 };
        throw err;
      }),
      createPaymentRecipient: vi.fn(),
      createPaymentRequest: vi.fn(),
      fetchPaymentRequest: vi.fn(),
      deletePaymentRequest: vi.fn(),
    };

    const provider = new PluggyPaymentProvider('cid', 'csec', { paymentsClient: fakePayments });
    await expect(
      provider.startAuthorization({
        paymentId: 'pay_403',
        idempotencyKey: 'idem-403',
        kind: 'brcode',
        amountCents: 1000,
        description: 'Teste 403',
        recipientName: 'Teste',
        recipientKey: null,
        recipientKeyType: null,
        brcodePayload: '000201',
      }),
    ).rejects.toThrow(/HTTP 403.*Pix Copia e Cola/i);
  });
});
