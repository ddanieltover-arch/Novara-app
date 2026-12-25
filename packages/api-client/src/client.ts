import {
  ApiResponse,
  HealthCheckResponse,
  AuthResponseData,
  AuthTokens,
  SessionInfo,
  MfaEnrollmentData,
  MfaVerifyResult,
  SimulatedEmailMessage,
  SecurityEventRecord,
  UserAuthProfile,
  OnboardingApplicationDetails,
  EligibilityResult,
  VerificationRequirementItem,
  CustomerAccountWithBalance,
  TransferRecord,
  TransferPreviewResult,
  TransferExecutionResult,
  BeneficiaryRecord,
  NotificationRecord,
  SupportTicketRecord,
  SupportMessageRecord,
  StatementRecordDto,
  StatementPreviewResult,
  CardRecordDto,
  CardTransactionDto,
  IssueCardInput,
  UpdateCardControlsInput,
  SimulateCardSpendInput,
  CardSpendResult,
  AdminCardsOverview,
  CryptoChartRange,
  CryptoChartResponse,
  CryptoMarketResponse,
  CryptoPortfolioSummary,
  CryptoSymbol,
  CryptoTradeInput,
  CryptoTradeResult,
  PlatformCurrencyCode,
} from '@novara/shared';
import {
  RegisterInput,
  LoginInput,
  ResetPasswordInput,
  MfaVerifyInput,
  CreateApplicationInput,
  UpdateApplicationDraftInput,
  SimulatedVerificationInput,
  ReviewApplicationInput,
  InitiateTransferInput,
  PreviewTransferInput,
  CreateBeneficiaryInput,
  UpdateBeneficiaryInput,
  CreateSupportTicketInput,
  ExportStatementInput,
} from '@novara/validation';

export interface ApiClientConfig {
  baseUrl: string;
  accessToken?: string;
  defaultHeaders?: Record<string, string>;
}

export class NovaraApiClient {
  private readonly baseUrl: string;
  private readonly headers: Record<string, string>;
  private accessToken: string | null = null;

