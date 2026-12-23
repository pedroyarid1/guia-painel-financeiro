export function capSeriesMonths(seriesCount: number, requested: number): number {
  return Math.max(1, Math.min(requested, seriesCount || requested));
}
