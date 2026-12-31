export type DataSourceKind = 'mock' | 'pluggy';
export type AccountKind = 'BANK' | 'CREDIT';
export type CategoryKind = 'expense' | 'income' | 'movement';
export type CategorySource = 'manual' | 'rule' | 'pluggy' | 'keyword' | 'refund' | 'none';
export type MovementReason = 'bill_payment' | 'own_transfer' | 'investment' | 'manual';
export type FlowKind = 'expense' | 'income' | 'movement' | 'excluded';
export type AssetClass =
  'Renda fixa' | 'Fundos' | 'Ações' | 'ETFs' | 'FIIs' | 'Previdência' | 'Exterior' | 'Outros';
export const ASSET_CLASSES: AssetClass[] = [
  'Renda fixa',
  'Fundos',
  'Ações',
  'ETFs',
  'FIIs',
  'Previdência',
  'Exterior',
  'Outros',
];
export type CurrencyCode = 'BRL' | 'USD' | 'EUR';
export type SpendingBasis = 'bill' | 'purchase';
export type ConnectionState = 'ok' | 'stale' | 'empty_read' | 'auth_expired' | 'error';
export type ReviewReason = 'uncategorized' | 'ambiguous' | 'new' | 'bank_suggested';
export type ManualInvestmentKind = 'asset' | 'value';
export type InsightSeverity = 'info' | 'warning' | 'alert';
export type InsightType =
  | 'spending_outlier'
  | 'duplicate_charge'
  | 'subscription_change'
  | 'idle_cash'
  | 'issuer_concentration'
  | 'maturity_soon'
  | 'bill_above_normal'
  | 'review_pending'
  | 'authorization_expiring'
  | 'account_stale'
  | 'weekly_summary'
  | 'manual_stale';

export type PaymentProviderKind = 'mock' | 'pluggy';
export type PaymentKind = 'pix_key' | 'brcode' | 'bill';
export type PaymentStatus =
  'draft' | 'awaiting_bank_auth' | 'authorized' | 'completed' | 'rejected' | 'expired' | 'canceled';
export type PixKeyType = 'cpf' | 'cnpj' | 'email' | 'phone' | 'evp';

export interface ApiErrorBody {
  error: string;
  message: string;
}

export interface MetaResponse {
  dataSource: DataSourceKind;
  paymentProvider: PaymentProviderKind;
  today: string;
  currentMonth: string;
  firstMonth: string;
  lastMonth: string;
  monthCutoffDay: number;
  reviewCount: number;
  lastSyncAt: string | null;
  syncRunning: boolean;
  syncHealth: ConnectionState;
  lanProtected: boolean;
  cloudMode?: boolean;
}

export interface CycleSettingsResponse {
  monthCutoffDay: number;
  previousMonthCutoffDay: number;
  currentMonth: string;
  updatedCount: number;
}

export interface CategoryNode {
  id: string;
  name: string;
  parentId: string | null;
  color: string;
  icon: string | null;
  kind: CategoryKind;
  isMovement: boolean;
  children: CategoryNode[];
}

export interface AccountDto {
  accountId: string;
  itemId: string;
  kind: AccountKind;
  subtype: string | null;
  name: string;
  displayName: string;
  number: string | null;
  institution: string;
  currency: CurrencyCode;
  balanceCents: number;
  creditLimitCents: number | null;
  availableLimitCents: number | null;
  brand: string | null;
  level: string | null;
  lastSyncAt: string | null;
}

export interface AccountsResponse {
  accounts: AccountDto[];
}

export interface ConnectionAccountDto extends AccountDto {
  autoHidden: boolean;
  hiddenOverride: boolean | null;
  effectiveHidden: boolean;
  recentTxCount: number;
  totalTxCount: number;
}

export interface ConnectionItemDto {
  itemId: string;
  institution: string;
  connectorName: string | null;
  status: string | null;
  state: ConnectionState;
  sourceUpdatedAt: string | null;
  consentExpiresAt: string | null;
  daysUntilExpiry: number | null;
  lastSyncAt: string | null;
  alert: string | null;
  accounts: ConnectionAccountDto[];
}

export interface SyncRunDto {
  id: number;
  startedAt: string;
  finishedAt: string | null;
  trigger: string;
  status: string;
  summary: {
    added?: number;
    updated?: number;
    removed?: number;
    accounts?: number;
    investments?: number;
  } | null;
  warnings: string[];
  error: string | null;
}