  constructor(config: ApiClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/$/, '');
    this.headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...config.defaultHeaders,
    };
    if (config.accessToken) {
      this.accessToken = config.accessToken;
    }
  }

  public setAccessToken(token: string | null): void {
    this.accessToken = token;
  }

  public getAccessToken(): string | null {
    return this.accessToken;
  }

  private getMergedHeaders(extra?: Record<string, string>): Record<string, string> {
    const headers: Record<string, string> = { ...this.headers, ...extra };
    if (this.accessToken) {
      headers['Authorization'] = `Bearer ${this.accessToken}`;
    }
    return headers;
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<ApiResponse<T>> {
    const url = `${this.baseUrl}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
    const headers = this.getMergedHeaders(options.headers as Record<string, string>);

    const response = await fetch(url, {
      ...options,
      credentials: 'same-origin',
      headers,
    });

    const rawText = await response.text();
    let json: ApiResponse<T> | null = null;
    if (rawText) {
      try {
        json = JSON.parse(rawText) as ApiResponse<T>;
      } catch {
        json = null;
      }
    }

    if (!response.ok) {
      const errorMsg = (json as any)?.message || `API error with status ${response.status}`;
      const err: any = new Error(errorMsg);
      err.status = response.status;
      err.error = (json as any)?.error;
      throw err;
    }

    if (!json) {
      throw new Error(`Unexpected non-JSON response (status ${response.status}).`);
    }

    return json;
  }

  // --- Operational Health ---
  public async getHealth(): Promise<ApiResponse<HealthCheckResponse>> {
    return this.request<HealthCheckResponse>('/api/v1/health', { method: 'GET' });
  }

  // --- Authentication ---
  public async register(input: RegisterInput): Promise<ApiResponse<{ user: UserAuthProfile; message: string }>> {
    return this.request<{ user: UserAuthProfile; message: string }>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  public async login(input: LoginInput): Promise<ApiResponse<AuthResponseData>> {
    const res = await this.request<AuthResponseData>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (res.data?.tokens?.accessToken) {
      this.setAccessToken(res.data.tokens.accessToken);
    }
    return res;
  }

  public async logout(refreshToken?: string): Promise<ApiResponse<{ message: string }>> {
    const res = await this.request<{ message: string }>('/api/v1/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken }),
    });
    this.setAccessToken(null);
    return res;
  }

  public async refreshToken(refreshToken?: string): Promise<ApiResponse<{ tokens: AuthTokens }>> {
    const res = await this.request<{ tokens: AuthTokens }>('/api/v1/auth/refresh', {
      method: 'POST',
      body: JSON.stringify(refreshToken ? { refreshToken } : {}),
    });
    if (res.data?.tokens?.accessToken) {
      this.setAccessToken(res.data.tokens.accessToken);
    }
    return res;
  }

  public async verifyEmail(token: string): Promise<ApiResponse<{ success: boolean; message: string }>> {
    return this.request<{ success: boolean; message: string }>('/api/v1/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
  }

  public async forgotPassword(email: string): Promise<ApiResponse<{ success: boolean; message: string }>> {
    return this.request<{ success: boolean; message: string }>('/api/v1/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  }

  public async resetPassword(input: ResetPasswordInput): Promise<ApiResponse<{ success: boolean; message: string }>> {
    return this.request<{ success: boolean; message: string }>('/api/v1/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  // --- Multi-Factor Authentication (MFA) ---
  public async enrollMfa(): Promise<ApiResponse<MfaEnrollmentData>> {
    return this.request<MfaEnrollmentData>('/api/v1/auth/mfa/enroll', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  public async verifyMfa(input: MfaVerifyInput & { userId?: string }): Promise<ApiResponse<MfaVerifyResult>> {
    const res = await this.request<MfaVerifyResult>('/api/v1/auth/mfa/verify', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (res.data?.tokens?.accessToken) {
      this.setAccessToken(res.data.tokens.accessToken);
    }
    return res;
  }

  // --- Sessions Management ---
  public async getSessions(): Promise<ApiResponse<{ sessions: SessionInfo[] }>> {
    return this.request<{ sessions: SessionInfo[] }>('/api/v1/auth/sessions', {
      method: 'GET',
    });
  }

  public async revokeSession(sessionId: string): Promise<ApiResponse<{ message: string }>> {
    return this.request<{ message: string }>(`/api/v1/auth/sessions/${sessionId}`, {
      method: 'DELETE',
    });
  }

  public async getMe(): Promise<ApiResponse<{ user: UserAuthProfile }>> {
    return this.request<{ user: UserAuthProfile }>('/api/v1/auth/me', {
      method: 'GET',
    });
  }

  // --- Development Outbox & Security Events ---
  public async getDevOutbox(): Promise<ApiResponse<{ messages: SimulatedEmailMessage[] }>> {
    return this.request<{ messages: SimulatedEmailMessage[] }>('/api/v1/auth/dev-outbox', {
      method: 'GET',
    });
  }

  public async getSecurityEvents(limit = 50): Promise<ApiResponse<{ events: SecurityEventRecord[] }>> {
    return this.request<{ events: SecurityEventRecord[] }>(`/api/v1/auth/security-events?limit=${limit}`, {
      method: 'GET',
    });
  }

  // --- RBAC Demo Endpoints ---
  public async getUserProfile(userId: string): Promise<ApiResponse<any>> {
    return this.request<any>(`/api/v1/users/${userId}/profile`, { method: 'GET' });
  }

  public async getAuditOverview(): Promise<ApiResponse<any>> {
    return this.request<any>('/api/v1/admin/audit-overview', { method: 'GET' });
  }

  public async performAdminMutation(action: string): Promise<ApiResponse<any>> {
    return this.request<any>('/api/v1/admin/actions', {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
  }

  public async attemptDirectBalanceEdit(accountId: string, amount: string): Promise<ApiResponse<any>> {
    return this.request<any>(`/api/v1/admin/accounts/${accountId}/balance`, {
      method: 'POST',
      body: JSON.stringify({ amount }),
    });
  }

  // --- Customer Onboarding & KYC Endpoints (Stage 1, Prompt 04) ---
  public async createOnboardingApplication(input?: CreateApplicationInput): Promise<ApiResponse<OnboardingApplicationDetails>> {
    return this.request<OnboardingApplicationDetails>('/api/v1/onboarding/applications', {
      method: 'POST',
      body: JSON.stringify(input || {}),
    });
  }

  public async getMyOnboardingApplication(): Promise<ApiResponse<OnboardingApplicationDetails>> {
    return this.request<OnboardingApplicationDetails>('/api/v1/onboarding/applications/me', {
      method: 'GET',
    });
  }

  public async getOnboardingApplication(id: string): Promise<ApiResponse<OnboardingApplicationDetails>> {
    return this.request<OnboardingApplicationDetails>(`/api/v1/onboarding/applications/${id}`, {
      method: 'GET',
    });
  }

  public async updateOnboardingDraft(
    id: string,
    updates: UpdateApplicationDraftInput,
  ): Promise<ApiResponse<OnboardingApplicationDetails>> {
    return this.request<OnboardingApplicationDetails>(`/api/v1/onboarding/applications/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  }

  public async completeOnboardingStep(
    id: string,
    step: string,
    stepData?: Record<string, unknown>,
  ): Promise<ApiResponse<OnboardingApplicationDetails>> {
    return this.request<OnboardingApplicationDetails>(`/api/v1/onboarding/applications/${id}/steps/${step}/complete`, {
      method: 'POST',
      body: JSON.stringify({ stepData }),
    });
  }

  public async getOnboardingRequirements(id: string): Promise<ApiResponse<{ requirements: VerificationRequirementItem[] }>> {
    return this.request<{ requirements: VerificationRequirementItem[] }>(`/api/v1/onboarding/applications/${id}/requirements`, {
      method: 'GET',
    });
  }

  public async submitOnboardingApplication(id: string): Promise<ApiResponse<OnboardingApplicationDetails>> {
    return this.request<OnboardingApplicationDetails>(`/api/v1/onboarding/applications/${id}/submit`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  public async getOnboardingEligibility(id: string): Promise<ApiResponse<EligibilityResult>> {
    return this.request<EligibilityResult>(`/api/v1/onboarding/applications/${id}/eligibility`, {
      method: 'GET',
    });
  }

  public async processSimulatedVerification(
    id: string,
    input: SimulatedVerificationInput,
  ): Promise<ApiResponse<OnboardingApplicationDetails>> {
    return this.request<OnboardingApplicationDetails>(`/api/v1/onboarding/applications/${id}/simulated-verification`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  public async getOnboardingHistory(id: string): Promise<ApiResponse<{ history: any[] }>> {
    return this.request<{ history: any[] }>(`/api/v1/onboarding/applications/${id}/history`, {
      method: 'GET',
    });
  }

  public async reviewOnboardingApplication(
    id: string,
    input: ReviewApplicationInput,
  ): Promise<ApiResponse<OnboardingApplicationDetails>> {
    return this.request<OnboardingApplicationDetails>(`/api/v1/onboarding/applications/${id}/review`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  public async uploadKycFile(
    applicationId: string,
    kind: 'identity-document' | 'passport-photo',
    file: File,
  ): Promise<
    ApiResponse<{
      id: string;
      kind: 'identity-document' | 'passport-photo';
      originalName: string;
      mimeType: string;
      sizeBytes: number;
      uploadedAt: string;
    }>
  > {
    const url = `${this.baseUrl}/api/v1/onboarding/applications/${applicationId}/files/${kind}`;
    const headers: Record<string, string> = {
      'Content-Type': file.type || 'application/octet-stream',
      Accept: 'application/json',
      'X-File-Name': encodeURIComponent(file.name),
    };
    if (this.accessToken) {
      headers['Authorization'] = `Bearer ${this.accessToken}`;
    }

    const response = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers,
      body: file,
    });

    const json = await response.json();
    if (!response.ok) {
      const err: any = new Error(json?.message || `Upload failed (${response.status})`);
      err.status = response.status;
      throw err;
    }
    return json;
  }

  public async fetchKycFileBlob(
    applicationId: string,
    kind: 'identity-document' | 'passport-photo',
  ): Promise<Blob> {
    const url = `${this.baseUrl}/api/v1/onboarding/applications/${applicationId}/files/${kind}`;
    const headers: Record<string, string> = {};
    if (this.accessToken) {
      headers['Authorization'] = `Bearer ${this.accessToken}`;
    }
    const response = await fetch(url, {
      method: 'GET',
      credentials: 'same-origin',
      headers,
    });
    if (!response.ok) {
      throw new Error(`Unable to load file (${response.status})`);
    }
    return response.blob();
  }

  public async deleteKycFile(
    applicationId: string,
    kind: 'identity-document' | 'passport-photo',
  ): Promise<ApiResponse<{ deleted: boolean; kind: string }>> {
    return this.request<{ deleted: boolean; kind: string }>(
      `/api/v1/onboarding/applications/${applicationId}/files/${kind}`,
      { method: 'DELETE' },
    );
  }

  // --- Customer Accounts & Balances (Stage 1, Prompt 06) ---
  public async getAccounts(filter?: { currency?: string; status?: string }): Promise<ApiResponse<CustomerAccountWithBalance[]>> {
    const params = new URLSearchParams();
    if (filter?.currency) params.append('currency', filter.currency);
    if (filter?.status) params.append('status', filter.status);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return this.request<CustomerAccountWithBalance[]>(`/api/v1/accounts${qs}`, {
      method: 'GET',
    });
  }

  public async getAccountById(id: string): Promise<ApiResponse<CustomerAccountWithBalance>> {
    return this.request<CustomerAccountWithBalance>(`/api/v1/accounts/${id}`, {
      method: 'GET',
    });
  }

  public async getAccountHistory(id: string): Promise<ApiResponse<{ statusHistory: any[]; auditEvents: any[] }>> {
    return this.request<{ statusHistory: any[]; auditEvents: any[] }>(`/api/v1/accounts/${id}/history`, {
      method: 'GET',
    });
  }

  public async provisionAccount(input: {
    currency: PlatformCurrencyCode;
    accountType?: string;
  }): Promise<ApiResponse<CustomerAccountWithBalance>> {
    return this.request<CustomerAccountWithBalance>('/api/v1/accounts', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  // --- Internal Transfers & Transactions (Stage 1, Prompt 07) ---
  public async previewTransfer(input: PreviewTransferInput): Promise<ApiResponse<TransferPreviewResult>> {
    return this.request<TransferPreviewResult>('/api/v1/transfers/preview', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  public async initiateTransfer(
    input: InitiateTransferInput,
    idempotencyKey?: string,
  ): Promise<ApiResponse<TransferExecutionResult>> {
    const headers: Record<string, string> = {};
    if (idempotencyKey) {
      headers['Idempotency-Key'] = idempotencyKey;
    }
    return this.request<TransferExecutionResult>('/api/v1/transfers', {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
    });
  }

  public async listTransfers(filter?: {
    accountId?: string;
    currency?: string;
    status?: string;
    limit?: number;
    offset?: number;
  }): Promise<ApiResponse<TransferRecord[]>> {
    const params = new URLSearchParams();
    if (filter?.accountId) params.append('accountId', filter.accountId);
    if (filter?.currency) params.append('currency', filter.currency);
    if (filter?.status) params.append('status', filter.status);
    if (filter?.limit) params.append('limit', filter.limit.toString());
    if (filter?.offset) params.append('offset', filter.offset.toString());
    const qs = params.toString() ? `?${params.toString()}` : '';
    return this.request<TransferRecord[]>(`/api/v1/transfers${qs}`, {
      method: 'GET',
    });
  }

  public async getTransferById(id: string): Promise<ApiResponse<TransferRecord>> {
    return this.request<TransferRecord>(`/api/v1/transfers/${id}`, {
      method: 'GET',
    });
  }

  public async getTransferHistory(id: string): Promise<ApiResponse<{ statusHistory: any[]; auditEvents: any[] }>> {
    return this.request<{ statusHistory: any[]; auditEvents: any[] }>(`/api/v1/transfers/${id}/history`, {
      method: 'GET',
    });
  }

  public async getFxRates(): Promise<
    ApiResponse<{
      baseCurrency: 'USD';
      rates: Record<'USD' | 'BRL' | 'XAF', string>;
      asOf: string;
      disclaimer: string;
    }>
  > {
    return this.request('/api/v1/transfers/fx-rates', { method: 'GET' });
  }

  public async convertCurrency(input: {
    sourceAccountId: string;
    destinationAccountId: string;
    amount: string;
    idempotencyKey?: string;
  }): Promise<ApiResponse<any>> {
    return this.request('/api/v1/transfers/convert', {
      method: 'POST',
      body: JSON.stringify({
        sourceAccountId: input.sourceAccountId,
        destinationAccountId: input.destinationAccountId,
        amount: input.amount,
        idempotencyKey: input.idempotencyKey || `fx-${crypto.randomUUID()}`,
      }),
    });
  }

  // --- Enterprise Administration & Operations (Stage 2, Prompt 10) ---
  public async getAdminOverview(): Promise<ApiResponse<any>> {
    return this.request<any>('/api/v1/admin/overview', { method: 'GET' });
  }

  public async getAdminCustomers(filter?: {
    search?: string;
    role?: string;
    status?: string;
    market?: string;
  }): Promise<ApiResponse<any[]>> {
    const params = new URLSearchParams();
    if (filter?.search) params.append('search', filter.search);
    if (filter?.role) params.append('role', filter.role);
    if (filter?.status) params.append('status', filter.status);
    if (filter?.market) params.append('market', filter.market);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return this.request<any[]>(`/api/v1/admin/customers${qs}`, { method: 'GET' });
  }

  public async getAdminCustomerById(id: string): Promise<ApiResponse<any>> {
    return this.request<any>(`/api/v1/admin/customers/${id}`, { method: 'GET' });
  }

  public async updateAdminCustomer(
    id: string,
    input: {
      email?: string;
      role?: 'INDIVIDUAL' | 'BUSINESS';
      market?: 'US' | 'BR' | 'CM';
      status?: 'ACTIVE' | 'PENDING_VERIFICATION' | 'SUSPENDED' | 'DEACTIVATED';
      isEmailVerified?: boolean;
    },
  ): Promise<ApiResponse<any>> {
    return this.request<any>(`/api/v1/admin/customers/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  public async deleteAdminCustomer(
    id: string,
  ): Promise<ApiResponse<{ deleted: boolean; id: string; email: string; accountsDeleted: number }>> {
    return this.request<{ deleted: boolean; id: string; email: string; accountsDeleted: number }>(
      `/api/v1/admin/customers/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  }

  public async getAdminStaff(): Promise<ApiResponse<any[]>> {
    return this.request<any[]>('/api/v1/admin/staff', { method: 'GET' });
  }

  public async getAdminAuditLogs(filter?: {
    actor?: string;
    action?: string;
    source?: string;
    limit?: number;
  }): Promise<ApiResponse<any[]>> {
    const params = new URLSearchParams();
    if (filter?.actor) params.append('actor', filter.actor);
    if (filter?.action) params.append('action', filter.action);
    if (filter?.source) params.append('source', filter.source);
    if (filter?.limit) params.append('limit', filter.limit.toString());
    const qs = params.toString() ? `?${params.toString()}` : '';
    return this.request<any[]>(`/api/v1/admin/audit-logs${qs}`, { method: 'GET' });
  }

  public async getAdminComplianceApplications(): Promise<ApiResponse<any[]>> {
    return this.request<any[]>('/api/v1/admin/compliance/applications', { method: 'GET' });
  }

  public async reviewComplianceApplication(
    id: string,
    input: {
      decision: 'APPROVE' | 'REJECT' | 'REQUEST_ADDITIONAL_INFO';
      reviewNotes: string;
      rejectionReason?: string;
      approvedTier?: 'TIER_1_BASIC' | 'TIER_2_ENHANCED' | 'TIER_3_FULL';
    },
  ): Promise<ApiResponse<any>> {
    return this.request<any>(`/api/v1/admin/compliance/applications/${id}/review`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  public async getAdminEmailLogs(): Promise<ApiResponse<any>> {
    return this.request<any>('/api/v1/admin/emails/logs', { method: 'GET' });
  }

  public async resendAdminEmail(logId: string): Promise<ApiResponse<any>> {
    return this.request<any>(`/api/v1/admin/emails/${encodeURIComponent(logId)}/resend`, {
      method: 'POST',
    });
  }

  public async getAdminSocialProofPreview(): Promise<ApiResponse<any>> {
    return this.request<any>('/api/v1/admin/social-proof/preview', { method: 'GET' });
  }

  // --- Account Lifecycle Admin Operations ---
  public async activateAccount(id: string): Promise<ApiResponse<any>> {
    return this.request<any>(`/api/v1/accounts/${id}/activate`, { method: 'POST' });
  }

  public async restrictAccount(id: string, reason: string): Promise<ApiResponse<any>> {
    return this.request<any>(`/api/v1/accounts/${id}/restrict`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  public async liftAccountRestriction(id: string, reason: string): Promise<ApiResponse<any>> {
    return this.request<any>(`/api/v1/accounts/${id}/lift-restriction`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  public async suspendAccount(id: string, reason: string): Promise<ApiResponse<any>> {
    return this.request<any>(`/api/v1/accounts/${id}/suspend`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  public async unsuspendAccount(id: string, reason: string): Promise<ApiResponse<any>> {
    return this.request<any>(`/api/v1/accounts/${id}/unsuspend`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  public async closeAccount(id: string, reason?: string): Promise<ApiResponse<any>> {
    return this.request<any>(`/api/v1/accounts/${id}/close`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || 'Closed by administrative request' }),
    });
  }

  public async adjustAccountBalance(
    id: string,
    input: {
      direction: 'CREDIT' | 'DEBIT';
      amount: string;
      reason: string;
      idempotencyKey?: string;
    },
  ): Promise<ApiResponse<any>> {
    return this.request<any>(`/api/v1/admin/accounts/${id}/adjust`, {
      method: 'POST',
      body: JSON.stringify({
        direction: input.direction,
        amount: input.amount,
        reason: input.reason,
        idempotencyKey: input.idempotencyKey || `adj-${crypto.randomUUID()}`,
      }),
    });
  }

  // --- Ledger Admin Operations ---
  public async getTrialBalance(currency: string = 'USD'): Promise<ApiResponse<any>> {
    return this.request<any>(`/api/v1/ledger/reports/trial-balance?currency=${currency}`, { method: 'GET' });
  }

  public async listJournalEntries(filter?: {
    status?: string;
    source?: string;
    limit?: number;
    offset?: number;
  }): Promise<ApiResponse<any[]>> {
    const params = new URLSearchParams();
    if (filter?.status) params.append('status', filter.status);
    if (filter?.source) params.append('source', filter.source);
    if (filter?.limit) params.append('limit', filter.limit.toString());
    if (filter?.offset) params.append('offset', filter.offset.toString());
    const qs = params.toString() ? `?${params.toString()}` : '';
    return this.request<any[]>(`/api/v1/ledger/journal-entries${qs}`, { method: 'GET' });
  }

  public async listLedgerAccounts(currency?: string): Promise<ApiResponse<any[]>> {
    const qs = currency ? `?currency=${currency}` : '';
    return this.request<any[]>(`/api/v1/ledger/accounts${qs}`, { method: 'GET' });
  }

  public async reverseJournalEntry(
    id: string,
    reason: string,
    idempotencyKey?: string,
  ): Promise<ApiResponse<any>> {
    return this.request<any>(`/api/v1/ledger/journal-entries/${id}/reverse`, {
      method: 'POST',
      body: JSON.stringify({ reason, idempotencyKey: idempotencyKey || `rev-${crypto.randomUUID()}` }),
    });
  }

  // ==============================================================================
  // CUSTOMER SERVICES — BENEFICIARIES (STAGE 2, PROMPT 11)
  // ==============================================================================

  public async getBeneficiaries(filter?: {
    status?: string;
    currency?: string;
    search?: string;
  }): Promise<ApiResponse<BeneficiaryRecord[]>> {
    const params = new URLSearchParams();
    if (filter?.status) params.append('status', filter.status);
    if (filter?.currency) params.append('currency', filter.currency);
    if (filter?.search) params.append('search', filter.search);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return this.request<BeneficiaryRecord[]>(`/api/v1/beneficiaries${qs}`, { method: 'GET' });
  }

  public async getBeneficiaryById(id: string): Promise<ApiResponse<BeneficiaryRecord>> {
    return this.request<BeneficiaryRecord>(`/api/v1/beneficiaries/${id}`, { method: 'GET' });
  }

  public async createBeneficiary(data: CreateBeneficiaryInput): Promise<ApiResponse<BeneficiaryRecord>> {
    return this.request<BeneficiaryRecord>('/api/v1/beneficiaries', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  public async updateBeneficiary(
    id: string,
    data: UpdateBeneficiaryInput,
  ): Promise<ApiResponse<BeneficiaryRecord>> {
    return this.request<BeneficiaryRecord>(`/api/v1/beneficiaries/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  public async deleteBeneficiary(id: string): Promise<ApiResponse<{ message: string }>> {
    return this.request<{ message: string }>(`/api/v1/beneficiaries/${id}`, {
      method: 'DELETE',
    });
  }

  // ==============================================================================
  // CUSTOMER SERVICES — NOTIFICATIONS (STAGE 2, PROMPT 11)
  // ==============================================================================

  public async getNotifications(filter?: {
    page?: number;
    limit?: number;
    category?: string;
    unreadOnly?: boolean;
  }): Promise<ApiResponse<NotificationRecord[]>> {
    const params = new URLSearchParams();
    if (filter?.page) params.append('page', filter.page.toString());
    if (filter?.limit) params.append('limit', filter.limit.toString());
    if (filter?.category) params.append('category', filter.category);
    if (filter?.unreadOnly) params.append('unreadOnly', 'true');
    const qs = params.toString() ? `?${params.toString()}` : '';
    return this.request<NotificationRecord[]>(`/api/v1/notifications${qs}`, { method: 'GET' });
  }

  public async getUnreadNotificationCount(): Promise<ApiResponse<{ unreadCount: number }>> {
    return this.request<{ unreadCount: number }>('/api/v1/notifications/unread-count', {
      method: 'GET',
    });
  }

  public async markNotificationRead(id: string): Promise<ApiResponse<NotificationRecord>> {
    return this.request<NotificationRecord>(`/api/v1/notifications/${id}/read`, {
      method: 'PATCH',
    });
  }

  public async markAllNotificationsRead(): Promise<ApiResponse<{ count: number }>> {
    return this.request<{ count: number }>('/api/v1/notifications/read-all', {
      method: 'PATCH',
    });
  }

  public async deleteNotification(id: string): Promise<ApiResponse<{ message: string }>> {
    return this.request<{ message: string }>(`/api/v1/notifications/${id}`, {
      method: 'DELETE',
    });
  }

  // ==============================================================================
  // CUSTOMER SERVICES — SUPPORT TICKETS (STAGE 2, PROMPT 11)
  // ==============================================================================

  public async createSupportTicket(
    data: CreateSupportTicketInput,
  ): Promise<ApiResponse<SupportTicketRecord>> {
    return this.request<SupportTicketRecord>('/api/v1/support/tickets', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  public async getSupportTickets(filter?: { status?: string }): Promise<ApiResponse<SupportTicketRecord[]>> {
    const qs = filter?.status ? `?status=${filter.status}` : '';
    return this.request<SupportTicketRecord[]>(`/api/v1/support/tickets${qs}`, { method: 'GET' });
  }

  public async getSupportTicketById(id: string): Promise<ApiResponse<SupportTicketRecord>> {
    return this.request<SupportTicketRecord>(`/api/v1/support/tickets/${id}`, { method: 'GET' });
  }

  public async addSupportMessage(
    ticketId: string,
    message: string,
  ): Promise<ApiResponse<SupportMessageRecord>> {
    return this.request<SupportMessageRecord>(`/api/v1/support/tickets/${ticketId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
  }

  // --- Admin Support Operations ---

  public async getAdminSupportTickets(filter?: {
    page?: number;
    limit?: number;
    status?: string;
    category?: string;
    assignedStaffId?: string;
    search?: string;
  }): Promise<ApiResponse<SupportTicketRecord[]>> {
    const params = new URLSearchParams();
    if (filter?.page) params.append('page', filter.page.toString());
    if (filter?.limit) params.append('limit', filter.limit.toString());
    if (filter?.status) params.append('status', filter.status);
    if (filter?.category) params.append('category', filter.category);
    if (filter?.assignedStaffId) params.append('assignedStaffId', filter.assignedStaffId);
    if (filter?.search) params.append('search', filter.search);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return this.request<SupportTicketRecord[]>(`/api/v1/admin/support/tickets${qs}`, { method: 'GET' });
  }

  public async getAdminSupportTicketById(id: string): Promise<ApiResponse<SupportTicketRecord>> {
    return this.request<SupportTicketRecord>(`/api/v1/admin/support/tickets/${id}`, { method: 'GET' });
  }

  public async assignAdminSupportTicket(
    ticketId: string,
    staffId: string,
  ): Promise<ApiResponse<SupportTicketRecord>> {
    return this.request<SupportTicketRecord>(`/api/v1/admin/support/tickets/${ticketId}/assign`, {
      method: 'PATCH',
      body: JSON.stringify({ staffId }),
    });
  }

  public async updateAdminSupportTicketStatus(
    ticketId: string,
    status: string,
    reason?: string,
  ): Promise<ApiResponse<SupportTicketRecord>> {
    return this.request<SupportTicketRecord>(`/api/v1/admin/support/tickets/${ticketId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason }),
    });
  }

  public async addAdminSupportMessage(
    ticketId: string,
    message: string,
  ): Promise<ApiResponse<SupportMessageRecord>> {
    return this.request<SupportMessageRecord>(`/api/v1/admin/support/tickets/${ticketId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
  }

  // ==============================================================================
  // CUSTOMER SERVICES — STATEMENTS (STAGE 2, PROMPT 11)
  // ==============================================================================

  public async listStatements(): Promise<ApiResponse<StatementRecordDto[]>> {
    return this.request<StatementRecordDto[]>('/api/v1/statements', { method: 'GET' });
  }

  public async previewStatement(
    accountId: string,
    startDate: string,
    endDate: string,
  ): Promise<ApiResponse<StatementPreviewResult>> {
    return this.request<StatementPreviewResult>('/api/v1/statements/preview', {
      method: 'POST',
      body: JSON.stringify({ accountId, startDate, endDate }),
    });
  }

  public async exportStatement(
    data: ExportStatementInput,
  ): Promise<ApiResponse<StatementRecordDto>> {
    return this.request<StatementRecordDto>('/api/v1/statements/export', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  public async getStatementById(id: string): Promise<ApiResponse<StatementRecordDto>> {
    return this.request<StatementRecordDto>(`/api/v1/statements/${id}`, { method: 'GET' });
  }

  public getStatementDownloadUrl(token: string): string {
    return `${this.baseUrl}/api/v1/statements/download/${token}`;
  }

  // ==============================================================================
  // INTERACTIVE CARDS & LEDGER-BACKED CARD SPENDING
  // ==============================================================================

  public async listCards(): Promise<
    ApiResponse<{
      cards: CardRecordDto[];
      merchants: Array<{
        name: string;
        category: string;
        channel: 'ONLINE' | 'IN_STORE' | 'INTERNATIONAL';
        suggestedAmount: Record<'USD' | 'BRL' | 'XAF', string>;
      }>;
    }>
  > {
    return this.request('/api/v1/cards', { method: 'GET' });
  }

  public async listCardTransactions(cardId?: string): Promise<ApiResponse<{ transactions: CardTransactionDto[] }>> {
    const qs = cardId ? `?cardId=${encodeURIComponent(cardId)}` : '';
    return this.request(`/api/v1/cards/transactions${qs}`, { method: 'GET' });
  }

  public async getCardDetails(cardId: string, reveal = false): Promise<ApiResponse<CardRecordDto>> {
    const qs = reveal ? '?reveal=true' : '';
    return this.request(`/api/v1/cards/${encodeURIComponent(cardId)}${qs}`, { method: 'GET' });
  }

  public async issueCard(input: IssueCardInput): Promise<ApiResponse<CardRecordDto>> {
    return this.request('/api/v1/cards', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  public async updateCardControls(
    cardId: string,
    input: UpdateCardControlsInput,
  ): Promise<ApiResponse<CardRecordDto>> {
    return this.request(`/api/v1/cards/${encodeURIComponent(cardId)}/controls`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  public async freezeCard(cardId: string, reason?: string): Promise<ApiResponse<CardRecordDto>> {
    return this.request(`/api/v1/cards/${encodeURIComponent(cardId)}/freeze`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  public async unfreezeCard(cardId: string, reason?: string): Promise<ApiResponse<CardRecordDto>> {
    return this.request(`/api/v1/cards/${encodeURIComponent(cardId)}/unfreeze`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  public async cancelCard(cardId: string, reason?: string): Promise<ApiResponse<CardRecordDto>> {
    return this.request(`/api/v1/cards/${encodeURIComponent(cardId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  public async simulateCardSpend(
    cardId: string,
    input: SimulateCardSpendInput,
  ): Promise<ApiResponse<CardSpendResult>> {
    return this.request(`/api/v1/cards/${encodeURIComponent(cardId)}/spend`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  public async getAdminCardsOverview(): Promise<ApiResponse<AdminCardsOverview>> {
    return this.request('/api/v1/admin/cards', { method: 'GET' });
  }

  public async adminFreezeCard(cardId: string, reason?: string): Promise<ApiResponse<CardRecordDto>> {
    return this.request(`/api/v1/admin/cards/${encodeURIComponent(cardId)}/freeze`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  public async adminUnfreezeCard(cardId: string, reason?: string): Promise<ApiResponse<CardRecordDto>> {
    return this.request(`/api/v1/admin/cards/${encodeURIComponent(cardId)}/unfreeze`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  // ==============================================================================
  // CRYPTOCURRENCY WALLET & TRADING
  // ==============================================================================

  public async getCryptoMarkets(): Promise<ApiResponse<CryptoMarketResponse>> {
    return this.request('/api/v1/crypto/markets', { method: 'GET' });
  }

  public async getCryptoChart(
    symbol: CryptoSymbol,
    range: CryptoChartRange = '7D',
  ): Promise<ApiResponse<CryptoChartResponse>> {
    return this.request(
      `/api/v1/crypto/markets/${encodeURIComponent(symbol)}/chart?range=${encodeURIComponent(range)}`,
      { method: 'GET' },
    );
  }

  public async getCryptoPortfolio(): Promise<ApiResponse<CryptoPortfolioSummary>> {
    return this.request('/api/v1/crypto/portfolio', { method: 'GET' });
  }

  public async executeCryptoTrade(input: CryptoTradeInput): Promise<ApiResponse<CryptoTradeResult>> {
    return this.request('/api/v1/crypto/trade', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }
}
