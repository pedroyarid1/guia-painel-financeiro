export type TxType = 'expense' | 'income' | 'movement' | 'excluded';
export type LinkBasis = 'bill' | 'purchase';
export type TxPeriod = 'month' | '30d' | 'all' | 'custom';

export interface TransactionsLink {
  q?: string;
  accountId?: string;
  categoryId?: string;
  billId?: string;
  type?: TxType;
  review?: boolean;
  period?: TxPeriod;
  from?: string;
  to?: string;
  month?: string;
  key?: string;
}

export interface PaymentsLink {
  amountCents?: number;
  description?: string;
  kind?: 'pix_key' | 'brcode' | 'bill';
  recipientName?: string;
}

type Params = Record<string, string | boolean | number | undefined | null>;

function build(path: string, params: Params): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    p.set(k, v === true ? '1' : String(v));
  }
  const s = p.toString();
  return s ? `${path}?${s}` : path;
}

export const ROUTE = {
  overview: '/',
  spending: '/gastos',
  transactions: '/transacoes',
  cards: '/cartoes',
  investments: '/investimentos',
  payments: '/pagamentos',
  insights: '/sugestoes',
  connections: '/conexoes',
  design: '/design',
} as const;

export const links = {
  overview: (o: { month?: string; basis?: LinkBasis } = {}) =>
    build(ROUTE.overview, { month: o.month, basis: o.basis === 'purchase' ? 'purchase' : undefined }),
  spending: (o: { categoryId?: string; month?: string; basis?: LinkBasis; section?: 'recorrencias' } = {}) =>
    build(ROUTE.spending, {
      categoryId: o.categoryId,
      month: o.month,
      basis: o.basis === 'purchase' ? 'purchase' : undefined,
    }) + (o.section ? `#${o.section}` : ''),
  transactions: (o: TransactionsLink = {}) =>
    build(ROUTE.transactions, {
      q: o.q,
      accountId: o.accountId,
      categoryId: o.categoryId,
      billId: o.billId,
      type: o.type,
      review: o.review,
      period: o.period,
      from: o.from,
      to: o.to,
      month: o.month,
      key: o.key,
    }),
  cards: (o: { accountId?: string; month?: string } = {}) => build(ROUTE.cards, o),
  investments: (o: { positionId?: string } = {}) => build(ROUTE.investments, o),
  payments: (o: PaymentsLink = {}) =>
    build(ROUTE.payments, {
      amountCents: o.amountCents,
      description: o.description,
      kind: o.kind,
      recipientName: o.recipientName,
    }),
  insights: () => ROUTE.insights,
  connections: () => ROUTE.connections,
  design: (section?: string) => build(ROUTE.design, { secao: section }),
};