export interface ConnectionsResponse {
  dataSource: DataSourceKind;
  items: ConnectionItemDto[];
  lastSync: SyncRunDto | null;
  consentDaysRemaining: number | null;
}

export interface SyncLogResponse {
  runs: SyncRunDto[];
}

export type InsightTextPart = { text: string } | { cents: number };

export interface InsightDto {
  id: string;
  type: InsightType;
  severity: InsightSeverity;
  title: string;
  body: string;
  titleParts: InsightTextPart[];
  bodyParts: InsightTextPart[];
  amountCents: number | null;
  relevance: number;
  link: string | null;
  createdAt: string;
  dismissedAt: string | null;
}

export interface InsightsResponse {
  items: InsightDto[];
  mutedTypes: InsightType[];
}

export interface InsightThresholds {
  spendingOutlier: {
    ratio: number;
    minDifferenceCents: number;
    minAmountCents: number;
    minPace: number;
    months: number;
  };
  duplicateCharge: { maxDays: number; lookbackDays: number };
  subscriptionChange: { increasePct: number };
  idleCash: { multiple: number; days: number; months: number };
  issuerConcentration: { maxShare: number; fgcLimitCents: number };
  maturitySoon: { days: number };
  billAboveNormal: { ratio: number; months: number };
  reviewPending: { minCount: number };
  authorizationExpiring: { warnDays: number };
  accountStale: { days: number };
  weeklySummary: { weekday: number };
  manualStale: { days: number };
}

export interface SubcategorySpending {
  categoryId: string;
  name: string;
  color: string;
  icon: string | null;
  amountCents: number;
  share: number;
  count: number;
  isOwn?: boolean;
}

export interface CategorySpending {
  categoryId: string;
  name: string;
  color: string;
  icon: string | null;
  amountCents: number;
  share: number;
  count: number;
  previousAmountCents: number;
  subcategories: SubcategorySpending[];
}

export interface SpendingResponse {
  month: string;
  basis: SpendingBasis;
  totalCents: number;
  previousTotalCents: number;
  categories: CategorySpending[];
  outside: CategorySpending[];
}

export interface MonthlySpendingPoint {
  month: string;
  totalCents: number;
  byCategory: Record<string, number>;
}

export interface MonthlySpendingResponse {
  end: string;
  basis: SpendingBasis;
  series: MonthlySpendingPoint[];
  categories: Array<{ id: string; name: string; color: string; icon: string | null }>;
}

export interface RecurringItem {
  key: string;
  description: string;
  accountId: string;
  accountName: string;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  categoryIcon: string | null;
  averageCents: number;
  lastCents: number;
  previousCents: number | null;
  lastDate: string;
  nextExpectedDate: string;
  overdue: boolean;
  occurrences: number;
  status: 'active' | 'new' | 'increased';
  changePct: number | null;
}

export interface RecurringResponse {
  monthlyTotalCents: number;
  items: RecurringItem[];
}

export interface CashflowDay {
  date: string;
  incomeCents: number;
  expenseCents: number;
  netCents: number;
}

export interface CashflowResponse {
  month: string;
  basis: SpendingBasis;
  incomeCents: number;
  investmentIncomeCents: number;
  transfersInCents: number;
  otherIncomeCents: number;
  expenseCents: number;
  netCents: number;
  movementsInCents: number;
  movementsOutCents: number;
  days: CashflowDay[];
}

export interface NetWorthPoint {
  date: string;
  totalCents: number;
  accountsCents: number;
  investmentsCents: number;
  cardDebtCents: number;
}

export interface NextBillSummary {
  accountId: string;
  accountName: string;
  institution: string;
  dueDate: string;
  closingDate: string;
  amountCents: number;
  status: 'closed' | 'open';
  datesEstimated: boolean;
  dueSoon: boolean;
}

export interface OverviewResponse {
  month: string;
  basis: SpendingBasis;
  netWorth: {
    totalCents: number;
    accountsCents: number;
    investmentsCents: number;
    cardDebtCents: number;
    changeInMonthCents: number;
    series: NetWorthPoint[];
  };
  spending: {
    monthCents: number;
    previousMonthCents: number;
    average6mCents: number;
    averageFrom: string;
    averageTo: string;
    forecastCents: number;
    isCurrentMonth: boolean;
  };
  topCategories: CategorySpending[];
  nextBills: NextBillSummary[];
  insights: InsightDto[];
  sync: Array<{
    accountId: string;
    displayName: string;
    institution: string;
    kind: AccountKind;
    lastSyncAt: string | null;
    state: ConnectionState;
  }>;
}

