import type { PositionDto } from '../../../../shared/types.ts';

export function filterPositions(positions: PositionDto[], query: string): PositionDto[] {
  const q = query.trim().toLowerCase();
  if (!q) return positions;
  return positions.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      p.institution.toLowerCase().includes(q) ||
      p.issuer.toLowerCase().includes(q) ||
      (p.ticker ?? '').toLowerCase().includes(q),
  );
}
