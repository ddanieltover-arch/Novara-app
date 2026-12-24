export interface ApiResponse<T = unknown> {
  success: boolean;
  data: T;
  meta?: {
    timestamp: string;
    correlationId?: string;
  };
}

export interface ApiErrorResponse {
  success: false;
  statusCode: number;
  message: string;
  error: string;
  timestamp: string;
  path: string;
  correlationId?: string;
}

export interface HealthCheckResponse {
  status: 'ok' | 'degraded' | 'error';
  service: string;
  version: string;
  environment: string;
  timestamp: string;
  uptimeSeconds: number;
}

export type TargetMarket = 'US' | 'BRAZIL' | 'CAMEROON';

import { PLATFORM_CURRENCY_CODES, type PlatformCurrencyCode } from './currencies.ts';

export const PLATFORM_CURRENCIES = PLATFORM_CURRENCY_CODES;
export type { PlatformCurrencyCode };

export type UserRole =
  | 'INDIVIDUAL'
  | 'BUSINESS'
  | 'SUPER_ADMIN'
  | 'COMPLIANCE_OFFICER'
  | 'FINANCE_OPERATOR'
  | 'SUPPORT'
  | 'READ_ONLY_AUDITOR'
  | 'ADMIN'
  | 'AUDITOR';

export type AccountStatus = 'PENDING_VERIFICATION' | 'ACTIVE' | 'RESTRICTED' | 'SUSPENDED' | 'CLOSED';

export interface UserAuthProfile {
  id: string;
  email: string;
  role: UserRole;
  status: string;
  market: string;
  preferredCurrency?: PlatformCurrencyCode;
  isEmailVerified: boolean;
  mfaEnabled: boolean;
  createdAt: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresInSeconds: number;
  requiresMfa?: boolean;
}

export interface AuthResponseData {
  user: UserAuthProfile;
  tokens?: AuthTokens;
  mfaRequired?: boolean;
  requiresMfa?: boolean;
  sessionToken?: string;
  message?: string;
}

export interface SessionInfo {
  id: string;
  userId: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  deviceInfo?: string | null;
  isRevoked: boolean;
  revokedReason?: string | null;
  expiresAt: string;
  lastActiveAt: string;
  createdAt: string;
  isCurrent?: boolean;
}

export interface MfaEnrollmentData {
  secret: string;
  otpauthUrl: string;
  recoveryCodes: string[];
  expiresInSeconds: number;
}

export interface MfaVerifyResult {
  verified: boolean;
  recoveryCodesRemaining?: number;
  tokens?: AuthTokens;
}

export interface SimulatedEmailMessage {
  id: string;
  to: string;
  subject: string;
  type: 'EMAIL_VERIFICATION' | 'PASSWORD_RESET' | 'SECURITY_ALERT';
  token: string;
  verificationLink?: string;
  resetLink?: string;
  sentAt: string;
}

export interface SecurityEventRecord {
  id: string;
  userId?: string | null;
  email?: string | null;
  eventType: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  details?: Record<string, unknown> | null;
  createdAt: string;
}

// ==============================================================================
// ONBOARDING & KYC SHARED TYPES (STAGE 1, PROMPT 04)
// ==============================================================================

export type CustomerType = 'INDIVIDUAL' | 'BUSINESS';

export type OnboardingStatus =
  | 'DRAFT'
  | 'IN_PROGRESS'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'ADDITIONAL_INFORMATION_REQUIRED'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXPIRED';

export type OnboardingStepName =
  | 'WELCOME_COUNTRY'
  | 'CUSTOMER_TYPE'
  | 'PROFILE_INFO'
  | 'CONTACT_INFO'
  | 'SERVICE_PREFERENCES'
  | 'VERIFICATION_PREP'
  | 'SIMULATED_KYC'
  | 'ELIGIBILITY_ASSESSMENT'
  | 'REVIEW_DECISION'
  | 'COMPLETION';

export type KycReviewStatus =
  | 'NOT_STARTED'
  | 'PENDING'
  | 'UNDER_REVIEW'
  | 'ADDITIONAL_INFORMATION_REQUIRED'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXPIRED';

export interface IndividualProfileDraft {
  firstName: string;
  lastName: string;
  dateOfBirth: string; // YYYY-MM-DD
  nationality: string;
  countryOfResidence: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  stateOrProvince: string;
  postalCode: string;
  phoneNumber: string;
  taxIdentifierMasked?: string; // Simulated SSN last-4 or equivalent
}

