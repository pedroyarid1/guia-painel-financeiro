import { normalizeText } from './money.ts';

export const INSTITUTION_PATTERNS: Array<[RegExp, string]> = [
  [/\b(nubank|nu pagamentos|nu financeira|ultraviolet)\b/, 'Nubank'],
  [/\b(santander)\b/, 'Santander'],
  [/\b(xp|xp investimentos|banco xp)\b/, 'XP'],
  [/\b(itau|uniclass|personnalite)\b/, 'Itaú'],
  [/\b(bradesco)\b/, 'Bradesco'],
  [/\b(banco inter|inter s a|\binter\b)\b/, 'Inter'],
  [/\b(btg|btg pactual)\b/, 'BTG'],
  [/\b(c6 bank|c6)\b/, 'C6'],
  [/\b(banco do brasil|bb s a)\b/, 'Banco do Brasil'],
  [/\b(caixa economica|caixa)\b/, 'Caixa'],
  [/\b(mercado pago)\b/, 'Mercado Pago'],
  [/\b(picpay)\b/, 'PicPay'],
  [/\b(pagbank|pagseguro)\b/, 'PagBank'],
  [/\b(sicoob)\b/, 'Sicoob'],
  [/\b(sicredi)\b/, 'Sicredi'],
  [/\b(safra)\b/, 'Safra'],
  [/\b(neon)\b/, 'Neon'],
  [/\b(rico)\b/, 'Rico'],
  [/\b(agora)\b/, 'Ágora'],
  [/\b(modal|modalmais)\b/, 'Modal'],
  [/\b(banco original|original)\b/, 'Original'],
  [/\b(avenue)\b/, 'Avenue'],
  [/\b(nomad)\b/, 'Nomad'],
  [/\b(will bank)\b/, 'Will Bank'],
  [/\b(stone)\b/, 'Stone'],
  [/\b(banrisul)\b/, 'Banrisul'],
];

const KEEP_UPPER = new Set([
  'XP',
  'BTG',
  'C6',
  'BB',
  'PJ',
  'MEI',
  'CDB',
  'LCI',
  'LCA',
  'SX',
  'ETF',
  'FII',
  'PF',
]);

export function titleCase(raw: string): string {
  return raw
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((word) => {
      const upper = word.toUpperCase();
      if (KEEP_UPPER.has(upper)) return upper;
      if (word.length <= 2 && /^(de|da|do|e|em)$/i.test(word)) return word.toLowerCase();
      return word[0].toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

function matchInstitution(text: string): string | null {
  const norm = normalizeText(text);
  if (!norm) return null;
  for (const [regex, label] of INSTITUTION_PATTERNS) {
    if (regex.test(norm)) return label;
  }
  return null;
}

function mostVoted(votes: Array<string | null>): string | null {
  const counts = new Map<string, number>();
  for (const v of votes) {
    if (!v) continue;
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  if (counts.size === 0) return null;
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
}

export function isProxyConnector(connectorName: string | null | undefined): boolean {
  return /\b(meu ?pluggy|pluggy ?passport)\b/i.test(connectorName ?? '');
}

export function inferItemInstitution(
  connectorName: string | null | undefined,
  accountTexts: Array<{ name: string; marketingName?: string | null }>,
  investmentIssuers: Array<string | null | undefined>,
): string {
  if (connectorName && !isProxyConnector(connectorName)) {
    return connectorName.trim();
  }
  const fromAccounts = mostVoted(
    accountTexts.map((a) => matchInstitution(`${a.name} ${a.marketingName ?? ''}`)),
  );
  if (fromAccounts) return fromAccounts;

  const fromIssuers = mostVoted(investmentIssuers.map((i) => matchInstitution(i ?? '')));
  if (fromIssuers) return fromIssuers;

  const fallback = accountTexts[0]?.marketingName || accountTexts[0]?.name || connectorName || 'Instituição';
  return titleCase(fallback);
}

export function friendlyAccountName(input: {
  institution: string;
  kind: 'BANK' | 'CREDIT';
  subtype: string | null;
  name: string;
  marketingName: string | null;
}): string {
  const raw = (input.marketingName || input.name || '').replace(/\s+/g, ' ').trim();
  const norm = normalizeText(raw);
  const instNorm = normalizeText(input.institution);

  if (input.kind === 'CREDIT') {
    if (/\bultraviolet/.test(norm)) return `${input.institution} · Cartão Ultravioleta`;
    const cleaned = titleCase(raw);
    if (!cleaned || normalizeText(cleaned) === instNorm) return `${input.institution} · Cartão`;
    if (normalizeText(cleaned).startsWith(instNorm)) return cleaned;
    return `${input.institution} · ${cleaned}`;
  }

  const isGeneric =
    !norm ||
    norm === instNorm ||
    /\b(conta corrente|checking account|nu pagamentos|banco santander|pessoa fisica|conta digital|conta)\b/.test(
      norm,
    );
  if (isGeneric) {
    const label = /SAVINGS/i.test(input.subtype ?? '') ? 'Poupança' : 'Conta';
    return `${input.institution} · ${label}`;
  }
  const cleaned = titleCase(raw);
  if (normalizeText(cleaned).startsWith(instNorm)) return cleaned;
  return `${input.institution} · ${cleaned}`;
}
