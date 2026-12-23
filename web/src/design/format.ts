import type { CurrencyCode } from '../../../shared/types.ts';

const CURRENCY_SYMBOL: Record<CurrencyCode, string> = {
  BRL: 'R$',
  USD: 'US$',
  EUR: '€',
};

const numberFmt2 = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatMoney(cents: number, currency: CurrencyCode = 'BRL', signed = false): string {
  const sym = CURRENCY_SYMBOL[currency] ?? 'R$';
  const abs = Math.abs(Math.round(cents)) / 100;
  const formatted = numberFmt2.format(abs);
  if (cents < 0) return `−${sym}\u00a0${formatted}`;
  if (signed && cents > 0) return `+${sym}\u00a0${formatted}`;
  return `${sym}\u00a0${formatted}`;
}

export function formatCompactMoney(cents: number, currency: CurrencyCode = 'BRL'): string {
  const sym = CURRENCY_SYMBOL[currency] ?? 'R$';
  const val = Math.abs(cents) / 100;
  const sign = cents < 0 ? '−' : '';
  if (val >= 1_000_000) return `${sign}${sym} ${(val / 1_000_000).toFixed(1).replace('.', ',')}M`;
  if (val >= 1_000) return `${sign}${sym} ${(val / 1_000).toFixed(val >= 10_000 ? 0 : 1).replace('.', ',')}k`;
  return `${sign}${sym} ${Math.round(val)}`;
}

export function formatPct(pct: number, signed = true): string {
  const abs = Math.abs(pct).toFixed(1).replace('.', ',');
  if (pct < 0) return `−${abs}%`;
  if (signed && pct > 0) return `+${abs}%`;
  return `${abs}%`;
}

const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MONTHS_FULL = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export function formatMonth(ym: string, style: 'short' | 'long' = 'long'): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return ym;
  if (style === 'short') return `${MONTHS_SHORT[m - 1]}/${String(y).slice(2)}`;
  return `${MONTHS_FULL[m - 1]} ${y}`;
}

export function formatDate(iso: string, withYear = false): string {
  if (!/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso;
  const y = iso.slice(0, 4);
  const m = iso.slice(5, 7);
  const d = iso.slice(8, 10);
  return withYear ? `${d}/${m}/${y}` : `${d}/${m}`;
}

export function formatDateHeading(iso: string, today: string): string {
  if (iso === today) return 'Hoje';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const monthName = MONTHS_SHORT[(m || 1) - 1] ?? '';
  const currentYear = Number(today.slice(0, 4));
  return y === currentYear ? `${d} de ${monthName}` : `${d} de ${monthName} de ${y}`;
}

export function formatRelativeSync(iso: string | null): string {
  if (!iso) return 'Nunca sincronizado';
  const diffMin = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60_000));
  if (diffMin < 1) return 'Agora mesmo';
  if (diffMin < 60) return `Há ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `Há ${diffH} h`;
  const diffD = Math.floor(diffH / 24);
  return `Há ${diffD} dia${diffD === 1 ? '' : 's'}`;
}

function titleWords(str: string): string {
  return str
    .split(/\s+/)
    .filter(Boolean)
    .map((w) =>
      w.length <= 2 && /^(de|da|do|e|em|via)$/i.test(w)
        ? w.toLowerCase()
        : w[0].toUpperCase() + w.slice(1).toLowerCase(),
    )
    .join(' ');
}

export function prettyDescription(raw: string): string {
  const clean = (raw ?? '')
    .replace(/^(IFD\*|MP\s*\*|PG\s*\*|PAG\*|EC\s*\*|SQ\s*\*|DL\s*\*)/i, '')
    .replace(/\s*\bPARC(?:ELA)?\.?\s*\d{1,2}\s*\/\s*\d{1,2}\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  const pixMatch = clean.match(/^pix\s+(enviado|recebido)\s+(.+)$/i);
  if (pixMatch) {
    const dir = pixMatch[1].toLowerCase() === 'enviado' ? 'para' : 'de';
    return `Pix ${dir} ${titleWords(pixMatch[2])}`;
  }
  return clean || raw;
}