export interface BusinessProfileDraft {
  legalBusinessName: string;
  registrationCountry: string;
  businessType: string;
  registrationNumber: string;
  businessAddressLine1: string;
  businessAddressLine2?: string;
  city: string;
  stateOrProvince: string;
  postalCode: string;
  authorizedRepresentativeName: string;
  authorizedRepresentativeTitle: string;
  authorizedRepresentativeEmail: string;
}

export interface AccountServicePreferences {
  primaryCurrency: string;
  accountType: 'WALLET' | 'CHECKING' | 'MERCHANT';
  enableRemittances: boolean;
  enableVirtualCard: boolean;
  enableMultiCurrencyHoldings: boolean;
  estimatedMonthlyVolumeUsd?: string;
}

export interface VerificationRequirementItem {
  key: string;
  title: string;
  description: string;
  isSatisfied: boolean;
  satisfiedAt?: string | null;
  rejectionReason?: string | null;
}

export interface EligibilityResult {
  isEligible: boolean;
  assessmentTier: string;
  approvedServices: string[];
  restrictedServices: string[];
  missingRequirements: string[];
  riskScore: number;
  notes?: string;
  disclaimer: string;
}

export interface SimulatedDocumentItem {
  id: string;
  documentType: string; // PASSPORT, DRIVERS_LICENSE, NATIONAL_ID, PROOF_OF_ADDRESS
  documentNumberMasked: string;
  issuingCountry: string;
  simulatedStorageRef: string;
  status: KycReviewStatus;
  rejectionReason?: string | null;
  createdAt: string;
}

export interface OnboardingApplicationDetails {
  id: string;
  userId: string;
  customerType: CustomerType;
  market: string;
  currentStep: OnboardingStepName;
  status: OnboardingStatus;
  targetTier: string;
  selectedServices: AccountServicePreferences | null;
  profileDraft: (IndividualProfileDraft | BusinessProfileDraft) | null;
  submittedAt?: string | null;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
  reviewNotes?: string | null;
  rejectionReason?: string | null;
  expiresAt?: string | null;
  createdAt: string;
  updatedAt: string;
  completedSteps: OnboardingStepName[];
  requirements: VerificationRequirementItem[];
  simulatedDocuments: SimulatedDocumentItem[];
  eligibility?: EligibilityResult | null;
}

export interface MarketVerificationRule {
  marketCode: string;
  marketName: string;
  isLaunchMarket: boolean;
  status: 'ACTIVE' | 'PREVIEW_WAITLIST';
  supportedCurrencies: string[];
  legalMinimumAge: number;
  acceptableIdDocuments: Array<{ type: string; label: string; simulatedFormat: string }>;
  requiresProofOfAddress: boolean;
  requiresTaxId: boolean;
  taxIdLabel: string;
  availableServices: string[];
  regulatoryNotice: string;
}

// ==============================================================================
// CUSTOMER ACCOUNT PROVISIONING & LIFECYCLE TYPES (STAGE 1, PROMPT 06)
// ==============================================================================

export type CustomerAccountType = 'WALLET' | 'CHECKING' | 'SAVINGS';

export type CustomerAccountStatus =
  | 'PENDING_ACTIVATION'
  | 'ACTIVE'
  | 'RESTRICTED'
  | 'SUSPENDED'
  | 'CLOSED';

export type AccountRestrictionReasonCode =
  | 'SUSPICIOUS_ACTIVITY'
  | 'COMPLIANCE_REVIEW'
  | 'OVERDRAFT_RISK'
  | 'CUSTOMER_REQUEST'
  | 'REGULATORY_HOLD'
  | 'OTHER';

export interface CustomerAccount {
  id: string;
  accountNumber: string; // Simulated account number (e.g., "SIM-NOVARA-1010-USD-123456")
  customerId: string;
  currency: PlatformCurrencyCode;
  accountType: CustomerAccountType;
  status: CustomerAccountStatus;
  market: string;
  ledgerAccountId: string;
  isRestricted: boolean;
  restrictionReason: string | null;
  restrictedAt: string | null;
  suspendedReason: string | null;
  suspendedAt: string | null;
  closedReason: string | null;
  closedAt: string | null;
  activatedAt: string | null;
  createdAt: string;
  updatedAt: string;
  disclaimer: string;
}

export interface CustomerAccountBalanceSummary {
  totalDebits: string;
  totalCredits: string;
  netBalance: string;
  currency: string;
}

