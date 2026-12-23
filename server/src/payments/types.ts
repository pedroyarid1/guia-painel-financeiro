import type { PaymentKind, PaymentProviderKind, PaymentStatus, PixKeyType } from '../../../shared/types.ts';

export interface StartAuthInput {
  paymentId: string;
  idempotencyKey: string;
  kind: PaymentKind;
  amountCents: number;
  description: string;
  recipientName: string;
  recipientKey: string | null;
  recipientKeyType: PixKeyType | null;
  brcodePayload: string | null;
}

export interface StartAuthResult {
  externalId: string;
  status: PaymentStatus;
  authUrl: string;
}

export interface ProviderStatusResult {
  status: PaymentStatus;
  errorMessage?: string | null;
}

export interface PaymentProvider {
  kind: PaymentProviderKind;
  startAuthorization(input: StartAuthInput): Promise<StartAuthResult>;
  fetchStatus(externalId: string): Promise<ProviderStatusResult>;
  cancel(externalId: string): Promise<void>;
}
