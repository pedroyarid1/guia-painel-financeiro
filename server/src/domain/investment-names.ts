import { normalizeText } from './money.ts';

export function isNubankCaixinha(input: { name: string; issuer?: string | null; type?: string }): boolean {
  const normName = normalizeText(input.name);
  const normIssuer = normalizeText(input.issuer ?? '');
  if (normName.includes('caixinha')) return true;
  if (normIssuer.includes('nu financeira') && (input.type === 'FIXED_INCOME' || !input.type)) return true;
  return false;
}

export function cleanInvestmentName(input: {
  name: string;
  issuer?: string | null;
  type?: string;
  subtype?: string | null;
}): string {
  if (isNubankCaixinha(input)) return 'Caixinhas do Nubank';
  const cleaned = input.name
    .replace(/\s+/g, ' ')
    .replace(/\s*-\s*VENC(?:IMENTO)?\.?\s*\d{2}\/\d{2}\/\d{2,4}/i, '')
    .trim();
  return cleaned || input.subtype || input.type || 'Investimento';
}

export function cleanIssuerName(issuer: string | null | undefined, institution: string): string {
  const raw = (issuer ?? '').replace(/\s+/g, ' ').trim();
  if (!raw) return 'Sem emissor';
  const norm = normalizeText(raw);
  if (/\b(tesouro nacional|secretaria do tesouro|stn)\b/.test(norm)) return 'Tesouro Nacional';
  if (/\bnu financeira\b/.test(norm)) return 'Nu Financeira (Nubank)';
  if (/\bxp\b/.test(norm)) return 'XP';
  if (/\bsantander\b/.test(norm)) return 'Santander';
  if (/\bitau\b/.test(norm)) return 'Itaú';
  if (/\bbradesco\b/.test(norm)) return 'Bradesco';
  if (/\bbtg\b/.test(norm)) return 'BTG';
  if (/\binter\b/.test(norm)) return 'Inter';
  if (/\bc6\b/.test(norm)) return 'C6';
  return raw || institution;
}
