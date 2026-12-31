import type {
  AccountsResponse,
  ApiErrorBody,
  AuthStatusResponse,
  BrCodeResponse,
  CardsResponse,
  CashflowResponse,
  CategoryNode,
  CategoryRuleDto,
  CommitmentsResponse,
  ConfirmReviewResponse,
  ConnectionsResponse,
  CycleSettingsResponse,
  InsightsResponse,
  InvestmentHistoryResponse,
  InvestmentMovementsResponse,
  InvestmentsResponse,
  ManualInvestmentDto,
  MetaResponse,
  MonthlySpendingResponse,
  OverviewResponse,
  PairingInfoResponse,
  PaymentIntentDto,
  PaymentKind,
  PaymentRecipientDto,
  PaymentsResponse,
  PerformanceResponse,
  PluggyConfigStatusDto,
  RecategorizeResponse,
  RecurringResponse,
  ReviewSnapshot,
  RulePreviewResponse,
  SpendingBasis,
  SpendingResponse,
  SyncLogResponse,
  SyncRunDto,
  TickerLookupResponse,
  TransactionDto,
  TransactionListResponse,
} from '../../../shared/types.ts';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let apiTokenGetter: ((forceRefresh?: boolean) => Promise<string | null>) | null = null;
let apiEnsureSignedIn: (() => Promise<string | null>) | null = null;

export function setApiAuthHooks(hooks: {
  getToken: (forceRefresh?: boolean) => Promise<string | null>;
  ensureSignedIn: () => Promise<string | null>;
}): void {
  apiTokenGetter = hooks.getToken;
  apiEnsureSignedIn = hooks.ensureSignedIn;
}

