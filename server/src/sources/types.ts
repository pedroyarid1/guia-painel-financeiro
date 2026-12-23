export interface SourceItemLike {
  id: string;
  connector?: { name?: string | null } | null;
  status?: string | null;
  executionStatus?: string | null;
  statusDetail?: unknown;
  lastUpdatedAt?: string | null;
  consentExpiresAt?: string | null;
}

export interface SourceAccountLike {
  id: string;
  itemId: string;
  type: 'BANK' | 'CREDIT';
  subtype?: string | null;
  name: string;
  marketingName?: string | null;
  number?: string | null;
  owner?: string | null;
  taxNumber?: string | null;
  currencyCode?: string | null;
  balance: number;
  creditData?: {
    creditLimit?: number | null;
    availableCreditLimit?: number | null;
    balanceCloseDate?: string | null;
    balanceDueDate?: string | null;
    brand?: string | null;
    level?: string | null;
  } | null;
}

export interface SourceTransactionLike {
  id: string;
  providerId?: string | null;
  accountId: string;
  date: string;
  description: string;
  descriptionRaw?: string | null;
  amount: number;
  amountInAccountCurrency?: number | null;
  currencyCode?: string | null;
  type: 'DEBIT' | 'CREDIT';
  status?: string | null;
  operationType?: string | null;
  categoryId?: string | null;
  category?: string | null;
  creditCardMetadata?: {
    billId?: string | null;
    billForecastDate?: string | null;
    installmentNumber?: number | null;
    totalInstallments?: number | null;
    purchaseDate?: string | null;
    payeeMCC?: string | number | null;
  } | null;
  paymentData?: {
    receiver?: { name?: string | null; documentNumber?: { value?: string | null } | null } | null;
    payer?: { name?: string | null; documentNumber?: { value?: string | null } | null } | null;
  } | null;
}

export interface SourceBillLike {
  id: string;
  accountId: string;
  dueDate: string;
  closingDate?: string | null;
  totalAmount: number;
  minimumPaymentAmount?: number | null;
  financeCharges?: Array<{ amount?: number | null }> | null;
  payments?: unknown;
}

export interface SourceInvestmentLike {
  id: string;
  itemId: string;
  name: string;
  type: string;
  subtype?: string | null;
  code?: string | null;
  isin?: string | null;
  issuer?: string | null;
  balance: number;
  amount?: number | null;
  amountOriginal?: number | null;
  quantity?: number | null;
  value?: number | null;
  rate?: number | null;
  rateType?: string | null;
  fixedAnnualRate?: number | null;
  dueDate?: string | null;
  issueDate?: string | null;
  purchaseDate?: string | null;
  taxes?: number | null;
  taxExempt?: boolean | null;
  status?: string | null;
  lastMonthRate?: number | null;
  date?: string | null;
}

export interface SourceInvestmentTxLike {
  id: string;
  investmentId: string;
  date: string;
  type?: string | null;
  movementType?: string | null;
  quantity?: number | null;
  value?: number | null;
  amount?: number | null;
  netAmount?: number | null;
  description?: string | null;
}

export interface ItemBundle {
  item: SourceItemLike;
  accounts: SourceAccountLike[];
  bills: SourceBillLike[];
  transactionsByAccount: Map<string, SourceTransactionLike[]>;
  investments: SourceInvestmentLike[];
  investmentTxsById: Map<string, SourceInvestmentTxLike[]>;
  investmentsSkipped?: boolean;
}

export interface DataSource {
  kind: 'mock' | 'pluggy';
  listItemIds(): string[];
  fetchItemBundle(itemId: string, options: { fromDate: string; today: string }): Promise<ItemBundle>;
  seedInitialSnapshots?(): {
    accountSnapshots: Array<{
      accountId: string;
      date: string;
      balanceCents: number;
      liabilityCents: number | null;
    }>;
    investmentSnapshots: Array<{
      investmentId: string;
      date: string;
      balanceCents: number;
      amountCents: number | null;
      quantity: number | null;
    }>;
  };
}
