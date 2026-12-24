import { z } from 'zod';
import { PLATFORM_CURRENCY_CODES } from '@novara/shared';

export const CurrencyCodeEnum = z.enum(PLATFORM_CURRENCY_CODES);

export const HealthQuerySchema = z.object({
  verbose: z.enum(['true', 'false']).optional(),
});

export const MonetaryAmountInputSchema = z.object({
  amount: z
    .string()
    .regex(/^-?\d+(\.\d+)?$/, 'Amount must be a numeric string with optional decimal point'),
  currency: CurrencyCodeEnum,
});

export const PasswordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters long')
  .max(128, 'Password cannot exceed 128 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one numeric digit')
  .regex(/[^A-Za-z0-9]/, 'Password must contain at least one special symbol');

export const UserRoleSchema = z.enum([
  'INDIVIDUAL',
  'BUSINESS',
  'SUPER_ADMIN',
  'COMPLIANCE_OFFICER',
  'FINANCE_OPERATOR',
  'SUPPORT',
  'READ_ONLY_AUDITOR',
]);

export const RegisterInputSchema = z.object({
  email: z.string().email('Invalid email address format').toLowerCase().trim(),
  password: PasswordSchema,
  role: z.enum(['INDIVIDUAL', 'BUSINESS']).default('INDIVIDUAL'),
  market: z.enum(['US', 'BR', 'CM']).default('US'),
  preferredCurrency: CurrencyCodeEnum.optional(),
  phoneNumber: z
    .string()
    .trim()
    .min(7, 'Please enter a valid phone number.')
    .max(24, 'Phone number is too long.')
    .regex(/^[+\d\s\-().]+$/, 'Phone number contains invalid characters.')
    .optional(),
});

export const LoginInputSchema = z.object({
  email: z.string().email('Invalid email address format').toLowerCase().trim(),
  password: z.string().min(1, 'Password is required'),
  mfaCode: z.string().optional(),
});

export const RefreshTokenInputSchema = z.object({
  refreshToken: z.string().min(16, 'Refresh token must be valid'),
});

export const VerifyEmailInputSchema = z.object({
  token: z.string().min(16, 'Verification token is required'),
});

export const ForgotPasswordInputSchema = z.object({
  email: z.string().email('Invalid email address format').toLowerCase().trim(),
});

export const ResetPasswordInputSchema = z.object({
  token: z.string().min(16, 'Password reset token is required'),
  newPassword: PasswordSchema,
});

export const MfaEnrollInputSchema = z.object({});

export const MfaVerifyInputSchema = z.object({
  code: z.string().trim().min(6, 'Verification code or recovery code is required'),
  isRecoveryCode: z.boolean().optional().default(false),
});

export const RevokeSessionInputSchema = z.object({
  sessionId: z.string().uuid('Invalid session ID format'),
});

export type RegisterInput = z.infer<typeof RegisterInputSchema>;
export type LoginInput = z.infer<typeof LoginInputSchema>;
export type RefreshTokenInput = z.infer<typeof RefreshTokenInputSchema>;
export type VerifyEmailInput = z.infer<typeof VerifyEmailInputSchema>;
export type ForgotPasswordInput = z.infer<typeof ForgotPasswordInputSchema>;
export type ResetPasswordInput = z.infer<typeof ResetPasswordInputSchema>;
export type MfaVerifyInput = z.infer<typeof MfaVerifyInputSchema>;

// ==============================================================================
// ONBOARDING & KYC SCHEMAS (STAGE 1, PROMPT 04)
// ==============================================================================

export const CustomerTypeSchema = z.enum(['INDIVIDUAL', 'BUSINESS']);
export const MarketCodeSchema = z.enum(['US', 'BR', 'CM']);

export const OnboardingStepNameSchema = z.enum([
  'WELCOME_COUNTRY',
  'CUSTOMER_TYPE',
  'PROFILE_INFO',
  'CONTACT_INFO',
  'SERVICE_PREFERENCES',
  'VERIFICATION_PREP',
  'SIMULATED_KYC',
  'ELIGIBILITY_ASSESSMENT',
  'REVIEW_DECISION',
  'COMPLETION',
]);

