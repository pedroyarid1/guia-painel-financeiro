import type { CurrencyCode } from '../../../shared/types.ts';
import { toBrasiliaDate, toCalendarDate } from '../domain/dates.ts';
import { mapAssetClass } from '../domain/investments.ts';
import { normalizeSpend, toCents } from '../domain/money.ts';
import type {
  SourceAccountLike,
  SourceBillLike,
  SourceInvestmentLike,
  SourceInvestmentTxLike,
  SourceTransactionLike,
} from './types.ts';

function safeCurrency(raw: string | null | undefined): CurrencyCode {
  if (raw === 'USD' || raw === 'EUR') return raw;
  return 'BRL';
}

function asIsoString(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString() : null;
  return value;
}

export function mapAccountRow(raw: SourceAccountLike, institution: string, syncAt: string) {
  return {
    accountId: raw.id,
    itemId: raw.itemId,
    kind: raw.type,
    subtype: raw.subtype ?? null,
    name: raw.name,
    marketingName: raw.marketingName ?? null,
    number: raw.number ?? null,
    institution,
    owner: raw.owner ?? null,
    taxNumber: raw.taxNumber ?? null,
    currency: safeCurrency(raw.currencyCode),
    balanceCents: toCents(raw.balance),
    creditLimitCents:
      raw.creditData?.creditLimit !== null && raw.creditData?.creditLimit !== undefined
        ? toCents(raw.creditData.creditLimit)
        : null,
    availableLimitCents:
      raw.creditData?.availableCreditLimit !== null && raw.creditData?.availableCreditLimit !== undefined
        ? toCents(raw.creditData.availableCreditLimit)
        : null,
    closeDate: raw.creditData?.balanceCloseDate ? toCalendarDate(raw.creditData.balanceCloseDate) : null,
    dueDate: raw.creditData?.balanceDueDate ? toCalendarDate(raw.creditData.balanceDueDate) : null,
    brand: raw.creditData?.brand ?? null,
    level: raw.creditData?.level ?? null,
    lastSyncAt: syncAt,
    rawJson: JSON.stringify(raw),
  };
}

export function mapTransactionInput(raw: SourceTransactionLike) {
  const originalCents = toCents(raw.amount);
  const useAccountCurrency =
    Boolean(raw.currencyCode) &&
    raw.currencyCode !== 'BRL' &&
    typeof raw.amountInAccountCurrency === 'number' &&
    Number.isFinite(raw.amountInAccountCurrency);
  const spendCents = normalizeSpend(
    raw.type,
    useAccountCurrency ? toCents(raw.amountInAccountCurrency as number) : originalCents,
  );
  const counterpart =
    raw.type === 'DEBIT'
      ? (raw.paymentData?.receiver ?? null)
      : (raw.paymentData?.payer ?? raw.paymentData?.receiver ?? null);
  const forecastRaw = asIsoString(raw.creditCardMetadata?.billForecastDate);
  const forecastMonth = forecastRaw && /^\d{4}-\d{2}/.test(forecastRaw) ? forecastRaw.slice(0, 7) : null;

  return {
    pluggyId: raw.id,
    providerId: raw.providerId ?? null,
    accountId: raw.accountId,
    date: toCalendarDate(raw.date),
    timestamp: asIsoString(raw.date) ?? '',
    description: raw.description || raw.descriptionRaw || 'Transação',
    descriptionRaw: raw.descriptionRaw ?? null,
    amountOriginalCents: originalCents,
    currency: safeCurrency(raw.currencyCode),
    type: raw.type,
    status: (raw.status || 'POSTED').toUpperCase(),
    spendCents,
    operationType: raw.operationType ?? null,
    pluggyCategoryId: raw.categoryId ?? null,
    pluggyCategory: raw.category ?? null,
    billId: raw.creditCardMetadata?.billId ?? null,
    billForecastMonth: forecastMonth,
    installmentNumber: raw.creditCardMetadata?.installmentNumber ?? null,
    totalInstallments: raw.creditCardMetadata?.totalInstallments ?? null,
    purchaseDate: raw.creditCardMetadata?.purchaseDate
      ? toCalendarDate(raw.creditCardMetadata.purchaseDate)
      : null,
    mcc:
      raw.creditCardMetadata?.payeeMCC !== null && raw.creditCardMetadata?.payeeMCC !== undefined
        ? String(raw.creditCardMetadata.payeeMCC)
        : null,
    counterpartName: counterpart?.name ?? null,
    counterpartDoc: counterpart?.documentNumber?.value ?? null,
    rawJson: JSON.stringify(raw),
  };
}

export function mapBillRow(raw: SourceBillLike) {
  const financeCharges = (raw.financeCharges ?? []).reduce((s, c) => s + toCents(c.amount ?? 0), 0);
  return {
    billId: raw.id,
    accountId: raw.accountId,
    dueDate: toCalendarDate(raw.dueDate),
    closingDate: raw.closingDate ? toCalendarDate(raw.closingDate) : null,
    totalCents: toCents(raw.totalAmount),
    minimumCents:
      raw.minimumPaymentAmount !== null && raw.minimumPaymentAmount !== undefined
        ? toCents(raw.minimumPaymentAmount)
        : null,
    financeChargesCents: financeCharges,
    paymentsJson: raw.payments ? JSON.stringify(raw.payments) : null,
    rawJson: JSON.stringify(raw),
  };
}

export function mapInvestmentRow(raw: SourceInvestmentLike, institution: string, syncAt: string) {
  return {
    investmentId: raw.id,
    itemId: raw.itemId,
    name: raw.name,
    type: raw.type,
    subtype: raw.subtype ?? null,
    assetClass: mapAssetClass(raw.type, raw.subtype, raw.name),
    code: raw.code ?? null,
    isin: raw.isin ?? null,
    issuer: raw.issuer ?? null,
    institution,
    balanceCents: toCents(raw.balance),
    amountCents: raw.amount !== null && raw.amount !== undefined ? toCents(raw.amount) : null,
    amountOriginalCents:
      raw.amountOriginal !== null && raw.amountOriginal !== undefined ? toCents(raw.amountOriginal) : null,
    quantity: raw.quantity ?? null,
    unitValue: raw.value ?? null,
    rate: raw.rate ?? null,
    rateType: raw.rateType ?? null,
    fixedAnnualRate: raw.fixedAnnualRate ?? null,
    dueDate: raw.dueDate ? toCalendarDate(raw.dueDate) : null,
    issueDate: raw.issueDate ? toCalendarDate(raw.issueDate) : null,
    purchaseDate: raw.purchaseDate ? toCalendarDate(raw.purchaseDate) : null,
    taxExempt: raw.taxExempt ? 1 : 0,
    status: raw.status ?? 'ACTIVE',
    referenceDate: raw.date ? toBrasiliaDate(raw.date) : null,
    lastSyncAt: syncAt,
    rawJson: JSON.stringify(raw),
  };
}

export function mapInvestmentTxRow(raw: SourceInvestmentTxLike) {
  return {
    id: raw.id,
    investmentId: raw.investmentId,
    date: toCalendarDate(raw.date),
    type: raw.type ?? null,
    movementType: raw.movementType ?? null,
    quantity: raw.quantity ?? null,
    unitValue: raw.value ?? null,
    amountCents: raw.amount !== null && raw.amount !== undefined ? toCents(raw.amount) : null,
    netAmountCents: raw.netAmount !== null && raw.netAmount !== undefined ? toCents(raw.netAmount) : null,
    description: raw.description ?? null,
    rawJson: JSON.stringify(raw),
  };
}
