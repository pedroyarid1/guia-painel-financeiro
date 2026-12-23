import { describe, expect, it } from 'vitest';
import { orderCategoriesFor } from './categoryOrder.ts';

describe('orderCategoriesFor', () => {
  it('places current category first, then frequent categories, without duplicates', () => {
    const nodes = [
      {
        id: '10000000',
        name: 'Mercado',
        parentId: null,
        color: '#000',
        icon: null,
        kind: 'expense' as const,
        isMovement: false,
        children: [],
      },
      {
        id: '11000000',
        name: 'Alimentação',
        parentId: null,
        color: '#000',
        icon: null,
        kind: 'expense' as const,
        isMovement: false,
        children: [],
      },
      {
        id: '18000000',
        name: 'Saúde',
        parentId: null,
        color: '#000',
        icon: null,
        kind: 'expense' as const,
        isMovement: false,
        children: [],
      },
    ];
    const ordered = orderCategoriesFor(nodes, '18000000', ['11000000', '18000000']);
    expect(ordered.map((c) => c.id)).toEqual(['18000000', '11000000', '10000000']);
  });
});
