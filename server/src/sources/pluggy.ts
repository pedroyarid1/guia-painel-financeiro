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

interface PluggyPage<T> {
  results?: T[];
  totalPages?: number;
  page?: number;
}

export interface PluggyClientLike {
  fetchItem(id: string): Promise<unknown>;
  fetchAccounts(itemId: string): Promise<{ results?: unknown[] }>;
  fetchAllTransactions(
    accountId: string,
    options?: { dateFrom?: string; dateTo?: string; createdAtFrom?: string },
  ): Promise<unknown[]>;
  fetchCreditCardBills(
    accountId: string,
    options?: { page?: number; pageSize?: number },
  ): Promise<PluggyPage<unknown>>;
  fetchInvestments(
    itemId: string,
    type?: unknown,
    options?: { page?: number; pageSize?: number },
  ): Promise<PluggyPage<unknown>>;
  fetchAllInvestmentTransactions(investmentId: string): Promise<unknown[]>;
}

const MAX_PAGE_SIZE = 500;
const INV_TX_CONCURRENCY = 4;

/**
 * Recursively converts Date instances produced by pluggy-sdk's JSON reviver
 * into ISO-8601 strings so SQLite bindings and string helpers never see Date objects.
 */
export function normalizePluggyDates<T>(value: T): T {
  if (value instanceof Date) {
    return (Number.isFinite(value.getTime()) ? value.toISOString() : '') as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizePluggyDates(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = normalizePluggyDates(v);
    }
    return out as T;
  }
  return value;
}

async function fetchAllPages<T>(
  fetchPage: (page: number, pageSize: number) => Promise<PluggyPage<T>>,
): Promise<T[]> {
  const all: T[] = [];
  let page = 1;
  while (true) {
    const resp = await fetchPage(page, MAX_PAGE_SIZE);
    const results = resp.results ?? [];
    all.push(...results);
    const totalPages = typeof resp.totalPages === 'number' && resp.totalPages > 0 ? resp.totalPages : 1;
    if (results.length === 0 || page >= totalPages) break;
    page += 1;
  }
  return all;
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let index = 0;
  const count = Math.min(concurrency, items.length);
  const runners: Promise<void>[] = [];
  for (let i = 0; i < count; i++) {
    runners.push(
      (async () => {
        while (index < items.length) {
          const current = items[index];
          index += 1;
          await worker(current);
        }
      })(),
    );
  }
  await Promise.all(runners);
}

export class PluggyDataSource implements DataSource {
  readonly kind = 'pluggy' as const;
  private client: PluggyClientLike;
  private itemIds: string[];

  constructor(clientId: string, clientSecret: string, itemIds: string[], clientOverride?: PluggyClientLike) {
    if (!clientOverride && (!clientId || !clientSecret)) {
      throw new Error(
        'Credenciais da Pluggy ausentes: configure PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET no .env.',
      );
    }
    this.client =
      clientOverride ?? (new PluggyClient({ clientId, clientSecret }) as unknown as PluggyClientLike);
    this.itemIds = itemIds;
  }

  listItemIds(): string[] {
    return [...this.itemIds];
  }

  async fetchItemBundle(itemId: string, options: { fromDate: string; today: string }): Promise<ItemBundle> {
    const item = normalizePluggyDates(await this.client.fetchItem(itemId)) as ItemBundle['item'];
    const accResp = await this.client.fetchAccounts(itemId);
    const accounts = normalizePluggyDates((accResp.results ?? []) as SourceAccountLike[]);

    const transactionsByAccount = new Map<string, SourceTransactionLike[]>();
    const bills: SourceBillLike[] = [];

    for (const acc of accounts) {
      // Uses Pluggy SDK v2 cursor pagination (/v2/transactions) — v1 is 410 Gone
      const txs = normalizePluggyDates(
        (await this.client.fetchAllTransactions(acc.id, {
          dateFrom: options.fromDate,
        })) as SourceTransactionLike[],
      );
      transactionsByAccount.set(acc.id, txs);

      if (acc.type === 'CREDIT') {
        try {
          const accBills = await fetchAllPages((page, pageSize) =>
            this.client.fetchCreditCardBills(acc.id, { page, pageSize }),
          );
          for (const b of normalizePluggyDates(accBills as SourceBillLike[])) {
            bills.push({ ...b, accountId: acc.id });
          }
        } catch {
          // Some connectors do not expose credit card bills; continue safely.
        }
      }
    }

    let investments: SourceInvestmentLike[] = [];
    let investmentsSkipped = false;
    try {
      const allInv = await fetchAllPages((page, pageSize) =>
        this.client.fetchInvestments(itemId, undefined, { page, pageSize }),
      );
      investments = normalizePluggyDates(allInv as SourceInvestmentLike[]);
    } catch {
      investmentsSkipped = true;
    }

    const investmentTxsById = new Map<string, SourceInvestmentTxLike[]>();
    const activeInvestments = investments.filter(
      (inv) => (inv.status ?? '').toUpperCase() !== 'TOTAL_WITHDRAWAL',
    );

    await runWithConcurrency(activeInvestments, INV_TX_CONCURRENCY, async (inv) => {
      try {
        const movs = normalizePluggyDates(
          (await this.client.fetchAllInvestmentTransactions(inv.id)) as SourceInvestmentTxLike[],
        );
        investmentTxsById.set(
          inv.id,
          movs.map((m) => ({
            ...m,
            investmentId: inv.id,
          })),
        );
      } catch {
        investmentTxsById.set(inv.id, []);
      }
    });

    return {
      item,
      accounts,
      bills,
      transactionsByAccount,
      investments,
      investmentTxsById,
      investmentsSkipped,
    };
  }
}
