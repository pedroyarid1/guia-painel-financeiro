import { describe, expect, it } from 'vitest';
import { flatCategories } from '../src/domain/categories.ts';
import { detectRecurring, findDuplicateCharges, forecastMonthEnd } from '../src/domain/spending.ts';
import type { CategoryRecord, TxRecord } from '../src/domain/types.ts';

const cats = new Map<string, CategoryRecord>(flatCategories().map((c) => [c.id, c]));

function mkTx(over: Partial<TxRecord>): TxRecord {
  return {
    localKey: Math.random().toString(36).slice(2),
    pluggyId: 'p',
    providerId: null,
    accountId: 'a1',
    date: '2026-11-05',
    description: 'Teste',
    descriptionRaw: null,
    amountOriginalCents: 10000,
    currency: 'BRL',
    type: 'DEBIT',
    status: 'POSTED',
    spendCents: 10000,
    operationType: null,
    pluggyCategoryId: null,
    pluggyCategory: null,
    billId: null,
    billForecastMonth: null,
    installmentNumber: null,
    totalInstallments: null,
    purchaseDate: null,
    mcc: null,
    counterpartName: null,
    counterpartDoc: null,
    statementMonth: '2026-11',
    categoryId: '11010000',
    categorySource: 'pluggy',
    isMovement: false,
    movementReason: null,
    isDuplicate: false,
    duplicateOf: null,
    isRemoved: false,
    removedAt: null,
    inTotals: true,
    flow: 'expense',
    refundOf: null,
    isNew: false,
    reviewFlag: null,
    searchText: null,
    firstSeenAt: '2026-11-05T10:00:00Z',
    lastSeenAt: '2026-11-05T10:00:00Z',
    ...over,
  };
}

describe('spending forecast, recurring and duplicate charges', () => {
  it('does not double-count prior-month purchases under basis=bill in forecastMonthEnd', () => {
    const txs = [
      // Historical closed bill 2026-10: purchases made in September
      mkTx({ statementMonth: '2026-10', date: '2026-09-15', spendCents: 100000 }),
      mkTx({ statementMonth: '2026-10', date: '2026-09-25', spendCents: 100000 }),
      // Current bill 2026-11 on day 5: already has 200000 spent
      mkTx({ statementMonth: '2026-11', date: '2026-10-20', spendCents: 200000 }),
    ];
    const forecast = forecastMonthEnd(txs, '2026-11', '2026-11-05', 200000, 'bill', cats);
    // September purchases (15 and 25) are <= cutoff 2026-10-05, so remainingAvg MUST be 0!
    expect(forecast).toBe(200000);
  });

  it('ignores future and parcelled transactions in detectRecurring', () => {
    const txs = [
      mkTx({ description: 'Netflix', date: '2026-09-05', spendCents: 4990 }),
      mkTx({ description: 'Netflix', date: '2026-10-05', spendCents: 4990 }),
      mkTx({ description: 'Netflix', date: '2026-11-05', spendCents: 5990 }),
      mkTx({
        description: 'TV Loja PARC 01/10',
        date: '2026-10-05',
        spendCents: 30000,
        totalInstallments: 10,
      }),
      mkTx({
        description: 'TV Loja PARC 02/10',
        date: '2026-11-05',
        spendCents: 30000,
        totalInstallments: 10,
      }),
      mkTx({ description: 'Futuro Nubank', date: '2026-12-05', spendCents: 9900 }),
      mkTx({ description: 'Futuro Nubank', date: '2027-01-05', spendCents: 9900 }),
    ];
    const rec = detectRecurring(txs, '2026-11-10', 5);
    expect(rec).toHaveLength(1);
    expect(rec[0].description).toBe('Netflix');
    expect(rec[0].status).toBe('increased');
  });

  it('detects duplicate consumption charges while suppressing refunded ones', () => {
    const txs = [
      mkTx({ localKey: 'd1', description: 'Padaria Sol', date: '2026-11-08', spendCents: 4500 }),
      mkTx({ localKey: 'd2', description: 'Padaria Sol', date: '2026-11-09', spendCents: 4500 }),
      mkTx({ localKey: 'r1', description: 'Cafe Lua', date: '2026-11-07', spendCents: 3200 }),
      mkTx({ localKey: 'r2', description: 'Cafe Lua', date: '2026-11-08', spendCents: 3200 }),
      mkTx({
        localKey: 'rf',
        description: 'Estorno Cafe Lua',
        date: '2026-11-09',
        type: 'CREDIT',
        spendCents: -3200,
      }),
    ];
    const dupes = findDuplicateCharges(txs, '2026-11-10', 3, 35);
    expect(dupes).toHaveLength(1);
    expect(dupes[0].merchant).toBe('Padaria Sol');
  });
});
