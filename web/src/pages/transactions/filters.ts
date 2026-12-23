export function buildTxQueryParams(input: {
  month: string;
  period: string;
  accountId: string;
  categoryId: string;
  type: string;
  q: string;
  review: boolean;
}): Record<string, string | number | boolean | undefined> {
  return {
    month: input.period === 'month' ? input.month : undefined,
    accountId: input.accountId !== 'all' ? input.accountId : undefined,
    categoryId: input.categoryId !== 'all' ? input.categoryId : undefined,
    type: input.type !== 'all' ? input.type : undefined,
    q: input.q.trim() || undefined,
    review: input.review || undefined,
    pageSize: 200,
  };
}