export const IndividualProfileInputSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(64),
  lastName: z.string().trim().min(1, 'Last name is required').max(64),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date of birth must follow YYYY-MM-DD format'),
  nationality: z.string().trim().min(2).max(3).default('US'),
  countryOfResidence: z.string().trim().min(2).max(3).default('US'),
  addressLine1: z.string().trim().min(3, 'Street address is required').max(128),
  addressLine2: z.string().trim().max(128).optional(),
  city: z.string().trim().min(1, 'City is required').max(64),
  stateOrProvince: z.string().trim().min(1, 'State or province is required').max(64),
  postalCode: z.string().trim().min(2, 'Postal code is required').max(20),
  phoneNumber: z.string().trim().min(7, 'Valid phone number is required').max(24),
  taxIdentifierMasked: z.string().trim().max(20).optional(),
});

export const BusinessProfileInputSchema = z.object({
  legalBusinessName: z.string().trim().min(2, 'Legal business name is required').max(128),
  registrationCountry: z.string().trim().min(2).max(3).default('US'),
  businessType: z.string().trim().min(2, 'Business type is required').max(64),
  registrationNumber: z.string().trim().min(2, 'Registration number is required').max(64),
  businessAddressLine1: z.string().trim().min(3, 'Business address is required').max(128),
  businessAddressLine2: z.string().trim().max(128).optional(),
  city: z.string().trim().min(1, 'City is required').max(64),
  stateOrProvince: z.string().trim().min(1, 'State or province is required').max(64),
  postalCode: z.string().trim().min(2, 'Postal code is required').max(20),
  authorizedRepresentativeName: z.string().trim().min(2, 'Representative name is required').max(128),
  authorizedRepresentativeTitle: z.string().trim().min(2, 'Title is required').max(64),
  authorizedRepresentativeEmail: z.string().email('Valid representative email is required').toLowerCase().trim(),
});

export const AccountServicePreferencesInputSchema = z.object({
  primaryCurrency: CurrencyCodeEnum.default('USD'),
  accountType: z.enum(['WALLET', 'CHECKING', 'MERCHANT']).default('WALLET'),
  enableRemittances: z.boolean().default(true),
  enableVirtualCard: z.boolean().default(false),
  enableMultiCurrencyHoldings: z.boolean().default(true),
  estimatedMonthlyVolumeUsd: z.string().optional(),
});

export const CreateApplicationInputSchema = z.object({
  customerType: CustomerTypeSchema.default('INDIVIDUAL'),
  market: MarketCodeSchema.default('US'),
});

export const UpdateApplicationDraftInputSchema = z.object({
  currentStep: OnboardingStepNameSchema.optional(),
  market: MarketCodeSchema.optional(),
  customerType: CustomerTypeSchema.optional(),
  individualProfile: IndividualProfileInputSchema.partial().optional(),
  businessProfile: BusinessProfileInputSchema.partial().optional(),
  selectedServices: AccountServicePreferencesInputSchema.partial().optional(),
});

export const CompleteStepInputSchema = z.object({
  stepData: z.record(z.unknown()).optional(),
});

export const SimulatedVerificationInputSchema = z.object({
  documentType: z.enum(['PASSPORT', 'DRIVERS_LICENSE', 'NATIONAL_ID', 'PROOF_OF_ADDRESS']),
  documentNumberMasked: z.string().min(4, 'Masked document reference is required'),
  issuingCountry: z.string().min(2).max(3),
  simulateOutcome: z.enum(['APPROVE', 'REJECT', 'REQUEST_ADDITIONAL_INFO']).default('APPROVE'),
  rejectionReason: z.string().optional(),
});

export const ReviewApplicationInputSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT', 'REQUEST_ADDITIONAL_INFO']),
  reviewNotes: z.string().trim().min(1, 'Review notes are required for administrative decisions'),
  rejectionReason: z.string().optional(),
  approvedTier: z.enum(['TIER_1_BASIC', 'TIER_2_ENHANCED', 'TIER_3_FULL']).optional(),
});

export type IndividualProfileInput = z.infer<typeof IndividualProfileInputSchema>;
export type BusinessProfileInput = z.infer<typeof BusinessProfileInputSchema>;
export type AccountServicePreferencesInput = z.infer<typeof AccountServicePreferencesInputSchema>;
export type CreateApplicationInput = z.infer<typeof CreateApplicationInputSchema>;
export type UpdateApplicationDraftInput = z.infer<typeof UpdateApplicationDraftInputSchema>;
export type SimulatedVerificationInput = z.infer<typeof SimulatedVerificationInputSchema>;
export type ReviewApplicationInput = z.infer<typeof ReviewApplicationInputSchema>;