export interface TransactionDto {
  localKey: string;
  accountId: string;
  accountName: string;
  accountKind: AccountKind;
  institution: string;
  date: string;
  purchaseDate: string | null;
  statementMonth: string;
  statementMonthOverridden: boolean;
  description: string;
  descriptionRaw: string | null;
  amountCents: number;
  originalAmountCents: number;
  currency: CurrencyCode;
  type: 'DEBIT' | 'CREDIT';
  status: string;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  categoryIcon: string | null;
  categorySource: CategorySource;
  parentCategoryId: string;
  flow: FlowKind;
  inTotals: boolean;
  isMovement: boolean;
  movementReason: MovementReason | null;
  movementOverridden: boolean;
  isDuplicate: boolean;
  isRemoved: boolean;
  isNew: boolean;
  billId: string | null;
  installmentNumber: number | null;
  totalInstallments: number | null;
  counterpartName: string | null;
  reviewReason: ReviewReason | null;
  needsReview: boolean;
  note: string | null;
  explainReason: string;
}

export interface TransactionListResponse {
  page: number;
  pageSize: number;
  total: number;
  totalAmountCents: number;
  reviewCount: number;
  items: TransactionDto[];
}

export interface CategoryRuleDto {
  id: number;
  pattern: string;
  matchType: string;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  categoryIcon: string | null;
  matchCount: number;
  createdAt: string;
}

export interface RulePreviewResponse {
  pattern: string;
  allowed: boolean;
  reason: string | null;
  matchCount: number;
  sampleDescriptions: string[];
}

export interface RecategorizeResponse {
  transaction: TransactionDto;
  rule: CategoryRuleDto | null;
  affectedCount: number;
  ruleCreated: boolean;
  previousRuleCategoryId: string | null;
}

export interface ReviewSnapshot {
  localKey: string;
  reviewedAt: string | null;
  prevIsNew: number | null;
  isNew: number;
  hadOverride: boolean;
}

export interface ConfirmReviewResponse {
  confirmedCount: number;
  previous: ReviewSnapshot[];
}

export interface CardBillDto {
  billId: string | null;
  month: string;
  dueDate: string;
  closingDate: string;
  purchasesCents: number;
  totalCents: number | null;
  differenceCents: number | null;
  hasMismatch: boolean;
  txCount: number;
  status: 'open' | 'closed';
  datesEstimated: boolean;
}

export interface CardDto {
  accountId: string;
  displayName: string;
  institution: string;
  brand: string | null;
  level: string | null;
  number: string | null;
  creditLimitCents: number;
  usedCents: number;
  availableCents: number;
  usedShare: number;
  currentBill: CardBillDto;
  previousBills: CardBillDto[];
  billCheckAvailable: boolean;
  lastSyncAt: string | null;
}

export interface CardsResponse {
  cards: CardDto[];
}

export interface CommitmentMonthDto {
  month: string;
  postedCents: number;
  projectedCents: number;
  totalCents: number;
  items: Array<{
    accountId: string;
    accountName: string;
    description: string;
    installmentNumber: number;
    totalInstallments: number;
    amountCents: number;
    projected: boolean;
  }>;
}

export interface CommitmentsResponse {
  months: CommitmentMonthDto[];
}

export interface AllocationSlice {
  name: string;
  amountCents: number;
  share: number;
  count: number;
}

export interface InvestmentMemberDto {
  investmentId: string;
  name: string;
  balanceCents: number;
  dueDate: string | null;
  issueDate: string | null;
  rateLabel: string | null;
  quantity: number | null;
  unitValue: number | null;
}

export interface PositionDto {
  positionId: string;
  name: string;
  assetClass: AssetClass;
  institution: string;
  issuer: string;
  type: string;
  subtype: string | null;
  rateLabel: string | null;
  dueDate: string | null;
  balanceCents: number;
  share: number;
  count: number;
  taxExempt: boolean;
  manual: boolean;
  manualId: number | null;
  manualKind: ManualInvestmentKind | null;
  ticker: string | null;
  currency: CurrencyCode;
  originalBalanceCents: number | null;
  fxRate: number | null;
  fxDate: string | null;
  referenceDate: string | null;
  stale: boolean;
  members: InvestmentMemberDto[];
}

