/**
 * Novara Financial — Database Types & Constants
 */

export const DATABASE_STORAGE_PRECISION = 4;
export const DATABASE_EXCHANGE_RATE_PRECISION = 8;

export interface LedgerBalanceSummary {
  ledgerAccountId: string;
  accountNumber: string;
  currency: string;
  totalDebits: string;
  totalCredits: string;
  netBalance: string;
}

export type DbUserRole =
  | 'INDIVIDUAL'
  | 'BUSINESS'
  | 'SUPER_ADMIN'
  | 'COMPLIANCE_OFFICER'
  | 'FINANCE_OPERATOR'
  | 'SUPPORT'
  | 'READ_ONLY_AUDITOR';

export type DbSecurityEventType =
  | 'LOGIN_SUCCESS'
  | 'LOGIN_FAILED'
  | 'ACCOUNT_LOCKED'
  | 'ACCOUNT_UNLOCKED'
  | 'PASSWORD_RESET_REQUESTED'
  | 'PASSWORD_RESET_COMPLETED'
  | 'EMAIL_VERIFIED'
  | 'EMAIL_VERIFICATION_SENT'
  | 'MFA_ENROLLED'
  | 'MFA_VERIFIED'
  | 'MFA_FAILED'
  | 'MFA_RECOVERY_USED'
  | 'SESSION_REVOKED'
  | 'TOKEN_REFRESHED'
  | 'TOKEN_REUSE_DETECTED';