// ==============================================================================
// ACCOUNT PROVISIONING & LIFECYCLE SCHEMAS (STAGE 1, PROMPT 06)
// ==============================================================================

export const SupportedAccountCurrencySchema = z.enum(PLATFORM_CURRENCY_CODES, {
  errorMap: () => ({
    message: 'Currency must be a supported ISO-4217 currency code.',
  }),
});

export const CustomerAccountTypeSchema = z.enum(['WALLET', 'CHECKING', 'SAVINGS']);

export const ProvisionAccountInputSchema = z.object({
  customerId: z.string().optional(),
  currency: SupportedAccountCurrencySchema,
  accountType: CustomerAccountTypeSchema.default('WALLET'),
  applicationId: z.string().optional(),
});

export const RestrictAccountInputSchema = z.object({
  reason: z.string().trim().min(5, 'A detailed restriction reason (minimum 5 characters) is required.'),
  restrictionCode: z
    .enum([
      'SUSPICIOUS_ACTIVITY',
      'COMPLIANCE_REVIEW',
      'OVERDRAFT_RISK',
      'CUSTOMER_REQUEST',
      'REGULATORY_HOLD',
      'OTHER',
    ])
    .default('COMPLIANCE_REVIEW'),
});

export const SuspendAccountInputSchema = z.object({
  reason: z.string().trim().min(5, 'A detailed suspension reason (minimum 5 characters) is required.'),
});

export const CloseAccountInputSchema = z.object({
  reason: z.string().trim().min(5, 'A detailed closure reason (minimum 5 characters) is required.'),
});

export type ProvisionAccountInput = z.infer<typeof ProvisionAccountInputSchema>;
export type RestrictAccountInput = z.infer<typeof RestrictAccountInputSchema>;
export type SuspendAccountInput = z.infer<typeof SuspendAccountInputSchema>;
export type CloseAccountInput = z.infer<typeof CloseAccountInputSchema>;

// ==============================================================================
// INTERNAL TRANSFERS & TRANSACTIONS SCHEMAS (STAGE 1, PROMPT 07)
// ==============================================================================

export const InitiateTransferInputSchema = z
  .object({
    sourceAccountId: z
      .string({ required_error: 'Source account ID is required.' })
      .min(1, 'Source account ID cannot be empty.'),
    destinationAccountNumber: z.string().optional(),
    destinationAccountId: z.string().optional(),
    amount: z
      .string({ required_error: 'Transfer amount is required.' })
      .regex(/^\d+(\.\d{1,4})?$/, 'Amount must be a positive numeric value with up to 4 decimal places.')
      .refine((val) => {
        const num = parseFloat(val);
        return !isNaN(num) && num > 0;
      }, 'Transfer amount must be strictly greater than 0.0000.'),
    currency: SupportedAccountCurrencySchema,
    description: z.string().max(255, 'Description cannot exceed 255 characters.').optional(),
    idempotencyKey: z
      .string()
      .min(8, 'Idempotency key must be at least 8 characters if provided.')
      .optional(),
  })
  .refine((data) => Boolean(data.destinationAccountNumber || data.destinationAccountId), {
    message: 'Either destinationAccountNumber or destinationAccountId must be provided.',
    path: ['destinationAccountNumber'],
  });

export const PreviewTransferInputSchema = z
  .object({
    sourceAccountId: z
      .string({ required_error: 'Source account ID is required.' })
      .min(1, 'Source account ID cannot be empty.'),
    destinationAccountNumber: z.string().optional(),
    destinationAccountId: z.string().optional(),
    amount: z
      .string({ required_error: 'Transfer amount is required.' })
      .regex(/^\d+(\.\d{1,4})?$/, 'Amount must be a positive numeric value with up to 4 decimal places.')
      .refine((val) => {
        const num = parseFloat(val);
        return !isNaN(num) && num > 0;
      }, 'Transfer amount must be strictly greater than 0.0000.'),
    currency: SupportedAccountCurrencySchema,
  })
  .refine((data) => Boolean(data.destinationAccountNumber || data.destinationAccountId), {
    message: 'Either destinationAccountNumber or destinationAccountId must be provided.',
    path: ['destinationAccountNumber'],
  });

export type InitiateTransferInput = z.infer<typeof InitiateTransferInputSchema>;
export type PreviewTransferInput = z.infer<typeof PreviewTransferInputSchema>;