async function request<T>(
  url: string,
  init: RequestInit = {},
  retriedAuth = false,
  forceRefresh = false,
): Promise<T> {
  const token = apiTokenGetter ? await apiTokenGetter(forceRefresh) : null;
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...init,
    headers: {
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
  if (res.status === 204) return undefined as T;
  if (!res.ok) {
    let body: ApiErrorBody | null = null;
    try {
      body = (await res.json()) as ApiErrorBody;
    } catch {}
    if (res.status === 401 && body?.error === 'INVALID_TOKEN' && !forceRefresh && apiTokenGetter) {
      const refreshed = await apiTokenGetter(true);
      if (refreshed) {
        return request<T>(url, init, retriedAuth, true);
      }
    }
    if (res.status === 401 && body?.error === 'AUTH_REQUIRED' && !retriedAuth && apiEnsureSignedIn) {
      const freshToken = await apiEnsureSignedIn();
      if (freshToken) {
        return request<T>(url, init, true, false);
      }
    }
    throw new ApiError(res.status, body?.error ?? 'HTTP_ERROR', body?.message ?? `Erro HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    p.set(k, v === true ? '1' : String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : '';
}

export const api = {
  getJson: <T>(url: string, signal?: AbortSignal) => request<T>(url, { signal }),
  meta: () => request<MetaResponse>('/api/meta'),
  authStatus: () => request<AuthStatusResponse>('/api/auth/status'),
  pluggyConfig: () => request<PluggyConfigStatusDto>('/api/pluggy/config'),
  savePluggyConfig: (body: {
    clientId: string;
    clientSecret?: string;
    itemIds: string;
    authorizedAt?: string;
    paymentsSandbox?: boolean;
  }) =>
    request<{ ok: boolean; sync: SyncRunDto; config: PluggyConfigStatusDto }>('/api/pluggy/config', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deletePluggyConfig: () =>
    request<{ ok: boolean; config: PluggyConfigStatusDto }>('/api/pluggy/config', { method: 'DELETE' }),
  pair: (token: string) =>
    request<{ ok: boolean }>('/api/auth/pair', { method: 'POST', body: JSON.stringify({ token }) }),
  pairing: () => request<PairingInfoResponse>('/api/auth/pairing'),
  categories: () => request<CategoryNode[]>('/api/categories'),
  accounts: () => request<AccountsResponse>('/api/accounts'),
  setAccountVisibility: (id: string, hidden: boolean | null) =>
    request(`/api/accounts/${encodeURIComponent(id)}/visibility`, {
      method: 'PATCH',
      body: JSON.stringify({ hidden }),
    }),
  overview: (month: string, basis: SpendingBasis, signal?: AbortSignal) =>
    request<OverviewResponse>(`/api/overview${qs({ month, basis })}`, { signal }),
  spending: (month: string, basis: SpendingBasis, signal?: AbortSignal) =>
    request<SpendingResponse>(`/api/spending${qs({ month, basis })}`, { signal }),
  spendingMonthly: (end: string, months: number, basis: SpendingBasis, signal?: AbortSignal) =>
    request<MonthlySpendingResponse>(`/api/spending/monthly${qs({ end, months, basis })}`, { signal }),
  recurring: (signal?: AbortSignal) => request<RecurringResponse>('/api/spending/recurring', { signal }),
  cashflow: (month: string, basis: SpendingBasis, signal?: AbortSignal) =>
    request<CashflowResponse>(`/api/spending/cashflow${qs({ month, basis })}`, { signal }),
  transactions: (
    params: Record<string, string | number | boolean | undefined | null>,
    signal?: AbortSignal,
  ) => request<TransactionListResponse>(`/api/transactions${qs(params)}`, { signal }),
  recategorize: (key: string, body: { categoryId: string; createRule?: boolean; rulePattern?: string }) =>
    request<RecategorizeResponse>(`/api/transactions/${encodeURIComponent(key)}/category`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  clearCategory: (key: string) =>
    request<TransactionDto>(`/api/transactions/${encodeURIComponent(key)}/category`, { method: 'DELETE' }),
  setMovement: (key: string, isMovement: boolean | null) =>
    request<TransactionDto>(`/api/transactions/${encodeURIComponent(key)}/movement`, {
      method: 'PATCH',
      body: JSON.stringify({ isMovement }),
    }),
  setNote: (key: string, note: string | null) =>
    request<TransactionDto>(`/api/transactions/${encodeURIComponent(key)}/note`, {
      method: 'PATCH',
      body: JSON.stringify({ note }),
    }),
  setTransactionMonth: (key: string, statementMonth: string | null) =>
    request<{ transaction: TransactionDto; previousStatementMonthOverride: string | null }>(
      `/api/transactions/${encodeURIComponent(key)}/month`,
      {
        method: 'PATCH',
        body: JSON.stringify({ statementMonth }),
      },
    ),
  setMonthCutoffDay: (monthCutoffDay: number) =>
    request<CycleSettingsResponse>('/api/settings/cycle', {
      method: 'PATCH',
      body: JSON.stringify({ monthCutoffDay }),
    }),
  confirmReviewed: (body: { keys?: string[]; query?: Record<string, any> }) =>
    request<ConfirmReviewResponse>('/api/transactions/reviewed', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  undoConfirmReviewed: (previous: ReviewSnapshot[]) =>
    request<{ restoredCount: number }>('/api/transactions/reviewed/undo', {
      method: 'POST',
      body: JSON.stringify({ previous }),
    }),
  rules: () => request<{ rules: CategoryRuleDto[] }>('/api/rules'),
  previewRule: (pattern: string, signal?: AbortSignal) =>
    request<RulePreviewResponse>(`/api/rules/preview${qs({ pattern })}`, { signal }),
  createRule: (body: { pattern: string; categoryId: string; id?: number; createdAt?: string }) =>
    request<CategoryRuleDto>('/api/rules', { method: 'POST', body: JSON.stringify(body) }),
  deleteRule: (id: number) => request<void>(`/api/rules/${id}`, { method: 'DELETE' }),
  cards: (signal?: AbortSignal) => request<CardsResponse>('/api/cards', { signal }),
  commitments: (months = 12, signal?: AbortSignal) =>
    request<CommitmentsResponse>(`/api/cards/commitments${qs({ months })}`, { signal }),
  investments: (signal?: AbortSignal) => request<InvestmentsResponse>('/api/investments', { signal }),
  investmentMovements: (id: string) =>
    request<InvestmentMovementsResponse>(`/api/investments/${encodeURIComponent(id)}/movements`),
  investmentHistory: (signal?: AbortSignal) =>
    request<InvestmentHistoryResponse>('/api/investments/history', { signal }),
  investmentPerformance: (signal?: AbortSignal) =>
    request<PerformanceResponse>('/api/investments/performance', { signal }),
  lookupTicker: (ticker: string) =>
    request<TickerLookupResponse>(`/api/manual-investments/lookup${qs({ ticker })}`),
  createManual: (body: Record<string, any>) =>
    request<ManualInvestmentDto>('/api/manual-investments', { method: 'POST', body: JSON.stringify(body) }),
  updateManual: (id: number, body: Record<string, any>) =>
    request<ManualInvestmentDto>(`/api/manual-investments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteManual: (id: number) => request<void>(`/api/manual-investments/${id}`, { method: 'DELETE' }),
  restoreManual: (id: number) =>
    request<ManualInvestmentDto>(`/api/manual-investments/${id}/restore`, { method: 'POST' }),
  insights: (includeDismissed = false, signal?: AbortSignal) =>
    request<InsightsResponse>(`/api/insights${qs({ includeDismissed })}`, { signal }),
  dismissInsight: (id: string, scope: 'one' | 'type' = 'one') =>
    request<InsightsResponse>(`/api/insights/${encodeURIComponent(id)}/dismiss`, {
      method: 'POST',
      body: JSON.stringify({ scope }),
    }),
  restoreInsight: (id: string) =>
    request<InsightsResponse>(`/api/insights/${encodeURIComponent(id)}/restore`, { method: 'POST' }),
  unmuteInsightType: (type: string) =>
    request<InsightsResponse>(`/api/insights/muted/${encodeURIComponent(type)}`, { method: 'DELETE' }),
  connections: (signal?: AbortSignal) => request<ConnectionsResponse>('/api/connections', { signal }),
  sync: () => request<SyncRunDto>('/api/sync', { method: 'POST' }),
  syncLog: (limit = 10) => request<SyncLogResponse>(`/api/sync/log${qs({ limit })}`),
  payments: (signal?: AbortSignal) => request<PaymentsResponse>('/api/payments', { signal }),
  createRecipient: (body: { name: string; pixKey: string; bankName?: string; city?: string }) =>
    request<PaymentRecipientDto>('/api/payments/recipients', { method: 'POST', body: JSON.stringify(body) }),
  deleteRecipient: (id: string) =>
    request<void>(`/api/payments/recipients/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  brcode: (body: Record<string, any>) =>
    request<BrCodeResponse>('/api/payments/brcode', { method: 'POST', body: JSON.stringify(body) }),
  createPayment: (body: {
    idempotencyKey?: string;
    kind: PaymentKind;
    amountCents: number;
    description: string;
    sourceAccountId?: string | null;
    recipientName: string;
    recipientKey?: string | null;
    recipientCity?: string | null;
    brcodePayload?: string | null;
  }) => request<PaymentIntentDto>('/api/payments', { method: 'POST', body: JSON.stringify(body) }),
  authorizePayment: (id: string) =>
    request<PaymentIntentDto>(`/api/payments/${encodeURIComponent(id)}/authorize`, { method: 'POST' }),
  mockPaymentDecision: (id: string, decision: 'approve' | 'reject') =>
    request<PaymentIntentDto>(`/api/payments/${encodeURIComponent(id)}/mock-decision`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    }),
  refreshPayment: (id: string) =>
    request<PaymentIntentDto>(`/api/payments/${encodeURIComponent(id)}/refresh`, { method: 'POST' }),
  markPaymentPaid: (id: string) =>
    request<PaymentIntentDto>(`/api/payments/${encodeURIComponent(id)}/mark-paid`, { method: 'POST' }),
  reopenPayment: (id: string, status: 'draft' | 'awaiting_bank_auth' = 'draft') =>
    request<PaymentIntentDto>(`/api/payments/${encodeURIComponent(id)}/reopen`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    }),
  cancelPayment: (id: string) =>
    request<PaymentIntentDto>(`/api/payments/${encodeURIComponent(id)}/cancel`, { method: 'POST' }),
  exportCsvUrl: (params: Record<string, string | number | boolean | undefined | null>) =>
    `/api/transactions/export.csv${qs(params)}`,
};