export interface DbUserRecord {
  id: string;
  email: string;
  passwordHash: string;
  role: DbUserRole;
  status: string;
  market: string;
  isEmailVerified: boolean;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface DbSessionRecord {
  id: string;
  userId: string;
  refreshTokenHash: string;
  tokenFamilyId: string;
  ipAddress: string | null;
  userAgent: string | null;
  deviceInfo: string | null;
  isRevoked: boolean;
  revokedReason: string | null;
  expiresAt: Date;
  lastActiveAt: Date;
  createdAt: Date;
}

export interface DbEmailVerificationRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

export interface DbPasswordResetRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

export interface DbUserMfaRecord {
  id: string;
  userId: string;
  secretEncrypted: string;
  secretIv: string;
  secretTag: string;
  isEnabled: boolean;
  verifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface DbMfaRecoveryCodeRecord {
  id: string;
  userMfaId: string;
  codeHash: string;
  usedAt: Date | null;
  createdAt: Date;
}

export interface DbLoginSecurityEventRecord {
  id: string;
  userId: string | null;
  email: string | null;
  eventType: DbSecurityEventType;
  ipAddress: string | null;
  userAgent: string | null;
  details: Record<string, unknown> | null;
  createdAt: Date;
}

export type DbCustomerType = 'INDIVIDUAL' | 'BUSINESS';

export type DbOnboardingStatus =
  | 'DRAFT'
  | 'IN_PROGRESS'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'ADDITIONAL_INFORMATION_REQUIRED'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXPIRED';

export type DbOnboardingStepName =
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

export type DbKycReviewStatus =
  | 'NOT_STARTED'
  | 'PENDING'
  | 'UNDER_REVIEW'
  | 'ADDITIONAL_INFORMATION_REQUIRED'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXPIRED';

export interface DbOnboardingApplicationRecord {
  id: string;
  userId: string;
  customerType: DbCustomerType;
  market: string;
  currentStep: DbOnboardingStepName;
  status: DbOnboardingStatus;
  targetTier: string;
  selectedServices: Record<string, unknown> | null;
  profileDraft: Record<string, unknown> | null;
  submittedAt: Date | null;
  reviewedAt: Date | null;
  reviewedBy: string | null;
  reviewNotes: string | null;
  rejectionReason: string | null;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface DbOnboardingStepRecord {
  id: string;
  applicationId: string;
  stepName: DbOnboardingStepName;
  stepNumber: number;
  isCompleted: boolean;
  completedAt: Date | null;
  stepData: Record<string, unknown> | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface DbOnboardingStatusHistoryRecord {
  id: string;
  applicationId: string;
  fromStatus: DbOnboardingStatus;
  toStatus: DbOnboardingStatus;
  reason: string | null;
  actorId: string | null;
  actorRole: string | null;
  createdAt: Date;
}

export interface DbVerificationRequirementRecord {
  id: string;
  applicationId: string;
  requirementKey: string;
  title: string;
  description: string;
  isSatisfied: boolean;
  satisfiedAt: Date | null;
  rejectionReason: string | null;
  createdAt: Date;
}

export interface DbEligibilityAssessmentRecord {
  id: string;
  applicationId: string;
  isEligible: boolean;
  assessmentTier: string;
  approvedServices: string[];
  restrictedServices: string[];
  missingRequirements: string[];
  riskScore: number;
  notes: string | null;
  assessedAt: Date;
}

export interface DbSimulatedDocumentReferenceRecord {
  id: string;
  applicationId: string;
  documentType: string;
  documentNumberMasked: string;
  issuingCountry: string;
  simulatedStorageRef: string;
  status: DbKycReviewStatus;
  rejectionReason: string | null;
  createdAt: Date;
}

// ==============================================================================
// LEDGER, JOURNAL & ACCOUNTING TYPES (STAGE 1, PROMPT 05)
// ==============================================================================

export type DbLedgerAccountType = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
export type DbJournalEntryStatus = 'PENDING' | 'POSTED' | 'REVERSED' | 'VOIDED';
export type DbJournalSource =
  | 'DOMESTIC_TRANSFER'
  | 'INTERNATIONAL_TRANSFER'
  | 'FEE_ASSESSMENT'
  | 'REVERSAL'
  | 'ADJUSTMENT'
  | 'INITIAL_DEPOSIT'
  | 'SYSTEM_SETTLEMENT';
export type DbLedgerDirection = 'DEBIT' | 'CREDIT';

export interface DbLedgerAccountRecord {
  id: string;
  accountNumber: string;
  name: string;
  type: DbLedgerAccountType;
  currency: string;
  description: string | null;
  isSystemAccount: boolean;
  parentAccountId: string | null;
  customerAccountId: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface DbJournalEntryRecord {
  id: string;
  entryNumber: string;
  idempotencyKey: string;
  status: DbJournalEntryStatus;
  source: DbJournalSource;
  description: string;
  correlationId: string;
  postedAt: Date | null;
  reversedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface DbJournalEntryLineRecord {
  id: string;
  journalEntryId: string;
  ledgerAccountId: string;
  direction: DbLedgerDirection;
  amount: string; // Stored as Decimal string representation (28, 4)
  currency: string;
  description: string | null;
  createdAt: Date;
}

export interface DbIdempotencyRecord {
  key: string;
  scope: string;
  requestHash: string;
  statusCode: number | null;
  responseBody: Record<string, unknown> | null;
  expiresAt: Date;
  createdAt: Date;
}

export interface DbAuditLogRecord {
  id: string;
  actorId: string | null;
  targetId: string | null;
  action: string;
  resource: string;
  ipAddress: string | null;
  userAgent: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
}

export interface PostJournalLineInput {
  ledgerAccountId: string;
  direction: DbLedgerDirection;
  amount: string;
  currency: string;
  description?: string;
}

export interface PostJournalEntryInput {
  entryNumber?: string;
  idempotencyKey: string;
  source: DbJournalSource;
  description: string;
  correlationId: string;
  actorId?: string;
  lines: PostJournalLineInput[];
}

export interface JournalEntryWithLines extends DbJournalEntryRecord {
  lines: DbJournalEntryLineRecord[];
  balancesByCurrency: Record<
    string,
    {
      totalDebit: string;
      totalCredit: string;
      netDifference: string;
      isBalanced: boolean;
    }
  >;
}

export interface ReverseJournalEntryInput {
  journalEntryId: string;
  reason: string;
  actorId?: string;
  idempotencyKey?: string;
}

export interface TrialBalanceAccountItem {
  ledgerAccountId: string;
  accountNumber: string;
  name: string;
  type: DbLedgerAccountType;
  currency: string;
  totalDebits: string;
  totalCredits: string;
  normalBalance: string;
}

export interface TrialBalanceReport {
  currency: string;
  generatedAt: string;
  accounts: TrialBalanceAccountItem[];
  totalDebits: string;
  totalCredits: string;
  netDelta: string;
  isBalanced: boolean;
}

