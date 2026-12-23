import { normalizeText } from './money.ts';

function rotl(n: number, bits: number): number {
  return (n << bits) | (n >>> (32 - bits));
}

/**
 * Pure TypeScript SHA-1 (isomorphic, zero node:crypto dependency)
 * so domain logic can run unchanged in Node and Android WebView/Capacitor.
 */
export function sha1Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const padLen = (bytes.length + 9 + 63) & ~63;
  const buf = new Uint8Array(padLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  const high = Math.floor(bitLen / 0x1_0000_0000);
  const low = bitLen >>> 0;
  view.setUint32(padLen - 8, high, false);
  view.setUint32(padLen - 4, low, false);

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const w = new Uint32Array(80);

  for (let offset = 0; offset < padLen; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 80; i++) w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;

    for (let i = 0; i < 80; i++) {
      let f = 0;
      let k = 0;
      if (i < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (i < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }
      const temp = (rotl(a, 5) + f + e + k + w[i]) >>> 0;
      e = d;
      d = c;
      c = rotl(b, 30) >>> 0;
      b = a;
      a = temp;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }

  return [h0, h1, h2, h3, h4].map((v) => v.toString(16).padStart(8, '0')).join('');
}

export interface KeyableTx {
  accountId: string;
  providerId: string | null;
  pluggyId: string;
  date: string;
  timestamp?: string | null;
  spendCents: number;
  description: string;
  installmentNumber?: number | null;
  billId?: string | null;
}

export function baseLocalKey(
  tx: Pick<KeyableTx, 'accountId' | 'providerId' | 'date' | 'spendCents' | 'description'>,
): string {
  if (tx.providerId && tx.providerId.trim()) {
    return `p_${sha1Hex(`${tx.accountId}|${tx.providerId.trim()}`).slice(0, 24)}`;
  }
  const desc = normalizeText(tx.description);
  return `f_${sha1Hex(`${tx.accountId}|${tx.date}|${tx.spendCents}|${desc}`).slice(0, 24)}`;
}

/**
 * Assigns deterministic local keys with _2, _3 suffixes for identical transactions
 * on the same day, using a stable tie-breaker before numbering.
 */
export function assignLocalKeys<T extends KeyableTx>(items: T[]): Array<T & { localKey: string }> {
  const ordered = items
    .map((item, idx) => ({ item, idx, base: baseLocalKey(item) }))
    .sort((a, b) => {
      if (a.base !== b.base) return a.base.localeCompare(b.base);
      const tsA = a.item.timestamp ?? a.item.date;
      const tsB = b.item.timestamp ?? b.item.date;
      if (tsA !== tsB) return tsA.localeCompare(tsB);
      const instA = a.item.installmentNumber ?? 0;
      const instB = b.item.installmentNumber ?? 0;
      if (instA !== instB) return instA - instB;
      const billA = a.item.billId ?? '';
      const billB = b.item.billId ?? '';
      if (billA !== billB) return billA.localeCompare(billB);
      return a.item.pluggyId.localeCompare(b.item.pluggyId);
    });

  const counts = new Map<string, number>();
  const result = new Array<T & { localKey: string }>(items.length);
  for (const entry of ordered) {
    const seen = (counts.get(entry.base) ?? 0) + 1;
    counts.set(entry.base, seen);
    const localKey = seen === 1 ? entry.base : `${entry.base}_${seen}`;
    result[entry.idx] = { ...entry.item, localKey };
  }
  return result;
}
