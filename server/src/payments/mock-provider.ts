import crypto from 'node:crypto';
import type { PaymentProvider, ProviderStatusResult, StartAuthInput, StartAuthResult } from './types.ts';

export class MockPaymentProvider implements PaymentProvider {
  readonly kind = 'mock' as const;

  async startAuthorization(input: StartAuthInput): Promise<StartAuthResult> {
    const externalId = `mock_pay_${crypto.randomUUID().slice(0, 12)}`;
    return {
      externalId,
      status: 'awaiting_bank_auth',
      authUrl: `#mock-auth:${input.paymentId}`,
    };
  }

  async fetchStatus(_externalId: string): Promise<ProviderStatusResult> {
    return { status: 'awaiting_bank_auth' };
  }

  async cancel(_externalId: string): Promise<void> {
    // No remote call needed in mock mode.
  }
}