export interface MaturityItemDto {
  investmentId: string;
  name: string;
  institution: string;
  issuer: string;
  dueDate: string;
  daysToMaturity: number;
  balanceCents: number;
  rateLabel: string | null;
}

export interface InvestmentsResponse {
  totalCents: number;
  historyStartsAt: string | null;
  allocation: {
    byClass: AllocationSlice[];
    byInstitution: AllocationSlice[];
    byIssuer: AllocationSlice[];
  };
  positions: PositionDto[];
  maturities: MaturityItemDto[];
}

export interface InvestmentMovementDto {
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

export interface InvestmentMovementsResponse {
  investmentId: string;
  items: InvestmentMovementDto[];
}

export interface InvestmentHistoryPoint {
  date: string;
  balanceCents: number;
}

export interface InvestmentHistoryResponse {
  points: InvestmentHistoryPoint[];
}

export interface PerformancePoint {
  date: string;
  portfolio: number;
  cdi: number | null;
  ipca: number | null;
}

export interface PerformanceResponse {
  from: string | null;
  to: string | null;
  points: PerformancePoint[];
  portfolioPct: number | null;
  cdiPct: number | null;
  ipcaPct: number | null;
}

export interface BenchmarksResponse {
  series: string;
  points: Array<{ date: string; value: number }>;
}

export interface ManualInvestmentDto {
  id: number;
  name: string;
  institution: string;
  assetClass: AssetClass;
  kind: ManualInvestmentKind;
  ticker: string | null;
  currency: CurrencyCode;
  quantity: number | null;
  valueCents: number;
  investedCents: number | null;
  referenceDate: string;
  note: string | null;
  startDate: string;
  brlValueCents: number;
  fxRate: number | null;
  fxDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ManualInvestmentsResponse {
  items: ManualInvestmentDto[];
}

export interface TickerLookupResponse {
  ticker: string;
  name: string;
  currency: CurrencyCode;
  exchange: string | null;
  instrumentType: string | null;
  priceCents: number;
  priceDate: string;
  brlPriceCents: number;
  fxRate: number | null;
}

export interface PaymentRecipientDto {
  id: string;
  name: string;
  pixKey: string;
  keyType: PixKeyType;
  bankName: string | null;
  city: string;
  createdAt: string;
}

export interface PaymentEventDto {
  id: number;
  actor: 'user' | 'provider' | 'system';
  eventType: string;
  detail: Record<string, unknown> | null;
  createdAt: string;
}

export interface PaymentIntentDto {
  id: string;
  idempotencyKey: string;
  provider: PaymentProviderKind;
  externalId: string | null;
  kind: PaymentKind;
  status: PaymentStatus;
  amountCents: number;
  description: string;
  sourceAccountId: string | null;
  sourceAccountName: string | null;
  recipientName: string;
  recipientKey: string | null;
  recipientKeyType: PixKeyType | null;
  recipientCity: string | null;
  brcodePayload: string | null;
  authUrl: string | null;
  linkedTxLocalKey: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  authorizedAt: string | null;
  completedAt: string | null;
  events: PaymentEventDto[];
}

export interface PaymentsResponse {
  provider: PaymentProviderKind;
  dailyUsedCents: number;
  dailyLimitCents: number;
  items: PaymentIntentDto[];
  recipients: PaymentRecipientDto[];
}

export interface BrCodeResponse {
  payload: string;
  valid: boolean;
  merchantName: string;
  merchantCity: string;
  pixKey: string;
  keyType: PixKeyType | null;
  amountCents: number | null;
  txId: string | null;
  crc: string;
}

export interface AuthStatusResponse {
  lanProtected: boolean;
  authenticated: boolean;
  bindHost: string;
  cloudMode?: boolean;
}

export interface PairingInfoResponse {
  enabled: boolean;
  bindHost: string;
  port: number;
  pairingUrls: string[];
}

export interface PluggyConfigStatusDto {
  cloudMode: boolean;
  signedIn: boolean;
  configured: boolean;
  dataSource: DataSourceKind;
  clientIdMasked: string | null;
  itemIds: string[];
  authorizedAt: string | null;
  paymentsSandbox: boolean;
}
