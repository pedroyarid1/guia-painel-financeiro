import { describe, expect, it } from 'vitest';
import { loadInsightThresholds } from '../src/config.ts';
import { openDatabase } from '../src/db/index.ts';
import { getCards } from '../src/services/cards.ts';
import { getConnections } from '../src/services/connections.ts';
import { getInvestments } from '../src/services/investments.ts';
import type { DataSource, ItemBundle } from '../src/sources/types.ts';
import { runSync } from '../src/sync/sync.ts';

describe('real MeuPluggy proxy shape handling', () => {
  it('infers real institution, hides ghost/twin accounts, estimates card cycle, filters TOTAL_WITHDRAWAL and groups Caixinhas', async () => {
    const db = openDatabase(':memory:');
    const today = '2026-11-18';
    const proxySource: DataSource = {
      kind: 'pluggy',
      listItemIds: () => ['meupluggy-nubank'],
      async fetchItemBundle(): Promise<ItemBundle> {
        return {
          item: {
            id: 'meupluggy-nubank',
            connector: { name: 'MeuPluggy' },
            status: 'UPDATED',
            lastUpdatedAt: `${today}T10:00:00Z`,
          },
          accounts: [
            {
              id: 'nu-cc',
              itemId: 'meupluggy-nubank',
              type: 'BANK',
              subtype: 'CHECKING_ACCOUNT',
              name: 'Nu Pagamentos S.A.',
              number: '12345-6',
              balance: 5000,
            },
            {
              id: 'nu-cc-twin-empty',
              itemId: 'meupluggy-nubank',
              type: 'BANK',
              subtype: 'CHECKING_ACCOUNT',
              name: 'Nu Pagamentos S.A.',
              number: '12345-6',
              balance: 0,
            },
            {
              id: 'nu-card',
              itemId: 'meupluggy-nubank',
              type: 'CREDIT',
              subtype: 'CREDIT_CARD',
              name: 'ultraviolet-black',
              balance: 1200,
              creditData: {
                creditLimit: 10000,
                availableCreditLimit: 8800,
                balanceCloseDate: null,
                balanceDueDate: '2026-11-09',
              },
            },
          ],
          bills: [
            {
              id: 'b1',
              accountId: 'nu-card',
              dueDate: '2026-09-09',
              closingDate: '2026-09-02',
              totalAmount: 900,
            },
            {
              id: 'b2',
              accountId: 'nu-card',
              dueDate: '2026-10-09',
              closingDate: '2026-10-02',
              totalAmount: 1050,
            },
            {
              id: 'b3',
              accountId: 'nu-card',
              dueDate: '2026-11-09',
              closingDate: '2026-11-02',
              totalAmount: 1100,
            },
          ],
          transactionsByAccount: new Map([
            [
              'nu-cc',
              [
                {
                  id: 't1',
                  accountId: 'nu-cc',
                  date: '2026-11-01T00:00:00.000Z',
                  description: 'Salario',
                  amount: 8000,
                  type: 'CREDIT',
                  categoryId: '01010000',
                },
              ],
            ],
            ['nu-cc-twin-empty', []],
            [
              'nu-card',
              [
                {
                  id: 'c1',
                  accountId: 'nu-card',
                  date: '2026-11-10',
                  description: 'Restaurante',
                  amount: 150,
                  type: 'DEBIT',
                  categoryId: '11010000',
                },
              ],
            ],
          ]),
          investments: [
            {
              id: 'cx1',
              itemId: 'meupluggy-nubank',
              name: 'RDB Resgate',
              type: 'FIXED_INCOME',
              subtype: 'RDB',
              issuer: 'NU FINANCEIRA',
              rate: 100,
              rateType: 'CDI',
              balance: 1000,
              dueDate: '2027-01-01',
              status: 'ACTIVE',
            },
            {
              id: 'cx2',
              itemId: 'meupluggy-nubank',
              name: 'RDB Resgate',
              type: 'FIXED_INCOME',
              subtype: 'RDB',
              issuer: 'NU FINANCEIRA',
              rate: 100,
              rateType: 'CDI',
              balance: 2000,
              dueDate: '2028-02-01',
              status: 'ACTIVE',
            },
            {
              id: 'cx3',
              itemId: 'meupluggy-nubank',
              name: 'RDB Resgate',
              type: 'FIXED_INCOME',
              subtype: 'RDB',
              issuer: 'NU FINANCEIRA',
              rate: 100,
              rateType: 'CDI',
              balance: 500,
              dueDate: '2029-03-01',
              status: 'ACTIVE',
            },
            {
              id: 'old',
              itemId: 'meupluggy-nubank',
              name: 'CDB Antigo',
              type: 'FIXED_INCOME',
              subtype: 'CDB',
              issuer: 'NU FINANCEIRA',
              balance: 0,
              status: 'TOTAL_WITHDRAWAL',
            },
          ],
          investmentTxsById: new Map(),
        };
      },
    };

    await runSync(db, proxySource, { today, thresholds: loadInsightThresholds(), skipMarket: true });

    const conns = getConnections(db, 'pluggy', today);
    expect(conns.items[0].institution).toBe('Nubank');
    const twin = conns.items[0].accounts.find((a) => a.accountId === 'nu-cc-twin-empty')!;
    expect(twin.autoHidden).toBe(true);

    const cards = getCards(db, today);
    expect(cards.cards[0].displayName).toBe('Nubank · Cartão Ultravioleta');
    expect(cards.cards[0].currentBill.datesEstimated).toBe(true);

    const inv = getInvestments(db, today);
    expect(inv.positions).toHaveLength(1);
    expect(inv.positions[0].name).toBe('Caixinhas do Nubank');
    expect(inv.positions[0].count).toBe(3);
    expect(inv.positions[0].balanceCents).toBe(350000);
    expect(inv.maturities).toHaveLength(0);
    db.close();
  });
});
