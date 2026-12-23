import { describe, expect, it } from 'vitest';
import { flatCategories, parseCustomCategories } from '../src/domain/categories.ts';
import { categorize, suggestedRulePattern, validateRulePattern } from '../src/domain/categorize.ts';
import { toBrasiliaDate, toCalendarDate } from '../src/domain/dates.ts';
import { classifyFlow } from '../src/domain/flow.ts';
import { assignLocalKeys, baseLocalKey } from '../src/domain/identity.ts';
import { normalizeSpend, normalizeText, toCents } from '../src/domain/money.ts';
import { detectMovement, pairOwnTransfers } from '../src/domain/movements.ts';
import type { AccountRecord, TxRecord } from '../src/domain/types.ts';

function makeAcc(over: Partial<AccountRecord> = {}): AccountRecord {
  return {
    accountId: 'acc-1',
    itemId: 'item-1',
    kind: 'BANK',
    subtype: 'CHECKING_ACCOUNT',
    name: 'Conta Teste',
    marketingName: null,
    number: '123',
    institution: 'Nubank',
    owner: 'Carlos Eduardo Teste',
    taxNumber: '12345678901',
    currency: 'BRL',
    balanceCents: 100000,
    creditLimitCents: null,
    availableLimitCents: null,
    closeDate: null,
    dueDate: null,
    brand: null,
    level: null,
    lastTxSyncAt: null,
    lastSyncAt: null,
    isRemoved: false,
    autoHidden: false,
    hiddenOverride: null,
    ...over,
  };
}

function makeTx(over: Partial<TxRecord> = {}): TxRecord {
  return {
    localKey: 'k1',
    pluggyId: 'p1',
    providerId: null,
    accountId: 'acc-1',
    date: '2026-11-10',
    description: 'Compra',
    descriptionRaw: null,
    amountOriginalCents: -5000,
    currency: 'BRL',
    type: 'DEBIT',
    status: 'POSTED',
    spendCents: 5000,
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
    categoryId: '99000000',
    categorySource: 'none',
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
    firstSeenAt: '2026-11-10T10:00:00Z',
    lastSeenAt: '2026-11-10T10:00:00Z',
    ...over,
  };
}

describe('money, dates and identity', () => {
  it('converts cents and normalizes sign consistently', () => {
    expect(toCents(123.45)).toBe(12345);
    expect(normalizeSpend('DEBIT', -5000)).toBe(5000);
    expect(normalizeSpend('DEBIT', 5000)).toBe(5000);
    expect(normalizeSpend('CREDIT', 5000)).toBe(-5000);
    expect(normalizeText('Padaria Pão & Café!')).toBe('padaria pao cafe');
  });

  it('keeps civil midnight UTC dates unchanged while shifting real UTC times to BRT', () => {
    expect(toCalendarDate('2026-11-01T00:00:00.000Z')).toBe('2026-11-01');
    expect(toCalendarDate('2026-11-01')).toBe('2026-11-01');
    expect(toBrasiliaDate('2026-11-01T02:00:00.000Z')).toBe('2026-10-31');
    expect(toCalendarDate('2026-11-01T02:00:00.000Z')).toBe('2026-10-31');
  });

  it('assigns deterministic p_, f_ and _2 keys with tie-breaker', () => {
    const pKey = baseLocalKey({
      accountId: 'a1',
      providerId: 'prov-1',
      date: '2026-11-10',
      spendCents: 1000,
      description: 'X',
    });
    expect(pKey.startsWith('p_')).toBe(true);

    const assigned = assignLocalKeys([
      {
        accountId: 'a1',
        providerId: null,
        pluggyId: 'id-b',
        date: '2026-11-10',
        spendCents: 1500,
        description: 'Cafe',
      },
      {
        accountId: 'a1',
        providerId: null,
        pluggyId: 'id-a',
        date: '2026-11-10',
        spendCents: 1500,
        description: 'Cafe',
      },
    ]);
    expect(assigned[1].localKey.startsWith('f_')).toBe(true);
    expect(assigned[1].localKey.endsWith('_2')).toBe(false);
    expect(assigned[0].localKey).toBe(`${assigned[1].localKey}_2`);
  });
});

describe('categories, categorization, movements and flow', () => {
  it('supports custom categories with kind and subcategories under built-in parents', () => {
    const custom = parseCustomCategories([
      { id: '90000000', name: 'Freela', kind: 'income', color: '#2E7D32', icon: 'work', children: [] },
      { id: '01900000', name: 'Bônus', parentId: '01000000', icon: 'star' },
    ]);
    const rows = flatCategories(custom);
    expect(rows.find((r) => r.id === '90000000')?.kind).toBe('income');
    expect(rows.find((r) => r.id === '01900000')?.parentId).toBe('01000000');
  });

  it('enforces categorization precedence and guards debit purchases mislabeled as bill payment', () => {
    const known = new Set(flatCategories().map((c) => c.id));
    const tx = makeTx({
      description: 'Compra no debito via NuPay iFood',
      pluggyCategoryId: '05100000',
    });
    const det = detectMovement(tx, makeAcc(), [], new Map(), [], []);
    expect(det.isMovement).toBe(false);
    expect(det.reviewFlag).toBe('ambiguous_bill_payment');

    const cat = categorize({
      tx,
      accountKind: 'BANK',
      isMovement: det.isMovement,
      movementReason: det.reason,
      manualCategoryId: null,
      rules: [],
      knownIds: known,
      refundCategoryId: null,
    });
    expect(cat.categoryId).toBe('11020000');

    const jcp = makeTx({
      type: 'CREDIT',
      spendCents: -15000,
      description: 'JCP PETR4',
      pluggyCategoryId: '02020000',
    });
    const jcpCat = categorize({
      tx: jcp,
      accountKind: 'BANK',
      isMovement: false,
      movementReason: null,
      manualCategoryId: null,
      rules: [],
      knownIds: known,
      refundCategoryId: null,
    });
    expect(jcpCat.categoryId).toBe('01060000');

    // Custom income category classified as income flow
    const freela = makeTx({ type: 'CREDIT', spendCents: -500000 });
    expect(
      classifyFlow({
        tx: freela,
        account: makeAcc(),
        categoryId: '90000000',
        categoryKind: 'income',
        isMovement: false,
        isDuplicate: false,
        isRefund: false,
        today: '2026-11-20',
      }).flow,
    ).toBe('income');
  });

  it('pairs own transfers across bank accounts and blocks generic rule patterns', () => {
    const a1 = makeAcc({ accountId: 'a1' });
    const a2 = makeAcc({ accountId: 'a2' });
    const t1 = makeTx({
      localKey: 't1',
      accountId: 'a1',
      date: '2026-11-05',
      type: 'DEBIT',
      spendCents: 200000,
    });
    const t2 = makeTx({
      localKey: 't2',
      accountId: 'a2',
      date: '2026-11-06',
      type: 'CREDIT',
      spendCents: -200000,
    });
    const pairs = pairOwnTransfers(
      [t1, t2],
      new Map([
        ['a1', a1],
        ['a2', a2],
      ]),
    );
    expect(pairs.get('t1')).toBe('t2');
    expect(validateRulePattern('pix').allowed).toBe(false);
    expect(validateRulePattern('padaria bella vista').allowed).toBe(true);
    expect(suggestedRulePattern('IFD*Padaria Bella Vista')).toBe('padaria bella vista');
  });
});