// ==============================================================================
// CUSTOMER SERVICES — BENEFICIARY SCHEMAS (STAGE 2, PROMPT 11)
// ==============================================================================

export const BeneficiaryTypeSchema = z.enum(['INDIVIDUAL', 'BUSINESS']);
export const BeneficiaryStatusSchema = z.enum(['ACTIVE', 'INACTIVE', 'BLOCKED']);

export const CreateBeneficiaryInputSchema = z.object({
  beneficiaryName: z.string().trim().min(2, 'Beneficiary name must be at least 2 characters').max(128),
  beneficiaryType: BeneficiaryTypeSchema.default('INDIVIDUAL'),
  accountIdentifier: z.string().trim().min(4, 'Account identifier must be at least 4 characters').max(64),
  bankCode: z.string().trim().max(32).optional(),
  countryCode: z.string().trim().min(2).max(3),
  currency: SupportedAccountCurrencySchema,
  routingType: z.enum(['LOCAL', 'ACH', 'PIX', 'CEMAC_GIMAC', 'SWIFT']).default('LOCAL'),
  description: z.string().trim().max(256).optional(),
});

export const UpdateBeneficiaryInputSchema = z.object({
  beneficiaryName: z.string().trim().min(2).max(128).optional(),
  description: z.string().trim().max(256).optional().nullable(),
  bankCode: z.string().trim().max(32).optional().nullable(),
});

export type CreateBeneficiaryInput = z.infer<typeof CreateBeneficiaryInputSchema>;
export type UpdateBeneficiaryInput = z.infer<typeof UpdateBeneficiaryInputSchema>;

// ==============================================================================
// CUSTOMER SERVICES — NOTIFICATION SCHEMAS (STAGE 2, PROMPT 11)
// ==============================================================================

export const NotificationCategorySchema = z.enum(['ACCOUNT', 'TRANSFER', 'COMPLIANCE', 'SECURITY', 'SUPPORT', 'SYSTEM']);

export type NotificationCategoryInput = z.infer<typeof NotificationCategorySchema>;


// ==============================================================================
// CUSTOMER SERVICES — SUPPORT TICKET SCHEMAS (STAGE 2, PROMPT 11)
// ==============================================================================

export const SupportTicketCategorySchema = z.enum([
  'ACCOUNT_ACCESS',
  'TRANSFERS_PAYMENTS',
  'COMPLIANCE_KYC',
  'TECHNICAL_SUPPORT',
  'GENERAL_INQUIRY',
]);

export const SupportTicketPrioritySchema = z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']);

export const SupportTicketStatusSchema = z.enum([
  'OPEN',
  'IN_PROGRESS',
  'WAITING_FOR_CUSTOMER',
  'RESOLVED',
  'CLOSED',
]);

export const CreateSupportTicketInputSchema = z.object({
  subject: z.string().trim().min(5, 'Subject must be at least 5 characters').max(200),
  category: SupportTicketCategorySchema,
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(5000),
  priority: SupportTicketPrioritySchema.default('MEDIUM'),
});

export const CreateSupportMessageInputSchema = z.object({
  message: z.string().trim().min(1, 'Message cannot be empty').max(5000),
});

export const UpdateSupportTicketStatusInputSchema = z.object({
  status: SupportTicketStatusSchema,
  reason: z.string().trim().max(500).optional(),
});

export const AssignSupportTicketInputSchema = z.object({
  staffId: z.string().min(1, 'Staff ID is required'),
});

export type CreateSupportTicketInput = z.infer<typeof CreateSupportTicketInputSchema>;
export type CreateSupportMessageInput = z.infer<typeof CreateSupportMessageInputSchema>;
export type UpdateSupportTicketStatusInput = z.infer<typeof UpdateSupportTicketStatusInputSchema>;
export type AssignSupportTicketInput = z.infer<typeof AssignSupportTicketInputSchema>;

// ==============================================================================
// CUSTOMER SERVICES — STATEMENT SCHEMAS (STAGE 2, PROMPT 11)
// ==============================================================================

export const StatementFormatSchema = z.enum(['CSV', 'PDF']);

export const ExportStatementInputSchema = z.object({
  accountId: z.string().min(1, 'Account ID is required'),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Start date must be YYYY-MM-DD'),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'End date must be YYYY-MM-DD'),
  format: StatementFormatSchema.default('CSV'),
});

export type ExportStatementInput = z.infer<typeof ExportStatementInputSchema>;
