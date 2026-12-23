export function toCents(amount: number | null | undefined): number {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return 0;
  return Math.round(amount * 100);
}

/**
 * Normalizes sign so expenses/debits are always positive (> 0)
 * and income/credits/refunds are always negative (< 0).
 */
export function normalizeSpend(type: 'DEBIT' | 'CREDIT', amountOriginalCents: number): number {
  const abs = Math.abs(Math.round(amountOriginalCents));
  return type === 'DEBIT' ? abs : -abs;
}

export function normalizeText(text: string | null | undefined): string {
  return (text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function onlyDigits(text: string | null | undefined): string {
  return (text ?? '').replace(/\D+/g, '');
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