export interface CustomerAccountWithBalance extends CustomerAccount {
  balance: CustomerAccountBalanceSummary;
}

export interface AccountStatusHistoryRecord {
  id: string;
  accountId: string;
  fromStatus: CustomerAccountStatus;
  toStatus: CustomerAccountStatus;
  reason: string;
  changedBy: string;
  changedAt: string;
  metadata?: Record<string, unknown> | null;
}

export type AccountAuditAction =
  | 'ACCOUNT_PROVISIONED'
  | 'ACCOUNT_ACTIVATED'
  | 'ACCOUNT_RESTRICTED'
  | 'ACCOUNT_RESTRICTION_LIFTED'
  | 'ACCOUNT_SUSPENDED'
  | 'ACCOUNT_REINSTATED'
  | 'ACCOUNT_CLOSED'
  | 'ACCOUNT_BALANCE_CREDITED'
  | 'ACCOUNT_BALANCE_DEBITED'
  | 'CRYPTO_BUY_EXECUTED'
  | 'CRYPTO_SELL_EXECUTED';

export interface AccountAuditEvent {
  id: string;
  accountId: string;
  actorId: string;
  action: AccountAuditAction;
  reason?: string | null;
  metadata?: Record<string, unknown> | null;
  timestamp: string;
}

// ==============================================================================
// INTERNAL TRANSFERS & TRANSACTIONS (STAGE 1, PROMPT 07)
// ==============================================================================

export type TransferStatus = 'INITIATED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'REJECTED';

export interface TransferRecord {
  id: string;
  reference: string;
  idempotencyKey: string;
  sourceAccountId: string;
  sourceAccountNumber: string;
  sourceCustomerId: string;
  destinationAccountId: string;
  destinationAccountNumber: string;
  destinationCustomerId: string;
  amount: string;
  currency: PlatformCurrencyCode;
  feeAmount: string;
  status: TransferStatus;
  journalEntryId: string | null;
  description: string;
  failureReason: string | null;
  createdAt: string;
  completedAt: string | null;
  disclaimer: string;
}

export interface TransferStatusHistoryRecord {
  id: string;
  transferId: string;
  fromStatus: TransferStatus | null;
  toStatus: TransferStatus;
  reason: string;
  changedBy: string;
  changedAt: string;
}

export interface TransferAuditEvent {
  id: string;
  transferId: string;
  actorId: string;
  action: 'TRANSFER_INITIATED' | 'TRANSFER_COMPLETED' | 'TRANSFER_FAILED' | 'TRANSFER_REJECTED';
  reason?: string;
  metadata?: Record<string, unknown> | null;
  timestamp: string;
}

export interface TransferPreviewResult {
  isEligible: boolean;
  sourceAccount: {
    id: string;
    accountNumber: string;
    currency: string;
    currentBalance: string;
    availableBalance: string;
    isSufficient: boolean;
  };
  destinationAccount: {
    id: string;
    accountNumber: string;
    currency: string;
    customerMaskedName?: string;
  };
  transferAmount: string;
  currency: string;
  feeAmount: string;
  totalDebited: string;
  projectedSenderBalance: string;
  projectedReceiverBalance: string;
  ledgerLinesPreview: Array<{
    accountType: string;
    accountName: string;
    direction: 'DEBIT' | 'CREDIT';
    amount: string;
    currency: string;
  }>;
}

export interface TransferExecutionResult {
  transfer: TransferRecord;
  sourceBalance: CustomerAccountBalanceSummary;
  destinationBalance?: CustomerAccountBalanceSummary;
  journalEntry: {
    id: string;
    entryNumber: string;
    status: string;
    lines: Array<{
      ledgerAccountId: string;
      direction: 'DEBIT' | 'CREDIT';
      amount: string;
      currency: string;
      description?: string;
    }>;
  };
}

// ==============================================================================
// CUSTOMER SERVICES & OPERATIONS TYPES (STAGE 2, PROMPT 11)
// ==============================================================================

// --- Beneficiaries ---
export type BeneficiaryType = 'INDIVIDUAL' | 'BUSINESS';
export type BeneficiaryStatus = 'ACTIVE' | 'INACTIVE' | 'BLOCKED';

