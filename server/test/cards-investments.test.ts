import { describe, expect, it } from 'vitest';
import { cycleFromBills, findFullPurchaseDuplicates, projectInstallments } from '../src/domain/cards.ts';
import { computePerformanceTwr, groupPositions, isFgcEligible } from '../src/domain/investments.ts';
import type { AccountRecord, BillRecord, InvestmentRecord, TxRecord } from '../src/domain/types.ts';

const card: AccountRecord = {
  accountId: 'c1',
  itemId: 'i1',
  kind: 'CREDIT',
  subtype: 'CREDIT_CARD',
  name: 'Cartão XP',
  marketingName: null,
  number: '1111',
  institution: 'XP',
  owner: null,
  taxNumber: null,
  currency: 'BRL',
  balanceCents: 300000,
  creditLimitCents: 1000000,
  availableLimitCents: 700000,
  closeDate: null,
  dueDate: '2026-11-10',
  brand: 'VISA',
  level: 'INFINITE',
  lastTxSyncAt: null,
  lastSyncAt: null,
  isRemoved: false,
  autoHidden: false,
  hiddenOverride: null,
};

function tx(over: Partial<TxRecord>): TxRecord {
  return {
    localKey: 'k',
    pluggyId: 'p',
    providerId: null,
    accountId: 'c1',
    date: '2026-10-15',
    description: 'Loja X',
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
    categoryId: '08020000',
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
    firstSeenAt: '2026-10-15T10:00:00Z',
    lastSeenAt: '2026-10-15T10:00:00Z',
    ...over,
  };
}

describe('cards and investments domain', () => {
  it('estimates cycle when balanceCloseDate is null', () => {
    const bills: BillRecord[] = [
      {
        billId: 'b1',
        accountId: 'c1',
        closingDate: '2026-08-03',
        dueDate: '2026-08-10',
        totalCents: 100000,
        minimumCents: null,
        financeChargesCents: 0,
      },
      {
        billId: 'b2',
        accountId: 'c1',
        closingDate: '2026-09-03',
        dueDate: '2026-09-10',
        totalCents: 120000,
        minimumCents: null,
        financeChargesCents: 0,
      },
      {
        billId: 'b3',
        accountId: 'c1',
        closingDate: '2026-10-03',
        dueDate: '2026-10-10',
        totalCents: 110000,
        minimumCents: null,
        financeChargesCents: 0,
      },
    ];
    const cycle = cycleFromBills('2026-10-20', bills);
    expect(cycle.estimated).toBe(true);
    expect(cycle.dueDate).toBe('2026-11-10');
    expect(cycle.closingDate).toBe('2026-11-03');
  });

  it('detects full-purchase duplicates and avoids double-projecting posted installments', () => {
    const map = new Map([['c1', card]]);
    const full = tx({ localKey: 'full', description: 'Notebook XP', spendCents: 300000, date: '2026-10-10' });
    const p1 = tx({
      localKey: 'p1',
      description: 'Notebook XP PARC 01/03',
      spendCents: 100000,
      date: '2026-10-10',
      purchaseDate: '2026-10-10',
      statementMonth: '2026-11',
      billId: 'b1',
      installmentNumber: 1,
      totalInstallments: 3,
    });
    const p2 = tx({
      localKey: 'p2',
      description: 'Notebook XP PARC 02/03',
      spendCents: 100000,
      date: '2026-11-10',
      purchaseDate: '2026-10-10',
      statementMonth: '2026-12',
      installmentNumber: 2,
      totalInstallments: 3,
    });
    const dupes = findFullPurchaseDuplicates([full, p1, p2], map);
    expect(dupes.has('full')).toBe(true);

    const proj = projectInstallments([p1, p2], map, '2026-11', 4);
    expect(proj[0].postedCents).toBe(100000);
    expect(proj[1].postedCents).toBe(100000);
    expect(proj[1].projectedCents).toBe(0);
    expect(proj[2].projectedCents).toBe(100000);
    expect(proj[3].totalCents).toBe(0);
  });

  it('groups Nubank caixinhas without dueDate and checks FGC eligibility strictly', () => {
    const mkInv = (id: string, dueDate: string, balanceCents: number): InvestmentRecord => ({
      investmentId: id,
      itemId: 'i1',
      name: 'RDB Caixinha Reserva',
      type: 'FIXED_INCOME',
      subtype: 'RDB',
      assetClass: 'Renda fixa',
      code: null,
      isin: null,
      issuer: 'Nu Financeira',
      institution: 'Nubank',
      balanceCents,
      amountCents: balanceCents,
      amountOriginalCents: null,
      quantity: null,
      unitValue: null,
      rate: 100,
      rateType: 'CDI',
      fixedAnnualRate: null,
      dueDate,
      issueDate: null,
      purchaseDate: null,
      taxExempt: false,
      status: 'ACTIVE',
      referenceDate: '2026-11-10',
      isRemoved: false,
      lastSyncAt: null,
    });
    const groups = groupPositions([mkInv('1', '2027-01-01', 10000), mkInv('2', '2028-01-01', 20000)]);
    expect(groups).toHaveLength(1);
    expect(groups[0].name).toBe('Caixinhas do Nubank');
    expect(groups[0].dueDate).toBeNull();
    expect(groups[0].balanceCents).toBe(30000);
    expect(isFgcEligible({ type: 'FIXED_INCOME', subtype: 'CDB', name: 'CDB Banco X' })).toBe(true);
    expect(isFgcEligible({ type: 'FIXED_INCOME', subtype: 'CRI', name: 'CRI Construtora' })).toBe(false);
    expect(isFgcEligible({ type: 'MUTUAL_FUND', subtype: 'MULTIMARKET_FUND', name: 'Fundo X' })).toBe(false);
  });

  it('hardens TWR against newly-added broker after t0 and compounds CDI across gaps', () => {
    const snaps = [
      { investmentId: 'a', date: '2026-11-01', balanceCents: 100000, amountCents: 100000, quantity: null },
      { investmentId: 'a', date: '2026-11-04', balanceCents: 100300, amountCents: 100300, quantity: null },
      {
        investmentId: 'new-broker',
        date: '2026-11-04',
        balanceCents: 50000,
        amountCents: 50000,
        quantity: null,
      },
    ];
    const benches = [
      { series: 'cdi', date: '2026-11-02', value: 0.1 },
      { series: 'cdi', date: '2026-11-03', value: 0.1 },
      { series: 'cdi', date: '2026-11-04', value: 0.1 },
    ];
    const twr = computePerformanceTwr(snaps, [], benches);
    expect(twr).toHaveLength(2);
    // Only the 0.3% organic gain counts — the 500.00 new investment is treated as implicit inflow!
    expect(twr[1].portfolio).toBeCloseTo(100.3, 1);
    expect(twr[1].cdi).toBeCloseTo(100.3, 1);
  });
});
