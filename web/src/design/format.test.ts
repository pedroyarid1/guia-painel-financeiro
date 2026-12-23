import { describe, expect, it } from 'vitest';
import { formatDate, formatMoney, formatMonth, formatPct, prettyDescription } from './format.ts';

describe('pt-BR formatting helpers', () => {
  it('formats money, pct, month, date and descriptions', () => {
    expect(formatMoney(123456)).toBe('R$\u00a01.234,56');
    expect(formatMoney(-5000, 'USD')).toBe('−US$\u00a050,00');
    expect(formatPct(12.34)).toBe('+12,3%');
    expect(formatMonth('2026-11', 'long')).toBe('Novembro 2026');
    expect(formatDate('2026-11-18', true)).toBe('18/11/2026');
    expect(prettyDescription('IFD*Hamburgueria PARC 02/10')).toBe('Hamburgueria');
    expect(prettyDescription('Pix enviado MARIA SILVA')).toBe('Pix para Maria Silva');
  });
});
