import { describe, expect, it } from 'vitest';
import type { PositionDto } from '../../../../shared/types.ts';
import { filterPositions } from './helpers.ts';

describe('filterPositions', () => {
  it('filters by name, institution, issuer or ticker', () => {
    const items = [
      { positionId: '1', name: 'Tesouro Selic', institution: 'XP', issuer: 'Tesouro Nacional', ticker: null },
      { positionId: '2', name: 'Vanguard S&P 500', institution: 'Avenue', issuer: 'Avenue', ticker: 'VOO' },
    ] as PositionDto[];
    expect(filterPositions(items, 'voo')).toHaveLength(1);
    expect(filterPositions(items, 'xp')).toHaveLength(1);
    expect(filterPositions(items, '')).toHaveLength(2);
  });
});
