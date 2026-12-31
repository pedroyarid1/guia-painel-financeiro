import type {
  AccountKind,
  AssetClass,
  CategoryKind,
  CategorySource,
  CurrencyCode,
  FlowKind,
  InsightSeverity,
  InsightType,
  MovementReason,
} from '../../../shared/types.ts';

export interface ItemRecord {
  itemId: string;
  institution: string;
  connectorName: string | null;
  status: string | null;
  executionStatus: string | null;
  sourceUpdatedAt: string | null;
  consentExpiresAt: string | null;
  lastSyncAt: string | null;
  alert: string | null;
  alertKind: string | null;
}

export interface AccountRecord {
  accountId: string;
  itemId: string;
  kind: AccountKind;
  subtype: string | null;
  name: string;
  marketingName: string | null;
  number: string | null;
  institution: string;
  owner: string | null;
  taxNumber: string | null;
  currency: CurrencyCode;
  balanceCents: number;
  creditLimitCents: number | null;
  availableLimitCents: number | null;
  closeDate: string | null;
  dueDate: string | null;
  brand: string | null;
  level: string | null;
  lastTxSyncAt: string | null;
  lastSyncAt: string | null;
  isRemoved: boolean;
  autoHidden: boolean;
  hiddenOverride: boolean | null;
}

export interface BillRecord {
  billId: string;
  accountId: string;
  dueDate: string;
  closingDate: string | null;
  totalCents: number;
  minimumCents: number | null;
  financeChargesCents: number;
}

export interface TxRecord {
  localKey: string;
  pluggyId: string;
  providerId: string | null;
  accountId: string;
  date: string;
  description: string;
  descriptionRaw: string | null;
  amountOriginalCents: number;
  currency: CurrencyCode;
  type: 'DEBIT' | 'CREDIT';
  status: string;
  spendCents: number;
  operationType: string | null;
  pluggyCategoryId: string | null;
  pluggyCategory: string | null;
  billId: string | null;
  billForecastMonth: string | null;
  installmentNumber: number | null;
  totalInstallments: number | null;
  purchaseDate: string | null;
  mcc: string | null;
  counterpartName: string | null;
  counterpartDoc: string | null;
  statementMonth: string;
  categoryId: string;
  categorySource: CategorySource;
  isMovement: boolean;
  movementReason: MovementReason | null;
  isDuplicate: boolean;
  duplicateOf: string | null;
  isRemoved: boolean;
  removedAt: string | null;
  inTotals: boolean;
  flow: FlowKind;
  refundOf: string | null;
  isNew: boolean;
  reviewFlag: string | null;
  searchText: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface CategoryRecord {
  id: string;
  name: string;
  parentId: string | null;
  color: string;
  sort: number;
  isMovement: boolean;
  icon: string | null;
  kind: CategoryKind;
}

export interface RuleRecord {
  id: number;
  pattern: string;
  matchType: string;
  categoryId: string;
  createdAt: string;
}

export interface OverrideRecord {
  localKey: string;
  categoryId: string | null;
  isMovement: boolean | null;
  reviewedAt: string | null;
  prevIsNew: number | null;
  note: string | null;
  statementMonth: string | null;
  updatedAt: string;
}

export interface InvestmentRecord {
  investmentId: string;
  itemId: string;
  name: string;
  type: string;
  subtype: string | null;
  assetClass: AssetClass;
  code: string | null;
  isin: string | null;
  issuer: string | null;
  institution: string;
  balanceCents: number;
  amountCents: number | null;
  amountOriginalCents: number | null;
  quantity: number | null;
  unitValue: number | null;
  rate: number | null;
  rateType: string | null;
  fixedAnnualRate: number | null;
  dueDate: string | null;
  issueDate: string | null;
  purchaseDate: string | null;
  taxExempt: boolean;
  status: string | null;
  referenceDate: string | null;
  isRemoved: boolean;
  lastSyncAt: string | null;
}

export interface InvestmentTxRecord {
  id: string;
  investmentId: string;
  date: string;
  type: string | null;
  movementType: string | null;
  quantity: number | null;
  unitValue: number | null;
  amountCents: number | null;
  netAmountCents: number | null;
  description: string | null;
}

export interface AccountSnapshotRecord {
  accountId: string;
  date: string;
  balanceCents: number;
  liabilityCents: number | null;
}

export interface InvestmentSnapshotRecord {
  investmentId: string;
  date: string;
  balanceCents: number;
  amountCents: number | null;
  quantity: number | null;
}

export interface BenchmarkPoint {
  series: string;
  date: string;
  value: number;
}

export interface DerivedTxUpdate {
  localKey: string;
  statementMonth: string;
  categoryId: string;
  categorySource: CategorySource;
  isMovement: boolean;
  movementReason: MovementReason | null;
  isDuplicate: boolean;
  duplicateOf: string | null;
  inTotals: boolean;
  flow: FlowKind;
  refundOf: string | null;
  reviewFlag: string | null;
  searchText: string;
}

export interface InsightCandidate {
  id: string;
  type: InsightType;
  severity: InsightSeverity;
  title: string;
  body: string;
  amountCents: number | null;
  relevance: number;
  link: string | null;
  relatedJson: string | null;
}
