import { PluggyClient } from 'pluggy-sdk';
import type {
  DataSource,
  ItemBundle,
  SourceAccountLike,
  SourceBillLike,
  SourceInvestmentLike,
  SourceInvestmentTxLike,
  SourceTransactionLike,
} from './types.ts';

export class PluggyDataSource implements DataSource {
  readonly kind = 'pluggy' as const;
  private client: PluggyClient;
  private itemIds: string[];

  constructor(clientId: string, clientSecret: string, itemIds: string[]) {
    this.client = new PluggyClient({ clientId, clientSecret });
    this.itemIds = itemIds;
  }

  listItemIds(): string[] {
    return [...this.itemIds];
  }

  async fetchItemBundle(itemId: string, options: { fromDate: string; today: string }): Promise<ItemBundle> {
    const item = await this.client.fetchItem(itemId);
    const accResp = await this.client.fetchAccounts(itemId);
    const accounts = (accResp.results ?? []) as unknown as SourceAccountLike[];

    const transactionsByAccount = new Map<string, SourceTransactionLike[]>();
    const bills: SourceBillLike[] = [];

    for (const acc of accounts) {
      // Uses Pluggy SDK v2 cursor pagination (/v2/transactions) — v1 is 410 Gone
      const txs = (await this.client.fetchAllTransactions(acc.id, {
        dateFrom: options.fromDate,
      })) as unknown as SourceTransactionLike[];
      transactionsByAccount.set(acc.id, txs);

      if (acc.type === 'CREDIT') {
        try {
          const billResp = await this.client.fetchCreditCardBills(acc.id);
          for (const b of billResp.results ?? []) {
            bills.push({ ...(b as unknown as SourceBillLike), accountId: acc.id });
          }
        } catch {
          // Some connectors do not expose credit card bills; continue safely.
        }
      }
    }

    const invResp = await this.client.fetchInvestments(itemId);
    const investments = (invResp.results ?? []) as unknown as SourceInvestmentLike[];
    const investmentTxsById = new Map<string, SourceInvestmentTxLike[]>();

    for (const inv of investments) {
      if ((inv.status ?? '').toUpperCase() === 'TOTAL_WITHDRAWAL') continue;
      try {
        const movs = await this.client.fetchInvestmentTransactions(inv.id);
        investmentTxsById.set(
          inv.id,
          ((movs.results ?? []) as unknown as SourceInvestmentTxLike[]).map((m) => ({
            ...m,
            investmentId: inv.id,
          })),
        );
      } catch {
        investmentTxsById.set(inv.id, []);
      }
    }

    return {
      item: item as unknown as ItemBundle['item'],
      accounts,
      bills,
      transactionsByAccount,
      investments,
      investmentTxsById,
    };
  }
}
