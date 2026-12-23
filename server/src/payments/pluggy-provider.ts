import type { PaymentStatus } from '../../../shared/types.ts';
import type { PaymentProvider, ProviderStatusResult, StartAuthInput, StartAuthResult } from './types.ts';

function mapPluggyStatus(raw: string | undefined): PaymentStatus {
  const s = (raw ?? '').toUpperCase();
  if (s === 'COMPLETED' || s === 'SETTLED') return 'completed';
  if (s === 'AUTHORIZED' || s === 'SCHEDULED' || s === 'IN_PROGRESS') return 'authorized';
  if (s === 'ERROR' || s === 'FAILED' || s === 'REJECTED') return 'rejected';
  if (s === 'EXPIRED') return 'expired';
  if (s === 'CANCELLED' || s === 'CANCELED') return 'canceled';
  return 'awaiting_bank_auth';
}

export class PluggyPaymentProvider implements PaymentProvider {
  readonly kind = 'pluggy' as const;
  private clientId: string;
  private clientSecret: string;
  private baseUrl: string;
  private cachedToken: { token: string; expiresAt: number } | null = null;

  constructor(clientId: string, clientSecret: string, baseUrl = 'https://api.pluggy.ai') {
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.baseUrl = baseUrl;
  }

  private async getApiKey(): Promise<string> {
    if (this.cachedToken && Date.now() < this.cachedToken.expiresAt) {
      return this.cachedToken.token;
    }
    if (!this.clientId || !this.clientSecret) {
      throw new Error('Credenciais PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET não configuradas.');
    }
    const res = await fetch(`${this.baseUrl}/auth`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ clientId: this.clientId, clientSecret: this.clientSecret }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`Falha ao autenticar na Pluggy Payments (HTTP ${res.status}).`);
    const data = (await res.json()) as { apiKey: string };
    this.cachedToken = { token: data.apiKey, expiresAt: Date.now() + 90 * 60_000 };
    return data.apiKey;
  }

  async startAuthorization(input: StartAuthInput): Promise<StartAuthResult> {
    const apiKey = await this.getApiKey();
    const res = await fetch(`${this.baseUrl}/payments/requests`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'X-API-KEY': apiKey,
        'Idempotency-Key': input.idempotencyKey,
      },
      body: JSON.stringify({
        amount: input.amountCents / 100,
        description: input.description,
        clientPaymentId: input.paymentId,
        pixQrCode: input.brcodePayload ?? undefined,
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Pluggy Payments recusou a solicitação (HTTP ${res.status}): ${txt.slice(0, 160)}`);
    }
    const data = (await res.json()) as { id: string; paymentUrl?: string; status?: string };
    return {
      externalId: data.id,
      status: mapPluggyStatus(data.status),
      authUrl: data.paymentUrl ?? '',
    };
  }

  async fetchStatus(externalId: string): Promise<ProviderStatusResult> {
    const apiKey = await this.getApiKey();
    const res = await fetch(`${this.baseUrl}/payments/requests/${encodeURIComponent(externalId)}`, {
      headers: { 'X-API-KEY': apiKey },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`Falha ao consultar pagamento na Pluggy (HTTP ${res.status}).`);
    const data = (await res.json()) as { status?: string; errorMessage?: string };
    return { status: mapPluggyStatus(data.status), errorMessage: data.errorMessage ?? null };
  }

  async cancel(externalId: string): Promise<void> {
    const apiKey = await this.getApiKey();
    await fetch(`${this.baseUrl}/payments/requests/${encodeURIComponent(externalId)}`, {
      method: 'DELETE',
      headers: { 'X-API-KEY': apiKey },
      signal: AbortSignal.timeout(10000),
    }).catch(() => {});
  }
}
