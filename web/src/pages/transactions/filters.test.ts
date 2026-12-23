import { describe, expect, it } from 'vitest';
import { buildTxQueryParams } from './filters.ts';

describe('buildTxQueryParams', () => {
  it('omits defaults and preserves month only on month period', () => {
    expect(
      buildTxQueryParams({
        month: '2026-11',
        period: 'month',
        accountId: 'all',
        categoryId: 'all',
        type: 'all',
        q: '  padaria ',
        review: true,
      }),
    ).toEqual({ month: '2026-11', q: 'padaria', review: true, pageSize: 200 });

    expect(
      buildTxQueryParams({
        month: '2026-11',
        period: 'all',
        accountId: 'a1',
        categoryId: 'all',
        type: 'expense',
        q: '',
        review: false,
      }).month,
    ).toBeUndefined();
  });
});
