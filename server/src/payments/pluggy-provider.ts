import { PluggyClient } from 'pluggy-sdk';
import type { PaymentStatus } from '../../../shared/types.ts';
import type { PaymentProvider, ProviderStatusResult, StartAuthInput, StartAuthResult } from './types.ts';

export interface PluggyPaymentsClientLike {
  createPixQrPaymentRequest(payload: {
    pixQrCode: string;
    isSandbox?: boolean;
  }): Promise<{ id: string; paymentUrl?: string; status?: string }>;
  createPaymentRecipient(payload: { pixKey: string }): Promise<{ id: string }>;
  createPaymentRequest(payload: {
    amount: number;
    description?: string;
    recipientId?: string;
    clientPaymentId?: string;
    isSandbox: boolean;
  }): Promise<{ id: string; paymentUrl?: string; status?: string }>;
  fetchPaymentRequest(id: string): Promise<{ status?: string }>;
  deletePaymentRequest(id: string): Promise<void>;
}

export interface PluggyPaymentProviderOptions {
  isSandbox?: boolean;
  paymentsClient?: PluggyPaymentsClientLike;
}

export function mapPluggyStatus(raw: string | undefined): PaymentStatus {
  const s = (raw ?? '').toUpperCase();
  if (s === 'COMPLETED' || s === 'SETTLED') return 'completed';
  if (s === 'AUTHORIZED' || s === 'SCHEDULED') return 'authorized';
  if (s === 'ERROR' || s === 'FAILED' || s === 'REJECTED' || s === 'REFUND_ERROR') return 'rejected';
  if (s === 'EXPIRED') return 'expired';
  if (s === 'CANCELED' || s === 'CANCELLED' || s === 'REFUNDED' || s === 'REFUND_IN_PROGRESS') {
    return 'canceled';
  }
  if (s === 'CREATED' || s === 'IN_PROGRESS' || s === 'WAITING_PAYER_AUTHORIZATION') {
    return 'awaiting_bank_auth';
  }
  return 'awaiting_bank_auth';
}

function wrapPluggyPaymentError(err: unknown): Error {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const statusCode =
    typeof err === 'object' && err !== null && 'response' in err
      ? Number((err as { response?: { statusCode?: number } }).response?.statusCode)
      : NaN;
  const isForbidden = statusCode === 403 || /\b403\b|forbidden|not enabled|not allowed/i.test(rawMessage);
  if (isForbidden) {
    return new Error(
      'Pluggy Payments (Open Finance ITP) não está habilitado nesta conta Pluggy (HTTP 403). Ative o produto na sua conta Pluggy ou continue usando o Pix Copia e Cola / QR Code local gratuito.',
    );
  }
  const detail = rawMessage.slice(0, 200);
  if (Number.isFinite(statusCode)) {
    return new Error(`Pluggy Payments retornou erro (HTTP ${statusCode}): ${detail}`);
  }
  return new Error(`Falha na comunicação com Pluggy Payments: ${detail}`);
}

export class PluggyPaymentProvider implements PaymentProvider {
  readonly kind = 'pluggy' as const;
  private clientId: string;
  private clientSecret: string;
  private isSandbox: boolean;
  private paymentsClient: PluggyPaymentsClientLike | null;

  constructor(clientId: string, clientSecret: string, options: PluggyPaymentProviderOptions = {}) {
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.isSandbox = Boolean(options.isSandbox);
    this.paymentsClient = options.paymentsClient ?? null;
  }

  private getPaymentsClient(): PluggyPaymentsClientLike {
    if (this.paymentsClient) return this.paymentsClient;
    if (!this.clientId || !this.clientSecret) {
      throw new Error('Credenciais PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET não configuradas.');
    }
    const client = new PluggyClient({ clientId: this.clientId, clientSecret: this.clientSecret });
    this.paymentsClient = client.payments as unknown as PluggyPaymentsClientLike;
    return this.paymentsClient;
  }

  async startAuthorization(input: StartAuthInput): Promise<StartAuthResult> {
    const payments = this.getPaymentsClient();
    try {
      if (input.kind === 'brcode' || (input.kind === 'bill' && input.brcodePayload)) {
        if (!input.brcodePayload) {
          throw new Error('Pluggy Payments exige uma chave Pix ou código Pix Copia e Cola (BR Code).');
        }
        const req = await payments.createPixQrPaymentRequest({
          pixQrCode: input.brcodePayload,
          isSandbox: this.isSandbox,
        });
        return {
          externalId: req.id,
          status: mapPluggyStatus(req.status),
          authUrl: req.paymentUrl ?? '',
        };
      }

      if (input.kind === 'pix_key') {
        if (!input.recipientKey) {
          throw new Error('Pluggy Payments exige uma chave Pix ou código Pix Copia e Cola (BR Code).');
        }
        const recipient = await payments.createPaymentRecipient({ pixKey: input.recipientKey });
        const req = await payments.createPaymentRequest({
          amount: Number((input.amountCents / 100).toFixed(2)),
          description: input.description,
          recipientId: recipient.id,
          clientPaymentId: input.paymentId,
          isSandbox: this.isSandbox,
        });
        return {
          externalId: req.id,
          status: mapPluggyStatus(req.status),
          authUrl: req.paymentUrl ?? '',
        };
      }

      throw new Error('Pluggy Payments exige uma chave Pix ou código Pix Copia e Cola (BR Code).');
    } catch (err) {
      if (
        err instanceof Error &&
        err.message.startsWith('Pluggy Payments exige uma chave Pix ou código Pix Copia e Cola')
      ) {
        throw err;
      }
      throw wrapPluggyPaymentError(err);
    }
  }

  async fetchStatus(externalId: string): Promise<ProviderStatusResult> {
    const payments = this.getPaymentsClient();
    try {
      const req = await payments.fetchPaymentRequest(externalId);
      const rawStatus = (req.status ?? '').toUpperCase();
      return {
        status: mapPluggyStatus(req.status),
        errorMessage:
          rawStatus === 'ERROR' || rawStatus === 'REFUND_ERROR'
            ? 'Pagamento recusado ou com erro na instituição.'
            : null,
      };
    } catch (err) {
      throw wrapPluggyPaymentError(err);
    }
  }

  async cancel(externalId: string): Promise<void> {
    const payments = this.getPaymentsClient();
    await payments.deletePaymentRequest(externalId).catch(() => {});
  }
}
