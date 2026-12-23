import { describe, expect, it } from 'vitest';
import {
  buildPixBrCode,
  canTransitionPayment,
  checkDailyPaymentLimit,
  crc16Ccitt,
  detectPixKeyType,
  normalizePixKey,
  parsePixBrCode,
} from '../src/domain/payments.ts';

describe('payments domain (Pix BR Code EMVCo & controls)', () => {
  it('detects and normalizes all Brazilian Pix key types', () => {
    expect(detectPixKeyType('123.456.789-01')).toBe('cpf');
    expect(normalizePixKey('123.456.789-01', 'cpf')).toBe('12345678901');
    expect(detectPixKeyType('12.345.678/0001-99')).toBe('cnpj');
    expect(detectPixKeyType('Teste@Exemplo.com')).toBe('email');
    expect(normalizePixKey('Teste@Exemplo.com', 'email')).toBe('teste@exemplo.com');
    expect(detectPixKeyType('(11) 98765-4321')).toBe('phone');
    expect(normalizePixKey('(11) 98765-4321', 'phone')).toBe('+5511987654321');
    expect(detectPixKeyType('550e8400-e29b-41d4-a716-446655440000')).toBe('evp');
  });

  it('builds and parses official BR Code Pix with valid CRC16-CCITT', () => {
    expect(crc16Ccitt('123456789')).toBe('29B1'); // Standard CRC16-CCITT-FALSE vector

    const payload = buildPixBrCode({
      pixKey: 'pagamentos@exemplo.com.br',
      merchantName: 'Padaria Central LTDA',
      merchantCity: 'São Paulo',
      amountCents: 18740,
      txId: 'PEDIDO123',
      description: 'Cafe e pao',
    });
    const parsed = parsePixBrCode(payload);
    expect(parsed.valid).toBe(true);
    expect(parsed.pixKey).toBe('pagamentos@exemplo.com.br');
    expect(parsed.amountCents).toBe(18740);
    expect(parsed.txId).toBe('PEDIDO123');
    expect(parsed.merchantCity).toBe('SAO PAULO');

    // Tampered payload must fail CRC verification
    const tampered = `${payload.slice(0, -1)}${payload.endsWith('0') ? '1' : '0'}`;
    expect(parsePixBrCode(tampered).valid).toBe(false);
  });

  it('enforces valid state transitions and daily spending ceiling', () => {
    expect(canTransitionPayment('draft', 'awaiting_bank_auth')).toBe(true);
    expect(canTransitionPayment('draft', 'completed')).toBe(false);
    expect(canTransitionPayment('completed', 'canceled')).toBe(false);

    expect(checkDailyPaymentLimit(400000, 100000, 500000).allowed).toBe(true);
    expect(checkDailyPaymentLimit(400000, 100001, 500000).allowed).toBe(false);
  });
});