export interface BeneficiaryRecord {
  id: string;
  userId: string;
  beneficiaryName: string;
  beneficiaryType: BeneficiaryType;
  accountIdentifier: string;
  maskedAccountIdentifier?: string;
  bankCode?: string | null;
  countryCode: string;
  currency: PlatformCurrencyCode;
  routingType: string;
  description?: string | null;
  status: BeneficiaryStatus;
  isVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

// --- Notifications ---
export type NotificationCategory =
  | 'ACCOUNT'
  | 'TRANSFER'
  | 'COMPLIANCE'
  | 'SECURITY'
  | 'SUPPORT'
  | 'SYSTEM';

export interface NotificationRecord {
  id: string;
  userId: string;
  category: NotificationCategory;
  title: string;
  message: string;
  isRead: boolean;
  readAt?: string | null;
  referenceId?: string | null;
  referenceType?: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}

// --- Support Ticketing ---
export type SupportTicketStatus =
  | 'OPEN'
  | 'IN_PROGRESS'
  | 'WAITING_FOR_CUSTOMER'
  | 'RESOLVED'
  | 'CLOSED';

export type SupportTicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export type SupportTicketCategory =
  | 'ACCOUNT_ACCESS'
  | 'TRANSFERS_PAYMENTS'
  | 'COMPLIANCE_KYC'
  | 'TECHNICAL_SUPPORT'
  | 'GENERAL_INQUIRY';

export interface SupportTicketRecord {
  id: string;
  ticketReference: string;
  customerId: string;
  customerEmail?: string;
  subject: string;
  category: SupportTicketCategory;
  description: string;
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  assignedStaffId?: string | null;
  assignedStaffEmail?: string | null;
  closedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  messages?: SupportMessageRecord[];
  history?: SupportTicketHistoryRecord[];
}

export interface SupportMessageRecord {
  id: string;
  ticketId: string;
  senderId: string;
  senderEmail?: string;
  senderRole: string;
  message: string;
  isStaff: boolean;
  createdAt: string;
}

export interface SupportTicketHistoryRecord {
  id: string;
  ticketId: string;
  actorId: string;
  actorEmail?: string;
  previousStatus: string;
  newStatus: string;
  action: string;
  reason?: string | null;
  createdAt: string;
}

// --- Statements & Activity Reports ---
export type StatementFormat = 'CSV' | 'PDF';

export interface StatementRecordDto {
  id: string;
  statementReference: string;
  customerId: string;
  accountId: string;
  accountNumber?: string;
  currency: PlatformCurrencyCode;
  format: StatementFormat;
  startDate: string;
  endDate: string;
  openingBalance: string;
  closingBalance: string;
  transactionCount: number;
  filePath?: string | null;
  downloadToken?: string | null;
  createdAt: string;
  disclaimer: string;
}

export interface StatementTransactionLine {
  date: string;
  reference: string;
  description: string;
  type: string;
  debit: string;
  credit: string;
  balance: string;
  currency: string;
  status: string;
}

export interface StatementPreviewResult {
  account: {
    id: string;
    accountNumber: string;
    maskedAccountNumber: string;
    currency: string;
    market: string;
    customerName: string;
  };
  period: {
    startDate: string;
    endDate: string;
  };
  summary: {
    openingBalance: string;
    closingBalance: string;
    totalDebits: string;
    totalCredits: string;
    netDelta: string;
    transactionCount: number;
    currency: string;
  };
  transactions: StatementTransactionLine[];
  disclaimer: string;
  generatedAt: string;
}

// --- Cards & Card Spending ---
export type CardType = 'VIRTUAL' | 'METAL';
export type CardStatus = 'ACTIVE' | 'FROZEN' | 'CANCELLED';
export type CardSpendChannel = 'ONLINE' | 'IN_STORE' | 'INTERNATIONAL';

export interface CardControls {
  onlinePayments: boolean;
  internationalPayments: boolean;
  contactlessPayments: boolean;
}

export interface CardRecordDto {
  id: string;
  customerId: string;
  customerEmail?: string;
  accountId: string;
  accountNumber: string;
  currency: PlatformCurrencyCode;
  cardType: CardType;
  nickname: string;
  cardholderName: string;
  brand: 'NOVARA PAY';
  maskedNumber: string;
  last4: string;
  fullNumber?: string;
  expiryMonth: string;
  expiryYear: string;
  cvv?: string;
  status: CardStatus;
  monthlyLimit: string;
  dailyLimit: string;
  spentThisMonth: string;
  spentToday: string;
  controls: CardControls;
  frozenReason?: string | null;
  frozenBy?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CardTransactionDto {
  id: string;
  cardId: string;
  cardLast4: string;
  cardNickname: string;
  customerId: string;
  accountId: string;
  accountNumber: string;
  merchantName: string;
  merchantCategory: string;
  channel: CardSpendChannel;
  amount: string;
  currency: PlatformCurrencyCode;
  status: 'SETTLED' | 'DECLINED';
  declineReason?: string | null;
  reference: string;
  journalEntryId?: string | null;
  createdAt: string;
}

export interface IssueCardInput {
  accountId: string;
  cardType: CardType;
  nickname: string;
  monthlyLimit: string;
  dailyLimit: string;
}

export interface UpdateCardControlsInput {
  nickname?: string;
  monthlyLimit?: string;
  dailyLimit?: string;
  controls?: Partial<CardControls>;
}

export interface SimulateCardSpendInput {
  merchantName: string;
  merchantCategory: string;
  channel: CardSpendChannel;
  amount: string;
}

export interface CardSpendResult {
  transaction: CardTransactionDto;
  card: CardRecordDto;
  updatedAccountBalance: string;
}

export interface AdminCardsOverview {
  totalCards: number;
  activeCards: number;
  frozenCards: number;
  cancelledCards: number;
  totalSettledVolumeByCurrency: Record<string, string>;
  cards: CardRecordDto[];
  recentTransactions: CardTransactionDto[];
}

// ==============================================================================
// CRYPTOCURRENCY WALLET & TRADING MODULE
// ==============================================================================

export type CryptoSymbol = 'BTC' | 'ETH' | 'SOL' | 'USDC' | 'USDT' | 'XRP';
export type CryptoChartRange = '24H' | '7D' | '30D';
export type CryptoTradeSide = 'BUY' | 'SELL';

export interface CryptoAssetQuote {
  symbol: CryptoSymbol;
  name: string;
  network: string;
  category: 'Store of Value' | 'Smart Contracts' | 'Stablecoin' | 'Payments';
  accentColor: string;
  quantityDecimals: number;
  priceDecimals: number;
  priceUsd: number;
  change24hPct: number;
  volume24hUsd: number;
  marketCapUsd: number;
}

export interface CryptoMarketResponse {
  source: 'coingecko_live' | 'indicative_fallback';
  updatedAt: string;
  feeRatePct: number;
  fxPerUsd: Record<'USD' | 'BRL' | 'XAF', number>;
  assets: CryptoAssetQuote[];
}

export interface CryptoPricePoint {
  timestamp: string;
  label: string;
  priceUsd: number;
}

export interface CryptoChartResponse {
  symbol: CryptoSymbol;
  range: CryptoChartRange;
  source: 'coingecko_live' | 'indicative_fallback';
  changePct: number;
  highUsd: number;
  lowUsd: number;
  points: CryptoPricePoint[];
}

export interface CryptoHoldingDto {
  symbol: CryptoSymbol;
  name: string;
  network: string;
  accentColor: string;
  quantity: string;
  avgCostUsd: number;
  priceUsd: number;
  marketValueUsd: number;
  costBasisUsd: number;
  unrealizedPnlUsd: number;
  unrealizedPnlPct: number;
  allocationPct: number;
  vaultAddress: string;
}

export interface CryptoTradeDto {
  id: string;
  reference: string;
  customerId: string;
  accountId: string;
  accountNumber: string;
  side: CryptoTradeSide;
  symbol: CryptoSymbol;
  assetName: string;
  assetQuantity: string;
  unitPriceUsd: number;
  fiatCurrency: PlatformCurrencyCode;
  fiatSubtotal: string;
  feeAmountFiat: string;
  fiatTotal: string;
  fxRatePerUsd: number;
  totalUsdValue: number;
  feeRatePct: number;
  journalEntryId: string;
  createdAt: string;
}

export interface CryptoPortfolioSummary {
  totalValueUsd: number;
  totalCostBasisUsd: number;
  totalUnrealizedPnlUsd: number;
  totalUnrealizedPnlPct: number;
  realizedPnlUsd: number;
  assetsHeldCount: number;
  source: 'coingecko_live' | 'indicative_fallback';
  updatedAt: string;
  holdings: CryptoHoldingDto[];
  trades: CryptoTradeDto[];
}

export interface CryptoTradeInput {
  accountId: string;
  side: CryptoTradeSide;
  symbol: CryptoSymbol;
  fiatAmount?: string;
  assetQuantity?: string;
}

export interface CryptoTradeResult {
  trade: CryptoTradeDto;
  portfolio: CryptoPortfolioSummary;
  updatedAccountBalance: string;
}

