import type { PaymentStatus, PixKeyType } from '../../../shared/types.ts';
import { onlyDigits } from './money.ts';

export function detectPixKeyType(rawKey: string): PixKeyType | null {
  const trimmed = rawKey.trim();
  if (!trimmed) return null;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)) return 'evp';
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return 'email';
  const digits = onlyDigits(trimmed);
  if (trimmed.startsWith('+') && digits.length >= 12 && digits.length <= 15) return 'phone';
  if (/^\d{11}$/.test(trimmed)) return 'cpf';
  if (/^\d{14}$/.test(trimmed)) return 'cnpj';
  if (digits.length === 11 && /^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(trimmed)) return 'cpf';
  if (digits.length === 14 && /^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/.test(trimmed)) return 'cnpj';
  if (/^\(?\d{2}\)?\s?9?\d{4}-?\d{4}$/.test(trimmed) && (digits.length === 10 || digits.length === 11)) {
    return 'phone';
  }
  return null;
}

export function normalizePixKey(rawKey: string, keyType: PixKeyType): string {
  const t = rawKey.trim();
  if (keyType === 'cpf' || keyType === 'cnpj') return onlyDigits(t);
  if (keyType === 'email') return t.toLowerCase();
  if (keyType === 'phone') {
    const d = onlyDigits(t);
    return d.startsWith('55') && d.length >= 12 ? `+${d}` : `+55${d}`;
  }
  return t.toLowerCase();
}

function sanitizeAscii(text: string, maxLen: number): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 .,/-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

/**
 * Official EMVCo / Banco Central BR Code CRC16-CCITT (polynomial 0x1021, initial 0xFFFF).
 */
export function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export interface BuildBrCodeInput {
  pixKey: string;
  merchantName: string;
  merchantCity?: string;
  amountCents?: number | null;
  txId?: string | null;
  description?: string | null;
}

export function buildPixBrCode(input: BuildBrCodeInput): string {
  const keyType = detectPixKeyType(input.pixKey);
  const key = keyType ? normalizePixKey(input.pixKey, keyType) : input.pixKey.trim();
  const name = sanitizeAscii(input.merchantName, 25) || 'RECEBEDOR';
  const city = sanitizeAscii(input.merchantCity ?? 'SAO PAULO', 15).toUpperCase() || 'SAO PAULO';
  const txId = sanitizeAscii(input.txId ?? '***', 25).replace(/[^A-Za-z0-9*]/g, '') || '***';
  const desc = input.description ? sanitizeAscii(input.description, 40) : '';

  const merchantAccount = tlv('00', 'br.gov.bcb.pix') + tlv('01', key) + (desc ? tlv('02', desc) : '');

  let body = '';
  body += tlv('00', '01'); // Payload Format Indicator
  body += tlv('26', merchantAccount); // Merchant Account Information (Pix)
  body += tlv('52', '0000'); // Merchant Category Code
  body += tlv('53', '986'); // Currency BRL
  if (input.amountCents && input.amountCents > 0) {
    body += tlv('54', (input.amountCents / 100).toFixed(2));
  }
  body += tlv('58', 'BR');
  body += tlv('59', name);
  body += tlv('60', city);
  body += tlv('62', tlv('05', txId));
  body += '6304';

  return `${body}${crc16Ccitt(body)}`;
}

export interface ParsedBrCode {
  valid: boolean;
  merchantName: string;
  merchantCity: string;
  pixKey: string;
  keyType: PixKeyType | null;
  amountCents: number | null;
  txId: string | null;
  crc: string;
}

function parseTlvMap(raw: string): Map<string, string> {
  const map = new Map<string, string>();
  let idx = 0;
  while (idx + 4 <= raw.length) {
    const id = raw.slice(idx, idx + 2);
    const len = Number(raw.slice(idx + 2, idx + 4));
    if (!Number.isFinite(len) || len < 0 || idx + 4 + len > raw.length) break;
    map.set(id, raw.slice(idx + 4, idx + 4 + len));
    idx += 4 + len;
  }
  return map;
}

export function parsePixBrCode(payload: string): ParsedBrCode {
  const clean = payload.trim();
  if (clean.length < 12 || !clean.includes('6304')) {
    return {
      valid: false,
      merchantName: '',
      merchantCity: '',
      pixKey: '',
      keyType: null,
      amountCents: null,
      txId: null,
      crc: '',
    };
  }
  const body = clean.slice(0, -4);
  const crc = clean.slice(-4).toUpperCase();
  const expectedCrc = crc16Ccitt(body);
  const top = parseTlvMap(clean);
  const merchantInfo = parseTlvMap(top.get('26') ?? '');
  const additional = parseTlvMap(top.get('62') ?? '');
  const pixKey = merchantInfo.get('01') ?? '';
  const amtRaw = top.get('54');
  const parsedAmt = amtRaw ? Math.round(Number(amtRaw) * 100) : null;

  return {
    valid: crc === expectedCrc && merchantInfo.get('00') === 'br.gov.bcb.pix' && Boolean(pixKey),
    merchantName: top.get('59') ?? '',
    merchantCity: top.get('60') ?? '',
    pixKey,
    keyType: detectPixKeyType(pixKey),
    amountCents: parsedAmt !== null && Number.isFinite(parsedAmt) ? parsedAmt : null,
    txId: additional.get('05') ?? null,
    crc,
  };
}

const ALLOWED_TRANSITIONS: Record<PaymentStatus, PaymentStatus[]> = {
  draft: ['awaiting_bank_auth', 'canceled'],
  awaiting_bank_auth: ['authorized', 'completed', 'rejected', 'expired', 'canceled'],
  authorized: ['completed', 'rejected', 'canceled'],
  completed: [],
  rejected: [],
  expired: [],
  canceled: [],
};

export function canTransitionPayment(from: PaymentStatus, to: PaymentStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function checkDailyPaymentLimit(
  usedTodayCents: number,
  amountCents: number,
  limitCents: number,
): {
  allowed: boolean;
  remainingCents: number;
} {
  const remaining = Math.max(0, limitCents - usedTodayCents);
  return {
    allowed: amountCents > 0 && usedTodayCents + amountCents <= limitCents,
    remainingCents: remaining,
  };
}
