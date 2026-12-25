// apps/api/src/main.ts
import express from "express";

// packages/config/src/env.schema.ts
import { z } from "zod";
var EnvironmentSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  APP_NAME: z.string().default("Novara Financial"),
  APP_ENV: z.enum(["local", "staging", "production"]).default("local"),
  API_PORT: z.coerce.number().int().positive().default(3333),
  API_PREFIX: z.string().default("/api/v1"),
  WEB_PORT: z.coerce.number().int().positive().default(3e3),
  ADMIN_PORT: z.coerce.number().int().positive().default(3002),
  CORS_ORIGIN: z.string().default("http://localhost:3000,http://localhost:3002"),
  DATABASE_URL: z.preprocess(
    (v) => typeof v === "string" && v.trim() === "" ? void 0 : v,
    z.string().url().optional()
  ).default("postgresql://novara_dev_user:novara_dev_password_only_for_local_mock@localhost:5432/novara_dev_db?schema=public"),
  DIRECT_URL: z.preprocess(
    (v) => typeof v === "string" && v.trim() === "" ? void 0 : v,
    z.string().url().optional()
  ).optional(),
  REDIS_URL: z.string().url().default("redis://localhost:6379"),
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters for cryptographic safety").default("novara-dev-insecure-mock-secret-for-local-testing-only-replace-in-vault"),
  JWT_EXPIRES_IN: z.string().default("15m"),
  REFRESH_TOKEN_EXPIRES_IN: z.string().default("7d"),
  DEFAULT_CURRENCY: z.enum(["USD", "BRL", "XAF", "AED", "ZAR", "NGN", "CAD", "GBP", "EUR"]).default("USD"),
  SUPPORTED_CURRENCIES: z.string().default("USD,BRL,XAF,AED,ZAR,NGN,CAD,GBP,EUR")
});
function validateEnvironment(rawEnv = process.env) {
  const result = EnvironmentSchema.safeParse(rawEnv);
  if (!result.success) {
    const errorDetails = result.error.issues.map((e) => `[${e.path.join(".")}]: ${e.message}`).join(", ");
    throw new Error(`[Novara Config] FATAL: Invalid application environment configuration: ${errorDetails}`);
  }
  return result.data;
}

// apps/api/src/common/logger/structured-logger.service.ts
var SENSITIVE_KEY_PATTERNS = [
  /password/i,
  /secret/i,
  /token/i,
  /authorization/i,
  /cookie/i,
  /credential/i,
  /private_key/i,
  /recovery_?code/i,
  /totp/i
];
function sanitizeLogData(value, depth = 0) {
  if (depth > 6) return "[MAX_DEPTH]";
  if (value === null || value === void 0) return value;
  if (typeof value === "string") {
    if (/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)) {
      return "[REDACTED_JWT]";
    }
    return value;
  }
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeLogData(item, depth + 1));
  }
  const sanitized = {};
  for (const [k, v] of Object.entries(value)) {
    const isSensitive = SENSITIVE_KEY_PATTERNS.some((pattern) => pattern.test(k));
    if (isSensitive) {
      sanitized[k] = "[REDACTED]";
    } else {
      sanitized[k] = sanitizeLogData(v, depth + 1);
    }
  }
  return sanitized;
}
var StructuredLogger = class {
  constructor(context = "NovaraAPI") {
    this.context = context;
  }
  info(message, metadata, correlationId) {
    this.emit("info", message, metadata, correlationId);
  }
  warn(message, metadata, correlationId) {
    this.emit("warn", message, metadata, correlationId);
  }
  error(message, metadata, correlationId) {
    this.emit("error", message, metadata, correlationId);
  }
  debug(message, metadata, correlationId) {
    if (process.env.NODE_ENV !== "production") {
      this.emit("debug", message, metadata, correlationId);
    }
  }
  emit(level, message, metadata, correlationId) {
    const sanitizedMetadata = metadata ? sanitizeLogData(metadata) : void 0;
    const payload = {
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      level,
      context: this.context,
      message,
      ...correlationId && { correlationId },
      ...sanitizedMetadata && { metadata: sanitizedMetadata }
    };
    const output = JSON.stringify(payload);
    if (level === "error") {
      console.error(output);
    } else if (level === "warn") {
      console.warn(output);
    } else {
      console.log(output);
    }
  }
};

// apps/api/src/common/middleware/security-headers.middleware.ts
function securityHeadersMiddleware(req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (process.env.NODE_ENV === "production") {
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
  }
  res.setHeader("X-XSS-Protection", "0");
  res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.removeHeader("X-Powered-By");
  next();
}

// apps/api/src/common/filters/all-exceptions.filter.ts
var logger = new StructuredLogger("AllExceptionsFilter");
function allExceptionsFilter(err, req, res, _next) {
  let statusCode = typeof err?.status === "number" ? err.status : 500;
  if (err?.name === "ZodError" || Array.isArray(err?.issues)) {
    statusCode = 400;
  } else if (err?.name === "DoubleEntryBalanceError") {
    statusCode = 422;
  } else if (err?.name === "DuplicateIdempotencyKeyError") {
    statusCode = 409;
  } else if (err?.name === "PostedRecordImmutableError") {
    statusCode = 403;
  } else if (err?.message?.includes("does not exist") || err?.message?.includes("not found")) {
    if (statusCode === 500) statusCode = 404;
  } else if (err?.message?.includes("validation failed") || err?.message?.includes("cannot be parsed") || err?.message?.includes("must be strictly positive")) {
    if (statusCode === 500) statusCode = 400;
  }
  const correlationId = req.headers["x-correlation-id"] || `err-${Date.now()}`;
  const logMeta = {
    name: err?.name,
    statusCode,
    stack: statusCode >= 500 && process.env.NODE_ENV !== "production" ? err?.stack : void 0,
    url: req.originalUrl,
    method: req.method
  };
  if (statusCode >= 500) {
    logger.error(err?.message || "Unhandled server exception", logMeta, correlationId);
  } else if (statusCode === 401) {
    logger.debug(err?.message || "Authentication required", logMeta, correlationId);
  } else {
    logger.warn(err?.message || "Request rejected", logMeta, correlationId);
  }
  const clientResponse = {
    success: false,
    statusCode,
    message: statusCode >= 500 ? "An internal error occurred. Please contact support." : err?.message || "Bad Request",
    error: err?.name || "InternalServerError",
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    path: req.originalUrl,
    correlationId
  };
  res.status(statusCode).json(clientResponse);
}

// apps/api/src/health/health.service.ts
var HealthService = class {
  constructor() {
    this.startTime = Date.now();
  }
  getOperationalStatus() {
    const uptimeSeconds = Math.floor((Date.now() - this.startTime) / 1e3);
    return {
      status: "ok",
      service: "novara-api",
      version: "0.1.0-alpha.1",
      environment: process.env.NODE_ENV || "development",
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      uptimeSeconds
    };
  }
};

// apps/api/src/health/health.controller.ts
var HealthController = class {
  constructor(healthService) {
    this.healthService = healthService;
    this.getHealth = (_req, res) => {
      const health = this.healthService.getOperationalStatus();
      const responsePayload = {
        success: true,
        data: health,
        meta: {
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        }
      };
      res.status(200).json(responsePayload);
    };
  }
};

// packages/validation/src/schemas.ts
import { z as z2 } from "zod";

// packages/shared/src/currencies.ts
var PLATFORM_CURRENCY_CODES = [
  "USD",
  "EUR",
  "GBP",
  "BRL",
  "XAF",
  "CAD",
  "AUD",
  "JPY",
  "CHF",
  "CNY",
  "INR",
  "MXN",
  "SGD",
  "HKD",
  "AED",
  "ZAR",
  "NGN",
  "AFN",
  "ALL",
  "AMD",
  "ANG",
  "AOA",
  "ARS",
  "AWG",
  "AZN",
  "BAM",
  "BBD",
  "BDT",
  "BGN",
  "BHD",
  "BIF",
  "BMD",
  "BND",
  "BOB",
  "BSD",
  "BTN",
  "BWP",
  "BYN",
  "BZD",
  "CDF",
  "CLP",
  "COP",
  "CRC",
  "CUP",
  "CVE",
  "CZK",
  "DJF",
  "DKK",
  "DOP",
  "DZD",
  "EGP",
  "ERN",
  "ETB",
  "FJD",
  "FKP",
  "GEL",
  "GHS",
  "GIP",
  "GMD",
  "GNF",
  "GTQ",
  "GYD",
  "HNL",
  "HTG",
  "HUF",
  "IDR",
  "ILS",
  "IQD",
  "IRR",
  "ISK",
  "JMD",
  "JOD",
  "KES",
  "KGS",
  "KHR",
  "KMF",
  "KRW",
  "KWD",
  "KYD",
  "KZT",
  "LAK",
  "LBP",
  "LKR",
  "LRD",
  "LSL",
  "LYD",
  "MAD",
  "MDL",
  "MGA",
  "MKD",
  "MMK",
  "MNT",
  "MOP",
  "MRU",
  "MUR",
  "MVR",
  "MWK",
  "MYR",
  "MZN",
  "NAD",
  "NIO",
  "NOK",
  "NPR",
  "NZD",
  "OMR",
  "PAB",
  "PEN",
  "PGK",
  "PHP",
  "PKR",
  "PLN",
  "PYG",
  "QAR",
  "RON",
  "RSD",
  "RUB",
  "RWF",
  "SAR",
  "SBD",
  "SCR",
  "SDG",
  "SEK",
  "SHP",
  "SLE",
  "SOS",
  "SRD",
  "SSP",
  "STN",
  "SYP",
  "SZL",
  "THB",
  "TJS",
  "TMT",
  "TND",
  "TOP",
  "TRY",
  "TTD",
  "TWD",
  "TZS",
  "UAH",
  "UGX",
  "UYU",
  "UZS",
  "VES",
  "VND",
  "VUV",
  "WST",
  "XCD",
  "XOF",
  "XPF",
  "YER",
  "ZMW",
  "ZWL"
];

// packages/shared/src/types.ts
var PLATFORM_CURRENCIES = PLATFORM_CURRENCY_CODES;

// packages/validation/src/schemas.ts
var CurrencyCodeEnum = z2.enum(PLATFORM_CURRENCY_CODES);
var HealthQuerySchema = z2.object({
  verbose: z2.enum(["true", "false"]).optional()
});
var MonetaryAmountInputSchema = z2.object({
  amount: z2.string().regex(/^-?\d+(\.\d+)?$/, "Amount must be a numeric string with optional decimal point"),
  currency: CurrencyCodeEnum
});
var PasswordSchema = z2.string().min(10, "Password must be at least 10 characters long").max(128, "Password cannot exceed 128 characters").regex(/[A-Z]/, "Password must contain at least one uppercase letter").regex(/[a-z]/, "Password must contain at least one lowercase letter").regex(/[0-9]/, "Password must contain at least one numeric digit").regex(/[^A-Za-z0-9]/, "Password must contain at least one special symbol");
var UserRoleSchema = z2.enum([
  "INDIVIDUAL",
  "BUSINESS",
  "SUPER_ADMIN",
  "COMPLIANCE_OFFICER",
  "FINANCE_OPERATOR",
  "SUPPORT",
  "READ_ONLY_AUDITOR"
]);
var RegisterInputSchema = z2.object({
  email: z2.string().email("Invalid email address format").toLowerCase().trim(),
  password: PasswordSchema,
  role: z2.enum(["INDIVIDUAL", "BUSINESS"]).default("INDIVIDUAL"),
  market: z2.enum(["US", "BR", "CM"]).default("US"),
  preferredCurrency: CurrencyCodeEnum.optional(),
  phoneNumber: z2.string().trim().min(7, "Please enter a valid phone number.").max(24, "Phone number is too long.").regex(/^[+\d\s\-().]+$/, "Phone number contains invalid characters.").optional()
});
var LoginInputSchema = z2.object({
  email: z2.string().email("Invalid email address format").toLowerCase().trim(),
  password: z2.string().min(1, "Password is required"),
  mfaCode: z2.string().optional()
});
var RefreshTokenInputSchema = z2.object({
  refreshToken: z2.string().min(16, "Refresh token must be valid")
});
var VerifyEmailInputSchema = z2.object({
  token: z2.string().min(16, "Verification token is required")
});
var ForgotPasswordInputSchema = z2.object({
  email: z2.string().email("Invalid email address format").toLowerCase().trim()
});
var ResetPasswordInputSchema = z2.object({
  token: z2.string().min(16, "Password reset token is required"),
  newPassword: PasswordSchema
});
var MfaEnrollInputSchema = z2.object({});
var MfaVerifyInputSchema = z2.object({
  code: z2.string().trim().min(6, "Verification code or recovery code is required"),
  isRecoveryCode: z2.boolean().optional().default(false)
});
var RevokeSessionInputSchema = z2.object({
  sessionId: z2.string().uuid("Invalid session ID format")
});
var CustomerTypeSchema = z2.enum(["INDIVIDUAL", "BUSINESS"]);
var MarketCodeSchema = z2.enum(["US", "BR", "CM"]);
var OnboardingStepNameSchema = z2.enum([
  "WELCOME_COUNTRY",
  "CUSTOMER_TYPE",
  "PROFILE_INFO",
  "CONTACT_INFO",
  "SERVICE_PREFERENCES",
  "VERIFICATION_PREP",
  "SIMULATED_KYC",
  "ELIGIBILITY_ASSESSMENT",
  "REVIEW_DECISION",
  "COMPLETION"
]);
var IndividualProfileInputSchema = z2.object({
  firstName: z2.string().trim().min(1, "First name is required").max(64),
  lastName: z2.string().trim().min(1, "Last name is required").max(64),
  dateOfBirth: z2.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date of birth must follow YYYY-MM-DD format"),
  nationality: z2.string().trim().min(2).max(3).default("US"),
  countryOfResidence: z2.string().trim().min(2).max(3).default("US"),
  addressLine1: z2.string().trim().min(3, "Street address is required").max(128),
  addressLine2: z2.string().trim().max(128).optional(),
  city: z2.string().trim().min(1, "City is required").max(64),
  stateOrProvince: z2.string().trim().min(1, "State or province is required").max(64),
  postalCode: z2.string().trim().min(2, "Postal code is required").max(20),
  phoneNumber: z2.string().trim().min(7, "Valid phone number is required").max(24),
  taxIdentifierMasked: z2.string().trim().max(20).optional()
});
var BusinessProfileInputSchema = z2.object({
  legalBusinessName: z2.string().trim().min(2, "Legal business name is required").max(128),
  registrationCountry: z2.string().trim().min(2).max(3).default("US"),
  businessType: z2.string().trim().min(2, "Business type is required").max(64),
  registrationNumber: z2.string().trim().min(2, "Registration number is required").max(64),
  businessAddressLine1: z2.string().trim().min(3, "Business address is required").max(128),
  businessAddressLine2: z2.string().trim().max(128).optional(),
  city: z2.string().trim().min(1, "City is required").max(64),
  stateOrProvince: z2.string().trim().min(1, "State or province is required").max(64),
  postalCode: z2.string().trim().min(2, "Postal code is required").max(20),
  authorizedRepresentativeName: z2.string().trim().min(2, "Representative name is required").max(128),
  authorizedRepresentativeTitle: z2.string().trim().min(2, "Title is required").max(64),
  authorizedRepresentativeEmail: z2.string().email("Valid representative email is required").toLowerCase().trim()
});
var AccountServicePreferencesInputSchema = z2.object({
  primaryCurrency: CurrencyCodeEnum.default("USD"),
  accountType: z2.enum(["WALLET", "CHECKING", "MERCHANT"]).default("WALLET"),
  enableRemittances: z2.boolean().default(true),
  enableVirtualCard: z2.boolean().default(false),
  enableMultiCurrencyHoldings: z2.boolean().default(true),
  estimatedMonthlyVolumeUsd: z2.string().optional()
});
var CreateApplicationInputSchema = z2.object({
  customerType: CustomerTypeSchema.default("INDIVIDUAL"),
  market: MarketCodeSchema.default("US")
});
var UpdateApplicationDraftInputSchema = z2.object({
  currentStep: OnboardingStepNameSchema.optional(),
  market: MarketCodeSchema.optional(),
  customerType: CustomerTypeSchema.optional(),
  individualProfile: IndividualProfileInputSchema.partial().optional(),
  businessProfile: BusinessProfileInputSchema.partial().optional(),
  selectedServices: AccountServicePreferencesInputSchema.partial().optional()
});
var CompleteStepInputSchema = z2.object({
  stepData: z2.record(z2.unknown()).optional()
});
var SimulatedVerificationInputSchema = z2.object({
  documentType: z2.enum(["PASSPORT", "DRIVERS_LICENSE", "NATIONAL_ID", "PROOF_OF_ADDRESS"]),
  documentNumberMasked: z2.string().min(4, "Masked document reference is required"),
  issuingCountry: z2.string().min(2).max(3),
  simulateOutcome: z2.enum(["APPROVE", "REJECT", "REQUEST_ADDITIONAL_INFO"]).default("APPROVE"),
  rejectionReason: z2.string().optional()
});
var ReviewApplicationInputSchema = z2.object({
  decision: z2.enum(["APPROVE", "REJECT", "REQUEST_ADDITIONAL_INFO"]),
  reviewNotes: z2.string().trim().min(1, "Review notes are required for administrative decisions"),
  rejectionReason: z2.string().optional(),
  approvedTier: z2.enum(["TIER_1_BASIC", "TIER_2_ENHANCED", "TIER_3_FULL"]).optional()
});
var SupportedAccountCurrencySchema = z2.enum(PLATFORM_CURRENCY_CODES, {
  errorMap: () => ({
    message: "Currency must be a supported ISO-4217 currency code."
  })
});
var CustomerAccountTypeSchema = z2.enum(["WALLET", "CHECKING", "SAVINGS"]);
var ProvisionAccountInputSchema = z2.object({
  customerId: z2.string().optional(),
  currency: SupportedAccountCurrencySchema,
  accountType: CustomerAccountTypeSchema.default("WALLET"),
  applicationId: z2.string().optional()
});
var RestrictAccountInputSchema = z2.object({
  reason: z2.string().trim().min(5, "A detailed restriction reason (minimum 5 characters) is required."),
  restrictionCode: z2.enum([
    "SUSPICIOUS_ACTIVITY",
    "COMPLIANCE_REVIEW",
    "OVERDRAFT_RISK",
    "CUSTOMER_REQUEST",
    "REGULATORY_HOLD",
    "OTHER"
  ]).default("COMPLIANCE_REVIEW")
});
var SuspendAccountInputSchema = z2.object({
  reason: z2.string().trim().min(5, "A detailed suspension reason (minimum 5 characters) is required.")
});
var CloseAccountInputSchema = z2.object({
  reason: z2.string().trim().min(5, "A detailed closure reason (minimum 5 characters) is required.")
});
var InitiateTransferInputSchema = z2.object({
  sourceAccountId: z2.string({ required_error: "Source account ID is required." }).min(1, "Source account ID cannot be empty."),
  destinationAccountNumber: z2.string().optional(),
  destinationAccountId: z2.string().optional(),
  amount: z2.string({ required_error: "Transfer amount is required." }).regex(/^\d+(\.\d{1,4})?$/, "Amount must be a positive numeric value with up to 4 decimal places.").refine((val) => {
    const num = parseFloat(val);
    return !isNaN(num) && num > 0;
  }, "Transfer amount must be strictly greater than 0.0000."),
  currency: SupportedAccountCurrencySchema,
  description: z2.string().max(255, "Description cannot exceed 255 characters.").optional(),
  idempotencyKey: z2.string().min(8, "Idempotency key must be at least 8 characters if provided.").optional()
}).refine((data) => Boolean(data.destinationAccountNumber || data.destinationAccountId), {
  message: "Either destinationAccountNumber or destinationAccountId must be provided.",
  path: ["destinationAccountNumber"]
});
var PreviewTransferInputSchema = z2.object({
  sourceAccountId: z2.string({ required_error: "Source account ID is required." }).min(1, "Source account ID cannot be empty."),
  destinationAccountNumber: z2.string().optional(),
  destinationAccountId: z2.string().optional(),
  amount: z2.string({ required_error: "Transfer amount is required." }).regex(/^\d+(\.\d{1,4})?$/, "Amount must be a positive numeric value with up to 4 decimal places.").refine((val) => {
    const num = parseFloat(val);
    return !isNaN(num) && num > 0;
  }, "Transfer amount must be strictly greater than 0.0000."),
  currency: SupportedAccountCurrencySchema
}).refine((data) => Boolean(data.destinationAccountNumber || data.destinationAccountId), {
  message: "Either destinationAccountNumber or destinationAccountId must be provided.",
  path: ["destinationAccountNumber"]
});
var BeneficiaryTypeSchema = z2.enum(["INDIVIDUAL", "BUSINESS"]);
var BeneficiaryStatusSchema = z2.enum(["ACTIVE", "INACTIVE", "BLOCKED"]);
var CreateBeneficiaryInputSchema = z2.object({
  beneficiaryName: z2.string().trim().min(2, "Beneficiary name must be at least 2 characters").max(128),
  beneficiaryType: BeneficiaryTypeSchema.default("INDIVIDUAL"),
  accountIdentifier: z2.string().trim().min(4, "Account identifier must be at least 4 characters").max(64),
  bankCode: z2.string().trim().max(32).optional(),
  countryCode: z2.string().trim().min(2).max(3),
  currency: SupportedAccountCurrencySchema,
  routingType: z2.enum(["LOCAL", "ACH", "PIX", "CEMAC_GIMAC", "SWIFT"]).default("LOCAL"),
  description: z2.string().trim().max(256).optional()
});
var UpdateBeneficiaryInputSchema = z2.object({
  beneficiaryName: z2.string().trim().min(2).max(128).optional(),
  description: z2.string().trim().max(256).optional().nullable(),
  bankCode: z2.string().trim().max(32).optional().nullable()
});
var NotificationCategorySchema = z2.enum(["ACCOUNT", "TRANSFER", "COMPLIANCE", "SECURITY", "SUPPORT", "SYSTEM"]);
var SupportTicketCategorySchema = z2.enum([
  "ACCOUNT_ACCESS",
  "TRANSFERS_PAYMENTS",
  "COMPLIANCE_KYC",
  "TECHNICAL_SUPPORT",
  "GENERAL_INQUIRY"
]);
var SupportTicketPrioritySchema = z2.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);
var SupportTicketStatusSchema = z2.enum([
  "OPEN",
  "IN_PROGRESS",
  "WAITING_FOR_CUSTOMER",
  "RESOLVED",
  "CLOSED"
]);
var CreateSupportTicketInputSchema = z2.object({
  subject: z2.string().trim().min(5, "Subject must be at least 5 characters").max(200),
  category: SupportTicketCategorySchema,
  description: z2.string().trim().min(10, "Description must be at least 10 characters").max(5e3),
  priority: SupportTicketPrioritySchema.default("MEDIUM")
});
var CreateSupportMessageInputSchema = z2.object({
  message: z2.string().trim().min(1, "Message cannot be empty").max(5e3)
});
var UpdateSupportTicketStatusInputSchema = z2.object({
  status: SupportTicketStatusSchema,
  reason: z2.string().trim().max(500).optional()
});
var AssignSupportTicketInputSchema = z2.object({
  staffId: z2.string().min(1, "Staff ID is required")
});
var StatementFormatSchema = z2.enum(["CSV", "PDF"]);
var ExportStatementInputSchema = z2.object({
  accountId: z2.string().min(1, "Account ID is required"),
  startDate: z2.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Start date must be YYYY-MM-DD"),
  endDate: z2.string().regex(/^\d{4}-\d{2}-\d{2}$/, "End date must be YYYY-MM-DD"),
  format: StatementFormatSchema.default("CSV")
});

// apps/api/src/auth/auth.service.ts
import crypto8 from "node:crypto";

// apps/api/src/auth/auth-store.service.ts
import crypto4 from "node:crypto";

// packages/database/src/ledger-validator.ts
import Decimal from "decimal.js";
var DoubleEntryBalanceError = class extends Error {
  constructor(message, validationResult) {
    super(message);
    this.validationResult = validationResult;
    this.name = "DoubleEntryBalanceError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
};
var DuplicateIdempotencyKeyError = class extends Error {
  constructor(idempotencyKey) {
    super(`Duplicate idempotency key '${idempotencyKey}' detected. Transaction replay prevented.`);
    this.idempotencyKey = idempotencyKey;
    this.name = "DuplicateIdempotencyKeyError";
  }
};
var PostedRecordImmutableError = class extends Error {
  constructor(recordId, status) {
    super(
      `Violation of immutable accounting policy: Journal record '${recordId}' is in status '${status}' and cannot be updated or deleted. You must post a reversal or adjustment entry.`
    );
    this.recordId = recordId;
    this.status = status;
    this.name = "PostedRecordImmutableError";
  }
};
function validateJournalEntryBalance(lines) {
  const errors = [];
  if (!lines || lines.length < 2) {
    errors.push("A valid double-entry journal entry must contain at least 2 lines (at least one debit and one credit).");
  }
  const currencyTotals = {};
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const currency = line.currency.toUpperCase();
    if (!currencyTotals[currency]) {
      currencyTotals[currency] = { debits: new Decimal(0), credits: new Decimal(0) };
    }
    let parsedAmount;
    try {
      parsedAmount = line.amount instanceof Decimal ? line.amount : new Decimal(line.amount);
    } catch {
      errors.push(`Line ${i + 1}: Amount '${line.amount}' cannot be parsed as a valid decimal.`);
      continue;
    }
    if (!parsedAmount.isPositive() || parsedAmount.isZero()) {
      errors.push(`Line ${i + 1}: Financial journal line amount must be strictly positive (> 0). Direction determines sign.`);
      continue;
    }
    if (line.direction === "DEBIT") {
      currencyTotals[currency].debits = currencyTotals[currency].debits.plus(parsedAmount);
    } else if (line.direction === "CREDIT") {
      currencyTotals[currency].credits = currencyTotals[currency].credits.plus(parsedAmount);
    } else {
      errors.push(`Line ${i + 1}: Invalid direction '${line.direction}'. Must be DEBIT or CREDIT.`);
    }
  }
  const balancesByCurrency = {};
  for (const [curr, totals] of Object.entries(currencyTotals)) {
    const diff = totals.debits.minus(totals.credits);
    const isBalanced = diff.isZero();
    balancesByCurrency[curr] = {
      totalDebit: totals.debits.toFixed(4),
      totalCredit: totals.credits.toFixed(4),
      netDifference: diff.toFixed(4),
      isBalanced
    };
    if (!isBalanced) {
      errors.push(
        `Journal entry is out of balance for currency ${curr}: Debits (${totals.debits.toFixed(4)}) != Credits (${totals.credits.toFixed(4)}), delta = ${diff.toFixed(4)}.`
      );
    }
  }
  const isValid = errors.length === 0;
  return {
    isValid,
    balancesByCurrency,
    errors
  };
}

// packages/database/src/database.service.ts
import { PrismaClient } from "@prisma/client";

// packages/financial-engine/src/currency.ts
var CURRENCY_REGISTRY = {
  USD: { code: "USD", name: "US Dollar", symbol: "$", minorUnits: 2, region: "United States", isPrimaryMarket: true },
  EUR: { code: "EUR", name: "Euro", symbol: "\u20AC", minorUnits: 2, region: "European Union", isPrimaryMarket: false },
  GBP: { code: "GBP", name: "British Pound", symbol: "\xA3", minorUnits: 2, region: "United Kingdom", isPrimaryMarket: false },
  BRL: { code: "BRL", name: "Brazilian Real", symbol: "R$", minorUnits: 2, region: "Brazil", isPrimaryMarket: true },
  XAF: { code: "XAF", name: "Central African CFA Franc", symbol: "FCFA", minorUnits: 0, region: "Cameroon / CEMAC", isPrimaryMarket: true },
  CAD: { code: "CAD", name: "Canadian Dollar", symbol: "CA$", minorUnits: 2, region: "Canada", isPrimaryMarket: false },
  AUD: { code: "AUD", name: "Australian Dollar", symbol: "A$", minorUnits: 2, region: "Australia", isPrimaryMarket: false },
  JPY: { code: "JPY", name: "Japanese Yen", symbol: "\xA5", minorUnits: 0, region: "Japan", isPrimaryMarket: false },
  CHF: { code: "CHF", name: "Swiss Franc", symbol: "CHF", minorUnits: 2, region: "Switzerland", isPrimaryMarket: false },
  CNY: { code: "CNY", name: "Chinese Yuan", symbol: "\xA5", minorUnits: 2, region: "China", isPrimaryMarket: false },
  INR: { code: "INR", name: "Indian Rupee", symbol: "\u20B9", minorUnits: 2, region: "India", isPrimaryMarket: false },
  MXN: { code: "MXN", name: "Mexican Peso", symbol: "MX$", minorUnits: 2, region: "Mexico", isPrimaryMarket: false },
  SGD: { code: "SGD", name: "Singapore Dollar", symbol: "S$", minorUnits: 2, region: "Singapore", isPrimaryMarket: false },
  HKD: { code: "HKD", name: "Hong Kong Dollar", symbol: "HK$", minorUnits: 2, region: "Hong Kong", isPrimaryMarket: false },
  AED: { code: "AED", name: "UAE Dirham", symbol: "AED", minorUnits: 2, region: "United Arab Emirates", isPrimaryMarket: false },
  ZAR: { code: "ZAR", name: "South African Rand", symbol: "R", minorUnits: 2, region: "South Africa", isPrimaryMarket: false },
  NGN: { code: "NGN", name: "Nigerian Naira", symbol: "\u20A6", minorUnits: 2, region: "Nigeria", isPrimaryMarket: false },
  AFN: { code: "AFN", name: "Afghan Afghani", symbol: "\u060B", minorUnits: 2, region: "Afghanistan", isPrimaryMarket: false },
  ALL: { code: "ALL", name: "Albanian Lek", symbol: "L", minorUnits: 2, region: "Albania", isPrimaryMarket: false },
  AMD: { code: "AMD", name: "Armenian Dram", symbol: "\u058F", minorUnits: 2, region: "Armenia", isPrimaryMarket: false },
  ANG: { code: "ANG", name: "Netherlands Antillean Guilder", symbol: "\u0192", minorUnits: 2, region: "Cura\xE7ao / Sint Maarten", isPrimaryMarket: false },
  AOA: { code: "AOA", name: "Angolan Kwanza", symbol: "Kz", minorUnits: 2, region: "Angola", isPrimaryMarket: false },
  ARS: { code: "ARS", name: "Argentine Peso", symbol: "AR$", minorUnits: 2, region: "Argentina", isPrimaryMarket: false },
  AWG: { code: "AWG", name: "Aruban Florin", symbol: "\u0192", minorUnits: 2, region: "Aruba", isPrimaryMarket: false },
  AZN: { code: "AZN", name: "Azerbaijani Manat", symbol: "\u20BC", minorUnits: 2, region: "Azerbaijan", isPrimaryMarket: false },
  BAM: { code: "BAM", name: "Bosnia-Herzegovina Mark", symbol: "KM", minorUnits: 2, region: "Bosnia and Herzegovina", isPrimaryMarket: false },
  BBD: { code: "BBD", name: "Barbadian Dollar", symbol: "Bds$", minorUnits: 2, region: "Barbados", isPrimaryMarket: false },
  BDT: { code: "BDT", name: "Bangladeshi Taka", symbol: "\u09F3", minorUnits: 2, region: "Bangladesh", isPrimaryMarket: false },
  BGN: { code: "BGN", name: "Bulgarian Lev", symbol: "\u043B\u0432", minorUnits: 2, region: "Bulgaria", isPrimaryMarket: false },
  BHD: { code: "BHD", name: "Bahraini Dinar", symbol: "BD", minorUnits: 3, region: "Bahrain", isPrimaryMarket: false },
  BIF: { code: "BIF", name: "Burundian Franc", symbol: "FBu", minorUnits: 0, region: "Burundi", isPrimaryMarket: false },
  BMD: { code: "BMD", name: "Bermudian Dollar", symbol: "$", minorUnits: 2, region: "Bermuda", isPrimaryMarket: false },
  BND: { code: "BND", name: "Brunei Dollar", symbol: "B$", minorUnits: 2, region: "Brunei", isPrimaryMarket: false },
  BOB: { code: "BOB", name: "Bolivian Boliviano", symbol: "Bs", minorUnits: 2, region: "Bolivia", isPrimaryMarket: false },
  BSD: { code: "BSD", name: "Bahamian Dollar", symbol: "B$", minorUnits: 2, region: "Bahamas", isPrimaryMarket: false },
  BTN: { code: "BTN", name: "Bhutanese Ngultrum", symbol: "Nu.", minorUnits: 2, region: "Bhutan", isPrimaryMarket: false },
  BWP: { code: "BWP", name: "Botswana Pula", symbol: "P", minorUnits: 2, region: "Botswana", isPrimaryMarket: false },
  BYN: { code: "BYN", name: "Belarusian Ruble", symbol: "Br", minorUnits: 2, region: "Belarus", isPrimaryMarket: false },
  BZD: { code: "BZD", name: "Belize Dollar", symbol: "BZ$", minorUnits: 2, region: "Belize", isPrimaryMarket: false },
  CDF: { code: "CDF", name: "Congolese Franc", symbol: "FC", minorUnits: 2, region: "DR Congo", isPrimaryMarket: false },
  CLP: { code: "CLP", name: "Chilean Peso", symbol: "CLP$", minorUnits: 0, region: "Chile", isPrimaryMarket: false },
  COP: { code: "COP", name: "Colombian Peso", symbol: "CO$", minorUnits: 2, region: "Colombia", isPrimaryMarket: false },
  CRC: { code: "CRC", name: "Costa Rican Col\xF3n", symbol: "\u20A1", minorUnits: 2, region: "Costa Rica", isPrimaryMarket: false },
  CUP: { code: "CUP", name: "Cuban Peso", symbol: "\u20B1", minorUnits: 2, region: "Cuba", isPrimaryMarket: false },
  CVE: { code: "CVE", name: "Cape Verdean Escudo", symbol: "Esc", minorUnits: 2, region: "Cabo Verde", isPrimaryMarket: false },
  CZK: { code: "CZK", name: "Czech Koruna", symbol: "K\u010D", minorUnits: 2, region: "Czechia", isPrimaryMarket: false },
  DJF: { code: "DJF", name: "Djiboutian Franc", symbol: "Fdj", minorUnits: 0, region: "Djibouti", isPrimaryMarket: false },
  DKK: { code: "DKK", name: "Danish Krone", symbol: "kr", minorUnits: 2, region: "Denmark", isPrimaryMarket: false },
  DOP: { code: "DOP", name: "Dominican Peso", symbol: "RD$", minorUnits: 2, region: "Dominican Republic", isPrimaryMarket: false },
  DZD: { code: "DZD", name: "Algerian Dinar", symbol: "DA", minorUnits: 2, region: "Algeria", isPrimaryMarket: false },
  EGP: { code: "EGP", name: "Egyptian Pound", symbol: "E\xA3", minorUnits: 2, region: "Egypt", isPrimaryMarket: false },
  ERN: { code: "ERN", name: "Eritrean Nakfa", symbol: "Nfk", minorUnits: 2, region: "Eritrea", isPrimaryMarket: false },
  ETB: { code: "ETB", name: "Ethiopian Birr", symbol: "Br", minorUnits: 2, region: "Ethiopia", isPrimaryMarket: false },
  FJD: { code: "FJD", name: "Fijian Dollar", symbol: "FJ$", minorUnits: 2, region: "Fiji", isPrimaryMarket: false },
  FKP: { code: "FKP", name: "Falkland Islands Pound", symbol: "\xA3", minorUnits: 2, region: "Falkland Islands", isPrimaryMarket: false },
  GEL: { code: "GEL", name: "Georgian Lari", symbol: "\u20BE", minorUnits: 2, region: "Georgia", isPrimaryMarket: false },
  GHS: { code: "GHS", name: "Ghanaian Cedi", symbol: "GH\u20B5", minorUnits: 2, region: "Ghana", isPrimaryMarket: false },
  GIP: { code: "GIP", name: "Gibraltar Pound", symbol: "\xA3", minorUnits: 2, region: "Gibraltar", isPrimaryMarket: false },
  GMD: { code: "GMD", name: "Gambian Dalasi", symbol: "D", minorUnits: 2, region: "Gambia", isPrimaryMarket: false },
  GNF: { code: "GNF", name: "Guinean Franc", symbol: "FG", minorUnits: 0, region: "Guinea", isPrimaryMarket: false },
  GTQ: { code: "GTQ", name: "Guatemalan Quetzal", symbol: "Q", minorUnits: 2, region: "Guatemala", isPrimaryMarket: false },
  GYD: { code: "GYD", name: "Guyanese Dollar", symbol: "G$", minorUnits: 2, region: "Guyana", isPrimaryMarket: false },
  HNL: { code: "HNL", name: "Honduran Lempira", symbol: "L", minorUnits: 2, region: "Honduras", isPrimaryMarket: false },
  HTG: { code: "HTG", name: "Haitian Gourde", symbol: "G", minorUnits: 2, region: "Haiti", isPrimaryMarket: false },
  HUF: { code: "HUF", name: "Hungarian Forint", symbol: "Ft", minorUnits: 2, region: "Hungary", isPrimaryMarket: false },
  IDR: { code: "IDR", name: "Indonesian Rupiah", symbol: "Rp", minorUnits: 2, region: "Indonesia", isPrimaryMarket: false },
  ILS: { code: "ILS", name: "Israeli New Shekel", symbol: "\u20AA", minorUnits: 2, region: "Israel", isPrimaryMarket: false },
  IQD: { code: "IQD", name: "Iraqi Dinar", symbol: "IQD", minorUnits: 3, region: "Iraq", isPrimaryMarket: false },
  IRR: { code: "IRR", name: "Iranian Rial", symbol: "IRR", minorUnits: 2, region: "Iran", isPrimaryMarket: false },
  ISK: { code: "ISK", name: "Icelandic Kr\xF3na", symbol: "kr", minorUnits: 0, region: "Iceland", isPrimaryMarket: false },
  JMD: { code: "JMD", name: "Jamaican Dollar", symbol: "J$", minorUnits: 2, region: "Jamaica", isPrimaryMarket: false },
  JOD: { code: "JOD", name: "Jordanian Dinar", symbol: "JD", minorUnits: 3, region: "Jordan", isPrimaryMarket: false },
  KES: { code: "KES", name: "Kenyan Shilling", symbol: "KSh", minorUnits: 2, region: "Kenya", isPrimaryMarket: false },
  KGS: { code: "KGS", name: "Kyrgyzstani Som", symbol: "\u0441\u043E\u043C", minorUnits: 2, region: "Kyrgyzstan", isPrimaryMarket: false },
  KHR: { code: "KHR", name: "Cambodian Riel", symbol: "\u17DB", minorUnits: 2, region: "Cambodia", isPrimaryMarket: false },
  KMF: { code: "KMF", name: "Comorian Franc", symbol: "CF", minorUnits: 0, region: "Comoros", isPrimaryMarket: false },
  KRW: { code: "KRW", name: "South Korean Won", symbol: "\u20A9", minorUnits: 0, region: "South Korea", isPrimaryMarket: false },
  KWD: { code: "KWD", name: "Kuwaiti Dinar", symbol: "KD", minorUnits: 3, region: "Kuwait", isPrimaryMarket: false },
  KYD: { code: "KYD", name: "Cayman Islands Dollar", symbol: "CI$", minorUnits: 2, region: "Cayman Islands", isPrimaryMarket: false },
  KZT: { code: "KZT", name: "Kazakhstani Tenge", symbol: "\u20B8", minorUnits: 2, region: "Kazakhstan", isPrimaryMarket: false },
  LAK: { code: "LAK", name: "Lao Kip", symbol: "\u20AD", minorUnits: 2, region: "Laos", isPrimaryMarket: false },
  LBP: { code: "LBP", name: "Lebanese Pound", symbol: "L\xA3", minorUnits: 2, region: "Lebanon", isPrimaryMarket: false },
  LKR: { code: "LKR", name: "Sri Lankan Rupee", symbol: "Rs", minorUnits: 2, region: "Sri Lanka", isPrimaryMarket: false },
  LRD: { code: "LRD", name: "Liberian Dollar", symbol: "L$", minorUnits: 2, region: "Liberia", isPrimaryMarket: false },
  LSL: { code: "LSL", name: "Lesotho Loti", symbol: "L", minorUnits: 2, region: "Lesotho", isPrimaryMarket: false },
  LYD: { code: "LYD", name: "Libyan Dinar", symbol: "LD", minorUnits: 3, region: "Libya", isPrimaryMarket: false },
  MAD: { code: "MAD", name: "Moroccan Dirham", symbol: "MAD", minorUnits: 2, region: "Morocco", isPrimaryMarket: false },
  MDL: { code: "MDL", name: "Moldovan Leu", symbol: "L", minorUnits: 2, region: "Moldova", isPrimaryMarket: false },
  MGA: { code: "MGA", name: "Malagasy Ariary", symbol: "Ar", minorUnits: 2, region: "Madagascar", isPrimaryMarket: false },
  MKD: { code: "MKD", name: "Macedonian Denar", symbol: "\u0434\u0435\u043D", minorUnits: 2, region: "North Macedonia", isPrimaryMarket: false },
  MMK: { code: "MMK", name: "Myanmar Kyat", symbol: "K", minorUnits: 2, region: "Myanmar", isPrimaryMarket: false },
  MNT: { code: "MNT", name: "Mongolian T\xF6gr\xF6g", symbol: "\u20AE", minorUnits: 2, region: "Mongolia", isPrimaryMarket: false },
  MOP: { code: "MOP", name: "Macanese Pataca", symbol: "MOP$", minorUnits: 2, region: "Macao", isPrimaryMarket: false },
  MRU: { code: "MRU", name: "Mauritanian Ouguiya", symbol: "UM", minorUnits: 2, region: "Mauritania", isPrimaryMarket: false },
  MUR: { code: "MUR", name: "Mauritian Rupee", symbol: "Rs", minorUnits: 2, region: "Mauritius", isPrimaryMarket: false },
  MVR: { code: "MVR", name: "Maldivian Rufiyaa", symbol: "Rf", minorUnits: 2, region: "Maldives", isPrimaryMarket: false },
  MWK: { code: "MWK", name: "Malawian Kwacha", symbol: "MK", minorUnits: 2, region: "Malawi", isPrimaryMarket: false },
  MYR: { code: "MYR", name: "Malaysian Ringgit", symbol: "RM", minorUnits: 2, region: "Malaysia", isPrimaryMarket: false },
  MZN: { code: "MZN", name: "Mozambican Metical", symbol: "MT", minorUnits: 2, region: "Mozambique", isPrimaryMarket: false },
  NAD: { code: "NAD", name: "Namibian Dollar", symbol: "N$", minorUnits: 2, region: "Namibia", isPrimaryMarket: false },
  NIO: { code: "NIO", name: "Nicaraguan C\xF3rdoba", symbol: "C$", minorUnits: 2, region: "Nicaragua", isPrimaryMarket: false },
  NOK: { code: "NOK", name: "Norwegian Krone", symbol: "kr", minorUnits: 2, region: "Norway", isPrimaryMarket: false },
  NPR: { code: "NPR", name: "Nepalese Rupee", symbol: "Rs", minorUnits: 2, region: "Nepal", isPrimaryMarket: false },
  NZD: { code: "NZD", name: "New Zealand Dollar", symbol: "NZ$", minorUnits: 2, region: "New Zealand", isPrimaryMarket: false },
  OMR: { code: "OMR", name: "Omani Rial", symbol: "OMR", minorUnits: 3, region: "Oman", isPrimaryMarket: false },
  PAB: { code: "PAB", name: "Panamanian Balboa", symbol: "B/.", minorUnits: 2, region: "Panama", isPrimaryMarket: false },
  PEN: { code: "PEN", name: "Peruvian Sol", symbol: "S/", minorUnits: 2, region: "Peru", isPrimaryMarket: false },
  PGK: { code: "PGK", name: "Papua New Guinean Kina", symbol: "K", minorUnits: 2, region: "Papua New Guinea", isPrimaryMarket: false },
  PHP: { code: "PHP", name: "Philippine Peso", symbol: "\u20B1", minorUnits: 2, region: "Philippines", isPrimaryMarket: false },
  PKR: { code: "PKR", name: "Pakistani Rupee", symbol: "Rs", minorUnits: 2, region: "Pakistan", isPrimaryMarket: false },
  PLN: { code: "PLN", name: "Polish Z\u0142oty", symbol: "z\u0142", minorUnits: 2, region: "Poland", isPrimaryMarket: false },
  PYG: { code: "PYG", name: "Paraguayan Guaran\xED", symbol: "\u20B2", minorUnits: 0, region: "Paraguay", isPrimaryMarket: false },
  QAR: { code: "QAR", name: "Qatari Riyal", symbol: "QR", minorUnits: 2, region: "Qatar", isPrimaryMarket: false },
  RON: { code: "RON", name: "Romanian Leu", symbol: "lei", minorUnits: 2, region: "Romania", isPrimaryMarket: false },
  RSD: { code: "RSD", name: "Serbian Dinar", symbol: "din", minorUnits: 2, region: "Serbia", isPrimaryMarket: false },
  RUB: { code: "RUB", name: "Russian Ruble", symbol: "\u20BD", minorUnits: 2, region: "Russia", isPrimaryMarket: false },
  RWF: { code: "RWF", name: "Rwandan Franc", symbol: "RF", minorUnits: 0, region: "Rwanda", isPrimaryMarket: false },
  SAR: { code: "SAR", name: "Saudi Riyal", symbol: "SAR", minorUnits: 2, region: "Saudi Arabia", isPrimaryMarket: false },
  SBD: { code: "SBD", name: "Solomon Islands Dollar", symbol: "SI$", minorUnits: 2, region: "Solomon Islands", isPrimaryMarket: false },
  SCR: { code: "SCR", name: "Seychellois Rupee", symbol: "SR", minorUnits: 2, region: "Seychelles", isPrimaryMarket: false },
  SDG: { code: "SDG", name: "Sudanese Pound", symbol: "SDG", minorUnits: 2, region: "Sudan", isPrimaryMarket: false },
  SEK: { code: "SEK", name: "Swedish Krona", symbol: "kr", minorUnits: 2, region: "Sweden", isPrimaryMarket: false },
  SHP: { code: "SHP", name: "Saint Helena Pound", symbol: "\xA3", minorUnits: 2, region: "Saint Helena", isPrimaryMarket: false },
  SLE: { code: "SLE", name: "Sierra Leonean Leone", symbol: "Le", minorUnits: 2, region: "Sierra Leone", isPrimaryMarket: false },
  SOS: { code: "SOS", name: "Somali Shilling", symbol: "Sh", minorUnits: 2, region: "Somalia", isPrimaryMarket: false },
  SRD: { code: "SRD", name: "Surinamese Dollar", symbol: "SRD", minorUnits: 2, region: "Suriname", isPrimaryMarket: false },
  SSP: { code: "SSP", name: "South Sudanese Pound", symbol: "SSP", minorUnits: 2, region: "South Sudan", isPrimaryMarket: false },
  STN: { code: "STN", name: "S\xE3o Tom\xE9 Dobra", symbol: "Db", minorUnits: 2, region: "S\xE3o Tom\xE9 and Pr\xEDncipe", isPrimaryMarket: false },
  SYP: { code: "SYP", name: "Syrian Pound", symbol: "\xA3S", minorUnits: 2, region: "Syria", isPrimaryMarket: false },
  SZL: { code: "SZL", name: "Swazi Lilangeni", symbol: "L", minorUnits: 2, region: "Eswatini", isPrimaryMarket: false },
  THB: { code: "THB", name: "Thai Baht", symbol: "\u0E3F", minorUnits: 2, region: "Thailand", isPrimaryMarket: false },
  TJS: { code: "TJS", name: "Tajikistani Somoni", symbol: "SM", minorUnits: 2, region: "Tajikistan", isPrimaryMarket: false },
  TMT: { code: "TMT", name: "Turkmenistani Manat", symbol: "T", minorUnits: 2, region: "Turkmenistan", isPrimaryMarket: false },
  TND: { code: "TND", name: "Tunisian Dinar", symbol: "DT", minorUnits: 3, region: "Tunisia", isPrimaryMarket: false },
  TOP: { code: "TOP", name: "Tongan Pa\u02BBanga", symbol: "T$", minorUnits: 2, region: "Tonga", isPrimaryMarket: false },
  TRY: { code: "TRY", name: "Turkish Lira", symbol: "\u20BA", minorUnits: 2, region: "Turkey", isPrimaryMarket: false },
  TTD: { code: "TTD", name: "Trinidad and Tobago Dollar", symbol: "TT$", minorUnits: 2, region: "Trinidad and Tobago", isPrimaryMarket: false },
  TWD: { code: "TWD", name: "New Taiwan Dollar", symbol: "NT$", minorUnits: 2, region: "Taiwan", isPrimaryMarket: false },
  TZS: { code: "TZS", name: "Tanzanian Shilling", symbol: "TSh", minorUnits: 2, region: "Tanzania", isPrimaryMarket: false },
  UAH: { code: "UAH", name: "Ukrainian Hryvnia", symbol: "\u20B4", minorUnits: 2, region: "Ukraine", isPrimaryMarket: false },
  UGX: { code: "UGX", name: "Ugandan Shilling", symbol: "USh", minorUnits: 0, region: "Uganda", isPrimaryMarket: false },
  UYU: { code: "UYU", name: "Uruguayan Peso", symbol: "$U", minorUnits: 2, region: "Uruguay", isPrimaryMarket: false },
  UZS: { code: "UZS", name: "Uzbekistani Som", symbol: "so\u02BBm", minorUnits: 2, region: "Uzbekistan", isPrimaryMarket: false },
  VES: { code: "VES", name: "Venezuelan Bol\xEDvar", symbol: "Bs.S", minorUnits: 2, region: "Venezuela", isPrimaryMarket: false },
  VND: { code: "VND", name: "Vietnamese Dong", symbol: "\u20AB", minorUnits: 0, region: "Vietnam", isPrimaryMarket: false },
  VUV: { code: "VUV", name: "Vanuatu Vatu", symbol: "VT", minorUnits: 0, region: "Vanuatu", isPrimaryMarket: false },
  WST: { code: "WST", name: "Samoan T\u0101l\u0101", symbol: "WS$", minorUnits: 2, region: "Samoa", isPrimaryMarket: false },
  XCD: { code: "XCD", name: "East Caribbean Dollar", symbol: "EC$", minorUnits: 2, region: "Eastern Caribbean", isPrimaryMarket: false },
  XOF: { code: "XOF", name: "West African CFA Franc", symbol: "CFA", minorUnits: 0, region: "West Africa / UEMOA", isPrimaryMarket: false },
  XPF: { code: "XPF", name: "CFP Franc", symbol: "\u20A3", minorUnits: 0, region: "French Pacific", isPrimaryMarket: false },
  YER: { code: "YER", name: "Yemeni Rial", symbol: "\uFDFC", minorUnits: 2, region: "Yemen", isPrimaryMarket: false },
  ZMW: { code: "ZMW", name: "Zambian Kwacha", symbol: "ZK", minorUnits: 2, region: "Zambia", isPrimaryMarket: false },
  ZWL: { code: "ZWL", name: "Zimbabwean Dollar", symbol: "Z$", minorUnits: 2, region: "Zimbabwe", isPrimaryMarket: false }
};

// packages/financial-engine/src/monetary-amount.ts
import Decimal2 from "decimal.js";
Decimal2.set({
  precision: 28,
  rounding: Decimal2.ROUND_HALF_UP,
  toExpNeg: -9,
  toExpPos: 28
});

// packages/database/src/database.service.ts
function isTransientConnectionError(input) {
  if (!input) return false;
  const code = typeof input === "object" && input !== null ? String(input.code ?? "") : "";
  if (code === "P1001" || code === "P1002" || code === "P1017" || code === "57P01" || code === "ECONNRESET") {
    return true;
  }
  const message = typeof input === "string" ? input : input instanceof Error ? input.message : typeof input === "object" && input !== null && "message" in input ? String(input.message ?? "") : String(input);
  return message.includes("kind: Closed") || message.includes("Error in PostgreSQL connection") || message.includes("Server has closed the connection") || message.includes("Connection closed") || message.includes("Connection reset") || message.includes("terminating connection due to administrator command") || message.includes("ECONNRESET") || message.includes("Can't reach database server");
}
function normalizeDatabaseUrl(rawUrl) {
  const trimmed = rawUrl.trim();
  if (!trimmed.includes("neon.tech")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (!parsed.searchParams.has("sslmode")) {
      parsed.searchParams.set("sslmode", "require");
    }
    if (parsed.hostname.includes("-pooler.") && !parsed.searchParams.has("pgbouncer")) {
      parsed.searchParams.set("pgbouncer", "true");
    }
    if (!parsed.searchParams.has("connect_timeout")) {
      parsed.searchParams.set("connect_timeout", "15");
    }
    if (!parsed.searchParams.has("pool_timeout")) {
      parsed.searchParams.set("pool_timeout", "30");
    }
    if (!parsed.searchParams.has("connection_limit")) {
      parsed.searchParams.set("connection_limit", "5");
    }
    return parsed.toString();
  } catch {
    if (!/[?&]sslmode=/i.test(trimmed)) {
      console.warn(
        "[Novara Database] Neon connection URL is missing sslmode=require. Append ?sslmode=require to DATABASE_URL for TLS connectivity."
      );
    }
    return trimmed;
  }
}
var DatabaseService = class _DatabaseService {
  constructor(databaseUrl) {
    this.isConnected = false;
    if (typeof window !== "undefined") {
      this.isConnected = false;
      this.prisma = {};
      return;
    }
    const rawUrl = databaseUrl ?? (typeof process !== "undefined" ? process.env?.DATABASE_URL : void 0);
    const effectiveUrl = rawUrl && rawUrl.trim() !== "" ? normalizeDatabaseUrl(rawUrl) : void 0;
    if (!effectiveUrl) {
      this.isConnected = false;
      this.prisma = {};
      return;
    }
    this.activeUrl = effectiveUrl;
    try {
      this.prisma = this.createPrismaClient(effectiveUrl);
    } catch {
      this.isConnected = false;
      this.prisma = {};
    }
  }
  static {
    this.instance = null;
  }
  createPrismaClient(effectiveUrl) {
    const isDev = typeof process !== "undefined" && process.env?.NODE_ENV === "development";
    const logConfig = isDev ? [
      { level: "warn", emit: "event" },
      { level: "error", emit: "event" }
    ] : [{ level: "error", emit: "event" }];
    const client = new PrismaClient({
      datasources: {
        db: {
          url: effectiveUrl
        }
      },
      log: logConfig
    });
    const eventClient = client;
    if (typeof eventClient.$on === "function") {
      eventClient.$on("error", (event) => {
        const message = String(event?.message ?? "").replace(/\s+/g, " ").trim();
        const target = String(event?.target ?? "").trim();
        if (!message || isTransientConnectionError(message) || isTransientConnectionError(target)) {
          return;
        }
        console.error(
          target ? `[Novara Database] Prisma error (${target}): ${message}` : `[Novara Database] Prisma error: ${message}`
        );
      });
      if (isDev) {
        eventClient.$on("warn", (event) => {
          const message = String(event?.message ?? "").replace(/\s+/g, " ").trim();
          if (!message) return;
          console.warn(`[Novara Database] Prisma warning: ${message}`);
        });
      }
    }
    return client;
  }
  static getInstance() {
    if (!_DatabaseService.instance) {
      _DatabaseService.instance = new _DatabaseService();
    }
    return _DatabaseService.instance;
  }
  /**
   * Connect to PostgreSQL with retry and timeout protection.
   * Lazily initializes PrismaClient if DATABASE_URL was populated after import.
   */
  async connect() {
    if (typeof process !== "undefined") {
      const rawUrl = process.env?.DATABASE_URL;
      const effectiveUrl = rawUrl && rawUrl.trim() !== "" ? normalizeDatabaseUrl(rawUrl) : void 0;
      const needsInit = !this.prisma || typeof this.prisma.$connect !== "function";
      const urlChanged = Boolean(effectiveUrl && effectiveUrl !== this.activeUrl);
      if (effectiveUrl && (needsInit || urlChanged)) {
        try {
          if (this.prisma && typeof this.prisma.$disconnect === "function") {
            await this.prisma.$disconnect().catch(() => void 0);
          }
          this.prisma = this.createPrismaClient(effectiveUrl);
          this.activeUrl = effectiveUrl;
        } catch {
          this.isConnected = false;
          return false;
        }
      }
    }
    if (!this.prisma || typeof this.prisma.$connect !== "function") {
      this.isConnected = false;
      return false;
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await this.prisma.$connect();
        this.isConnected = true;
        return true;
      } catch (err) {
        if (attempt === 0 && isTransientConnectionError(err)) {
          await new Promise((resolve) => setTimeout(resolve, 250));
          continue;
        }
        this.isConnected = false;
        const safeReason = err?.code || err?.name || "connection_error";
        console.warn(`[Novara Database] PostgreSQL connect failed (${safeReason}). Continuing in fallback mode.`);
        return false;
      }
    }
    this.isConnected = false;
    return false;
  }
  /**
   * Disconnect gracefully from PostgreSQL.
   */
  async disconnect() {
    try {
      if (this.prisma && typeof this.prisma.$disconnect === "function") {
        await this.prisma.$disconnect();
      }
    } finally {
      this.isConnected = false;
    }
  }
  /**
   * Retries a safe, idempotent read/query once if Neon drops an idle pooled connection.
   */
  async runWithReconnect(operation) {
    try {
      return await operation();
    } catch (err) {
      if (!isTransientConnectionError(err)) {
        throw err;
      }
      await this.connect();
      return await operation();
    }
  }
  /**
   * Safe transaction wrapper with timeout and automatic rollback on failure.
   * Defaults allow extra headroom for Neon serverless scale-to-zero wakeups.
   */
  async transaction(operation, options) {
    return await this.prisma.$transaction(operation, {
      maxWait: options?.maxWait ?? 1e4,
      timeout: options?.timeout ?? 15e3,
      isolationLevel: options?.isolationLevel ?? "ReadCommitted"
    });
  }
  /**
   * Performs an active health check against PostgreSQL with latency measurement.
   */
  async healthCheck() {
    const startTime = Date.now();
    try {
      if (!this.prisma || typeof this.prisma.$queryRawUnsafe !== "function") {
        return {
          isConnected: false,
          service: "novara-postgres",
          engine: "PostgreSQL/Prisma",
          error: "Prisma Client not initialized or database disconnected (in-memory mode)",
          tablesVerified: false,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        };
      }
      await this.runWithReconnect(() => this.prisma.$queryRawUnsafe("SELECT 1"));
      const latencyMs = Date.now() - startTime;
      this.isConnected = true;
      return {
        isConnected: true,
        service: "novara-postgres",
        engine: "PostgreSQL/Prisma",
        latencyMs,
        tablesVerified: true,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      };
    } catch (err) {
      this.isConnected = false;
      return {
        isConnected: false,
        service: "novara-postgres",
        engine: "PostgreSQL/Prisma",
        error: err?.message || "Database connection unreachable",
        tablesVerified: false,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      };
    }
  }
  /**
   * Seeds standard reference currencies into the currency_definitions catalog
   */
  async seedCurrencyCatalog() {
    if (!this.isConnected) return;
    try {
      const currencies = Object.values(CURRENCY_REGISTRY);
      await this.prisma.currencyDefinition.createMany({
        data: currencies.map((curr) => ({
          code: curr.code,
          name: curr.name,
          symbol: curr.symbol,
          minorUnits: curr.minorUnits,
          region: curr.region,
          isPrimaryMarket: curr.isPrimaryMarket
        })),
        skipDuplicates: true
      });
    } catch {
    }
  }
  get connectionState() {
    return this.isConnected;
  }
};
var databaseService = DatabaseService.getInstance();

// packages/database/src/ledger-store.service.ts
import crypto from "node:crypto";
import Decimal3 from "decimal.js";
var LedgerStoreService = class {
  constructor(db = databaseService) {
    this.db = db;
    this.accounts = /* @__PURE__ */ new Map();
    this.journalEntries = /* @__PURE__ */ new Map();
    this.journalLines = /* @__PURE__ */ new Map();
    this.idempotencyRecords = /* @__PURE__ */ new Map();
    this.auditLogs = [];
    this.inFlightLocks = /* @__PURE__ */ new Set();
    this.pendingDbWrites = /* @__PURE__ */ new Map();
    this.seedDefaultChartOfAccounts();
  }
  async awaitPendingWrites(key) {
    if (key) {
      const p = this.pendingDbWrites.get(key);
      if (p) await p;
    } else {
      await Promise.all(Array.from(this.pendingDbWrites.values()));
    }
  }
  /**
   * Seeds standard double-entry chart of accounts across primary markets (US, BR, CM)
   */
  seedDefaultChartOfAccounts() {
    const defaultAccounts = [
      // ASSET ACCOUNTS (External holdings and clearing)
      {
        id: "asset-clearing-usd",
        accountNumber: "1010-USD",
        name: "USD Bank Settlement Clearing",
        type: "ASSET",
        currency: "USD",
        description: "External US banking partner omnibus settlement clearing",
        isSystemAccount: true
      },
      {
        id: "asset-clearing-brl",
        accountNumber: "1010-BRL",
        name: "BRL PIX Settlement Clearing",
        type: "ASSET",
        currency: "BRL",
        description: "Brazilian Central Bank PIX reserve clearing account",
        isSystemAccount: true
      },
      {
        id: "asset-clearing-xaf",
        accountNumber: "1010-XAF",
        name: "XAF BEAC/CEMAC Settlement Clearing",
        type: "ASSET",
        currency: "XAF",
        description: "Central African CEMAC regional liquidity clearing account",
        isSystemAccount: true
      },
      // FX CLEARING INTERMEDIARIES (Per-currency balancing legs)
      {
        id: "asset-fx-clearing-usd",
        accountNumber: "1090-USD",
        name: "USD Internal FX Clearing Leg",
        type: "ASSET",
        currency: "USD",
        description: "Internal currency-clearing leg for cross-currency transfers",
        isSystemAccount: true
      },
      {
        id: "asset-fx-clearing-brl",
        accountNumber: "1090-BRL",
        name: "BRL Internal FX Clearing Leg",
        type: "ASSET",
        currency: "BRL",
        description: "Internal currency-clearing leg for cross-currency transfers",
        isSystemAccount: true
      },
      {
        id: "asset-fx-clearing-xaf",
        accountNumber: "1090-XAF",
        name: "XAF Internal FX Clearing Leg",
        type: "ASSET",
        currency: "XAF",
        description: "Internal currency-clearing leg for cross-currency transfers",
        isSystemAccount: true
      },
      // LIABILITY ACCOUNTS (Customer funds held in custody)
      {
        id: "liability-cust-usd",
        accountNumber: "2010-USD",
        name: "Customer Wallet Holdings (USD)",
        type: "LIABILITY",
        currency: "USD",
        description: "Customer digital wallet balances in US Dollars",
        isSystemAccount: true
      },
      {
        id: "liability-cust-usd-003",
        accountNumber: "2010-USD-003",
        name: "Customer Wallet Holdings (USD - Sophia Martinez)",
        type: "LIABILITY",
        currency: "USD",
        description: "Customer digital wallet balances for user usr-ind-003",
        isSystemAccount: false
      },
      {
        id: "liability-cust-brl",
        accountNumber: "2010-BRL",
        name: "Customer Wallet Holdings (BRL)",
        type: "LIABILITY",
        currency: "BRL",
        description: "Customer digital wallet balances in Brazilian Reais",
        isSystemAccount: true
      },
      {
        id: "liability-cust-xaf",
        accountNumber: "2010-XAF",
        name: "Customer Wallet Holdings (XAF)",
        type: "LIABILITY",
        currency: "XAF",
        description: "Customer digital wallet balances in Central African CFA Francs",
        isSystemAccount: true
      },
      // REVENUE ACCOUNTS (Fee assessment)
      {
        id: "revenue-fee-usd",
        accountNumber: "4010-USD",
        name: "Transfer & Platform Fee Revenue (USD)",
        type: "REVENUE",
        currency: "USD",
        description: "Earned fee revenue from domestic transfers and remittances",
        isSystemAccount: true
      },
      {
        id: "revenue-fee-brl",
        accountNumber: "4010-BRL",
        name: "Transfer & Platform Fee Revenue (BRL)",
        type: "REVENUE",
        currency: "BRL",
        description: "Earned fee revenue from PIX settlements and foreign exchange",
        isSystemAccount: true
      },
      {
        id: "revenue-fee-xaf",
        accountNumber: "4010-XAF",
        name: "Transfer & Platform Fee Revenue (XAF)",
        type: "REVENUE",
        currency: "XAF",
        description: "Earned fee revenue from CEMAC regional transfers",
        isSystemAccount: true
      },
      // EQUITY ACCOUNTS
      {
        id: "equity-reserves-usd",
        accountNumber: "3010-USD",
        name: "Capital & Operating Reserves (USD)",
        type: "EQUITY",
        currency: "USD",
        description: "Institutional capital and liquidity reserve backing",
        isSystemAccount: true
      }
    ];
    for (const acc of defaultAccounts) {
      if (!this.accounts.has(acc.id)) {
        this.accounts.set(acc.id, {
          ...acc,
          parentAccountId: null,
          customerAccountId: null,
          isActive: true,
          createdAt: /* @__PURE__ */ new Date("2026-01-01T00:00:00Z"),
          updatedAt: /* @__PURE__ */ new Date("2026-01-01T00:00:00Z")
        });
      }
    }
  }
  // --- CONCURRENCY & IDEMPOTENCY LOCKS ---
  acquirePostingLock(idempotencyKey) {
    if (this.inFlightLocks.has(idempotencyKey)) {
      return false;
    }
    this.inFlightLocks.add(idempotencyKey);
    return true;
  }
  releasePostingLock(idempotencyKey) {
    this.inFlightLocks.delete(idempotencyKey);
  }
  // --- LEDGER ACCOUNTS ---
  findAccountById(id) {
    return this.accounts.get(id) || null;
  }
  findAccountByNumber(accountNumber) {
    for (const acc of this.accounts.values()) {
      if (acc.accountNumber === accountNumber) return acc;
    }
    return null;
  }
  findAccountByCustomerAccountId(customerAccountId) {
    for (const acc of this.accounts.values()) {
      if (acc.customerAccountId === customerAccountId) return acc;
    }
    return null;
  }
  listAccounts(filter) {
    let result = Array.from(this.accounts.values());
    if (filter?.currency) {
      const c = filter.currency.toUpperCase();
      result = result.filter((a) => a.currency === c);
    }
    if (filter?.type) {
      result = result.filter((a) => a.type === filter.type);
    }
    if (filter?.isActive !== void 0) {
      result = result.filter((a) => a.isActive === filter.isActive);
    }
    return result;
  }
  createAccount(data) {
    if (this.findAccountByNumber(data.accountNumber)) {
      throw new Error(`Ledger account number '${data.accountNumber}' already exists.`);
    }
    const id = data.id || `la-${crypto.randomUUID()}`;
    const account = {
      id,
      accountNumber: data.accountNumber,
      name: data.name,
      type: data.type,
      currency: data.currency.toUpperCase(),
      description: data.description || null,
      isSystemAccount: data.isSystemAccount ?? false,
      parentAccountId: data.parentAccountId || null,
      customerAccountId: data.customerAccountId || null,
      isActive: true,
      createdAt: /* @__PURE__ */ new Date(),
      updatedAt: /* @__PURE__ */ new Date()
    };
    this.accounts.set(id, account);
    if (this.db.connectionState) {
      const upsertPromise = (async () => {
        let validCustomerAccountId = null;
        if (account.customerAccountId) {
          const accExists = await this.db.prisma.account.findUnique({
            where: { id: account.customerAccountId },
            select: { id: true }
          }).catch(() => null);
          if (accExists) {
            validCustomerAccountId = account.customerAccountId;
          }
        }
        return this.db.prisma.ledgerAccount.upsert({
          where: { accountNumber: account.accountNumber },
          update: {
            customerAccountId: validCustomerAccountId
          },
          create: {
            id: account.id,
            accountNumber: account.accountNumber,
            name: account.name,
            type: account.type,
            currency: account.currency,
            description: account.description,
            isSystemAccount: account.isSystemAccount,
            parentAccountId: account.parentAccountId,
            customerAccountId: validCustomerAccountId,
            isActive: account.isActive
          }
        });
      })().catch((err) => {
        console.error("[LedgerStoreService] Error upserting ledger account:", err?.message);
      }).finally(() => {
        this.pendingDbWrites.delete(account.id);
      });
      this.pendingDbWrites.set(account.id, upsertPromise);
    }
    return account;
  }
  updateAccount(id, updates) {
    const existing = this.accounts.get(id);
    if (!existing) {
      throw new Error(`Ledger account '${id}' not found.`);
    }
    const updated = {
      ...existing,
      ...updates,
      id: existing.id,
      accountNumber: existing.accountNumber,
      currency: existing.currency,
      updatedAt: /* @__PURE__ */ new Date()
    };
    this.accounts.set(id, updated);
    return updated;
  }
  // --- JOURNAL ENTRIES & LINES ---
  findJournalEntryById(id) {
    return this.journalEntries.get(id) || null;
  }
  findJournalEntryByNumber(entryNumber) {
    for (const entry of this.journalEntries.values()) {
      if (entry.entryNumber === entryNumber) return entry;
    }
    return null;
  }
  findJournalEntryByIdempotencyKey(key) {
    for (const entry of this.journalEntries.values()) {
      if (entry.idempotencyKey === key) return entry;
    }
    return null;
  }
  getLinesByJournalEntryId(journalEntryId) {
    const lines = [];
    for (const line of this.journalLines.values()) {
      if (line.journalEntryId === journalEntryId) {
        lines.push(line);
      }
    }
    return lines;
  }
  getLinesByAccountId(accountId) {
    const lines = [];
    for (const line of this.journalLines.values()) {
      if (line.ledgerAccountId === accountId) {
        lines.push(line);
      }
    }
    return lines;
  }
  listJournalEntries(filter) {
    let result = Array.from(this.journalEntries.values());
    if (filter?.status) {
      result = result.filter((e) => e.status === filter.status);
    }
    if (filter?.source) {
      result = result.filter((e) => e.source === filter.source);
    }
    if (filter?.correlationId) {
      result = result.filter((e) => e.correlationId === filter.correlationId);
    }
    result.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const total = result.length;
    const offset = filter?.offset ?? 0;
    const limit = filter?.limit ?? 50;
    const items = result.slice(offset, offset + limit);
    return { items, total };
  }
  /**
   * Atomically saves a posted journal entry with its lines.
   * Enforces idempotency key uniqueness and accounting immutability.
   */
  savePostedJournalEntry(header, lines, actorId) {
    const existing = this.findJournalEntryByIdempotencyKey(header.idempotencyKey);
    if (existing) {
      throw new DuplicateIdempotencyKeyError(header.idempotencyKey);
    }
    const entryId = `je-${crypto.randomUUID()}`;
    const now = /* @__PURE__ */ new Date();
    const journalEntry = {
      id: entryId,
      entryNumber: header.entryNumber,
      idempotencyKey: header.idempotencyKey,
      status: "POSTED",
      source: header.source,
      description: header.description,
      correlationId: header.correlationId,
      postedAt: header.postedAt instanceof Date ? header.postedAt : now,
      reversedAt: null,
      createdAt: now,
      updatedAt: now
    };
    const savedLines = [];
    for (const l of lines) {
      const lineId = `jel-${crypto.randomUUID()}`;
      const savedLine = {
        id: lineId,
        journalEntryId: entryId,
        ledgerAccountId: l.ledgerAccountId,
        direction: l.direction,
        amount: new Decimal3(l.amount).toFixed(4),
        currency: l.currency.toUpperCase(),
        description: l.description || null,
        createdAt: now
      };
      savedLines.push(savedLine);
    }
    this.journalEntries.set(entryId, journalEntry);
    for (const sl of savedLines) {
      this.journalLines.set(sl.id, sl);
    }
    this.idempotencyRecords.set(header.idempotencyKey, {
      key: header.idempotencyKey,
      scope: "ledger.journal.post",
      requestHash: crypto.createHash("sha256").update(JSON.stringify(header)).digest("hex"),
      statusCode: 201,
      responseBody: { journalEntryId: entryId, entryNumber: header.entryNumber },
      expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1e3),
      createdAt: now
    });
    this.recordAuditLog({
      actorId: actorId || null,
      targetId: entryId,
      action: "JOURNAL_ENTRY_POSTED",
      resource: "ledger_accounts",
      metadata: {
        entryNumber: header.entryNumber,
        source: header.source,
        correlationId: header.correlationId,
        lineCount: savedLines.length
      }
    });
    if (this.db.connectionState) {
      const writePromise = this.db.transaction(async (tx) => {
        await tx.journalEntry.create({
          data: {
            id: journalEntry.id,
            entryNumber: journalEntry.entryNumber,
            idempotencyKey: journalEntry.idempotencyKey,
            status: "PENDING",
            source: journalEntry.source,
            description: journalEntry.description,
            correlationId: journalEntry.correlationId
          }
        });
        for (const l of savedLines) {
          const accInDb = await tx.ledgerAccount.findUnique({
            where: { id: l.ledgerAccountId },
            select: { id: true }
          }).catch(() => null);
          if (!accInDb) {
            const memAcc = this.accounts.get(l.ledgerAccountId);
            if (memAcc) {
              let validCustId = null;
              if (memAcc.customerAccountId) {
                const custAccExists = await tx.account.findUnique({
                  where: { id: memAcc.customerAccountId },
                  select: { id: true }
                }).catch(() => null);
                if (custAccExists) validCustId = memAcc.customerAccountId;
              }
              await tx.ledgerAccount.upsert({
                where: { accountNumber: memAcc.accountNumber },
                update: { customerAccountId: validCustId },
                create: {
                  id: memAcc.id,
                  accountNumber: memAcc.accountNumber,
                  name: memAcc.name,
                  type: memAcc.type,
                  currency: memAcc.currency,
                  description: memAcc.description,
                  customerAccountId: validCustId
                }
              });
            }
          }
          await tx.journalEntryLine.create({
            data: {
              id: l.id,
              journalEntryId: l.journalEntryId,
              ledgerAccountId: l.ledgerAccountId,
              direction: l.direction,
              amount: new Decimal3(l.amount),
              currency: l.currency,
              description: l.description
            }
          });
        }
        await tx.journalEntry.update({
          where: { id: journalEntry.id },
          data: {
            status: "POSTED",
            postedAt: now
          }
        });
        await tx.idempotencyRecord.create({
          data: {
            key: header.idempotencyKey,
            scope: "ledger.journal.post",
            requestHash: crypto.createHash("sha256").update(JSON.stringify(header)).digest("hex"),
            statusCode: 201,
            responseBody: { journalEntryId: entryId, entryNumber: header.entryNumber },
            expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1e3)
          }
        });
      }).catch((err) => {
        console.error("[LedgerStoreService] Error persisting to PostgreSQL:", err?.message);
      }).finally(() => {
        this.pendingDbWrites.delete(journalEntry.id);
      });
      this.pendingDbWrites.set(journalEntry.id, writePromise);
    }
    return { journalEntry, lines: savedLines };
  }
  /**
   * Enforces immutability: Rejects update attempts on POSTED records.
   * Only allows updating status to REVERSED when accompanied by an authorized reversal counter-entry.
   */
  updateJournalEntry(id, updates) {
    const existing = this.findJournalEntryById(id);
    if (!existing) {
      throw new Error(`Journal entry '${id}' not found.`);
    }
    if (existing.status === "POSTED") {
      if (updates.status === "REVERSED") {
        const reversedAt = updates.reversedAt || /* @__PURE__ */ new Date();
        if (this.db.connectionState) {
          const updatePromise = this.db.prisma.journalEntry.update({
            where: { id },
            data: { status: "REVERSED", reversedAt }
          }).catch((err) => {
            console.error("[LedgerStoreService] Error updating journal entry to REVERSED:", err?.message);
          }).finally(() => {
            this.pendingDbWrites.delete(`update-${id}`);
          });
          this.pendingDbWrites.set(`update-${id}`, updatePromise);
        }
        existing.status = "REVERSED";
        existing.reversedAt = reversedAt;
        existing.updatedAt = /* @__PURE__ */ new Date();
        this.journalEntries.set(id, existing);
        return existing;
      }
      throw new PostedRecordImmutableError(id, existing.status);
    }
    if (existing.status === "REVERSED") {
      throw new PostedRecordImmutableError(id, "REVERSED");
    }
    Object.assign(existing, updates);
    existing.updatedAt = /* @__PURE__ */ new Date();
    this.journalEntries.set(id, existing);
    return existing;
  }
  /**
   * Synchronizes standard chart of accounts to PostgreSQL ledger_accounts table.
   */
  async syncChartOfAccountsToDatabase() {
    if (!this.db.connectionState) return;
    try {
      for (const acc of this.accounts.values()) {
        await this.db.prisma.ledgerAccount.upsert({
          where: { accountNumber: acc.accountNumber },
          update: {
            name: acc.name,
            type: acc.type,
            currency: acc.currency,
            description: acc.description,
            isSystemAccount: acc.isSystemAccount,
            isActive: acc.isActive
          },
          create: {
            id: acc.id,
            accountNumber: acc.accountNumber,
            name: acc.name,
            type: acc.type,
            currency: acc.currency,
            description: acc.description,
            isSystemAccount: acc.isSystemAccount,
            parentAccountId: acc.parentAccountId,
            customerAccountId: acc.customerAccountId,
            isActive: acc.isActive
          }
        });
      }
    } catch (err) {
      console.error("[LedgerStoreService] Error syncing chart of accounts:", err?.message);
    }
  }
  /**
   * Hydrates in-memory state from PostgreSQL tables.
   */
  async syncFromDatabase() {
    if (!this.db.connectionState) return;
    try {
      const accounts = await this.db.prisma.ledgerAccount.findMany();
      for (const a of accounts) {
        this.accounts.set(a.id, {
          id: a.id,
          accountNumber: a.accountNumber,
          name: a.name,
          type: a.type,
          currency: a.currency,
          description: a.description,
          isSystemAccount: a.isSystemAccount,
          parentAccountId: a.parentAccountId,
          customerAccountId: a.customerAccountId,
          isActive: a.isActive,
          createdAt: a.createdAt,
          updatedAt: a.updatedAt
        });
      }
      const entries = await this.db.prisma.journalEntry.findMany();
      for (const e of entries) {
        this.journalEntries.set(e.id, {
          id: e.id,
          entryNumber: e.entryNumber,
          idempotencyKey: e.idempotencyKey,
          status: e.status,
          source: e.source,
          description: e.description,
          correlationId: e.correlationId,
          postedAt: e.postedAt,
          reversedAt: e.reversedAt,
          createdAt: e.createdAt,
          updatedAt: e.updatedAt
        });
      }
      const lines = await this.db.prisma.journalEntryLine.findMany();
      for (const l of lines) {
        this.journalLines.set(l.id, {
          id: l.id,
          journalEntryId: l.journalEntryId,
          ledgerAccountId: l.ledgerAccountId,
          direction: l.direction,
          amount: new Decimal3(l.amount.toString()).toFixed(4),
          currency: l.currency,
          description: l.description,
          createdAt: l.createdAt
        });
      }
      const idemp = await this.db.prisma.idempotencyRecord.findMany();
      for (const r of idemp) {
        this.idempotencyRecords.set(r.key, {
          key: r.key,
          scope: r.scope,
          requestHash: r.requestHash,
          statusCode: r.statusCode || 200,
          responseBody: r.responseBody,
          expiresAt: r.expiresAt,
          createdAt: r.createdAt
        });
      }
    } catch (err) {
      console.error("[LedgerStoreService] Error syncing from database:", err?.message);
    }
  }
  /**
   * Enforces immutability: Rejects deletion attempts on POSTED and REVERSED records.
   */
  deleteJournalEntry(id) {
    const existing = this.findJournalEntryById(id);
    if (!existing) return;
    if (existing.status === "POSTED" || existing.status === "REVERSED") {
      throw new PostedRecordImmutableError(id, existing.status);
    }
    this.journalEntries.delete(id);
  }
  // --- IDEMPOTENCY ---
  findIdempotencyRecord(key) {
    return this.idempotencyRecords.get(key) || null;
  }
  // --- AUDIT LOGS ---
  recordAuditLog(data) {
    const log = {
      id: `aud-${crypto.randomUUID()}`,
      actorId: data.actorId,
      targetId: data.targetId,
      action: data.action,
      resource: data.resource,
      ipAddress: data.ipAddress || null,
      userAgent: data.userAgent || null,
      metadata: data.metadata || null,
      createdAt: /* @__PURE__ */ new Date()
    };
    this.auditLogs.unshift(log);
    if (this.auditLogs.length > 500) this.auditLogs.pop();
    if (this.db.connectionState) {
      const auditPromise = Promise.all([
        log.actorId ? this.db.prisma.user.findUnique({ where: { id: log.actorId } }).catch(() => null) : null,
        log.targetId ? this.db.prisma.user.findUnique({ where: { id: log.targetId } }).catch(() => null) : null
      ]).then(async ([validActor, validTarget]) => {
        if (!this.db.connectionState) return;
        return this.db.prisma.auditLog.create({
          data: {
            id: log.id,
            actorId: validActor ? log.actorId : null,
            targetId: validTarget ? log.targetId : null,
            action: log.action,
            resource: log.resource,
            ipAddress: log.ipAddress,
            userAgent: log.userAgent,
            metadata: {
              ...typeof log.metadata === "object" && log.metadata !== null ? log.metadata : {},
              rawActorId: log.actorId,
              rawTargetId: log.targetId
            }
          }
        });
      }).catch(() => {
      }).finally(() => {
        this.pendingDbWrites.delete(log.id);
      });
      this.pendingDbWrites.set(log.id, auditPromise);
    }
    return log;
  }
  getAuditLogs(filter) {
    let result = this.auditLogs;
    if (filter?.resource) {
      result = result.filter((l) => l.resource === filter.resource);
    }
    if (filter?.targetId) {
      result = result.filter((l) => l.targetId === filter.targetId);
    }
    return result.slice(0, filter?.limit ?? 50);
  }
  resetForTesting() {
    this.accounts.clear();
    this.journalEntries.clear();
    this.journalLines.clear();
    this.idempotencyRecords.clear();
    this.auditLogs = [];
    this.inFlightLocks.clear();
    this.seedDefaultChartOfAccounts();
  }
};
var ledgerStore = new LedgerStoreService();

// packages/database/src/ledger-posting.service.ts
import crypto2 from "node:crypto";
import Decimal4 from "decimal.js";
var LedgerPostingService = class _LedgerPostingService {
  constructor(store = ledgerStore) {
    this.store = store;
  }
  static {
    this.reversalLocks = /* @__PURE__ */ new Set();
  }
  /**
   * Posts a balanced, multi-currency double-entry journal entry atomically.
   */
  async postJournalEntry(input) {
    const existing = this.store.findJournalEntryByIdempotencyKey(input.idempotencyKey);
    if (existing) {
      if (existing.status === "POSTED" || existing.status === "REVERSED") {
        const lines = this.store.getLinesByJournalEntryId(existing.id);
        const validation = validateJournalEntryBalance(
          lines.map((l) => ({ ...l, description: l.description ?? void 0 }))
        );
        return {
          ...existing,
          lines,
          balancesByCurrency: validation.balancesByCurrency
        };
      }
      throw new DuplicateIdempotencyKeyError(input.idempotencyKey);
    }
    const acquired = this.store.acquirePostingLock(input.idempotencyKey);
    if (!acquired) {
      throw new Error(`Concurrent posting in progress for idempotency key '${input.idempotencyKey}'.`);
    }
    try {
      if (!input.lines || input.lines.length < 2) {
        throw new DoubleEntryBalanceError(
          "A valid double-entry journal entry must contain at least 2 lines (at least one debit and one credit).",
          {
            isValid: false,
            balancesByCurrency: {},
            errors: ["Fewer than 2 lines provided."]
          }
        );
      }
      for (let i = 0; i < input.lines.length; i++) {
        const line = input.lines[i];
        try {
          const decAmount = new Decimal4(line.amount);
          if (decAmount.isNegative() || decAmount.isZero() || decAmount.isNaN()) {
            throw new Error(`Monetary amount on line ${i + 1} must be strictly positive (got: '${line.amount}').`);
          }
        } catch (e) {
          throw new DoubleEntryBalanceError(`Invalid monetary amount on line ${i + 1}: ${e.message}`, {
            isValid: false,
            balancesByCurrency: {},
            errors: [`Invalid amount format on line ${i + 1}: ${line.amount}`]
          });
        }
        let account = this.store.findAccountById(line.ledgerAccountId);
        if (!account) {
          await this.store.syncFromDatabase();
          account = this.store.findAccountById(line.ledgerAccountId);
        }
        if (!account) {
          throw new Error(`Ledger account '${line.ledgerAccountId}' on line ${i + 1} does not exist.`);
        }
        if (!account.isActive) {
          throw new Error(`Ledger account '${account.accountNumber}' (${account.name}) is inactive/suspended.`);
        }
        const upperCurrency = line.currency.toUpperCase();
        if (!CURRENCY_REGISTRY[upperCurrency]) {
          throw new Error(`Unsupported currency '${line.currency}' on line ${i + 1}.`);
        }
        if (account.currency !== upperCurrency) {
          throw new Error(
            `Currency mismatch on line ${i + 1}: Account '${account.accountNumber}' currency is ${account.currency}, but line specifies ${line.currency}.`
          );
        }
      }
      const validationResult = validateJournalEntryBalance(input.lines);
      if (!validationResult.isValid) {
        throw new DoubleEntryBalanceError(
          `Double-entry accounting validation failed: ${validationResult.errors.join("; ")}`,
          validationResult
        );
      }
      const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10).replace(/-/g, "");
      const entryNumber = input.entryNumber || `JE-${today}-${crypto2.randomBytes(4).toString("hex").toUpperCase()}`;
      for (const line of input.lines) {
        await this.store.awaitPendingWrites(line.ledgerAccountId);
      }
      const { journalEntry, lines } = this.store.savePostedJournalEntry(
        {
          entryNumber,
          idempotencyKey: input.idempotencyKey,
          status: "POSTED",
          source: input.source,
          description: input.description,
          correlationId: input.correlationId
        },
        input.lines.map((l) => ({
          ledgerAccountId: l.ledgerAccountId,
          direction: l.direction,
          amount: l.amount,
          currency: l.currency,
          description: l.description || null
        })),
        input.actorId
      );
      await this.store.awaitPendingWrites(journalEntry.id);
      return {
        ...journalEntry,
        lines,
        balancesByCurrency: validationResult.balancesByCurrency
      };
    } finally {
      this.store.releasePostingLock(input.idempotencyKey);
    }
  }
  /**
   * Reverses a posted journal entry by generating an exact inverted counter-entry.
   */
  async reverseJournalEntry(input) {
    if (_LedgerPostingService.reversalLocks.has(input.journalEntryId)) {
      throw new Error(`Concurrent reversal in progress for journal entry '${input.journalEntryId}'.`);
    }
    _LedgerPostingService.reversalLocks.add(input.journalEntryId);
    try {
      const original = this.store.findJournalEntryById(input.journalEntryId);
      if (!original) {
        throw new Error(`Journal entry '${input.journalEntryId}' not found.`);
      }
      if (original.status !== "POSTED") {
        throw new Error(
          `Cannot reverse journal entry '${original.entryNumber}': Current status is '${original.status}'. Only 'POSTED' entries can be reversed.`
        );
      }
      const originalLines = this.store.getLinesByJournalEntryId(original.id);
      if (originalLines.length === 0) {
        throw new Error(`Corrupt journal entry '${original.id}': No lines associated with entry.`);
      }
      const reversalLines = originalLines.map((l) => ({
        ledgerAccountId: l.ledgerAccountId,
        direction: l.direction === "DEBIT" ? "CREDIT" : "DEBIT",
        amount: l.amount,
        currency: l.currency,
        description: `Reversal leg: ${l.description || original.description}`
      }));
      const reversalIdempotencyKey = input.idempotencyKey || `rev-${original.idempotencyKey}-${Date.now()}`;
      const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10).replace(/-/g, "");
      const reversalEntryNumber = `REV-${today}-${crypto2.randomBytes(4).toString("hex").toUpperCase()}`;
      const reversal = await this.postJournalEntry({
        entryNumber: reversalEntryNumber,
        idempotencyKey: reversalIdempotencyKey,
        source: "REVERSAL",
        description: `Reversal of ${original.entryNumber}: ${input.reason}`,
        correlationId: original.correlationId,
        actorId: input.actorId,
        lines: reversalLines
      });
      const updatedOriginal = this.store.updateJournalEntry(original.id, {
        status: "REVERSED",
        reversedAt: /* @__PURE__ */ new Date()
      });
      await this.store.awaitPendingWrites(`update-${original.id}`);
      this.store.recordAuditLog({
        actorId: input.actorId || null,
        targetId: original.id,
        action: "JOURNAL_ENTRY_REVERSED",
        resource: "journal_entries",
        metadata: {
          originalEntryNumber: original.entryNumber,
          reversalEntryNumber: reversal.entryNumber,
          reason: input.reason
        }
      });
      return { original: updatedOriginal, reversal };
    } finally {
      _LedgerPostingService.reversalLocks.delete(input.journalEntryId);
    }
  }
  /**
   * Posts an adjustment journal entry.
   */
  async postAdjustmentEntry(input) {
    return this.postJournalEntry({
      ...input,
      source: "ADJUSTMENT",
      description: `Adjustment: ${input.description} (Reason: ${input.reason})`
    });
  }
  /**
   * Asynchronously computes the balance directly from PostgreSQL or in-memory store.
   */
  async getAccountBalanceAsync(accountId) {
    return this.getAccountBalance(accountId);
  }
  /**
   * Computes the balance for a single ledger account based on its accounting classification.
   */
  getAccountBalance(accountId) {
    const account = this.store.findAccountById(accountId);
    if (!account) {
      throw new Error(`Ledger account '${accountId}' not found.`);
    }
    const lines = this.store.getLinesByAccountId(accountId);
    let totalDebits = new Decimal4(0);
    let totalCredits = new Decimal4(0);
    for (const line of lines) {
      const parentEntry = this.store.findJournalEntryById(line.journalEntryId);
      if (parentEntry && ["POSTED", "REVERSED"].includes(parentEntry.status)) {
        const amt = new Decimal4(line.amount);
        if (line.direction === "DEBIT") {
          totalDebits = totalDebits.plus(amt);
        } else if (line.direction === "CREDIT") {
          totalCredits = totalCredits.plus(amt);
        }
      }
    }
    let netBalance;
    switch (account.type) {
      case "ASSET":
      case "EXPENSE":
        netBalance = totalDebits.minus(totalCredits);
        break;
      case "LIABILITY":
      case "EQUITY":
      case "REVENUE":
        netBalance = totalCredits.minus(totalDebits);
        break;
      default:
        netBalance = totalDebits.minus(totalCredits);
    }
    return {
      ledgerAccountId: account.id,
      accountNumber: account.accountNumber,
      currency: account.currency,
      totalDebits: totalDebits.toFixed(4),
      totalCredits: totalCredits.toFixed(4),
      netBalance: netBalance.toFixed(4)
    };
  }
  /**
   * Generates a Trial Balance Report across accounts for a specific currency.
   */
  getTrialBalance(currency = "USD") {
    const upperCurr = currency.toUpperCase();
    const accounts = this.store.listAccounts({ currency: upperCurr });
    let grandTotalDebits = new Decimal4(0);
    let grandTotalCredits = new Decimal4(0);
    const accountItems = [];
    for (const acc of accounts) {
      const balanceSummary = this.getAccountBalance(acc.id);
      const debits = new Decimal4(balanceSummary.totalDebits);
      const credits = new Decimal4(balanceSummary.totalCredits);
      grandTotalDebits = grandTotalDebits.plus(debits);
      grandTotalCredits = grandTotalCredits.plus(credits);
      accountItems.push({
        ledgerAccountId: acc.id,
        accountNumber: acc.accountNumber,
        name: acc.name,
        type: acc.type,
        currency: acc.currency,
        totalDebits: balanceSummary.totalDebits,
        totalCredits: balanceSummary.totalCredits,
        normalBalance: balanceSummary.netBalance
      });
    }
    const netDelta = grandTotalDebits.minus(grandTotalCredits);
    const isBalanced = netDelta.isZero();
    return {
      currency: upperCurr,
      generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      accounts: accountItems,
      totalDebits: grandTotalDebits.toFixed(4),
      totalCredits: grandTotalCredits.toFixed(4),
      netDelta: netDelta.toFixed(4),
      isBalanced
    };
  }
  /**
   * Retrieves full details for a journal entry, including lines and currency balances.
   */
  getJournalEntryDetails(idOrNumber) {
    const entry = this.store.findJournalEntryById(idOrNumber) || this.store.findJournalEntryByNumber(idOrNumber);
    if (!entry) return null;
    const lines = this.store.getLinesByJournalEntryId(entry.id);
    const validation = validateJournalEntryBalance(
      lines.map((l) => ({ ...l, description: l.description ?? void 0 }))
    );
    return {
      ...entry,
      lines,
      balancesByCurrency: validation.balancesByCurrency
    };
  }
};
var ledgerPostingService = new LedgerPostingService();

// packages/database/src/repositories/prisma-customer-account.repository.ts
var PrismaCustomerAccountRepository = class {
  constructor(db = databaseService) {
    this.db = db;
  }
  isEphemeral() {
    return false;
  }
  clearForTesting() {
  }
  mapPrismaAccountToCustomerAccount(raw) {
    return {
      id: raw.id,
      accountNumber: raw.accountNumber,
      customerId: raw.userId,
      currency: raw.currency,
      accountType: raw.accountType || "WALLET",
      status: raw.status,
      market: raw.user?.market || "US",
      ledgerAccountId: raw.ledgerAccount?.id || "",
      isRestricted: raw.status === "RESTRICTED",
      restrictionReason: raw.restrictions?.[0]?.reason || null,
      restrictedAt: raw.restrictions?.[0]?.createdAt ? new Date(raw.restrictions[0].createdAt).toISOString() : null,
      suspendedReason: null,
      suspendedAt: null,
      closedReason: raw.closureRecord?.reason || null,
      closedAt: raw.closedAt ? new Date(raw.closedAt).toISOString() : null,
      activatedAt: raw.openedAt ? new Date(raw.openedAt).toISOString() : null,
      createdAt: new Date(raw.createdAt).toISOString(),
      updatedAt: new Date(raw.updatedAt).toISOString(),
      disclaimer: "Simulated internal account for testing and demonstration. Not a real bank deposit account."
    };
  }
  async save(account) {
    const created = await this.db.prisma.account.upsert({
      where: { id: account.id },
      update: {
        status: account.status,
        accountType: account.accountType,
        openedAt: account.activatedAt ? new Date(account.activatedAt) : void 0,
        closedAt: account.closedAt ? new Date(account.closedAt) : void 0
      },
      create: {
        id: account.id,
        accountNumber: account.accountNumber,
        userId: account.customerId,
        currency: account.currency,
        accountType: account.accountType,
        status: account.status,
        openedAt: account.activatedAt ? new Date(account.activatedAt) : void 0,
        closedAt: account.closedAt ? new Date(account.closedAt) : void 0
      },
      include: {
        user: true,
        ledgerAccount: true,
        restrictions: { where: { isActive: true }, take: 1 },
        closureRecord: true
      }
    });
    return this.mapPrismaAccountToCustomerAccount(created);
  }
  async findById(id) {
    const account = await this.db.prisma.account.findUnique({
      where: { id },
      include: {
        user: true,
        ledgerAccount: true,
        restrictions: { where: { isActive: true }, take: 1 },
        closureRecord: true
      }
    });
    return account ? this.mapPrismaAccountToCustomerAccount(account) : null;
  }
  async findByAccountNumber(accountNumber) {
    const account = await this.db.prisma.account.findUnique({
      where: { accountNumber },
      include: {
        user: true,
        ledgerAccount: true,
        restrictions: { where: { isActive: true }, take: 1 },
        closureRecord: true
      }
    });
    return account ? this.mapPrismaAccountToCustomerAccount(account) : null;
  }
  async findByCustomerId(customerId) {
    const accounts = await this.db.prisma.account.findMany({
      where: { userId: customerId },
      include: {
        user: true,
        ledgerAccount: true,
        restrictions: { where: { isActive: true }, take: 1 },
        closureRecord: true
      },
      orderBy: { createdAt: "desc" }
    });
    return accounts.map((a) => this.mapPrismaAccountToCustomerAccount(a));
  }
  async findByCustomerAndCurrency(customerId, currency) {
    const account = await this.db.prisma.account.findFirst({
      where: {
        userId: customerId,
        currency
      },
      include: {
        user: true,
        ledgerAccount: true,
        restrictions: { where: { isActive: true }, take: 1 },
        closureRecord: true
      }
    });
    return account ? this.mapPrismaAccountToCustomerAccount(account) : null;
  }
  async list(filter) {
    const where = {};
    if (filter?.customerId) where.userId = filter.customerId;
    if (filter?.currency) where.currency = filter.currency;
    if (filter?.status) where.status = filter.status;
    if (filter?.market) where.user = { market: filter.market };
    const accounts = await this.db.prisma.account.findMany({
      where,
      include: {
        user: true,
        ledgerAccount: true,
        restrictions: { where: { isActive: true }, take: 1 },
        closureRecord: true
      },
      orderBy: { createdAt: "desc" },
      skip: filter?.offset ?? 0,
      take: filter?.limit ?? 50
    });
    return accounts.map((a) => this.mapPrismaAccountToCustomerAccount(a));
  }
  async update(id, updates) {
    const data = {};
    if (updates.status) data.status = updates.status;
    if (updates.accountType) data.accountType = updates.accountType;
    if (updates.activatedAt) data.openedAt = new Date(updates.activatedAt);
    if (updates.closedAt) data.closedAt = new Date(updates.closedAt);
    const updated = await this.db.prisma.account.update({
      where: { id },
      data,
      include: {
        user: true,
        ledgerAccount: true,
        restrictions: { where: { isActive: true }, take: 1 },
        closureRecord: true
      }
    });
    return this.mapPrismaAccountToCustomerAccount(updated);
  }
  async recordStatusHistory(record) {
    await this.db.prisma.accountStatusHistory.create({
      data: {
        id: record.id,
        accountId: record.accountId,
        fromStatus: record.fromStatus,
        toStatus: record.toStatus,
        reason: record.reason,
        changedBy: record.changedBy,
        metadata: record.metadata ?? void 0,
        createdAt: record.changedAt ? new Date(record.changedAt) : void 0
      }
    });
  }
  async getStatusHistory(accountId) {
    const records = await this.db.prisma.accountStatusHistory.findMany({
      where: { accountId },
      orderBy: { createdAt: "asc" }
    });
    return records.map((r) => ({
      id: r.id,
      accountId: r.accountId,
      fromStatus: r.fromStatus,
      toStatus: r.toStatus,
      reason: r.reason,
      changedBy: r.changedBy,
      changedAt: new Date(r.createdAt).toISOString(),
      metadata: r.metadata || null
    }));
  }
  async recordAuditEvent(event) {
    await this.db.prisma.accountAuditEvent.create({
      data: {
        id: event.id,
        accountId: event.accountId,
        actorId: event.actorId,
        action: event.action,
        reason: event.reason ?? void 0,
        metadata: event.metadata ?? void 0,
        timestamp: event.timestamp ? new Date(event.timestamp) : void 0
      }
    });
  }
  async getAuditEvents(accountId, limit = 50) {
    const where = {};
    if (accountId) where.accountId = accountId;
    const records = await this.db.prisma.accountAuditEvent.findMany({
      where,
      orderBy: { timestamp: "desc" },
      take: limit
    });
    return records.map((r) => ({
      id: r.id,
      accountId: r.accountId,
      actorId: r.actorId,
      action: r.action,
      reason: r.reason,
      metadata: r.metadata || null,
      timestamp: new Date(r.timestamp).toISOString()
    }));
  }
};

// packages/database/src/repositories/prisma-transfer.repository.ts
import Decimal5 from "decimal.js";
var PrismaTransferRepository = class {
  constructor(db = databaseService) {
    this.db = db;
  }
  isEphemeral() {
    return false;
  }
  clearForTesting() {
  }
  mapPrismaTransferToRecord(raw) {
    const tx = raw.transaction || {};
    return {
      id: raw.id,
      reference: tx.reference || raw.reconciliationRef || raw.id,
      idempotencyKey: tx.idempotencyKey || "",
      sourceAccountId: raw.sourceAccountId,
      sourceAccountNumber: raw.sourceAccount?.accountNumber || "",
      sourceCustomerId: raw.sourceAccount?.userId || "",
      destinationAccountId: raw.destinationAccountId || "",
      destinationAccountNumber: raw.destinationAccount?.accountNumber || "",
      destinationCustomerId: raw.destinationAccount?.userId || "",
      amount: new Decimal5(raw.sourceAmount).toFixed(4),
      currency: raw.senderCurrency,
      feeAmount: tx.feeAmount ? new Decimal5(tx.feeAmount).toFixed(4) : "0.0000",
      status: raw.status,
      journalEntryId: tx.journalEntryId || null,
      description: tx.reference ? `Internal transfer [${tx.reference}]` : "Internal transfer",
      failureReason: tx.failureReason || null,
      createdAt: new Date(raw.createdAt).toISOString(),
      completedAt: raw.status === "COMPLETED" ? new Date(raw.updatedAt).toISOString() : null,
      disclaimer: "Simulated internal transfer for testing and demonstration. No real banking network or fund transfer occurred."
    };
  }
  async save(transfer) {
    const decAmount = new Decimal5(transfer.amount).toFixed(4);
    const decFee = new Decimal5(transfer.feeAmount || 0).toFixed(4);
    const result = await this.db.transaction(async (tx) => {
      const transactionRecord = await tx.transaction.upsert({
        where: { reference: transfer.reference },
        update: {
          status: transfer.status === "COMPLETED" ? "SETTLED" : transfer.status,
          journalEntryId: transfer.journalEntryId,
          failureReason: transfer.failureReason
        },
        create: {
          reference: transfer.reference,
          idempotencyKey: transfer.idempotencyKey,
          accountId: transfer.sourceAccountId,
          journalEntryId: transfer.journalEntryId,
          type: "DOMESTIC_TRANSFER",
          amount: decAmount,
          currency: transfer.currency,
          feeAmount: decFee,
          status: transfer.status === "COMPLETED" ? "SETTLED" : transfer.status,
          failureReason: transfer.failureReason
        }
      });
      const transferRecord = await tx.transfer.upsert({
        where: { id: transfer.id },
        update: {
          status: transfer.status,
          reconciliationRef: transfer.reference
        },
        create: {
          id: transfer.id,
          transactionId: transactionRecord.id,
          sourceAccountId: transfer.sourceAccountId,
          destinationAccountId: transfer.destinationAccountId || null,
          transferType: "DOMESTIC",
          senderCurrency: transfer.currency,
          receiverCurrency: transfer.currency,
          sourceAmount: decAmount,
          destAmount: decAmount,
          status: transfer.status,
          reconciliationRef: transfer.reference
        },
        include: {
          transaction: true,
          sourceAccount: true,
          destinationAccount: true
        }
      });
      return transferRecord;
    });
    return this.mapPrismaTransferToRecord(result);
  }
  async findById(id) {
    const transfer = await this.db.prisma.transfer.findUnique({
      where: { id },
      include: {
        transaction: true,
        sourceAccount: true,
        destinationAccount: true
      }
    });
    return transfer ? this.mapPrismaTransferToRecord(transfer) : null;
  }
  async findByReference(reference) {
    const tx = await this.db.prisma.transaction.findUnique({
      where: { reference },
      include: {
        transfer: {
          include: {
            transaction: true,
            sourceAccount: true,
            destinationAccount: true
          }
        }
      }
    });
    if (!tx?.transfer) return null;
    return this.mapPrismaTransferToRecord(tx.transfer);
  }
  async findByIdempotencyKey(key) {
    const tx = await this.db.prisma.transaction.findUnique({
      where: { idempotencyKey: key },
      include: {
        transfer: {
          include: {
            transaction: true,
            sourceAccount: true,
            destinationAccount: true
          }
        }
      }
    });
    if (!tx?.transfer) return null;
    return this.mapPrismaTransferToRecord(tx.transfer);
  }
  async list(filter) {
    const where = {};
    if (filter?.status) {
      where.status = filter.status;
    }
    if (filter?.currency) {
      where.senderCurrency = filter.currency;
    }
    if (filter?.accountId) {
      where.OR = [
        { sourceAccountId: filter.accountId },
        { destinationAccountId: filter.accountId }
      ];
    }
    if (filter?.customerId) {
      where.OR = [
        { sourceAccount: { userId: filter.customerId } },
        { destinationAccount: { userId: filter.customerId } }
      ];
    }
    const transfers = await this.db.prisma.transfer.findMany({
      where,
      include: {
        transaction: true,
        sourceAccount: true,
        destinationAccount: true
      },
      orderBy: { createdAt: "desc" },
      skip: filter?.offset ?? 0,
      take: filter?.limit ?? 50
    });
    return transfers.map((t) => this.mapPrismaTransferToRecord(t));
  }
  async recordStatusHistory(record) {
    await this.db.prisma.transferStatusHistory.create({
      data: {
        id: record.id,
        transferId: record.transferId,
        fromStatus: record.fromStatus,
        toStatus: record.toStatus,
        reason: record.reason,
        changedBy: record.changedBy,
        createdAt: record.changedAt ? new Date(record.changedAt) : void 0
      }
    });
  }
  async getStatusHistory(transferId) {
    const records = await this.db.prisma.transferStatusHistory.findMany({
      where: { transferId },
      orderBy: { createdAt: "asc" }
    });
    return records.map((r) => ({
      id: r.id,
      transferId: r.transferId,
      fromStatus: r.fromStatus || null,
      toStatus: r.toStatus,
      reason: r.reason || "",
      changedBy: r.changedBy || "",
      changedAt: new Date(r.createdAt).toISOString()
    }));
  }
  async recordAuditEvent(event) {
    await this.db.prisma.transferAuditEvent.create({
      data: {
        id: event.id,
        transferId: event.transferId,
        actorId: event.actorId,
        action: event.action,
        reason: event.reason,
        metadata: event.metadata ?? void 0,
        timestamp: event.timestamp ? new Date(event.timestamp) : void 0
      }
    });
  }
  async getAuditEvents(transferId, limit = 50) {
    const where = {};
    if (transferId) where.transferId = transferId;
    const records = await this.db.prisma.transferAuditEvent.findMany({
      where,
      orderBy: { timestamp: "desc" },
      take: limit
    });
    return records.map((r) => ({
      id: r.id,
      transferId: r.transferId,
      actorId: r.actorId,
      action: r.action,
      reason: r.reason || void 0,
      metadata: r.metadata || null,
      timestamp: new Date(r.timestamp).toISOString()
    }));
  }
};

// packages/database/src/repository-factory.ts
var EnvironmentConfigurationError = class extends Error {
  constructor(message) {
    super(message);
    this.code = "FAIL_CLOSED_PERSISTENCE_ERROR";
    this.name = "EnvironmentConfigurationError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
};
function verifyEnvironmentSafety(customUrl, customEnv) {
  const nodeEnv = customEnv ?? ((typeof process !== "undefined" ? process.env?.NODE_ENV : void 0) || "development");
  const appEnv = typeof process !== "undefined" ? process.env?.APP_ENV : void 0;
  const dbUrl = customUrl ?? (typeof process !== "undefined" ? process.env?.DATABASE_URL : void 0);
  const isProductionOrStaging = nodeEnv === "production" || appEnv === "staging" || nodeEnv === "staging";
  if (isProductionOrStaging) {
    if (!dbUrl || dbUrl.trim() === "") {
      throw new EnvironmentConfigurationError(
        `CRITICAL CONFIGURATION ERROR: Novara Financial cannot start in '${nodeEnv}' mode without a valid DATABASE_URL. Ephemeral in-memory fallback is strictly prohibited in production and staging environments to prevent silent financial data loss.`
      );
    }
    if (!dbUrl.startsWith("postgresql://") && !dbUrl.startsWith("postgres://")) {
      throw new EnvironmentConfigurationError(
        `CRITICAL CONFIGURATION ERROR: Invalid DATABASE_URL protocol in '${nodeEnv}' environment. Expected postgresql:// or postgres:// connection string.`
      );
    }
  }
  if (dbUrl && dbUrl.trim() !== "") {
    const lowerUrl = dbUrl.toLowerCase();
    const isProductionUrl = lowerUrl.includes("prod") || lowerUrl.includes("production") || lowerUrl.includes("rds.amazonaws.com") || lowerUrl.includes("supabase.co") || lowerUrl.includes("neon.tech") && appEnv === "production";
    if (isProductionUrl && (nodeEnv === "test" || process.env?.RUNNING_TESTS === "true" || process.env?.NODE_ENV === "test")) {
      throw new EnvironmentConfigurationError(
        `CRITICAL SAFETY VIOLATION: Refusing to execute destructive operations or tests against a production database URL.`
      );
    }
  }
  return { safe: true };
}
var RepositoryFactory = class _RepositoryFactory {
  constructor(db = databaseService) {
    this.db = db;
    this.warnedDevEphemeral = false;
    this.validateEnvironmentSafety();
  }
  static {
    this.instance = null;
  }
  static getInstance(db) {
    if (!_RepositoryFactory.instance) {
      _RepositoryFactory.instance = new _RepositoryFactory(db);
    }
    return _RepositoryFactory.instance;
  }
  static resetInstanceForTesting() {
    _RepositoryFactory.instance = null;
  }
  /**
   * Enforces fail-closed integrity rules.
   * Throws EnvironmentConfigurationError if staging or production violates persistence requirements.
   */
  validateEnvironmentSafety() {
    verifyEnvironmentSafety();
  }
  /**
   * Determines active persistence mode based on environment and connectivity.
   */
  getPersistenceMode() {
    const nodeEnv = (typeof process !== "undefined" ? process.env?.NODE_ENV : void 0) || "development";
    const appEnv = (typeof process !== "undefined" ? process.env?.APP_ENV : void 0) || "";
    const isProductionOrStaging = nodeEnv === "production" || appEnv === "staging";
    if (isProductionOrStaging) {
      return "POSTGRES_PRISMA";
    }
    if (this.db.connectionState) {
      return "POSTGRES_PRISMA";
    }
    if (!this.warnedDevEphemeral && typeof console !== "undefined") {
      this.warnedDevEphemeral = true;
      console.warn(
        "\u26A0\uFE0F [Novara Persistence Warning]: Running with ephemeral IN-MEMORY storage. All customer accounts, transfers, and transactions will be lost upon application restart. In-memory mode is strictly prohibited in staging and production."
      );
    }
    return "IN_MEMORY_EPHEMERAL";
  }
  /**
   * Creates or returns a CustomerAccountRepository based on environment safety rules.
   */
  createCustomerAccountRepository(inMemoryFallback) {
    const mode = this.getPersistenceMode();
    if (mode === "POSTGRES_PRISMA") {
      return new PrismaCustomerAccountRepository(this.db);
    }
    return inMemoryFallback;
  }
  /**
   * Creates or returns a TransferRepository based on environment safety rules.
   */
  createTransferRepository(inMemoryFallback) {
    const mode = this.getPersistenceMode();
    if (mode === "POSTGRES_PRISMA") {
      return new PrismaTransferRepository(this.db);
    }
    return inMemoryFallback;
  }
  /**
   * Performs an end-to-end health check of persistence integrity.
   */
  async getHealthStatus() {
    const mode = this.getPersistenceMode();
    const nodeEnv = (typeof process !== "undefined" ? process.env?.NODE_ENV : void 0) || "development";
    const isProductionOrStaging = nodeEnv === "production" || process.env?.APP_ENV === "staging";
    const dbHealth = await this.db.healthCheck();
    return {
      mode,
      isDurable: mode === "POSTGRES_PRISMA",
      databaseConnected: dbHealth.isConnected,
      environment: nodeEnv,
      failClosedEnforced: isProductionOrStaging,
      details: dbHealth.isConnected ? `Connected to PostgreSQL (${dbHealth.latencyMs}ms latency)` : isProductionOrStaging ? "FATAL: PostgreSQL disconnected in production/staging environment" : "Development/Test ephemeral in-memory active (no database connection)"
    };
  }
};
var repositoryFactory = RepositoryFactory.getInstance();

// apps/api/src/auth/password-hasher.ts
import crypto3 from "node:crypto";
var DEFAULT_OPTIONS = {
  cost: 16384,
  blockSize: 8,
  parallelization: 1,
  keyLength: 32
};
var PasswordHasher = class {
  /**
   * Hashes a plaintext password using a cryptographically random salt and scrypt.
   */
  static async hash(password, options = {}) {
    const opts = { ...DEFAULT_OPTIONS, ...options };
    const salt = crypto3.randomBytes(16);
    return new Promise((resolve, reject) => {
      crypto3.scrypt(
        password,
        salt,
        opts.keyLength,
        {
          cost: opts.cost,
          blockSize: opts.blockSize,
          parallelization: opts.parallelization,
          maxmem: 64 * 1024 * 1024
        },
        (err, derivedKey) => {
          if (err) return reject(err);
          const formatted = `$scrypt$N=${opts.cost},r=${opts.blockSize},p=${opts.parallelization}$${salt.toString("hex")}$${derivedKey.toString("hex")}`;
          resolve(formatted);
        }
      );
    });
  }
  /**
   * Synchronous hash helper for seeding and tests.
   */
  static hashSync(password, options = {}) {
    const opts = { ...DEFAULT_OPTIONS, ...options };
    const salt = crypto3.randomBytes(16);
    const derivedKey = crypto3.scryptSync(password, salt, opts.keyLength, {
      cost: opts.cost,
      blockSize: opts.blockSize,
      parallelization: opts.parallelization,
      maxmem: 64 * 1024 * 1024
    });
    return `$scrypt$N=${opts.cost},r=${opts.blockSize},p=${opts.parallelization}$${salt.toString("hex")}$${derivedKey.toString("hex")}`;
  }
  /**
   * Verifies a candidate password against an existing stored hash using constant-time comparison.
   */
  static async verify(candidatePassword, storedHash) {
    if (!storedHash || typeof storedHash !== "string") return false;
    if (storedHash.startsWith("$scrypt$")) {
      const parts = storedHash.split("$").filter(Boolean);
      if (parts.length < 4) return false;
      const paramsPart = parts[1];
      const saltHex = parts[2];
      const hashHex = parts[3];
      const params = Object.fromEntries(
        paramsPart.split(",").map((p) => {
          const [k, v] = p.split("=");
          return [k, parseInt(v, 10)];
        })
      );
      const salt = Buffer.from(saltHex, "hex");
      const expectedHash = Buffer.from(hashHex, "hex");
      return new Promise((resolve) => {
        crypto3.scrypt(
          candidatePassword,
          salt,
          expectedHash.length,
          {
            cost: params.N || DEFAULT_OPTIONS.cost,
            blockSize: params.r || DEFAULT_OPTIONS.blockSize,
            parallelization: params.p || DEFAULT_OPTIONS.parallelization,
            maxmem: 64 * 1024 * 1024
          },
          (err, derivedKey) => {
            if (err) return resolve(false);
            if (derivedKey.length !== expectedHash.length) return resolve(false);
            try {
              resolve(crypto3.timingSafeEqual(derivedKey, expectedHash));
            } catch {
              resolve(false);
            }
          }
        );
      });
    }
    if (storedHash.startsWith("$argon2id$")) {
      const parts = storedHash.split("$").filter(Boolean);
      if (parts.length >= 4) {
        const saltHex = parts[2];
        const hashHex = parts[3];
        const salt = Buffer.from(saltHex, "hex");
        const expectedHash = Buffer.from(hashHex, "hex");
        const derivedKey = crypto3.scryptSync(candidatePassword, salt, expectedHash.length);
        return crypto3.timingSafeEqual(derivedKey, expectedHash);
      }
    }
    return false;
  }
};

// apps/api/src/auth/auth-store.service.ts
var AuthStoreService = class _AuthStoreService {
  constructor(db = databaseService) {
    this.db = db;
    this.users = /* @__PURE__ */ new Map();
    this.sessions = /* @__PURE__ */ new Map();
    this.emailTokens = /* @__PURE__ */ new Map();
    this.passwordResetTokens = /* @__PURE__ */ new Map();
    this.userMfas = /* @__PURE__ */ new Map();
    this.mfaRecoveryCodes = /* @__PURE__ */ new Map();
    this.securityEvents = [];
    this.devOutbox = [];
    if (process.env.NODE_ENV === "test") {
      this.seedDevelopmentAccounts();
    }
  }
  /**
   * Safe test accounts seeded with hashed passwords. Strictly prohibited outside automated tests.
   */
  async seedDevelopmentAccounts() {
    if (process.env.NODE_ENV !== "test") {
      throw new Error("Security Violation: Development accounts cannot be seeded outside NODE_ENV=test.");
    }
    this.users.clear();
    this.sessions.clear();
    this.emailTokens.clear();
    this.passwordResetTokens.clear();
    this.userMfas.clear();
    this.mfaRecoveryCodes.clear();
    this.securityEvents = [];
    this.devOutbox = [];
    const defaultDevPasswordHash = PasswordHasher.hashSync("TestPassword123!");
    const devAccounts = [
      { id: "usr-ind-001", email: "individual@novara.dev", role: "INDIVIDUAL" },
      { id: "usr-ind-003", email: "sophia.recipient@novara.dev", role: "INDIVIDUAL" },
      { id: "usr-ind-004", email: "cameroon.applicant@novara.dev", role: "INDIVIDUAL" },
      { id: "usr-biz-002", email: "business@novara.dev", role: "BUSINESS" },
      { id: "usr-adm-003", email: "admin@novara.dev", role: "SUPER_ADMIN" },
      { id: "usr-cmp-004", email: "compliance@novara.dev", role: "COMPLIANCE_OFFICER" },
      { id: "usr-ops-005", email: "operator@novara.dev", role: "FINANCE_OPERATOR" },
      { id: "usr-sup-006", email: "support@novara.dev", role: "SUPPORT" },
      { id: "usr-aud-007", email: "auditor@novara.dev", role: "READ_ONLY_AUDITOR" }
    ];
    const dbPromises = [];
    for (const acc of devAccounts) {
      const devRecord = {
        id: acc.id,
        email: acc.email,
        passwordHash: defaultDevPasswordHash,
        role: acc.role,
        status: "ACTIVE",
        market: "US",
        isEmailVerified: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: null,
        createdAt: /* @__PURE__ */ new Date(),
        updatedAt: /* @__PURE__ */ new Date()
      };
      this.users.set(acc.id, devRecord);
      const isRemoteNeon = (process.env.DATABASE_URL || "").includes("neon.tech");
      const allowDbSeed = !isRemoteNeon || process.env.ALLOW_DB_TEST_SEED === "true";
      if (this.db.connectionState && allowDbSeed) {
        dbPromises.push(
          this.db.prisma.user.upsert({
            where: { id: acc.id },
            update: {
              email: acc.email,
              role: acc.role,
              status: "ACTIVE"
            },
            create: {
              id: acc.id,
              email: acc.email,
              passwordHash: defaultDevPasswordHash,
              role: acc.role,
              status: "ACTIVE",
              market: "US",
              isEmailVerified: true
            }
          }).catch(() => null)
        );
      }
    }
    if (dbPromises.length > 0) {
      await Promise.all(dbPromises);
    }
  }
  /**
   * Hydrates memory cache directly from PostgreSQL
   */
  async syncUsersFromDatabase() {
    if (!this.db.connectionState) return;
    try {
      const dbUsers = await this.db.prisma.user.findMany();
      for (const u of dbUsers) {
        this.users.set(u.id, {
          id: u.id,
          email: u.email,
          passwordHash: u.passwordHash,
          role: u.role,
          status: u.status,
          market: u.market,
          isEmailVerified: u.isEmailVerified,
          failedLoginAttempts: u.failedLoginAttempts || 0,
          lockedUntil: u.lockedUntil,
          lastLoginAt: u.lastLoginAt,
          createdAt: u.createdAt,
          updatedAt: u.updatedAt
        });
      }
    } catch {
    }
  }
  static {
    // --- Users ---
    this.DEFAULT_ADMIN_EMAILS = ["support@novarafinance.org"];
  }
  static isConfiguredAdminEmail(email) {
    const normalized = email.trim().toLowerCase();
    const envAdmins = (process.env.ADMIN_ORDER_EMAILS ?? "").split(",").map((entry) => entry.trim().toLowerCase()).filter(Boolean);
    const allowlist = /* @__PURE__ */ new Set([
      ..._AuthStoreService.DEFAULT_ADMIN_EMAILS,
      ...envAdmins
    ]);
    return allowlist.has(normalized);
  }
  ensureAdminRoleForConfiguredEmails() {
    let promoted = 0;
    for (const user of this.users.values()) {
      if (_AuthStoreService.isConfiguredAdminEmail(user.email) && user.role !== "SUPER_ADMIN") {
        this.updateUser(user.id, { role: "SUPER_ADMIN", status: "ACTIVE" });
        promoted += 1;
      }
    }
    return promoted;
  }
  findUserById(id) {
    return this.users.get(id) || null;
  }
  async getAllUsers() {
    if (this.db.connectionState) {
      await this.syncUsersFromDatabase();
    }
    return Array.from(this.users.values());
  }
  findUserByEmail(email) {
    const normalized = email.toLowerCase().trim();
    for (const user of this.users.values()) {
      if (user.email.toLowerCase() === normalized) {
        return user;
      }
    }
    return null;
  }
  async findUserByEmailAsync(email) {
    const cached = this.findUserByEmail(email);
    if (cached) return cached;
    if (!this.db.connectionState) return null;
    const normalized = email.toLowerCase().trim();
    try {
      const dbUser = await this.db.prisma.user.findFirst({
        where: {
          email: {
            equals: normalized,
            mode: "insensitive"
          }
        }
      });
      if (!dbUser) return null;
      const record = {
        id: dbUser.id,
        email: dbUser.email,
        passwordHash: dbUser.passwordHash,
        role: dbUser.role,
        status: dbUser.status,
        market: dbUser.market,
        isEmailVerified: dbUser.isEmailVerified,
        failedLoginAttempts: dbUser.failedLoginAttempts || 0,
        lockedUntil: dbUser.lockedUntil,
        lastLoginAt: dbUser.lastLoginAt,
        createdAt: dbUser.createdAt,
        updatedAt: dbUser.updatedAt
      };
      this.users.set(record.id, record);
      return record;
    } catch {
      return null;
    }
  }
  createUser(user) {
    const id = user.id || `usr-${crypto4.randomUUID()}`;
    const record = {
      ...user,
      id,
      createdAt: /* @__PURE__ */ new Date(),
      updatedAt: /* @__PURE__ */ new Date()
    };
    this.users.set(id, record);
    if (this.db.connectionState) {
      this.db.prisma.user.create({
        data: {
          id: record.id,
          email: record.email,
          passwordHash: record.passwordHash,
          role: record.role,
          status: record.status,
          market: record.market,
          isEmailVerified: record.isEmailVerified
        }
      }).catch(() => {
      });
    }
    return record;
  }
  updateUser(id, updates) {
    const existing = this.users.get(id);
    if (!existing) {
      throw new Error(`User with ID ${id} not found`);
    }
    const updated = {
      ...existing,
      ...updates,
      updatedAt: /* @__PURE__ */ new Date()
    };
    this.users.set(id, updated);
    if (this.db.connectionState) {
      this.db.prisma.user.update({
        where: { id },
        data: {
          email: updated.email,
          market: updated.market,
          passwordHash: updated.passwordHash,
          status: updated.status,
          role: updated.role,
          failedLoginAttempts: updated.failedLoginAttempts,
          lockedUntil: updated.lockedUntil,
          lastLoginAt: updated.lastLoginAt,
          isEmailVerified: updated.isEmailVerified
        }
      }).catch(() => {
      });
    }
    return updated;
  }
  async updateUserAsync(id, updates) {
    const existing = this.users.get(id);
    if (!existing) {
      throw new Error(`User with ID ${id} not found`);
    }
    const updated = {
      ...existing,
      ...updates,
      updatedAt: /* @__PURE__ */ new Date()
    };
    if (this.db.connectionState) {
      const dbUser = await this.db.prisma.user.update({
        where: { id },
        data: {
          email: updated.email,
          market: updated.market,
          passwordHash: updated.passwordHash,
          status: updated.status,
          role: updated.role,
          failedLoginAttempts: updated.failedLoginAttempts,
          lockedUntil: updated.lockedUntil,
          lastLoginAt: updated.lastLoginAt,
          isEmailVerified: updated.isEmailVerified
        }
      });
      updated.updatedAt = dbUser.updatedAt;
    }
    this.users.set(id, updated);
    return updated;
  }
  deleteUserFromCache(id) {
    this.users.delete(id);
    for (const [sid, session] of this.sessions.entries()) {
      if (session.userId === id) {
        this.sessions.delete(sid);
      }
    }
    for (const [tid, token] of this.emailTokens.entries()) {
      if (token.userId === id) {
        this.emailTokens.delete(tid);
      }
    }
    for (const [tid, token] of this.passwordResetTokens.entries()) {
      if (token.userId === id) {
        this.passwordResetTokens.delete(tid);
      }
    }
    for (const [mid, mfa] of this.userMfas.entries()) {
      if (mfa.userId === id) {
        this.userMfas.delete(mid);
        for (const [rcId, rc] of this.mfaRecoveryCodes.entries()) {
          if (rc.userMfaId === mid) {
            this.mfaRecoveryCodes.delete(rcId);
          }
        }
      }
    }
  }
  // --- Sessions & Token Lifecycle ---
  createSession(session) {
    const id = `ses-${crypto4.randomUUID()}`;
    const record = {
      ...session,
      id,
      createdAt: /* @__PURE__ */ new Date()
    };
    this.sessions.set(id, record);
    if (this.db.connectionState) {
      this.db.prisma.session.create({
        data: {
          id: record.id,
          userId: record.userId,
          refreshTokenHash: record.refreshTokenHash,
          tokenFamilyId: record.tokenFamilyId,
          ipAddress: record.ipAddress,
          userAgent: record.userAgent,
          deviceInfo: record.deviceInfo,
          isRevoked: record.isRevoked,
          revokedReason: record.revokedReason,
          expiresAt: record.expiresAt
        }
      }).catch(() => {
      });
    }
    return record;
  }
  findSessionById(id) {
    return this.sessions.get(id) || null;
  }
  findSessionByRefreshTokenHash(tokenHash) {
    for (const session of this.sessions.values()) {
      if (session.refreshTokenHash === tokenHash) {
        return session;
      }
    }
    return null;
  }
  getActiveSessionsForUser(userId) {
    const now = /* @__PURE__ */ new Date();
    return Array.from(this.sessions.values()).filter(
      (s) => s.userId === userId && !s.isRevoked && s.expiresAt > now
    );
  }
  getTotalActiveSessions() {
    const now = /* @__PURE__ */ new Date();
    return Array.from(this.sessions.values()).filter(
      (s) => !s.isRevoked && s.expiresAt > now
    ).length;
  }
  updateSession(id, updates) {
    const existing = this.sessions.get(id);
    if (!existing) {
      throw new Error(`Session with ID ${id} not found`);
    }
    const updated = { ...existing, ...updates };
    this.sessions.set(id, updated);
    if (this.db.connectionState) {
      this.db.prisma.session.update({
        where: { id },
        data: {
          isRevoked: updated.isRevoked,
          revokedReason: updated.revokedReason,
          lastActiveAt: updated.lastActiveAt
        }
      }).catch(() => {
      });
    }
    return updated;
  }
  revokeSession(id, reason = "USER_LOGOUT") {
    const session = this.sessions.get(id);
    if (session) {
      session.isRevoked = true;
      session.revokedReason = reason;
      this.sessions.set(id, session);
      if (this.db.connectionState) {
        this.db.prisma.session.update({
          where: { id },
          data: { isRevoked: true, revokedReason: reason }
        }).catch(() => {
        });
      }
    }
  }
  revokeSessionFamily(tokenFamilyId, reason = "TOKEN_REUSE_DETECTED") {
    for (const session of this.sessions.values()) {
      if (session.tokenFamilyId === tokenFamilyId) {
        session.isRevoked = true;
        session.revokedReason = reason;
      }
    }
    if (this.db.connectionState) {
      this.db.prisma.session.updateMany({
        where: { tokenFamilyId },
        data: { isRevoked: true, revokedReason: reason }
      }).catch(() => {
      });
    }
  }
  revokeAllUserSessions(userId, reason = "PASSWORD_RESET") {
    for (const session of this.sessions.values()) {
      if (session.userId === userId) {
        session.isRevoked = true;
        session.revokedReason = reason;
      }
    }
    if (this.db.connectionState) {
      this.db.prisma.session.updateMany({
        where: { userId },
        data: { isRevoked: true, revokedReason: reason }
      }).catch(() => {
      });
    }
  }
  // --- Email Verification Tokens ---
  createEmailVerificationToken(userId, tokenHash, expiresAt) {
    const id = `evt-${crypto4.randomUUID()}`;
    const record = {
      id,
      userId,
      tokenHash,
      expiresAt,
      usedAt: null,
      createdAt: /* @__PURE__ */ new Date()
    };
    this.emailTokens.set(id, record);
    if (this.db.connectionState) {
      this.db.prisma.emailVerificationToken.create({
        data: {
          id: record.id,
          userId: record.userId,
          tokenHash: record.tokenHash,
          expiresAt: record.expiresAt
        }
      }).catch(() => {
      });
    }
    return record;
  }
  findEmailVerificationTokenByHash(tokenHash) {
    for (const token of this.emailTokens.values()) {
      if (token.tokenHash === tokenHash) {
        return token;
      }
    }
    return null;
  }
  markEmailVerificationTokenUsed(id) {
    const token = this.emailTokens.get(id);
    if (token) {
      token.usedAt = /* @__PURE__ */ new Date();
      this.emailTokens.set(id, token);
      if (this.db.connectionState) {
        this.db.prisma.emailVerificationToken.update({
          where: { id },
          data: { usedAt: token.usedAt }
        }).catch(() => {
        });
      }
    }
  }
  // --- Password Reset Tokens ---
  createPasswordResetToken(userId, tokenHash, expiresAt) {
    const id = `prt-${crypto4.randomUUID()}`;
    const record = {
      id,
      userId,
      tokenHash,
      expiresAt,
      usedAt: null,
      createdAt: /* @__PURE__ */ new Date()
    };
    this.passwordResetTokens.set(id, record);
    if (this.db.connectionState) {
      this.db.prisma.passwordResetToken.create({
        data: {
          id: record.id,
          userId: record.userId,
          tokenHash: record.tokenHash,
          expiresAt: record.expiresAt
        }
      }).catch(() => {
      });
    }
    return record;
  }
  findPasswordResetTokenByHash(tokenHash) {
    for (const token of this.passwordResetTokens.values()) {
      if (token.tokenHash === tokenHash) {
        return token;
      }
    }
    return null;
  }
  markPasswordResetTokenUsed(id) {
    const token = this.passwordResetTokens.get(id);
    if (token) {
      token.usedAt = /* @__PURE__ */ new Date();
      this.passwordResetTokens.set(id, token);
      if (this.db.connectionState) {
        this.db.prisma.passwordResetToken.update({
          where: { id },
          data: { usedAt: token.usedAt }
        }).catch(() => {
        });
      }
    }
  }
  // --- MFA Records ---
  getMfaRecord(userId) {
    for (const mfa of this.userMfas.values()) {
      if (mfa.userId === userId) {
        return mfa;
      }
    }
    return null;
  }
  upsertMfaRecord(userId, secretEncrypted, secretIv, secretTag) {
    const existing = this.getMfaRecord(userId);
    if (existing) {
      existing.secretEncrypted = secretEncrypted;
      existing.secretIv = secretIv;
      existing.secretTag = secretTag;
      existing.isEnabled = false;
      existing.verifiedAt = null;
      existing.updatedAt = /* @__PURE__ */ new Date();
      this.userMfas.set(existing.id, existing);
      if (this.db.connectionState) {
        this.db.prisma.userMfa.update({
          where: { id: existing.id },
          data: {
            secretEncrypted,
            secretIv,
            secretTag,
            isEnabled: false,
            verifiedAt: null
          }
        }).catch(() => {
        });
      }
      return existing;
    }
    const id = `mfa-${crypto4.randomUUID()}`;
    const record = {
      id,
      userId,
      secretEncrypted,
      secretIv,
      secretTag,
      isEnabled: false,
      verifiedAt: null,
      createdAt: /* @__PURE__ */ new Date(),
      updatedAt: /* @__PURE__ */ new Date()
    };
    this.userMfas.set(id, record);
    if (this.db.connectionState) {
      this.db.prisma.userMfa.create({
        data: {
          id: record.id,
          userId: record.userId,
          secretEncrypted: record.secretEncrypted,
          secretIv: record.secretIv,
          secretTag: record.secretTag,
          isEnabled: false
        }
      }).catch(() => {
      });
    }
    return record;
  }
  activateMfa(userId) {
    const mfa = this.getMfaRecord(userId);
    if (mfa) {
      mfa.isEnabled = true;
      mfa.verifiedAt = /* @__PURE__ */ new Date();
      mfa.updatedAt = /* @__PURE__ */ new Date();
      this.userMfas.set(mfa.id, mfa);
      if (this.db.connectionState) {
        this.db.prisma.userMfa.update({
          where: { id: mfa.id },
          data: { isEnabled: true, verifiedAt: mfa.verifiedAt }
        }).catch(() => {
        });
      }
    }
  }
  saveRecoveryCodes(userMfaId, codeHashes) {
    for (const [id, rec] of this.mfaRecoveryCodes.entries()) {
      if (rec.userMfaId === userMfaId) {
        this.mfaRecoveryCodes.delete(id);
      }
    }
    for (const codeHash of codeHashes) {
      const id = `rc-${crypto4.randomUUID()}`;
      this.mfaRecoveryCodes.set(id, {
        id,
        userMfaId,
        codeHash,
        usedAt: null,
        createdAt: /* @__PURE__ */ new Date()
      });
    }
    if (this.db.connectionState) {
      this.db.prisma.mfaRecoveryCode.deleteMany({ where: { userMfaId } }).then(() => {
        return this.db.prisma.mfaRecoveryCode.createMany({
          data: codeHashes.map((codeHash) => ({
            id: `rc-${crypto4.randomUUID()}`,
            userMfaId,
            codeHash
          }))
        });
      }).catch(() => {
      });
    }
  }
  getUnusedRecoveryCodesCount(userMfaId) {
    return Array.from(this.mfaRecoveryCodes.values()).filter(
      (rc) => rc.userMfaId === userMfaId && !rc.usedAt
    ).length;
  }
  consumeRecoveryCode(userMfaId, candidateCodeHash) {
    for (const [id, rec] of this.mfaRecoveryCodes.entries()) {
      if (rec.userMfaId === userMfaId && rec.codeHash === candidateCodeHash && !rec.usedAt) {
        rec.usedAt = /* @__PURE__ */ new Date();
        this.mfaRecoveryCodes.set(id, rec);
        if (this.db.connectionState) {
          this.db.prisma.mfaRecoveryCode.update({
            where: { id },
            data: { usedAt: rec.usedAt }
          }).catch(() => {
          });
        }
        return true;
      }
    }
    return false;
  }
  // --- Security Events & Audit Trail ---
  recordSecurityEvent(eventType, options = {}) {
    const event = {
      id: `evt-sec-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      userId: options.userId || null,
      email: options.email || null,
      eventType,
      ipAddress: options.ipAddress || null,
      userAgent: options.userAgent || null,
      details: options.details || null,
      createdAt: /* @__PURE__ */ new Date()
    };
    this.securityEvents.unshift(event);
    if (this.securityEvents.length > 500) {
      this.securityEvents.pop();
    }
    if (this.db.connectionState) {
      this.db.prisma.loginSecurityEvent.create({
        data: {
          id: event.id,
          userId: event.userId,
          email: event.email,
          eventType: event.eventType,
          ipAddress: event.ipAddress,
          userAgent: event.userAgent,
          details: event.details
        }
      }).catch(() => {
      });
    }
    return event;
  }
  getSecurityEvents(limit = 50, userId) {
    let filtered = this.securityEvents;
    if (userId) {
      filtered = filtered.filter((e) => e.userId === userId);
    }
    return filtered.slice(0, limit);
  }
  // --- Simulated Outbox (Development Only) ---
  queueSimulatedEmail(message) {
    const msg = {
      ...message,
      id: `mail-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      sentAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.devOutbox.unshift(msg);
    if (this.devOutbox.length > 100) {
      this.devOutbox.pop();
    }
    return msg;
  }
  getDevOutbox() {
    const isDevOrTest = process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test" || process.env.APP_ENV === "local";
    if (!isDevOrTest) {
      return [];
    }
    return [...this.devOutbox];
  }
  clearDevOutbox() {
    this.devOutbox = [];
  }
};
var authStore = new AuthStoreService();

// apps/api/src/onboarding/onboarding-store.service.ts
import crypto5 from "node:crypto";
var OnboardingStoreService = class {
  constructor(db = databaseService) {
    this.db = db;
    this.applications = /* @__PURE__ */ new Map();
    this.steps = /* @__PURE__ */ new Map();
    this.statusHistories = [];
    this.requirements = /* @__PURE__ */ new Map();
    this.eligibilityAssessments = /* @__PURE__ */ new Map();
    this.simulatedDocuments = /* @__PURE__ */ new Map();
  }
  async syncApplicationsFromDatabase() {
    if (!this.db.connectionState) return;
    try {
      const dbApps = await this.db.prisma.onboardingApplication.findMany();
      for (const a of dbApps) {
        this.applications.set(a.id, {
          id: a.id,
          userId: a.userId,
          customerType: a.customerType,
          market: a.market,
          currentStep: a.currentStep,
          status: a.status,
          targetTier: a.targetTier,
          selectedServices: a.selectedServices,
          profileDraft: a.profileDraft,
          submittedAt: a.submittedAt,
          reviewedAt: a.reviewedAt,
          reviewedBy: a.reviewedBy,
          reviewNotes: a.reviewNotes,
          rejectionReason: a.rejectionReason,
          expiresAt: a.expiresAt,
          createdAt: a.createdAt,
          updatedAt: a.updatedAt
        });
        this.ensureStepsInitialized(a.id);
      }
      const dbSteps = await this.db.prisma.onboardingStep.findMany();
      for (const s of dbSteps) {
        const existing = this.findStepRecord(s.applicationId, s.stepName);
        if (existing) {
          existing.isCompleted = s.isCompleted;
          existing.completedAt = s.completedAt;
          existing.stepData = s.stepData ?? existing.stepData;
          existing.updatedAt = s.updatedAt;
          this.steps.set(existing.id, existing);
        } else {
          this.steps.set(s.id, {
            id: s.id,
            applicationId: s.applicationId,
            stepName: s.stepName,
            stepNumber: s.stepNumber,
            isCompleted: s.isCompleted,
            completedAt: s.completedAt,
            stepData: s.stepData,
            createdAt: s.createdAt,
            updatedAt: s.updatedAt
          });
        }
      }
    } catch {
    }
  }
  async getAllApplications() {
    if (this.db.connectionState) {
      await this.syncApplicationsFromDatabase();
    }
    if (this.applications.size === 0) {
      this.seedDefaultApplications();
    }
    return Array.from(this.applications.values());
  }
  async seedDefaultApplications() {
    if (this.applications.size > 0 && !this.db.connectionState) return;
    const apps = [
      {
        id: "app-onb-usr-ind-001",
        userId: "usr-ind-001",
        customerType: "INDIVIDUAL",
        market: "US",
        currentStep: "COMPLETION",
        status: "APPROVED",
        targetTier: "TIER_1_BASIC",
        selectedServices: null,
        profileDraft: null,
        reviewNotes: "Verified standard customer",
        submittedAt: /* @__PURE__ */ new Date("2026-01-01T10:00:00Z"),
        reviewedAt: /* @__PURE__ */ new Date("2026-01-01T12:00:00Z"),
        reviewedBy: "usr-cmp-004",
        rejectionReason: null,
        expiresAt: /* @__PURE__ */ new Date("2026-12-31T23:59:59Z"),
        createdAt: /* @__PURE__ */ new Date("2026-01-01T09:00:00Z"),
        updatedAt: /* @__PURE__ */ new Date("2026-01-01T12:00:00Z")
      },
      {
        id: "app-onb-usr-ind-003",
        userId: "usr-ind-003",
        customerType: "INDIVIDUAL",
        market: "US",
        currentStep: "COMPLETION",
        status: "APPROVED",
        targetTier: "TIER_3_FULL",
        selectedServices: null,
        profileDraft: null,
        reviewNotes: "Verified recipient customer",
        submittedAt: /* @__PURE__ */ new Date("2026-01-02T10:00:00Z"),
        reviewedAt: /* @__PURE__ */ new Date("2026-01-02T14:30:00Z"),
        reviewedBy: "usr-cmp-004",
        rejectionReason: null,
        expiresAt: /* @__PURE__ */ new Date("2026-12-31T23:59:59Z"),
        createdAt: /* @__PURE__ */ new Date("2026-01-02T09:30:00Z"),
        updatedAt: /* @__PURE__ */ new Date("2026-01-02T14:30:00Z")
      },
      {
        id: "app-onb-usr-biz-002",
        userId: "usr-biz-002",
        customerType: "BUSINESS",
        market: "US",
        currentStep: "REVIEW_DECISION",
        status: "SUBMITTED",
        targetTier: "TIER_2_ENHANCED",
        selectedServices: null,
        profileDraft: null,
        reviewNotes: null,
        submittedAt: /* @__PURE__ */ new Date("2026-02-15T14:00:00Z"),
        reviewedAt: null,
        reviewedBy: null,
        rejectionReason: null,
        expiresAt: /* @__PURE__ */ new Date("2026-03-17T14:00:00Z"),
        createdAt: /* @__PURE__ */ new Date("2026-02-15T11:00:00Z"),
        updatedAt: /* @__PURE__ */ new Date("2026-02-15T14:00:00Z")
      },
      {
        id: "app-onb-pending-004",
        userId: "usr-ind-004",
        customerType: "INDIVIDUAL",
        market: "CM",
        currentStep: "SIMULATED_KYC",
        status: "SUBMITTED",
        targetTier: "TIER_1_BASIC",
        selectedServices: null,
        profileDraft: null,
        reviewNotes: null,
        submittedAt: /* @__PURE__ */ new Date("2026-02-18T08:30:00Z"),
        reviewedAt: null,
        reviewedBy: null,
        rejectionReason: null,
        expiresAt: /* @__PURE__ */ new Date("2026-03-20T08:30:00Z"),
        createdAt: /* @__PURE__ */ new Date("2026-02-18T08:00:00Z"),
        updatedAt: /* @__PURE__ */ new Date("2026-02-18T08:30:00Z")
      }
    ];
    const dbPromises = [];
    for (const a of apps) {
      this.applications.set(a.id, a);
      this.ensureStepsInitialized(a.id);
      if (this.db.connectionState) {
        dbPromises.push(
          this.db.prisma.onboardingApplication.upsert({
            where: { id: a.id },
            update: {
              status: a.status,
              currentStep: a.currentStep,
              reviewedAt: a.reviewedAt,
              reviewedBy: a.reviewedBy,
              reviewNotes: a.reviewNotes
            },
            create: {
              id: a.id,
              userId: a.userId,
              customerType: a.customerType,
              market: a.market,
              currentStep: a.currentStep,
              status: a.status,
              targetTier: a.targetTier,
              reviewNotes: a.reviewNotes,
              expiresAt: a.expiresAt
            }
          }).catch(() => null)
        );
      }
    }
    if (dbPromises.length > 0) {
      await Promise.all(dbPromises);
    }
  }
  // --- Applications ---
  findApplicationById(id) {
    return this.applications.get(id) || null;
  }
  findActiveApplicationByUserId(userId) {
    for (const app of this.applications.values()) {
      if (app.userId === userId && !["APPROVED", "REJECTED", "EXPIRED"].includes(app.status)) {
        return app;
      }
    }
    let latest = null;
    for (const app of this.applications.values()) {
      if (app.userId === userId) {
        if (!latest || app.createdAt > latest.createdAt) {
          latest = app;
        }
      }
    }
    return latest;
  }
  findApplicationByUserId(userId) {
    return this.findActiveApplicationByUserId(userId);
  }
  createApplication(data) {
    const id = `app-onb-${crypto5.randomUUID()}`;
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1e3);
    const app = {
      id,
      userId: data.userId,
      customerType: data.customerType,
      market: data.market.toUpperCase(),
      currentStep: "WELCOME_COUNTRY",
      status: data.status || "DRAFT",
      targetTier: "TIER_1_BASIC",
      selectedServices: data.selectedServices ?? null,
      profileDraft: data.profileDraft ?? null,
      submittedAt: null,
      reviewedAt: null,
      reviewedBy: null,
      reviewNotes: null,
      rejectionReason: null,
      expiresAt,
      createdAt: /* @__PURE__ */ new Date(),
      updatedAt: /* @__PURE__ */ new Date()
    };
    this.applications.set(id, app);
    this.initializeSteps(id);
    this.recordStatusChange(id, "DRAFT", "DRAFT", "Application initialized", data.userId, "CUSTOMER");
    if (this.db.connectionState) {
      this.db.prisma.onboardingApplication.create({
        data: {
          id: app.id,
          userId: app.userId,
          customerType: app.customerType,
          market: app.market,
          currentStep: app.currentStep,
          status: app.status,
          targetTier: app.targetTier,
          selectedServices: app.selectedServices,
          profileDraft: app.profileDraft,
          expiresAt: app.expiresAt
        }
      }).catch(() => {
      });
    }
    return app;
  }
  updateApplication(id, updates) {
    const existing = this.applications.get(id);
    if (!existing) {
      throw new Error(`Onboarding application ${id} not found.`);
    }
    const updated = {
      ...existing,
      ...updates,
      updatedAt: /* @__PURE__ */ new Date()
    };
    this.applications.set(id, updated);
    if (this.db.connectionState) {
      this.db.prisma.onboardingApplication.upsert({
        where: { id },
        update: {
          currentStep: updated.currentStep,
          status: updated.status,
          submittedAt: updated.submittedAt,
          reviewedAt: updated.reviewedAt,
          reviewedBy: updated.reviewedBy,
          reviewNotes: updated.reviewNotes,
          rejectionReason: updated.rejectionReason,
          selectedServices: updated.selectedServices,
          profileDraft: updated.profileDraft
        },
        create: {
          id: updated.id,
          userId: updated.userId,
          customerType: updated.customerType,
          market: updated.market,
          currentStep: updated.currentStep,
          status: updated.status,
          targetTier: updated.targetTier,
          submittedAt: updated.submittedAt,
          reviewedAt: updated.reviewedAt,
          reviewedBy: updated.reviewedBy,
          reviewNotes: updated.reviewNotes,
          rejectionReason: updated.rejectionReason,
          selectedServices: updated.selectedServices,
          profileDraft: updated.profileDraft,
          expiresAt: updated.expiresAt
        }
      }).catch(() => {
      });
    }
    return updated;
  }
  // --- Steps ---
  initializeSteps(applicationId) {
    const stepNames = [
      "WELCOME_COUNTRY",
      "CUSTOMER_TYPE",
      "PROFILE_INFO",
      "CONTACT_INFO",
      "SERVICE_PREFERENCES",
      "VERIFICATION_PREP",
      "SIMULATED_KYC",
      "ELIGIBILITY_ASSESSMENT",
      "REVIEW_DECISION",
      "COMPLETION"
    ];
    stepNames.forEach((stepName, idx) => {
      const stepId = `step-${crypto5.randomUUID()}`;
      this.steps.set(stepId, {
        id: stepId,
        applicationId,
        stepName,
        stepNumber: idx + 1,
        isCompleted: false,
        completedAt: null,
        stepData: null,
        createdAt: /* @__PURE__ */ new Date(),
        updatedAt: /* @__PURE__ */ new Date()
      });
    });
  }
  findStepRecord(applicationId, stepName) {
    for (const step of this.steps.values()) {
      if (step.applicationId === applicationId && step.stepName === stepName) {
        return step;
      }
    }
    return null;
  }
  ensureStepsInitialized(applicationId) {
    const hasAny = Array.from(this.steps.values()).some((s) => s.applicationId === applicationId);
    if (!hasAny) {
      this.initializeSteps(applicationId);
    }
  }
  getStepsForApplication(applicationId) {
    if (this.applications.has(applicationId)) {
      this.ensureStepsInitialized(applicationId);
    }
    return Array.from(this.steps.values()).filter((s) => s.applicationId === applicationId).sort((a, b) => a.stepNumber - b.stepNumber);
  }
  markStepCompleted(applicationId, stepName, stepData) {
    this.ensureStepsInitialized(applicationId);
    let step = this.findStepRecord(applicationId, stepName);
    if (!step) {
      throw new Error(`Step ${stepName} not found for application ${applicationId}`);
    }
    step.isCompleted = true;
    step.completedAt = /* @__PURE__ */ new Date();
    step.stepData = stepData || step.stepData;
    step.updatedAt = /* @__PURE__ */ new Date();
    this.steps.set(step.id, step);
    if (this.db.connectionState) {
      this.db.prisma.onboardingStep.upsert({
        where: {
          applicationId_stepName: {
            applicationId,
            stepName
          }
        },
        update: {
          isCompleted: true,
          completedAt: step.completedAt,
          stepData: step.stepData
        },
        create: {
          id: step.id,
          applicationId,
          stepName,
          stepNumber: step.stepNumber,
          isCompleted: true,
          completedAt: step.completedAt,
          stepData: step.stepData
        }
      }).catch(() => {
      });
    }
    return step;
  }
  // --- Status History ---
  recordStatusChange(applicationId, fromStatus, toStatus, reason = null, actorId = null, actorRole = null) {
    const record = {
      id: `osh-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      applicationId,
      fromStatus,
      toStatus,
      reason,
      actorId,
      actorRole,
      createdAt: /* @__PURE__ */ new Date()
    };
    this.statusHistories.unshift(record);
    return record;
  }
  getHistoryForApplication(applicationId) {
    return this.statusHistories.filter((h) => h.applicationId === applicationId);
  }
  // --- Verification Requirements ---
  setRequirements(applicationId, requirementsList) {
    for (const [id, req] of this.requirements.entries()) {
      if (req.applicationId === applicationId) {
        this.requirements.delete(id);
      }
    }
    for (const item of requirementsList) {
      const id = `req-${crypto5.randomUUID()}`;
      this.requirements.set(id, {
        ...item,
        id,
        applicationId,
        createdAt: /* @__PURE__ */ new Date()
      });
    }
  }
  getRequirementsForApplication(applicationId) {
    return Array.from(this.requirements.values()).filter((r) => r.applicationId === applicationId);
  }
  updateRequirementSatisfaction(applicationId, requirementKey, isSatisfied, rejectionReason) {
    for (const req of this.requirements.values()) {
      if (req.applicationId === applicationId && req.requirementKey === requirementKey) {
        req.isSatisfied = isSatisfied;
        req.satisfiedAt = isSatisfied ? /* @__PURE__ */ new Date() : null;
        req.rejectionReason = rejectionReason || null;
        this.requirements.set(req.id, req);
      }
    }
  }
  // --- Simulated Document References ---
  createSimulatedDocument(data) {
    const id = `sdoc-${crypto5.randomUUID()}`;
    const record = {
      id,
      applicationId: data.applicationId,
      documentType: data.documentType,
      documentNumberMasked: data.documentNumberMasked,
      issuingCountry: data.issuingCountry,
      simulatedStorageRef: data.simulatedStorageRef,
      status: data.status || "PENDING",
      rejectionReason: data.rejectionReason || null,
      createdAt: /* @__PURE__ */ new Date()
    };
    this.simulatedDocuments.set(id, record);
    return record;
  }
  getSimulatedDocumentsForApplication(applicationId) {
    return Array.from(this.simulatedDocuments.values()).filter((d) => d.applicationId === applicationId);
  }
  // --- Eligibility Assessments ---
  saveEligibilityAssessment(assessment) {
    const id = `elg-${crypto5.randomUUID()}`;
    const record = {
      ...assessment,
      id,
      assessedAt: /* @__PURE__ */ new Date()
    };
    this.eligibilityAssessments.set(id, record);
    return record;
  }
  getLatestEligibilityAssessment(applicationId) {
    const all = Array.from(this.eligibilityAssessments.values()).filter((e) => e.applicationId === applicationId);
    if (all.length === 0) return null;
    return all.sort((a, b) => b.assessedAt.getTime() - a.assessedAt.getTime())[0];
  }
  deleteApplicationsForUser(userId) {
    const appIds = /* @__PURE__ */ new Set();
    for (const [id, app] of this.applications.entries()) {
      if (app.userId === userId) {
        appIds.add(id);
        this.applications.delete(id);
      }
    }
    if (appIds.size === 0) return;
    for (const [id, step] of this.steps.entries()) {
      if (appIds.has(step.applicationId)) this.steps.delete(id);
    }
    for (let i = this.statusHistories.length - 1; i >= 0; i--) {
      if (appIds.has(this.statusHistories[i].applicationId)) {
        this.statusHistories.splice(i, 1);
      }
    }
    for (const [id, req] of this.requirements.entries()) {
      if (appIds.has(req.applicationId)) this.requirements.delete(id);
    }
    for (const [id, elg] of this.eligibilityAssessments.entries()) {
      if (appIds.has(elg.applicationId)) this.eligibilityAssessments.delete(id);
    }
    for (const [id, doc] of this.simulatedDocuments.entries()) {
      if (appIds.has(doc.applicationId)) this.simulatedDocuments.delete(id);
    }
  }
  clearForTesting() {
    this.applications.clear();
    this.steps.clear();
    this.statusHistories.length = 0;
    this.requirements.clear();
    this.eligibilityAssessments.clear();
    this.simulatedDocuments.clear();
  }
};
var onboardingStore = new OnboardingStoreService();

// apps/api/src/auth/jwt.service.ts
import crypto6 from "node:crypto";
var JwtService = class {
  constructor(secret = process.env.JWT_SECRET || "novara-dev-insecure-mock-secret-for-local-testing-only-replace-in-vault") {
    this.issuer = "novara-financial-api";
    this.secret = secret;
  }
  /**
   * Helper to encode base64url without padding
   */
  base64UrlEncode(str) {
    return Buffer.from(str).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  }
  base64UrlDecode(str) {
    str = str.replace(/-/g, "+").replace(/_/g, "/");
    while (str.length % 4) {
      str += "=";
    }
    return Buffer.from(str, "base64").toString("utf8");
  }
  /**
   * Generates a signed HMAC-SHA256 JSON Web Token.
   */
  sign(payload, expiresInSeconds = 900) {
    const now = Math.floor(Date.now() / 1e3);
    const fullPayload = {
      ...payload,
      iss: this.issuer,
      iat: now,
      exp: now + expiresInSeconds
    };
    const header = { alg: "HS256", typ: "JWT" };
    const encodedHeader = this.base64UrlEncode(JSON.stringify(header));
    const encodedPayload = this.base64UrlEncode(JSON.stringify(fullPayload));
    const signature = crypto6.createHmac("sha256", this.secret).update(`${encodedHeader}.${encodedPayload}`).digest("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
    return `${encodedHeader}.${encodedPayload}.${signature}`;
  }
  /**
   * Verifies and decodes a signed JWT. Throws or returns null if expired or invalid.
   */
  verify(token) {
    if (!token || typeof token !== "string") {
      throw new Error("Malformed token provided");
    }
    const parts = token.split(".");
    if (parts.length !== 3) {
      throw new Error("Invalid JWT segment structure");
    }
    const [encodedHeader, encodedPayload, signature] = parts;
    const expectedSignature = crypto6.createHmac("sha256", this.secret).update(`${encodedHeader}.${encodedPayload}`).digest("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expectedSignature);
    if (sigBuf.length !== expBuf.length || !crypto6.timingSafeEqual(sigBuf, expBuf)) {
      throw new Error("Invalid JWT signature");
    }
    const payload = JSON.parse(this.base64UrlDecode(encodedPayload));
    const now = Math.floor(Date.now() / 1e3);
    if (payload.exp && payload.exp < now) {
      throw new Error(`Token expired at ${new Date(payload.exp * 1e3).toISOString()}`);
    }
    return payload;
  }
  /**
   * Generates a cryptographically strong 256-bit random refresh token.
   */
  generateRefreshToken() {
    return crypto6.randomBytes(32).toString("hex");
  }
  /**
   * Computes SHA-256 hash of a token for secure database persistence.
   */
  hashToken(rawToken) {
    return crypto6.createHash("sha256").update(rawToken).digest("hex");
  }
};

// apps/api/src/auth/totp.service.ts
import crypto7 from "node:crypto";
var BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = "";
  for (let i = 0; i < buffer.length; i++) {
    value = value << 8 | buffer[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[value >>> bits - 5 & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[value << 5 - bits & 31];
  }
  return output;
}
function base32Decode(input) {
  const cleanInput = input.toUpperCase().replace(/=+$/, "").replace(/\s+/g, "");
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (let i = 0; i < cleanInput.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleanInput[i]);
    if (idx === -1) continue;
    value = value << 5 | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push(value >>> bits - 8 & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}
var TotpService = class {
  constructor(key) {
    const rawKey = key || process.env.JWT_SECRET || "novara-dev-insecure-mock-secret-for-local-testing-only-replace-in-vault";
    this.encryptionKey = crypto7.createHash("sha256").update(rawKey).digest();
  }
  /**
   * Generates a new 160-bit (20-byte) cryptographically random Base32 TOTP secret.
   */
  generateSecret() {
    const buffer = crypto7.randomBytes(20);
    return base32Encode(buffer);
  }
  /**
   * Builds an RFC 6238 compliant otpauth:// URI.
   */
  getOtpAuthUrl(email, secret, issuer = "Novara Financial") {
    const encodedIssuer = encodeURIComponent(issuer);
    const encodedAccount = encodeURIComponent(email);
    return `otpauth://totp/${encodedIssuer}:${encodedAccount}?secret=${secret}&issuer=${encodedIssuer}&algorithm=SHA1&digits=6&period=30`;
  }
  /**
   * Computes a 6-digit TOTP code for a specific time step using HMAC-SHA1.
   */
  generateCode(secret, timestampMs = Date.now()) {
    const key = base32Decode(secret);
    const timeStep = Math.floor(timestampMs / 1e3 / 30);
    const buffer = Buffer.alloc(8);
    buffer.writeBigInt64BE(BigInt(timeStep));
    const hmac = crypto7.createHmac("sha1", key).update(buffer).digest();
    const offset = hmac[hmac.length - 1] & 15;
    const binary = (hmac[offset] & 127) << 24 | (hmac[offset + 1] & 255) << 16 | (hmac[offset + 2] & 255) << 8 | hmac[offset + 3] & 255;
    const otp = binary % 1e6;
    return otp.toString().padStart(6, "0");
  }
  /**
   * Verifies candidate TOTP code allowing +/- 1 window drift tolerance.
   */
  verifyCode(candidateCode, secret, windowSteps = 1) {
    if (!candidateCode || candidateCode.length !== 6) return false;
    const cleanCandidate = candidateCode.trim();
    const now = Date.now();
    const stepDurationMs = 30 * 1e3;
    for (let step = -windowSteps; step <= windowSteps; step++) {
      const calculated = this.generateCode(secret, now + step * stepDurationMs);
      const candBuf = Buffer.from(cleanCandidate);
      const calcBuf = Buffer.from(calculated);
      if (candBuf.length === calcBuf.length && crypto7.timingSafeEqual(candBuf, calcBuf)) {
        return true;
      }
    }
    return false;
  }
  /**
   * Generates a set of single-use recovery codes (e.g. 8 codes formatted as XXXX-XXXX).
   * Returns plaintext codes (for user display once) and their SHA-256 hashes (for storage).
   */
  generateRecoveryCodes(count = 8) {
    const plaintextCodes = [];
    const hashedCodes = [];
    for (let i = 0; i < count; i++) {
      const part1 = crypto7.randomBytes(2).toString("hex").toUpperCase();
      const part2 = crypto7.randomBytes(2).toString("hex").toUpperCase();
      const code = `${part1}-${part2}`;
      plaintextCodes.push(code);
      hashedCodes.push(crypto7.createHash("sha256").update(code).digest("hex"));
    }
    return { plaintextCodes, hashedCodes };
  }
  /**
   * Encrypts the raw TOTP secret using AES-256-GCM.
   */
  encryptSecret(secret) {
    const iv = crypto7.randomBytes(12);
    const cipher = crypto7.createCipheriv("aes-256-gcm", this.encryptionKey, iv);
    let encrypted = cipher.update(secret, "utf8", "hex");
    encrypted += cipher.final("hex");
    const tag = cipher.getAuthTag().toString("hex");
    return {
      encrypted,
      iv: iv.toString("hex"),
      tag
    };
  }
  /**
   * Decrypts the stored TOTP secret using AES-256-GCM.
   */
  decryptSecret(encryptedPayload) {
    const iv = Buffer.from(encryptedPayload.iv, "hex");
    const tag = Buffer.from(encryptedPayload.tag, "hex");
    const decipher = crypto7.createDecipheriv("aes-256-gcm", this.encryptionKey, iv);
    decipher.setAuthTag(tag);
    let decrypted = decipher.update(encryptedPayload.encrypted, "hex", "utf8");
    decrypted += decipher.final("utf8");
    return decrypted;
  }
};

// apps/api/src/auth/auth.service.ts
var MAX_FAILED_ATTEMPTS = 5;
var LOCKOUT_DURATION_MS = 15 * 60 * 1e3;
var ACCESS_TOKEN_EXPIRY_SECONDS = 15 * 60;
var REFRESH_TOKEN_EXPIRY_DAYS = 7;
var EMAIL_VERIFICATION_EXPIRY_MS = 24 * 60 * 60 * 1e3;
var PASSWORD_RESET_EXPIRY_MS = 60 * 60 * 1e3;
var AuthService = class {
  constructor(store = authStore) {
    // Rate limiter for MFA attempts (IP + userId key)
    this.mfaAttempts = /* @__PURE__ */ new Map();
    this.store = store;
    this.jwtService = new JwtService();
    this.totpService = new TotpService();
    this.logger = new StructuredLogger("AuthService");
  }
  resolveDefaultCurrency(market) {
    return market === "BR" ? "BRL" : market === "CM" ? "XAF" : "USD";
  }
  /**
   * Helper to format UserAuthProfile without sensitive hashes.
   */
  toUserProfile(user) {
    const mfa = this.store.getMfaRecord(user.id);
    const app = onboardingStore.findApplicationByUserId(user.id);
    const rawCurrency = app?.selectedServices?.primaryCurrency;
    const preferredCurrency = typeof rawCurrency === "string" && PLATFORM_CURRENCIES.includes(rawCurrency.toUpperCase()) ? rawCurrency.toUpperCase() : this.resolveDefaultCurrency(user.market);
    return {
      id: user.id,
      email: user.email,
      role: user.role,
      status: user.status,
      market: user.market,
      preferredCurrency,
      isEmailVerified: user.isEmailVerified,
      mfaEnabled: !!(mfa && mfa.isEnabled),
      createdAt: user.createdAt.toISOString ? user.createdAt.toISOString() : new Date(user.createdAt).toISOString()
    };
  }
  /**
   * Customer Registration
   * Never leaks whether an account already exists via generic handling, but returns appropriate client response.
   */
  async register(input, meta = {}) {
    const existing = await this.store.findUserByEmailAsync(input.email);
    if (existing) {
      this.logger.warn("Registration attempt with existing email address", { email: input.email });
      this.store.recordSecurityEvent("LOGIN_FAILED", {
        email: input.email,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        details: { reason: "EMAIL_ALREADY_REGISTERED" }
      });
      const error = new Error("An account with this email address already exists.");
      error.status = 409;
      throw error;
    }
    const isConfiguredAdmin = AuthStoreService.isConfiguredAdminEmail(input.email);
    const passwordHash = await PasswordHasher.hash(input.password);
    const user = this.store.createUser({
      email: input.email,
      passwordHash,
      role: isConfiguredAdmin ? "SUPER_ADMIN" : input.role,
      status: isConfiguredAdmin ? "ACTIVE" : "PENDING_VERIFICATION",
      market: input.market,
      isEmailVerified: isConfiguredAdmin ? true : false,
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: null
    });
    const rawPreferred = input.preferredCurrency?.toUpperCase();
    const selectedCurrency = rawPreferred && PLATFORM_CURRENCIES.includes(rawPreferred) ? rawPreferred : this.resolveDefaultCurrency(input.market);
    onboardingStore.createApplication({
      userId: user.id,
      customerType: input.role,
      market: input.market,
      selectedServices: {
        primaryCurrency: selectedCurrency,
        accountType: "WALLET",
        enableRemittances: true,
        enableVirtualCard: false,
        enableMultiCurrencyHoldings: true
      },
      profileDraft: input.phoneNumber?.trim() ? { phoneNumber: input.phoneNumber.trim() } : null
    });
    const rawVerificationToken = crypto8.randomBytes(32).toString("hex");
    const tokenHash = this.jwtService.hashToken(rawVerificationToken);
    const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_EXPIRY_MS);
    this.store.createEmailVerificationToken(user.id, tokenHash, expiresAt);
    const siteUrl = (process.env.SITE_URL ?? "https://www.novarafinance.org").trim().replace(/\/+$/, "");
    this.store.queueSimulatedEmail({
      to: user.email,
      subject: "Verify your Novara Financial account",
      type: "EMAIL_VERIFICATION",
      token: rawVerificationToken,
      verificationLink: `${siteUrl}/verify-email?token=${rawVerificationToken}`
    });
    this.store.recordSecurityEvent("EMAIL_VERIFICATION_SENT", {
      userId: user.id,
      email: user.email,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });
    this.logger.info("User successfully registered", { userId: user.id, role: user.role });
    return {
      user: this.toUserProfile(user),
      message: "Registration successful. A verification link has been sent to your email address."
    };
  }
  /**
   * Customer and Administrative Login
   * Enforces account lockout, constant-time password check, and generic error messages.
   */
  async login(input, meta = {}) {
    const genericError = new Error("Invalid credentials. Please verify your email and password.");
    genericError.status = 401;
    const user = await this.store.findUserByEmailAsync(input.email);
    if (!user) {
      this.logger.debug("Login rejected: invalid credentials");
      this.store.recordSecurityEvent("LOGIN_FAILED", {
        email: input.email,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        details: { reason: "USER_NOT_FOUND" }
      });
      throw genericError;
    }
    if (user.status === "SUSPENDED" || user.status === "DEACTIVATED") {
      this.logger.warn("Login blocked: account inactive", { userId: user.id, status: user.status });
      const inactiveError = new Error("This account has been deactivated or suspended.");
      inactiveError.status = 403;
      throw inactiveError;
    }
    if (user.lockedUntil && user.lockedUntil > /* @__PURE__ */ new Date()) {
      const remainingSeconds = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 1e3);
      this.logger.warn("Login blocked: account currently locked", { userId: user.id, remainingSeconds });
      this.store.recordSecurityEvent("ACCOUNT_LOCKED", {
        userId: user.id,
        email: user.email,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        details: { remainingSeconds }
      });
      const lockError = new Error(
        `Account temporarily locked due to multiple failed login attempts. Please retry in ${Math.ceil(remainingSeconds / 60)} minutes.`
      );
      lockError.status = 423;
      throw lockError;
    }
    const isPasswordValid = await PasswordHasher.verify(input.password, user.passwordHash);
    if (!isPasswordValid) {
      const attempts = (user.failedLoginAttempts || 0) + 1;
      let lockedUntil = null;
      if (attempts >= MAX_FAILED_ATTEMPTS) {
        lockedUntil = new Date(Date.now() + LOCKOUT_DURATION_MS);
        this.store.recordSecurityEvent("ACCOUNT_LOCKED", {
          userId: user.id,
          email: user.email,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          details: { failedAttempts: attempts, lockedUntil }
        });
        this.logger.warn("Account locked after repeated password failures", { userId: user.id, attempts });
      }
      this.store.updateUser(user.id, {
        failedLoginAttempts: attempts,
        lockedUntil
      });
      this.store.recordSecurityEvent("LOGIN_FAILED", {
        userId: user.id,
        email: user.email,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        details: { failedAttempts: attempts }
      });
      this.logger.debug("Login rejected: invalid credentials");
      throw genericError;
    }
    const shouldPromoteAdmin = AuthStoreService.isConfiguredAdminEmail(user.email) && user.role !== "SUPER_ADMIN";
    const loginUpdates = {
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: /* @__PURE__ */ new Date()
    };
    if (shouldPromoteAdmin) {
      loginUpdates.role = "SUPER_ADMIN";
      loginUpdates.status = "ACTIVE";
      user.role = "SUPER_ADMIN";
      user.status = "ACTIVE";
    }
    this.store.updateUser(user.id, loginUpdates);
    const mfaRecord = this.store.getMfaRecord(user.id);
    const hasEnrolledMfa = Boolean(mfaRecord && mfaRecord.isEnabled);
    if (hasEnrolledMfa) {
      if (!input.mfaCode) {
        const sessionToken = crypto8.randomBytes(24).toString("hex");
        return {
          user: this.toUserProfile(user),
          requiresMfa: true,
          sessionToken
        };
      }
      const verified = await this.verifyMfaInternal(user.id, input.mfaCode);
      if (!verified) {
        const mfaError = new Error("Invalid MFA verification code.");
        mfaError.status = 401;
        throw mfaError;
      }
    }
    const tokens = this.createSessionAndIssueTokens(user, meta, hasEnrolledMfa);
    this.store.recordSecurityEvent("LOGIN_SUCCESS", {
      userId: user.id,
      email: user.email,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });
    return {
      user: this.toUserProfile(user),
      tokens
    };
  }
  /**
   * Helper to create session and sign JWT tokens.
   */
  createSessionAndIssueTokens(user, meta, mfaVerified = false, existingTokenFamilyId) {
    const rawRefreshToken = this.jwtService.generateRefreshToken();
    const refreshTokenHash = this.jwtService.hashToken(rawRefreshToken);
    const tokenFamilyId = existingTokenFamilyId || `fam-${crypto8.randomUUID()}`;
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1e3);
    const session = this.store.createSession({
      userId: user.id,
      refreshTokenHash,
      tokenFamilyId,
      ipAddress: meta.ipAddress || null,
      userAgent: meta.userAgent || null,
      deviceInfo: meta.clientType || "browser",
      isRevoked: false,
      revokedReason: null,
      expiresAt,
      lastActiveAt: /* @__PURE__ */ new Date()
    });
    const accessToken = this.jwtService.sign(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
        sessionId: session.id,
        mfaVerified
      },
      ACCESS_TOKEN_EXPIRY_SECONDS
    );
    return {
      accessToken,
      refreshToken: rawRefreshToken,
      tokenType: "Bearer",
      expiresInSeconds: ACCESS_TOKEN_EXPIRY_SECONDS
    };
  }
  /**
   * Refresh-Token Rotation with Strict Reuse Detection
   */
  async refreshToken(rawRefreshToken, meta = {}) {
    const tokenHash = this.jwtService.hashToken(rawRefreshToken);
    const session = this.store.findSessionByRefreshTokenHash(tokenHash);
    if (!session) {
      this.logger.warn("Refresh attempt with unknown token", { ip: meta.ipAddress });
      const error = new Error("Invalid refresh token.");
      error.status = 401;
      throw error;
    }
    if (session.isRevoked) {
      this.logger.error("CRITICAL: Refresh token reuse detected! Invalidating session family", {
        userId: session.userId,
        tokenFamilyId: session.tokenFamilyId
      });
      this.store.revokeSessionFamily(session.tokenFamilyId, "TOKEN_REUSE_DETECTED");
      this.store.recordSecurityEvent("TOKEN_REUSE_DETECTED", {
        userId: session.userId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        details: { tokenFamilyId: session.tokenFamilyId, sessionId: session.id }
      });
      const reuseError = new Error(
        "Security violation detected: refresh token reuse. All associated sessions have been terminated."
      );
      reuseError.status = 401;
      throw reuseError;
    }
    if (session.expiresAt < /* @__PURE__ */ new Date()) {
      this.store.revokeSession(session.id, "EXPIRED");
      const expiredError = new Error("Refresh token has expired. Please log in again.");
      expiredError.status = 401;
      throw expiredError;
    }
    const user = this.store.findUserById(session.userId);
    if (!user || user.status === "SUSPENDED" || user.status === "DEACTIVATED") {
      this.store.revokeSession(session.id, "USER_SUSPENDED");
      const inactiveError = new Error("User account is not active.");
      inactiveError.status = 403;
      throw inactiveError;
    }
    this.store.revokeSession(session.id, "ROTATED");
    const newTokens = this.createSessionAndIssueTokens(user, meta, true, session.tokenFamilyId);
    this.store.recordSecurityEvent("TOKEN_REFRESHED", {
      userId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      details: { tokenFamilyId: session.tokenFamilyId }
    });
    return newTokens;
  }
  /**
   * Logout and Revocation
   */
  async logout(sessionIdOrToken, meta = {}) {
    let session = this.store.findSessionById(sessionIdOrToken);
    if (!session) {
      const tokenHash = this.jwtService.hashToken(sessionIdOrToken);
      session = this.store.findSessionByRefreshTokenHash(tokenHash);
    }
    if (session) {
      this.store.revokeSession(session.id, "USER_LOGOUT");
      this.store.recordSecurityEvent("SESSION_REVOKED", {
        userId: session.userId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        details: { sessionId: session.id, reason: "USER_LOGOUT" }
      });
    }
    return { success: true, message: "Logged out successfully." };
  }
  /**
   * Email Verification
   */
  async verifyEmail(token) {
    const tokenHash = this.jwtService.hashToken(token);
    const record = this.store.findEmailVerificationTokenByHash(tokenHash);
    if (!record || record.usedAt) {
      const error = new Error("Invalid or already used verification token.");
      error.status = 400;
      throw error;
    }
    if (record.expiresAt < /* @__PURE__ */ new Date()) {
      const error = new Error("Email verification link has expired. Please request a new one.");
      error.status = 400;
      throw error;
    }
    this.store.markEmailVerificationTokenUsed(record.id);
    const user = this.store.updateUser(record.userId, {
      isEmailVerified: true,
      status: "ACTIVE"
    });
    this.store.recordSecurityEvent("EMAIL_VERIFIED", {
      userId: user.id,
      email: user.email
    });
    return { success: true, message: "Email address verified successfully. You may now log in." };
  }
  /**
   * Password Reset Request (Single-Use Token)
   * Generic message returned unconditionally to prevent user enumeration.
   */
  async forgotPassword(email, meta = {}) {
    const genericMessage = "If an account exists with this email address, password reset instructions have been sent.";
    const user = this.store.findUserByEmail(email);
    if (!user) {
      return { success: true, message: genericMessage };
    }
    const rawResetToken = crypto8.randomBytes(32).toString("hex");
    const tokenHash = this.jwtService.hashToken(rawResetToken);
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_EXPIRY_MS);
    this.store.createPasswordResetToken(user.id, tokenHash, expiresAt);
    const siteUrl = (process.env.SITE_URL ?? "https://www.novarafinance.org").trim().replace(/\/+$/, "");
    this.store.queueSimulatedEmail({
      to: user.email,
      subject: "Reset your Novara Financial password",
      type: "PASSWORD_RESET",
      token: rawResetToken,
      resetLink: `${siteUrl}/reset-password?token=${rawResetToken}`
    });
    this.store.recordSecurityEvent("PASSWORD_RESET_REQUESTED", {
      userId: user.id,
      email: user.email,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });
    return { success: true, message: genericMessage };
  }
  /**
   * Password Reset Execution
   * Single-use, revokes all active sessions upon password reset.
   */
  async resetPassword(input, meta = {}) {
    const tokenHash = this.jwtService.hashToken(input.token);
    const record = this.store.findPasswordResetTokenByHash(tokenHash);
    if (!record || record.usedAt) {
      const error = new Error("Invalid or already used password reset token.");
      error.status = 400;
      throw error;
    }
    if (record.expiresAt < /* @__PURE__ */ new Date()) {
      const error = new Error("Password reset token has expired. Please request a new link.");
      error.status = 400;
      throw error;
    }
    this.store.markPasswordResetTokenUsed(record.id);
    const newPasswordHash = await PasswordHasher.hash(input.newPassword);
    this.store.updateUser(record.userId, {
      passwordHash: newPasswordHash,
      failedLoginAttempts: 0,
      lockedUntil: null
    });
    this.store.revokeAllUserSessions(record.userId, "PASSWORD_RESET");
    this.store.recordSecurityEvent("PASSWORD_RESET_COMPLETED", {
      userId: record.userId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });
    return { success: true, message: "Password has been reset successfully. Please log in with your new password." };
  }
  /**
   * MFA Enrollment
   * Generates Base32 TOTP secret (AES-256-GCM encrypted in DB) and 8 recovery codes.
   */
  async enrollMfa(userId) {
    const user = this.store.findUserById(userId);
    if (!user) {
      const error = new Error("User not found.");
      error.status = 404;
      throw error;
    }
    const secret = this.totpService.generateSecret();
    const encrypted = this.totpService.encryptSecret(secret);
    const mfaRecord = this.store.upsertMfaRecord(
      user.id,
      encrypted.encrypted,
      encrypted.iv,
      encrypted.tag
    );
    const { plaintextCodes, hashedCodes } = this.totpService.generateRecoveryCodes(8);
    this.store.saveRecoveryCodes(mfaRecord.id, hashedCodes);
    const otpauthUrl = this.totpService.getOtpAuthUrl(user.email, secret);
    this.store.recordSecurityEvent("MFA_ENROLLED", {
      userId: user.id,
      email: user.email
    });
    return {
      secret,
      otpauthUrl,
      recoveryCodes: plaintextCodes,
      expiresInSeconds: 600
    };
  }
  /**
   * MFA Verification (TOTP or Recovery Code)
   * Enforces rate limiting (max 5 failed attempts).
   */
  async verifyMfa(userId, code, isRecoveryCode = false, meta = {}) {
    const rateLimitKey = `${userId}:${meta.ipAddress || "unknown"}`;
    const now = Date.now();
    const attempt = this.mfaAttempts.get(rateLimitKey);
    if (attempt && attempt.count >= 5 && now - attempt.firstAttempt < 10 * 60 * 1e3) {
      const error = new Error("Too many failed MFA verification attempts. Please wait 10 minutes.");
      error.status = 429;
      throw error;
    }
    const success = await this.verifyMfaInternal(userId, code, isRecoveryCode);
    if (!success) {
      if (!attempt || now - attempt.firstAttempt >= 10 * 60 * 1e3) {
        this.mfaAttempts.set(rateLimitKey, { count: 1, firstAttempt: now });
      } else {
        attempt.count += 1;
      }
      this.store.recordSecurityEvent("MFA_FAILED", {
        userId,
        ipAddress: meta.ipAddress,
        details: { isRecoveryCode }
      });
      const error = new Error("Invalid MFA verification code.");
      error.status = 401;
      throw error;
    }
    this.mfaAttempts.delete(rateLimitKey);
    this.store.activateMfa(userId);
    const mfa = this.store.getMfaRecord(userId);
    const remainingCodes = mfa ? this.store.getUnusedRecoveryCodesCount(mfa.id) : 0;
    const user = this.store.findUserById(userId);
    let tokens;
    if (user) {
      tokens = this.createSessionAndIssueTokens(user, meta, true);
    }
    this.store.recordSecurityEvent(isRecoveryCode ? "MFA_RECOVERY_USED" : "MFA_VERIFIED", {
      userId,
      ipAddress: meta.ipAddress,
      details: { remainingCodes }
    });
    return {
      verified: true,
      recoveryCodesRemaining: remainingCodes,
      tokens
    };
  }
  async verifyMfaInternal(userId, code, isRecoveryCode = false) {
    const mfa = this.store.getMfaRecord(userId);
    if (!mfa) return false;
    if (isRecoveryCode || code.includes("-")) {
      const codeHash = crypto8.createHash("sha256").update(code.trim().toUpperCase()).digest("hex");
      return this.store.consumeRecoveryCode(mfa.id, codeHash);
    }
    const secret = this.totpService.decryptSecret({
      encrypted: mfa.secretEncrypted,
      iv: mfa.secretIv,
      tag: mfa.secretTag
    });
    return this.totpService.verifyCode(code, secret);
  }
  /**
   * Active Sessions Query
   */
  getSessions(userId, currentSessionId) {
    const sessions = this.store.getActiveSessionsForUser(userId);
    return sessions.map((s) => ({
      id: s.id,
      userId: s.userId,
      ipAddress: s.ipAddress,
      userAgent: s.userAgent,
      deviceInfo: s.deviceInfo,
      isRevoked: s.isRevoked,
      revokedReason: s.revokedReason,
      expiresAt: s.expiresAt.toISOString(),
      lastActiveAt: s.lastActiveAt.toISOString(),
      createdAt: s.createdAt.toISOString(),
      isCurrent: currentSessionId ? s.id === currentSessionId : false
    }));
  }
  /**
   * Revoke Specific Session
   */
  revokeSession(userId, sessionId) {
    const session = this.store.findSessionById(sessionId);
    if (!session || session.userId !== userId) {
      const error = new Error("Session not found or unauthorized.");
      error.status = 404;
      throw error;
    }
    this.store.revokeSession(sessionId, "USER_REVOKED");
  }
  getJwtService() {
    return this.jwtService;
  }
  getTotpService() {
    return this.totpService;
  }
  getStore() {
    return this.store;
  }
};
var authService = new AuthService();

// apps/api/src/auth/auth.controller.ts
var AuthController = class {
  constructor(service = authService) {
    this.service = service;
    this.register = async (req, res, next) => {
      try {
        const parsed = RegisterInputSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: parsed.error.issues.map((i) => i.message).join(", "),
            error: "ValidationError",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        const result = await this.service.register(parsed.data, this.getRequestMeta(req));
        const response = {
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        };
        res.status(201).json(response);
      } catch (err) {
        next(err);
      }
    };
    this.login = async (req, res, next) => {
      try {
        const parsed = LoginInputSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: parsed.error.issues.map((i) => i.message).join(", "),
            error: "ValidationError",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        const result = await this.service.login(parsed.data, this.getRequestMeta(req));
        if (result.tokens) {
          const isProd = process.env.NODE_ENV === "production";
          res.cookie("novara_refresh_token", result.tokens.refreshToken, {
            httpOnly: true,
            secure: isProd,
            sameSite: "strict",
            maxAge: 7 * 24 * 60 * 60 * 1e3
          });
        }
        const response = {
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        };
        res.status(200).json(response);
      } catch (err) {
        next(err);
      }
    };
    this.logout = async (req, res, next) => {
      try {
        const refreshToken = req.body?.refreshToken || req.cookies?.novara_refresh_token;
        const sessionId = req.user?.sessionId || (refreshToken ? void 0 : "current");
        await this.service.logout(refreshToken || sessionId || "", this.getRequestMeta(req));
        res.clearCookie("novara_refresh_token");
        res.clearCookie("novara_access_token");
        const response = {
          success: true,
          data: { message: "Successfully logged out." },
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        };
        res.status(200).json(response);
      } catch (err) {
        next(err);
      }
    };
    this.refresh = async (req, res, next) => {
      try {
        let rawToken = req.body?.refreshToken;
        if (!rawToken && req.headers.cookie) {
          const cookies = Object.fromEntries(
            req.headers.cookie.split(";").map((c) => {
              const [k, ...v] = c.trim().split("=");
              return [k, v.join("=")];
            })
          );
          rawToken = cookies.novara_refresh_token;
        }
        const parsed = RefreshTokenInputSchema.safeParse({ refreshToken: rawToken });
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Valid refresh token required.",
            error: "ValidationError",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        const tokens = await this.service.refreshToken(parsed.data.refreshToken, this.getRequestMeta(req));
        const isProd = process.env.NODE_ENV === "production";
        res.cookie("novara_refresh_token", tokens.refreshToken, {
          httpOnly: true,
          secure: isProd,
          sameSite: "strict",
          maxAge: 7 * 24 * 60 * 60 * 1e3
        });
        const response = {
          success: true,
          data: { tokens },
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        };
        res.status(200).json(response);
      } catch (err) {
        next(err);
      }
    };
    this.verifyEmail = async (req, res, next) => {
      try {
        const parsed = VerifyEmailInputSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Verification token is required.",
            error: "ValidationError",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        const result = await this.service.verifyEmail(parsed.data.token);
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.forgotPassword = async (req, res, next) => {
      try {
        const parsed = ForgotPasswordInputSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Valid email address is required.",
            error: "ValidationError",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        const result = await this.service.forgotPassword(parsed.data.email, this.getRequestMeta(req));
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.resetPassword = async (req, res, next) => {
      try {
        const parsed = ResetPasswordInputSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: parsed.error.issues.map((i) => i.message).join(", "),
            error: "ValidationError",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        const result = await this.service.resetPassword(parsed.data, this.getRequestMeta(req));
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.enrollMfa = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Unauthorized" });
          return;
        }
        const data = await this.service.enrollMfa(req.user.userId);
        res.status(200).json({
          success: true,
          data,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.verifyMfa = async (req, res, next) => {
      try {
        const userId = req.user?.userId || req.body?.userId;
        if (!userId) {
          res.status(401).json({ success: false, statusCode: 401, message: "User context required for MFA verification" });
          return;
        }
        const parsed = MfaVerifyInputSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: parsed.error.issues.map((i) => i.message).join(", "),
            error: "ValidationError",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        const result = await this.service.verifyMfa(
          userId,
          parsed.data.code,
          parsed.data.isRecoveryCode,
          this.getRequestMeta(req)
        );
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getSessions = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Unauthorized" });
          return;
        }
        const sessions = this.service.getSessions(req.user.userId, req.user.sessionId);
        res.status(200).json({
          success: true,
          data: { sessions },
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.revokeSession = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Unauthorized" });
          return;
        }
        const sessionId = req.params.id;
        this.service.revokeSession(req.user.userId, sessionId);
        res.status(200).json({
          success: true,
          data: { message: `Session ${sessionId} has been successfully revoked.` },
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getMe = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Unauthorized" });
          return;
        }
        const user = this.service.getStore().findUserById(req.user.userId);
        if (!user) {
          res.status(404).json({ success: false, statusCode: 404, message: "User record not found." });
          return;
        }
        res.status(200).json({
          success: true,
          data: { user: this.service.toUserProfile(user) },
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getDevOutbox = async (_req, res) => {
      const messages = this.service.getStore().getDevOutbox();
      res.status(200).json({
        success: true,
        data: { messages },
        meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
      });
    };
    this.getSecurityEvents = async (req, res) => {
      const limit = parseInt(req.query.limit || "50", 10);
      const userId = req.user?.role === "SUPER_ADMIN" ? req.query.userId : req.user?.userId;
      const events = this.service.getStore().getSecurityEvents(limit, userId);
      res.status(200).json({
        success: true,
        data: { events },
        meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
      });
    };
  }
  getRequestMeta(req) {
    const ipAddress = req.headers["x-forwarded-for"] || req.socket.remoteAddress || "127.0.0.1";
    const userAgent = req.headers["user-agent"] || "unknown";
    const clientType = req.headers["x-client-platform"] || "web";
    return { ipAddress, userAgent, clientType };
  }
};

// apps/api/src/accounts/accounts.service.ts
import crypto10 from "node:crypto";
import Decimal6 from "decimal.js";

// apps/api/src/accounts/customer-account.repository.ts
var InMemoryCustomerAccountRepository = class {
  constructor() {
    this.accounts = /* @__PURE__ */ new Map();
    this.statusHistory = [];
    this.auditEvents = [];
    this.logger = new StructuredLogger("CustomerAccountRepository");
    this.warnEphemeralStorage();
    this.seedDefaultAccounts();
  }
  warnEphemeralStorage() {
    const isProd = process.env.NODE_ENV === "production" && process.env.ALLOW_IN_MEMORY_REPO !== "true";
    if (isProd) {
      this.logger.error(
        "CRITICAL SECURITY WARNING: InMemoryCustomerAccountRepository instantiated in PRODUCTION environment. Financial records will not persist across restarts!",
        { nodeEnv: process.env.NODE_ENV }
      );
    } else {
      this.logger.info(
        "CustomerAccountRepository initialized in Development In-Memory mode. Note: Database remediation deferred for Prompt 06.",
        { deferredPrismaRemediation: true, storageType: "IN_MEMORY_EPHEMERAL" }
      );
    }
  }
  isEphemeral() {
    return true;
  }
  /**
   * Seed default customer account for dev persona usr-ind-001
   */
  seedDefaultAccounts() {
    if (this.accounts.size > 0) return;
    const seedAccount = {
      id: "acc-cust-ind-001-usd",
      accountNumber: "SIM-NOVARA-1010-USD-581920",
      customerId: "usr-ind-001",
      currency: "USD",
      accountType: "WALLET",
      status: "ACTIVE",
      market: "US",
      ledgerAccountId: "liability-cust-usd",
      isRestricted: false,
      restrictionReason: null,
      restrictedAt: null,
      suspendedReason: null,
      suspendedAt: null,
      closedReason: null,
      closedAt: null,
      activatedAt: "2026-01-01T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      disclaimer: "Simulated internal digital account for development and demonstration purposes only. Not a live bank deposit account."
    };
    this.accounts.set(seedAccount.id, seedAccount);
    const seedRecipient = {
      id: "acc-cust-ind-003-usd",
      accountNumber: "SIM-NOVARA-US-USD-847291",
      customerId: "usr-ind-003",
      currency: "USD",
      accountType: "WALLET",
      status: "ACTIVE",
      market: "US",
      ledgerAccountId: "liability-cust-usd-003",
      isRestricted: false,
      restrictionReason: null,
      restrictedAt: null,
      suspendedReason: null,
      suspendedAt: null,
      closedReason: null,
      closedAt: null,
      activatedAt: "2026-01-01T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      disclaimer: "Simulated internal digital account for development and demonstration purposes only. Not a live bank deposit account."
    };
    this.accounts.set(seedRecipient.id, seedRecipient);
    this.statusHistory.push({
      id: "sh-init-seed-01",
      accountId: seedAccount.id,
      fromStatus: "PENDING_ACTIVATION",
      toStatus: "ACTIVE",
      reason: "Initial simulated wallet provisioning for approved customer",
      changedBy: "SYSTEM_BOOTSTRAP",
      changedAt: "2026-01-01T00:00:00.000Z"
    });
    this.auditEvents.push({
      id: "aud-seed-01",
      accountId: seedAccount.id,
      actorId: "SYSTEM",
      action: "ACCOUNT_PROVISIONED",
      reason: "Seeded development individual wallet",
      timestamp: "2026-01-01T00:00:00.000Z"
    });
  }
  async save(account) {
    this.accounts.set(account.id, { ...account });
    return { ...account };
  }
  async findById(id) {
    const acc = this.accounts.get(id);
    return acc ? { ...acc } : null;
  }
  async findByAccountNumber(accountNumber) {
    for (const acc of this.accounts.values()) {
      if (acc.accountNumber === accountNumber) {
        return { ...acc };
      }
    }
    return null;
  }
  async findByCustomerId(customerId) {
    const list = [];
    for (const acc of this.accounts.values()) {
      if (acc.customerId === customerId) {
        list.push({ ...acc });
      }
    }
    return list;
  }
  async findByCustomerAndCurrency(customerId, currency) {
    const norm = currency.toUpperCase();
    for (const acc of this.accounts.values()) {
      if (acc.customerId === customerId && acc.currency === norm) {
        return { ...acc };
      }
    }
    return null;
  }
  async list(filter) {
    let result = Array.from(this.accounts.values());
    if (filter?.customerId) {
      result = result.filter((a) => a.customerId === filter.customerId);
    }
    if (filter?.currency) {
      const c = filter.currency.toUpperCase();
      result = result.filter((a) => a.currency === c);
    }
    if (filter?.status) {
      result = result.filter((a) => a.status === filter.status);
    }
    if (filter?.market) {
      const m = filter.market.toUpperCase();
      result = result.filter((a) => a.market === m);
    }
    result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    if (filter?.offset) {
      result = result.slice(filter.offset);
    }
    if (filter?.limit) {
      result = result.slice(0, filter.limit);
    }
    return result.map((a) => ({ ...a }));
  }
  async update(id, updates) {
    const existing = this.accounts.get(id);
    if (!existing) {
      throw new Error(`Customer account '${id}' not found in repository.`);
    }
    const updated = {
      ...existing,
      ...updates,
      id: existing.id,
      // Preserve immutable ID
      customerId: existing.customerId,
      // Preserve immutable customerId
      currency: existing.currency,
      // Preserve immutable currency
      ledgerAccountId: existing.ledgerAccountId,
      // Preserve immutable ledger linkage
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.accounts.set(id, updated);
    return { ...updated };
  }
  async recordStatusHistory(record) {
    this.statusHistory.push({ ...record });
  }
  async getStatusHistory(accountId) {
    return this.statusHistory.filter((h) => h.accountId === accountId).sort((a, b) => new Date(b.changedAt).getTime() - new Date(a.changedAt).getTime());
  }
  async recordAuditEvent(event) {
    this.auditEvents.push({ ...event });
  }
  async getAuditEvents(accountId, limit = 50) {
    let events = this.auditEvents;
    if (accountId) {
      events = events.filter((e) => e.accountId === accountId);
    }
    return events.slice(-limit).reverse().map((e) => ({ ...e }));
  }
  deleteByCustomerId(customerId) {
    const accountIds = /* @__PURE__ */ new Set();
    for (const [id, acc] of this.accounts.entries()) {
      if (acc.customerId === customerId) {
        accountIds.add(id);
        this.accounts.delete(id);
      }
    }
    if (accountIds.size === 0) return 0;
    for (let i = this.statusHistory.length - 1; i >= 0; i--) {
      if (accountIds.has(this.statusHistory[i].accountId)) {
        this.statusHistory.splice(i, 1);
      }
    }
    for (let i = this.auditEvents.length - 1; i >= 0; i--) {
      if (accountIds.has(this.auditEvents[i].accountId)) {
        this.auditEvents.splice(i, 1);
      }
    }
    return accountIds.size;
  }
  clearForTesting() {
    this.accounts.clear();
    this.statusHistory.length = 0;
    this.auditEvents.length = 0;
    this.seedDefaultAccounts();
  }
};
var DynamicCustomerAccountRepository = class {
  get repo() {
    return repositoryFactory.createCustomerAccountRepository(inMemoryCustomerAccountRepository);
  }
  save(account) {
    return this.repo.save(account);
  }
  findById(id) {
    return this.repo.findById(id);
  }
  findByAccountNumber(accountNumber) {
    return this.repo.findByAccountNumber(accountNumber);
  }
  findByCustomerId(customerId) {
    return this.repo.findByCustomerId(customerId);
  }
  findByCustomerAndCurrency(customerId, currency) {
    return this.repo.findByCustomerAndCurrency(customerId, currency);
  }
  list(filter) {
    return this.repo.list(filter);
  }
  update(id, updates) {
    return this.repo.update(id, updates);
  }
  recordStatusHistory(record) {
    return this.repo.recordStatusHistory(record);
  }
  getStatusHistory(accountId) {
    return this.repo.getStatusHistory(accountId);
  }
  recordAuditEvent(event) {
    return this.repo.recordAuditEvent(event);
  }
  getAuditEvents(accountId, limit) {
    return this.repo.getAuditEvents(accountId, limit);
  }
  clearForTesting() {
    this.repo.clearForTesting();
  }
  isEphemeral() {
    return this.repo.isEphemeral();
  }
};
var inMemoryCustomerAccountRepository = new InMemoryCustomerAccountRepository();
var customerAccountRepository = new DynamicCustomerAccountRepository();

// apps/api/src/accounts/ledger-provisioning.service.ts
var DefaultLedgerProvisioningService = class {
  constructor(store = ledgerStore, posting = ledgerPostingService) {
    this.store = store;
    this.posting = posting;
    this.logger = new StructuredLogger("LedgerProvisioningService");
  }
  /**
   * Idempotently provisions or locates a customer liability ledger account in the General Ledger.
   * In double-entry banking accounting, customer deposits and wallet balances are classified
   * as LIABILITIES (funds owed to customers by the institution).
   */
  async provisionCustomerLedgerAccount(params) {
    const { customerAccountId, customerId, currency, accountType, simulatedAccountNumber } = params;
    const existing = this.store.findAccountByCustomerAccountId(customerAccountId);
    if (existing) {
      this.logger.info("Customer ledger account already provisioned. Reusing existing link.", {
        customerAccountId,
        ledgerAccountId: existing.id,
        ledgerAccountNumber: existing.accountNumber
      });
      return {
        ledgerAccountId: existing.id,
        ledgerAccountNumber: existing.accountNumber,
        isExisting: true
      };
    }
    const randomSuffix = Math.floor(1e5 + Math.random() * 9e5);
    const ledgerAccountNumber = `2010-${currency}-${randomSuffix}`;
    try {
      const created = this.store.createAccount({
        accountNumber: ledgerAccountNumber,
        name: `Customer ${accountType} (${customerId.slice(-6)} - ${currency})`,
        type: "LIABILITY",
        currency,
        description: `Simulated customer ${accountType.toLowerCase()} liability account for user ${customerId} [${simulatedAccountNumber}]`,
        customerAccountId,
        isSystemAccount: false
      });
      this.logger.info("Created customer liability ledger account", {
        customerAccountId,
        customerId,
        currency,
        ledgerAccountId: created.id,
        ledgerAccountNumber: created.accountNumber
      });
      this.store.recordAuditLog({
        actorId: "SYSTEM_ACCOUNT_PROVISIONER",
        targetId: created.id,
        action: "CUSTOMER_LEDGER_ACCOUNT_PROVISIONED",
        resource: "ledger_accounts",
        metadata: {
          customerAccountId,
          customerId,
          currency,
          ledgerAccountNumber: created.accountNumber,
          accountType,
          simulatedAccountNumber
        }
      });
      return {
        ledgerAccountId: created.id,
        ledgerAccountNumber: created.accountNumber,
        isExisting: false
      };
    } catch (err) {
      this.logger.error("Failed to provision ledger liability account", {
        customerAccountId,
        customerId,
        currency,
        error: err.message
      });
      throw new Error(`Failed to create ledger liability account: ${err.message}`);
    }
  }
  /**
   * Resolves the linked ledger account for a given customer account ID.
   */
  getLinkedLedgerAccount(customerAccountId) {
    const acc = this.store.findAccountByCustomerAccountId(customerAccountId);
    if (!acc) return null;
    return {
      ledgerAccountId: acc.id,
      ledgerAccountNumber: acc.accountNumber
    };
  }
  /**
   * Derives real-time balance directly from the double-entry general ledger.
   * There are NO mutable balance fields on customer accounts!
   */
  async getDerivedBalance(ledgerAccountId) {
    const acc = this.store.findAccountById(ledgerAccountId);
    if (!acc) {
      return {
        totalDebits: "0.0000",
        totalCredits: "0.0000",
        netBalance: "0.0000",
        currency: "USD"
      };
    }
    const summary = this.posting.getAccountBalance(ledgerAccountId);
    return {
      totalDebits: summary.totalDebits,
      totalCredits: summary.totalCredits,
      netBalance: summary.netBalance,
      currency: summary.currency
    };
  }
};
var ledgerProvisioningService = new DefaultLedgerProvisioningService();

// apps/api/src/accounts/accounts.types.ts
var AccountDomainError = class extends Error {
  constructor(message, status = 400, error = "AccountDomainError") {
    super(message);
    this.name = error;
    this.status = status;
    this.error = error;
    Object.setPrototypeOf(this, new.target.prototype);
  }
};
var AccountNotFoundError = class extends AccountDomainError {
  constructor(accountId) {
    super(`Customer account '${accountId}' was not found.`, 404, "AccountNotFoundError");
  }
};
var DuplicateAccountError = class extends AccountDomainError {
  constructor(customerId, currency) {
    super(
      `An account in currency '${currency}' already exists for customer '${customerId}'. Duplicate account provisioning is strictly prohibited.`,
      409,
      "DuplicateAccountError"
    );
  }
};
var UnsupportedAccountCurrencyError = class extends AccountDomainError {
  constructor(currency, market) {
    super(
      `Currency '${currency}' is not a supported ISO-4217 currency code${market ? ` in market '${market}'` : ""}.`,
      400,
      "UnsupportedAccountCurrencyError"
    );
  }
};
var UnapprovedCustomerError = class extends AccountDomainError {
  constructor(customerId, currentStatus) {
    super(
      `Customer '${customerId}' does not have an APPROVED onboarding application (current status: ${currentStatus || "NOT_STARTED"}). Customer accounts can only be provisioned after verified onboarding approval.`,
      403,
      "UnapprovedCustomerError"
    );
  }
};
var BusinessAccountProhibitedError = class extends AccountDomainError {
  constructor(customerId) {
    super(
      `Customer '${customerId}' is registered as a BUSINESS account. Business account provisioning is deferred and prohibited in this development milestone.`,
      403,
      "BusinessAccountProhibitedError"
    );
  }
};
var InvalidStateTransitionError = class extends AccountDomainError {
  constructor(fromStatus, toStatus, reason) {
    super(
      `Illegal account lifecycle transition from '${fromStatus}' to '${toStatus}'. ${reason || "This state transition is strictly disallowed by banking accounting controls."}`,
      400,
      "InvalidStateTransitionError"
    );
  }
};
var TerminalAccountStateError = class extends AccountDomainError {
  constructor(accountId, operation) {
    super(
      `Cannot execute operation '${operation}' on account '${accountId}' because it is in terminal state 'CLOSED'. Closed accounts cannot be modified or reactivated.`,
      400,
      "TerminalAccountStateError"
    );
  }
};
var AccountOwnershipError = class extends AccountDomainError {
  constructor(message = "Access denied: You may only view or manage your own accounts.") {
    super(message, 403, "AccountOwnershipError");
  }
};
var PERMITTED_STATE_TRANSITIONS = {
  PENDING_ACTIVATION: ["ACTIVE", "CLOSED"],
  ACTIVE: ["RESTRICTED", "SUSPENDED", "CLOSED"],
  RESTRICTED: ["ACTIVE", "SUSPENDED", "CLOSED"],
  SUSPENDED: ["ACTIVE", "CLOSED"],
  CLOSED: []
  // Terminal state: zero transitions permitted
};

// apps/api/src/accounts/accounts-lifecycle.ts
var AccountLifecycleManager = class {
  /**
   * Validates whether a state transition from `fromStatus` to `toStatus` is permitted.
   * Throws `InvalidStateTransitionError` or `TerminalAccountStateError` if illegal.
   */
  static validateTransition(accountId, fromStatus, toStatus) {
    if (fromStatus === "CLOSED") {
      throw new TerminalAccountStateError(accountId, `Transition to ${toStatus}`);
    }
    if (fromStatus === toStatus) {
      throw new InvalidStateTransitionError(
        fromStatus,
        toStatus,
        `Account is already in status '${toStatus}'.`
      );
    }
    const permitted = PERMITTED_STATE_TRANSITIONS[fromStatus] || [];
    if (!permitted.includes(toStatus)) {
      throw new InvalidStateTransitionError(
        fromStatus,
        toStatus,
        `Allowed transitions from '${fromStatus}' are: [${permitted.join(", ") || "None"}].`
      );
    }
  }
  /**
   * Checks if an account status permits normal transactions.
   */
  static isOperational(status) {
    return status === "ACTIVE";
  }
  /**
   * Checks if an account can receive inbound funds.
   */
  static canReceiveInbound(status) {
    return status === "ACTIVE" || status === "RESTRICTED";
  }
};

// apps/api/src/onboarding/market-registry.ts
var MARKET_VERIFICATION_RULES = {
  US: {
    marketCode: "US",
    marketName: "United States",
    isLaunchMarket: true,
    status: "ACTIVE",
    supportedCurrencies: [...PLATFORM_CURRENCIES],
    legalMinimumAge: 18,
    acceptableIdDocuments: [
      {
        type: "PASSPORT",
        label: "U.S. Passport or Foreign Passport with U.S. Visa",
        simulatedFormat: "9 alphanumeric characters (e.g., A12345678)"
      },
      {
        type: "DRIVERS_LICENSE",
        label: "State Driver\u2019s License or State ID",
        simulatedFormat: "State-issued alphanumeric identifier"
      },
      {
        type: "PROOF_OF_ADDRESS",
        label: "Utility Bill or Bank Statement (< 90 days)",
        simulatedFormat: "Address match verification document"
      }
    ],
    requiresProofOfAddress: true,
    requiresTaxId: true,
    taxIdLabel: "Social Security Number (SSN - Last 4 simulated)",
    availableServices: [
      "PERSONAL_WALLET_USD",
      "DOMESTIC_ACH_TRANSFER",
      "CROSS_BORDER_REMITTANCE",
      "VIRTUAL_DEBIT_CARD",
      "MULTI_CURRENCY_HOLDING"
    ],
    regulatoryNotice: "USA PATRIOT Act and FinCEN Customer Due Diligence rule compliance (simulated demonstration environment)."
  },
  BR: {
    marketCode: "BR",
    marketName: "Brazil",
    isLaunchMarket: false,
    status: "PREVIEW_WAITLIST",
    supportedCurrencies: [...PLATFORM_CURRENCIES],
    legalMinimumAge: 18,
    acceptableIdDocuments: [
      {
        type: "NATIONAL_ID",
        label: "Registro Geral (RG) or CNH (Carteira Nacional de Habilita\xE7\xE3o)",
        simulatedFormat: "Brazilian Identity Document format"
      },
      {
        type: "PASSPORT",
        label: "Passaporte Brasileiro",
        simulatedFormat: "2 letters followed by 6 digits"
      },
      {
        type: "PROOF_OF_ADDRESS",
        label: "Comprovante de Resid\xEAncia (Conta de consumo)",
        simulatedFormat: "Address match utility document"
      }
    ],
    requiresProofOfAddress: true,
    requiresTaxId: true,
    taxIdLabel: "Cadastro de Pessoas F\xEDsicas (CPF - 11 digits simulated)",
    availableServices: [
      "PERSONAL_WALLET_BRL",
      "PIX_INSTANT_SETTLEMENT",
      "CROSS_BORDER_REMITTANCE_US_BR",
      "MULTI_CURRENCY_HOLDING"
    ],
    regulatoryNotice: "Banco Central do Brasil (BACEN) Resolution 4,753/2019 framework (planned expansion)."
  },
  CM: {
    marketCode: "CM",
    marketName: "Cameroon (CEMAC Zone)",
    isLaunchMarket: false,
    status: "PREVIEW_WAITLIST",
    supportedCurrencies: [...PLATFORM_CURRENCIES],
    legalMinimumAge: 21,
    // Civil majority age under Cameroon national law
    acceptableIdDocuments: [
      {
        type: "NATIONAL_ID",
        label: "Carte Nationale d\u2019Identit\xE9 (CNI)",
        simulatedFormat: "Cameroon CNI format (10-12 digits)"
      },
      {
        type: "PASSPORT",
        label: "Passeport de la R\xE9publique du Cameroun",
        simulatedFormat: "Cameroon Passport format"
      },
      {
        type: "PROOF_OF_ADDRESS",
        label: "Certificat de Domicile / Facture Eneo ou Camwater",
        simulatedFormat: "Address certification receipt"
      }
    ],
    requiresProofOfAddress: false,
    requiresTaxId: false,
    taxIdLabel: "Num\xE9ro d\u2019Identifiant Fiscal Unique (NIU - Optional)",
    availableServices: [
      "PERSONAL_WALLET_XAF",
      "GIMAC_CEMAC_SETTLEMENT",
      "MOBILE_MONEY_INTEROPERABILITY",
      "CROSS_BORDER_REMITTANCE"
    ],
    regulatoryNotice: "COBAC Regulation R-2016/01 on customer identification and AML in the CEMAC region (planned expansion)."
  }
};
function getMarketConfig(marketCode) {
  const normalized = (marketCode || "US").toUpperCase();
  const rule = MARKET_VERIFICATION_RULES[normalized];
  if (!rule) {
    throw new Error(`Unsupported or unconfigured market: '${marketCode}'`);
  }
  return rule;
}
function getAllMarkets() {
  return Object.values(MARKET_VERIFICATION_RULES);
}

// apps/api/src/notifications/notifications.service.ts
import crypto9 from "node:crypto";
var NotificationNotFoundError = class extends Error {
  constructor(message = "Notification not found or access denied.") {
    super(message);
    this.name = "NotificationNotFoundError";
  }
};
var NotificationsService = class {
  constructor() {
    this.logger = new StructuredLogger("NotificationsService");
    this.inMemoryStore = /* @__PURE__ */ new Map();
  }
  toRecord(item) {
    return {
      id: item.id,
      userId: item.userId,
      category: item.category,
      title: item.title,
      message: item.message,
      isRead: Boolean(item.isRead),
      readAt: item.readAt ? item.readAt instanceof Date ? item.readAt.toISOString() : String(item.readAt) : null,
      referenceId: item.referenceId || null,
      referenceType: item.referenceType || null,
      metadata: item.metadata || null,
      createdAt: item.createdAt instanceof Date ? item.createdAt.toISOString() : String(item.createdAt),
      updatedAt: item.updatedAt instanceof Date ? item.updatedAt.toISOString() : String(item.updatedAt)
    };
  }
  /**
   * Create an in-app notification for a user
   */
  async create(params) {
    const id = crypto9.randomUUID();
    const now = /* @__PURE__ */ new Date();
    const record = {
      id,
      userId: params.userId,
      category: params.category,
      title: params.title,
      message: params.message,
      isRead: false,
      readAt: null,
      referenceId: params.referenceId || null,
      referenceType: params.referenceType || null,
      metadata: params.metadata || null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString()
    };
    if (databaseService.connectionState) {
      try {
        const created = await databaseService.prisma.notification.create({
          data: {
            id,
            userId: params.userId,
            category: params.category,
            title: params.title,
            message: params.message,
            isRead: false,
            readAt: null,
            referenceId: params.referenceId || null,
            referenceType: params.referenceType || null,
            metadata: params.metadata || void 0
          }
        });
        const mapped = this.toRecord(created);
        this.inMemoryStore.set(id, mapped);
        return mapped;
      } catch (err) {
        this.logger.warn("Prisma create notification failed, falling back to in-memory", { error: err.message });
        this.inMemoryStore.set(id, record);
      }
    } else {
      this.inMemoryStore.set(id, record);
    }
    return record;
  }
  /**
   * List notifications for a user with pagination and category filtering
   */
  async listByUser(userId, options = {}) {
    const page = Math.max(1, options.page || 1);
    const limit = Math.min(100, Math.max(1, options.limit || 20));
    const skip = (page - 1) * limit;
    if (databaseService.connectionState) {
      try {
        const whereClause = { userId };
        if (options.category && options.category !== "ALL") {
          whereClause.category = options.category;
        }
        if (options.unreadOnly) {
          whereClause.isRead = false;
        }
        const [items, total2, unreadCount2] = await Promise.all([
          databaseService.prisma.notification.findMany({
            where: whereClause,
            orderBy: { createdAt: "desc" },
            skip,
            take: limit
          }),
          databaseService.prisma.notification.count({ where: whereClause }),
          databaseService.prisma.notification.count({ where: { userId, isRead: false } })
        ]);
        return {
          notifications: items.map((i) => this.toRecord(i)),
          total: total2,
          page,
          limit,
          unreadCount: unreadCount2
        };
      } catch (err) {
        this.logger.warn("Prisma findMany notifications failed, falling back to in-memory", { error: err.message });
      }
    }
    let userNotifs = Array.from(this.inMemoryStore.values()).filter((n) => n.userId === userId);
    const unreadCount = userNotifs.filter((n) => !n.isRead).length;
    if (options.category && options.category !== "ALL") {
      userNotifs = userNotifs.filter((n) => n.category === options.category);
    }
    if (options.unreadOnly) {
      userNotifs = userNotifs.filter((n) => !n.isRead);
    }
    userNotifs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const total = userNotifs.length;
    const paginated = userNotifs.slice(skip, skip + limit);
    return {
      notifications: paginated,
      total,
      page,
      limit,
      unreadCount
    };
  }
  /**
   * Get unread notification count for a user
   */
  async getUnreadCount(userId) {
    if (databaseService.connectionState) {
      try {
        return await databaseService.prisma.notification.count({
          where: { userId, isRead: false }
        });
      } catch (err) {
        this.logger.warn("Prisma count unread failed, checking memory", { error: err.message });
      }
    }
    return Array.from(this.inMemoryStore.values()).filter((n) => n.userId === userId && !n.isRead).length;
  }
  /**
   * Mark single notification as read
   */
  async markAsRead(userId, id) {
    const existing = this.inMemoryStore.get(id);
    const now = /* @__PURE__ */ new Date();
    if (databaseService.connectionState) {
      try {
        const item = await databaseService.prisma.notification.findFirst({
          where: { id, userId }
        });
        if (!item) {
          throw new NotificationNotFoundError();
        }
        const updated2 = await databaseService.prisma.notification.update({
          where: { id },
          data: {
            isRead: true,
            readAt: now
          }
        });
        const mapped = this.toRecord(updated2);
        this.inMemoryStore.set(id, mapped);
        return mapped;
      } catch (err) {
        if (err instanceof NotificationNotFoundError) throw err;
        this.logger.warn("Prisma markAsRead failed, checking memory", { error: err.message });
      }
    }
    if (!existing || existing.userId !== userId) {
      throw new NotificationNotFoundError();
    }
    const updated = {
      ...existing,
      isRead: true,
      readAt: now.toISOString(),
      updatedAt: now.toISOString()
    };
    this.inMemoryStore.set(id, updated);
    return updated;
  }
  /**
   * Mark all notifications as read for a user
   */
  async markAllAsRead(userId) {
    const now = /* @__PURE__ */ new Date();
    if (databaseService.connectionState) {
      try {
        const result = await databaseService.prisma.notification.updateMany({
          where: { userId, isRead: false },
          data: {
            isRead: true,
            readAt: now
          }
        });
        for (const [id, notif] of this.inMemoryStore.entries()) {
          if (notif.userId === userId && !notif.isRead) {
            this.inMemoryStore.set(id, {
              ...notif,
              isRead: true,
              readAt: now.toISOString(),
              updatedAt: now.toISOString()
            });
          }
        }
        return { count: result.count };
      } catch (err) {
        this.logger.warn("Prisma markAllAsRead failed, updating memory", { error: err.message });
      }
    }
    let count = 0;
    for (const [id, notif] of this.inMemoryStore.entries()) {
      if (notif.userId === userId && !notif.isRead) {
        this.inMemoryStore.set(id, {
          ...notif,
          isRead: true,
          readAt: now.toISOString(),
          updatedAt: now.toISOString()
        });
        count++;
      }
    }
    return { count };
  }
  /**
   * Delete a notification with ownership validation
   */
  async delete(userId, id) {
    if (databaseService.connectionState) {
      try {
        const item = await databaseService.prisma.notification.findFirst({
          where: { id, userId }
        });
        if (!item) {
          throw new NotificationNotFoundError();
        }
        await databaseService.prisma.notification.delete({
          where: { id }
        });
        this.inMemoryStore.delete(id);
        return;
      } catch (err) {
        if (err instanceof NotificationNotFoundError) throw err;
        this.logger.warn("Prisma delete notification failed, deleting from memory", { error: err.message });
      }
    }
    const existing = this.inMemoryStore.get(id);
    if (!existing || existing.userId !== userId) {
      throw new NotificationNotFoundError();
    }
    this.inMemoryStore.delete(id);
  }
  clearForTesting() {
    this.inMemoryStore.clear();
  }
};
var notificationsService = new NotificationsService();

// apps/api/src/accounts/accounts.service.ts
var AccountsService = class {
  constructor(repository = customerAccountRepository, ledgerService2 = ledgerProvisioningService) {
    this.repository = repository;
    this.ledgerService = ledgerService2;
    this.logger = new StructuredLogger("AccountsService");
  }
  /**
   * Helper to verify ownership or staff privileges
   */
  verifyAccess(account, requestingUserId, requestingRole) {
    const isOwner = account.customerId === requestingUserId;
    const isStaff = [
      "SUPER_ADMIN",
      "COMPLIANCE_OFFICER",
      "FINANCE_OPERATOR",
      "SUPPORT",
      "READ_ONLY_AUDITOR"
    ].includes(requestingRole);
    if (!isOwner && !isStaff) {
      throw new AccountOwnershipError(
        "Access denied: Customer accounts are strictly isolated to the authorized customer."
      );
    }
  }
  /**
   * Provision a simulated internal customer account
   */
  async provisionAccount(params, actorId, actorRole) {
    const targetCustomerId = params.customerId || actorId;
    const isStaff = ["SUPER_ADMIN", "COMPLIANCE_OFFICER", "FINANCE_OPERATOR"].includes(actorRole);
    if (!isStaff && targetCustomerId !== actorId) {
      throw new AccountOwnershipError("Customers cannot provision accounts on behalf of other users.");
    }
    const user = authStore.findUserById(targetCustomerId);
    if (!user) {
      throw new AccountNotFoundError(targetCustomerId);
    }
    if (user.role === "BUSINESS") {
      throw new BusinessAccountProhibitedError(targetCustomerId);
    }
    let application = params.applicationId ? onboardingStore.findApplicationById(params.applicationId) : onboardingStore.findApplicationByUserId(targetCustomerId);
    if ((!application || application.status !== "APPROVED") && databaseService.connectionState) {
      await onboardingStore.syncApplicationsFromDatabase();
      application = params.applicationId ? onboardingStore.findApplicationById(params.applicationId) : onboardingStore.findApplicationByUserId(targetCustomerId);
    }
    if (!application || application.status !== "APPROVED") {
      throw new UnapprovedCustomerError(targetCustomerId, application?.status);
    }
    const currency = params.currency.toUpperCase();
    if (!PLATFORM_CURRENCIES.includes(currency)) {
      throw new UnsupportedAccountCurrencyError(currency, application.market);
    }
    const marketRule = getMarketConfig(application.market);
    if (!marketRule.supportedCurrencies.includes(currency)) {
      throw new UnsupportedAccountCurrencyError(currency, application.market);
    }
    const existingAccount = await this.repository.findByCustomerAndCurrency(targetCustomerId, currency);
    if (existingAccount && existingAccount.status !== "CLOSED") {
      throw new DuplicateAccountError(targetCustomerId, currency);
    }
    const accountId = `acc-${crypto10.randomUUID()}`;
    const accountType = params.accountType || "WALLET";
    const randomSuffix = Math.floor(1e5 + Math.random() * 9e5);
    const simulatedAccountNumber = `SIM-NOVARA-${marketRule.marketCode}-${currency}-${randomSuffix}`;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const newAccount = {
      id: accountId,
      accountNumber: simulatedAccountNumber,
      customerId: targetCustomerId,
      currency,
      accountType,
      status: "ACTIVE",
      market: marketRule.marketCode,
      ledgerAccountId: "",
      isRestricted: false,
      restrictionReason: null,
      restrictedAt: null,
      suspendedReason: null,
      suspendedAt: null,
      closedReason: null,
      closedAt: null,
      activatedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
      disclaimer: "Simulated internal digital account for development and demonstration purposes only. Not a live bank deposit account."
    };
    await this.repository.save(newAccount);
    const ledgerResult = await this.ledgerService.provisionCustomerLedgerAccount({
      customerAccountId: accountId,
      customerId: targetCustomerId,
      currency,
      accountType,
      simulatedAccountNumber
    });
    await ledgerStore.awaitPendingWrites(ledgerResult.ledgerAccountId);
    newAccount.ledgerAccountId = ledgerResult.ledgerAccountId;
    if (this.repository.isEphemeral()) {
      await this.repository.save(newAccount);
    }
    await this.repository.recordStatusHistory({
      id: `sh-${crypto10.randomUUID()}`,
      accountId,
      fromStatus: "PENDING_ACTIVATION",
      toStatus: "ACTIVE",
      reason: "Initial account provisioning for verified customer",
      changedBy: actorId,
      changedAt: nowIso,
      metadata: {
        applicationId: application.id,
        market: marketRule.marketCode,
        currency,
        accountType
      }
    });
    await this.repository.recordAuditEvent({
      id: `aud-${crypto10.randomUUID()}`,
      accountId,
      actorId,
      action: "ACCOUNT_PROVISIONED",
      reason: `Provisioned ${currency} ${accountType} for customer ${targetCustomerId}`,
      metadata: {
        simulatedAccountNumber,
        ledgerAccountId: ledgerResult.ledgerAccountId,
        ledgerAccountNumber: ledgerResult.ledgerAccountNumber
      },
      timestamp: nowIso
    });
    this.logger.info(`Customer account successfully provisioned: ${accountId}`, {
      accountId,
      customerId: targetCustomerId,
      currency,
      ledgerAccountId: ledgerResult.ledgerAccountId
    });
    const balance = await this.ledgerService.getDerivedBalance(newAccount.ledgerAccountId);
    return {
      ...newAccount,
      balance
    };
  }
  /**
   * Get single account details with derived balance
   */
  async getAccountById(accountId, requestingUserId, requestingRole) {
    const account = await this.repository.findById(accountId);
    if (!account) {
      throw new AccountNotFoundError(accountId);
    }
    this.verifyAccess(account, requestingUserId, requestingRole);
    const balance = await this.ledgerService.getDerivedBalance(account.ledgerAccountId);
    return {
      ...account,
      balance
    };
  }
  /**
   * List accounts with ownership filtering and derived balances
   */
  async listAccounts(filter, requestingUserId, requestingRole) {
    const isStaff = [
      "SUPER_ADMIN",
      "COMPLIANCE_OFFICER",
      "FINANCE_OPERATOR",
      "SUPPORT",
      "READ_ONLY_AUDITOR"
    ].includes(requestingRole);
    const effectiveFilter = { ...filter };
    if (!isStaff) {
      effectiveFilter.customerId = requestingUserId;
    }
    const accounts = await this.repository.list(effectiveFilter);
    const results = [];
    for (const acc of accounts) {
      const balance = await this.ledgerService.getDerivedBalance(acc.ledgerAccountId);
      results.push({
        ...acc,
        balance
      });
    }
    return results;
  }
  /**
   * Activate account
   */
  async activateAccount(accountId, actorId, actorRole) {
    const account = await this.repository.findById(accountId);
    if (!account) throw new AccountNotFoundError(accountId);
    AccountLifecycleManager.validateTransition(accountId, account.status, "ACTIVE");
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const updated = await this.repository.update(accountId, {
      status: "ACTIVE",
      activatedAt: account.activatedAt || nowIso,
      isRestricted: false,
      restrictionReason: null,
      restrictedAt: null,
      suspendedReason: null,
      suspendedAt: null
    });
    await this.repository.recordStatusHistory({
      id: `sh-${crypto10.randomUUID()}`,
      accountId,
      fromStatus: account.status,
      toStatus: "ACTIVE",
      reason: "Administrative activation / reinstatement",
      changedBy: actorId,
      changedAt: nowIso
    });
    await this.repository.recordAuditEvent({
      id: `aud-${crypto10.randomUUID()}`,
      accountId,
      actorId,
      action: "ACCOUNT_ACTIVATED",
      timestamp: nowIso
    });
    notificationsService.create({
      userId: account.customerId,
      category: "ACCOUNT",
      title: "Account Activated",
      message: `Your account ${account.accountNumber} (${account.currency}) has been activated.`,
      referenceId: accountId,
      referenceType: "ACCOUNT"
    }).catch(() => {
    });
    const balance = await this.ledgerService.getDerivedBalance(updated.ledgerAccountId);
    return { ...updated, balance };
  }
  /**
   * Apply restriction to account
   */
  async restrictAccount(accountId, reason, restrictionCode, actorId, actorRole) {
    const account = await this.repository.findById(accountId);
    if (!account) throw new AccountNotFoundError(accountId);
    AccountLifecycleManager.validateTransition(accountId, account.status, "RESTRICTED");
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const updated = await this.repository.update(accountId, {
      status: "RESTRICTED",
      isRestricted: true,
      restrictionReason: reason,
      restrictedAt: nowIso
    });
    await this.repository.recordStatusHistory({
      id: `sh-${crypto10.randomUUID()}`,
      accountId,
      fromStatus: account.status,
      toStatus: "RESTRICTED",
      reason,
      changedBy: actorId,
      changedAt: nowIso,
      metadata: { restrictionCode }
    });
    await this.repository.recordAuditEvent({
      id: `aud-${crypto10.randomUUID()}`,
      accountId,
      actorId,
      action: "ACCOUNT_RESTRICTED",
      reason,
      metadata: { restrictionCode },
      timestamp: nowIso
    });
    notificationsService.create({
      userId: account.customerId,
      category: "ACCOUNT",
      title: "Account Restricted",
      message: `Your account ${account.accountNumber} has been placed under temporary restriction. Reason: ${reason}`,
      referenceId: accountId,
      referenceType: "ACCOUNT"
    }).catch(() => {
    });
    const balance = await this.ledgerService.getDerivedBalance(updated.ledgerAccountId);
    return { ...updated, balance };
  }
  /**
   * Lift restriction on account
   */
  async liftRestriction(accountId, reason, actorId, actorRole) {
    const account = await this.repository.findById(accountId);
    if (!account) throw new AccountNotFoundError(accountId);
    AccountLifecycleManager.validateTransition(accountId, account.status, "ACTIVE");
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const updated = await this.repository.update(accountId, {
      status: "ACTIVE",
      isRestricted: false,
      restrictionReason: null,
      restrictedAt: null
    });
    await this.repository.recordStatusHistory({
      id: `sh-${crypto10.randomUUID()}`,
      accountId,
      fromStatus: "RESTRICTED",
      toStatus: "ACTIVE",
      reason: reason || "Compliance restriction lifted",
      changedBy: actorId,
      changedAt: nowIso
    });
    await this.repository.recordAuditEvent({
      id: `aud-${crypto10.randomUUID()}`,
      accountId,
      actorId,
      action: "ACCOUNT_RESTRICTION_LIFTED",
      reason,
      timestamp: nowIso
    });
    notificationsService.create({
      userId: account.customerId,
      category: "ACCOUNT",
      title: "Account Restriction Lifted",
      message: `Restriction on your account ${account.accountNumber} has been lifted.`,
      referenceId: accountId,
      referenceType: "ACCOUNT"
    }).catch(() => {
    });
    const balance = await this.ledgerService.getDerivedBalance(updated.ledgerAccountId);
    return { ...updated, balance };
  }
  /**
   * Suspend account
   */
  async suspendAccount(accountId, reason, actorId, actorRole) {
    const account = await this.repository.findById(accountId);
    if (!account) throw new AccountNotFoundError(accountId);
    AccountLifecycleManager.validateTransition(accountId, account.status, "SUSPENDED");
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const updated = await this.repository.update(accountId, {
      status: "SUSPENDED",
      suspendedReason: reason,
      suspendedAt: nowIso
    });
    await this.repository.recordStatusHistory({
      id: `sh-${crypto10.randomUUID()}`,
      accountId,
      fromStatus: account.status,
      toStatus: "SUSPENDED",
      reason,
      changedBy: actorId,
      changedAt: nowIso
    });
    await this.repository.recordAuditEvent({
      id: `aud-${crypto10.randomUUID()}`,
      accountId,
      actorId,
      action: "ACCOUNT_SUSPENDED",
      reason,
      timestamp: nowIso
    });
    notificationsService.create({
      userId: account.customerId,
      category: "ACCOUNT",
      title: "Account Suspended",
      message: `Your account ${account.accountNumber} has been suspended. Reason: ${reason}`,
      referenceId: accountId,
      referenceType: "ACCOUNT"
    }).catch(() => {
    });
    const balance = await this.ledgerService.getDerivedBalance(updated.ledgerAccountId);
    return { ...updated, balance };
  }
  /**
   * Re-instate (unsuspend) account
   */
  async unsuspendAccount(accountId, reason, actorId, actorRole) {
    const account = await this.repository.findById(accountId);
    if (!account) throw new AccountNotFoundError(accountId);
    AccountLifecycleManager.validateTransition(accountId, account.status, "ACTIVE");
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const updated = await this.repository.update(accountId, {
      status: "ACTIVE",
      suspendedReason: null,
      suspendedAt: null
    });
    await this.repository.recordStatusHistory({
      id: `sh-${crypto10.randomUUID()}`,
      accountId,
      fromStatus: "SUSPENDED",
      toStatus: "ACTIVE",
      reason: reason || "Administrative suspension reinstated",
      changedBy: actorId,
      changedAt: nowIso
    });
    await this.repository.recordAuditEvent({
      id: `aud-${crypto10.randomUUID()}`,
      accountId,
      actorId,
      action: "ACCOUNT_REINSTATED",
      reason,
      timestamp: nowIso
    });
    notificationsService.create({
      userId: account.customerId,
      category: "ACCOUNT",
      title: "Account Unsuspended",
      message: `Your account ${account.accountNumber} has been unsuspended and is now active.`,
      referenceId: accountId,
      referenceType: "ACCOUNT"
    }).catch(() => {
    });
    const balance = await this.ledgerService.getDerivedBalance(updated.ledgerAccountId);
    return { ...updated, balance };
  }
  /**
   * Close account permanently (Terminal state)
   */
  async closeAccount(accountId, reason, actorId, actorRole) {
    const account = await this.repository.findById(accountId);
    if (!account) throw new AccountNotFoundError(accountId);
    this.verifyAccess(account, actorId, actorRole);
    AccountLifecycleManager.validateTransition(accountId, account.status, "CLOSED");
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const updated = await this.repository.update(accountId, {
      status: "CLOSED",
      closedReason: reason,
      closedAt: nowIso
    });
    try {
      ledgerStore.updateAccount(account.ledgerAccountId, { isActive: false });
    } catch {
    }
    await this.repository.recordStatusHistory({
      id: `sh-${crypto10.randomUUID()}`,
      accountId,
      fromStatus: account.status,
      toStatus: "CLOSED",
      reason,
      changedBy: actorId,
      changedAt: nowIso
    });
    await this.repository.recordAuditEvent({
      id: `aud-${crypto10.randomUUID()}`,
      accountId,
      actorId,
      action: "ACCOUNT_CLOSED",
      reason,
      timestamp: nowIso
    });
    notificationsService.create({
      userId: account.customerId,
      category: "ACCOUNT",
      title: "Account Closed",
      message: `Your account ${account.accountNumber} has been closed. Reason: ${reason}`,
      referenceId: accountId,
      referenceType: "ACCOUNT"
    }).catch(() => {
    });
    const balance = await this.ledgerService.getDerivedBalance(updated.ledgerAccountId);
    return { ...updated, balance };
  }
  /**
   * Post an administrative credit or debit adjustment through the double-entry General Ledger.
   * Balances are never mutated directly; every adjustment creates a balanced journal entry
   * against the currency's settlement clearing asset account.
   */
  async adjustAccountBalance(accountId, params, actorId, actorRole) {
    if (!["SUPER_ADMIN", "FINANCE_OPERATOR"].includes(actorRole)) {
      const err = new Error(`Forbidden: Role '${actorRole}' cannot post balance adjustments.`);
      err.status = 403;
      err.error = "ForbiddenRole";
      throw err;
    }
    const account = await this.repository.findById(accountId);
    if (!account) throw new AccountNotFoundError(accountId);
    if (account.status === "CLOSED") {
      const err = new Error("Cannot adjust balance on a permanently closed account.");
      err.status = 400;
      err.error = "AccountClosed";
      throw err;
    }
    const direction = params.direction;
    if (direction !== "CREDIT" && direction !== "DEBIT") {
      const err = new Error("Adjustment direction must be 'CREDIT' or 'DEBIT'.");
      err.status = 400;
      err.error = "ValidationError";
      throw err;
    }
    let parsedAmount;
    try {
      parsedAmount = new Decimal6(params.amount);
    } catch {
      const err = new Error("Invalid monetary amount.");
      err.status = 400;
      err.error = "ValidationError";
      throw err;
    }
    if (!parsedAmount.isFinite() || parsedAmount.isNegative() || parsedAmount.isZero()) {
      const err = new Error("Adjustment amount must be greater than zero.");
      err.status = 400;
      err.error = "ValidationError";
      throw err;
    }
    if (parsedAmount.gt(new Decimal6("1000000"))) {
      const err = new Error("Single administrative adjustment cannot exceed 1,000,000 units.");
      err.status = 400;
      err.error = "LimitExceeded";
      throw err;
    }
    const cleanReason = String(params.reason || "").trim();
    if (cleanReason.length < 3) {
      const err = new Error("A descriptive reason (at least 3 characters) is required for audit compliance.");
      err.status = 400;
      err.error = "ValidationError";
      throw err;
    }
    const decimals = account.currency === "XAF" ? 0 : 2;
    if (parsedAmount.decimalPlaces() > (account.currency === "XAF" ? 0 : 4)) {
      const err = new Error(`Too many decimal places for ${account.currency}.`);
      err.status = 400;
      err.error = "ValidationError";
      throw err;
    }
    const formattedAmount = parsedAmount.toFixed(account.currency === "XAF" ? 0 : 4);
    const displayAmount = parsedAmount.toFixed(decimals);
    const clearingAccountMap = {
      USD: "asset-clearing-usd",
      BRL: "asset-clearing-brl",
      XAF: "asset-clearing-xaf"
    };
    const clearingAccountId = clearingAccountMap[account.currency];
    if (!clearingAccountId) {
      throw new UnsupportedAccountCurrencyError(account.currency, account.market);
    }
    if (!account.ledgerAccountId) {
      const provisioned = await this.ledgerService.provisionCustomerLedgerAccount({
        customerAccountId: account.id,
        customerId: account.customerId,
        currency: account.currency,
        accountType: account.accountType,
        simulatedAccountNumber: account.accountNumber
      });
      await ledgerStore.awaitPendingWrites(provisioned.ledgerAccountId);
      account.ledgerAccountId = provisioned.ledgerAccountId;
      if (this.repository.isEphemeral()) {
        await this.repository.save(account);
      }
    }
    const currentBalance = await this.ledgerService.getDerivedBalance(account.ledgerAccountId);
    if (direction === "DEBIT" && new Decimal6(currentBalance.netBalance).lt(parsedAmount)) {
      const err = new Error(
        `Insufficient funds for debit adjustment. Available balance: ${account.currency} ${currentBalance.netBalance}.`
      );
      err.status = 400;
      err.error = "InsufficientFunds";
      throw err;
    }
    const idempotencyKey = params.idempotencyKey || `adm-adj-${accountId}-${crypto10.randomUUID()}`;
    const correlationId = `corr-adj-${crypto10.randomUUID()}`;
    const lines = direction === "CREDIT" ? [
      {
        ledgerAccountId: clearingAccountId,
        direction: "DEBIT",
        amount: formattedAmount,
        currency: account.currency,
        description: `Settlement clearing debit for admin credit (${account.accountNumber})`
      },
      {
        ledgerAccountId: account.ledgerAccountId,
        direction: "CREDIT",
        amount: formattedAmount,
        currency: account.currency,
        description: `Customer account credit: ${cleanReason}`
      }
    ] : [
      {
        ledgerAccountId: account.ledgerAccountId,
        direction: "DEBIT",
        amount: formattedAmount,
        currency: account.currency,
        description: `Customer account debit: ${cleanReason}`
      },
      {
        ledgerAccountId: clearingAccountId,
        direction: "CREDIT",
        amount: formattedAmount,
        currency: account.currency,
        description: `Settlement clearing credit for admin debit (${account.accountNumber})`
      }
    ];
    const journalEntry = await ledgerPostingService.postAdjustmentEntry({
      idempotencyKey,
      correlationId,
      actorId,
      reason: cleanReason,
      description: `Admin ${direction.toLowerCase()} on ${account.accountNumber} (${account.currency} ${displayAmount})`,
      lines
    });
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    await this.repository.recordAuditEvent({
      id: `aud-${crypto10.randomUUID()}`,
      accountId,
      actorId,
      action: direction === "CREDIT" ? "ACCOUNT_BALANCE_CREDITED" : "ACCOUNT_BALANCE_DEBITED",
      reason: cleanReason,
      metadata: {
        direction,
        amount: formattedAmount,
        currency: account.currency,
        journalEntryId: journalEntry.id,
        entryNumber: journalEntry.entryNumber
      },
      timestamp: nowIso
    });
    const updatedBalance = await this.ledgerService.getDerivedBalance(account.ledgerAccountId);
    const updatedDisplayBalance = new Decimal6(updatedBalance.netBalance).toFixed(decimals);
    notificationsService.create({
      userId: account.customerId,
      category: "ACCOUNT",
      title: direction === "CREDIT" ? "Account Credited" : "Account Debited",
      message: `${direction === "CREDIT" ? "+" : "-"}${account.currency} ${displayAmount} applied to ${account.accountNumber}. Reason: ${cleanReason}. Updated balance: ${account.currency} ${updatedDisplayBalance}.`,
      referenceId: journalEntry.id,
      referenceType: "ACCOUNT"
    }).catch(() => {
    });
    return {
      account: { ...account, balance: updatedBalance },
      journalEntryId: journalEntry.id,
      entryNumber: journalEntry.entryNumber
    };
  }
  /**
   * Get account status transition history and audit events
   */
  async getAccountHistory(accountId, requestingUserId, requestingRole) {
    const account = await this.repository.findById(accountId);
    if (!account) throw new AccountNotFoundError(accountId);
    this.verifyAccess(account, requestingUserId, requestingRole);
    const [statusHistory, auditEvents] = await Promise.all([
      this.repository.getStatusHistory(accountId),
      this.repository.getAuditEvents(accountId)
    ]);
    return {
      statusHistory,
      auditEvents
    };
  }
};
var accountsService = new AccountsService();

// apps/api/src/onboarding/eligibility-engine.ts
var EligibilityEngine = class {
  static evaluate(params) {
    const missingRequirements = [];
    const approvedServices = [];
    const restrictedServices = [];
    let riskScore = 10;
    const marketConfig = getMarketConfig(params.market);
    if (marketConfig.status !== "ACTIVE") {
      missingRequirements.push(
        `Market '${marketConfig.marketName}' is currently in preview/waitlist. Full account issuance is not yet open in this region.`
      );
      riskScore += 20;
    }
    if (params.customerType === "BUSINESS") {
      missingRequirements.push(
        "Business accounts are currently structured for future implementation. Only Individual retail accounts are currently provisioned."
      );
      riskScore += 15;
    }
    if (!params.isEmailVerified) {
      missingRequirements.push("Customer email address has not yet been verified.");
      riskScore += 25;
    }
    if (params.customerType === "INDIVIDUAL") {
      const p = params.individualProfile;
      if (!p) {
        missingRequirements.push("Individual identity profile information is missing.");
        riskScore += 30;
      } else {
        if (!p.firstName || !p.lastName) missingRequirements.push("Legal first and last name are required.");
        if (!p.dateOfBirth) {
          missingRequirements.push("Date of birth is required.");
        } else {
          const birthDate = new Date(p.dateOfBirth);
          const ageDiffMs = Date.now() - birthDate.getTime();
          const ageDate = new Date(ageDiffMs);
          const calculatedAge = Math.abs(ageDate.getUTCFullYear() - 1970);
          if (isNaN(calculatedAge) || calculatedAge < marketConfig.legalMinimumAge) {
            missingRequirements.push(
              `Customer age (${calculatedAge || "Invalid"}) does not meet legal minimum of ${marketConfig.legalMinimumAge} years for ${marketConfig.marketName}.`
            );
            riskScore += 40;
          }
        }
        if (!p.addressLine1 || !p.city || !p.stateOrProvince || !p.postalCode) {
          missingRequirements.push("Complete physical residential address is required.");
        }
        if (!p.phoneNumber) {
          missingRequirements.push("Contact telephone number is required.");
        }
      }
    } else if (params.customerType === "BUSINESS") {
      const b = params.businessProfile;
      if (!b) {
        missingRequirements.push("Corporate business profile information is missing.");
      } else {
        if (!b.legalBusinessName || !b.registrationNumber) {
          missingRequirements.push("Business legal name and government registration number are required.");
        }
        if (!b.authorizedRepresentativeName || !b.authorizedRepresentativeEmail) {
          missingRequirements.push("Authorized business representative information is required.");
        }
      }
    }
    const kycStatus = params.kycReviewStatus || "NOT_STARTED";
    if (kycStatus !== "APPROVED") {
      missingRequirements.push(
        `Simulated KYC identity verification is currently '${kycStatus}'. Approval is required for tier activation.`
      );
      riskScore += 20;
    }
    if (params.selectedServices) {
      for (const service of marketConfig.availableServices) {
        approvedServices.push(service);
      }
    } else {
      approvedServices.push("PERSONAL_WALLET_USD");
    }
    restrictedServices.push("UNSECURED_CREDIT_FACILITY");
    restrictedServices.push("MARGIN_TRADING");
    const isEligible = missingRequirements.length === 0;
    const assessmentTier = isEligible ? "TIER_1_BASIC" : "TIER_0_UNVERIFIED";
    return {
      isEligible,
      assessmentTier,
      approvedServices: isEligible ? approvedServices : [],
      restrictedServices,
      missingRequirements,
      riskScore: Math.min(100, riskScore),
      notes: isEligible ? "Customer satisfies all simulated Stage 1 onboarding criteria." : `Outstanding requirements: ${missingRequirements.length} item(s) pending.`,
      disclaimer: "NOTICE: This simulated eligibility assessment is generated strictly for development and testing demonstration. Novara Financial does not provide live banking services or make legal credit determinations in this environment."
    };
  }
};

// apps/api/src/onboarding/onboarding.service.ts
var OnboardingService = class {
  constructor(store = onboardingStore) {
    this.store = store;
    this.logger = new StructuredLogger("OnboardingService");
  }
  /**
   * Helper to verify ownership or staff privilege
   */
  verifyAccess(application, requestingUserId, requestingRole) {
    const isOwner = application.userId === requestingUserId;
    const isStaff = ["SUPER_ADMIN", "COMPLIANCE_OFFICER", "SUPPORT", "READ_ONLY_AUDITOR"].includes(requestingRole);
    if (!isOwner && !isStaff) {
      const error = new Error("Access denied: Onboarding applications are strictly isolated to the authorized owner.");
      error.status = 403;
      error.error = "ForbiddenCustomerIsolation";
      throw error;
    }
  }
  /**
   * Initialize dynamic verification requirements based on market rules
   */
  setupInitialRequirements(applicationId, market) {
    const marketConfig = getMarketConfig(market);
    const initialReqs = [
      {
        requirementKey: "EMAIL_VERIFIED",
        title: "Email Address Verification",
        description: "Customer must confirm email ownership via single-use verification link.",
        isSatisfied: false,
        satisfiedAt: null,
        rejectionReason: null
      },
      {
        requirementKey: "PROFILE_COMPLETE",
        title: "Customer Identity Profile",
        description: "Complete submission of legal full name, date of birth, residential address, and phone.",
        isSatisfied: false,
        satisfiedAt: null,
        rejectionReason: null
      },
      {
        requirementKey: "ID_DOCUMENT_SIMULATION",
        title: `Simulated Identity Document (${marketConfig.marketName})`,
        description: `Simulated upload and automated review of acceptable ${marketConfig.acceptableIdDocuments.map((d) => d.label).join(" / ")}.`,
        isSatisfied: false,
        satisfiedAt: null,
        rejectionReason: null
      }
    ];
    if (marketConfig.requiresProofOfAddress) {
      initialReqs.push({
        requirementKey: "PROOF_OF_ADDRESS_SIMULATION",
        title: "Proof of Residential Address",
        description: "Simulated utility bill or bank statement verifying residential address match.",
        isSatisfied: false,
        satisfiedAt: null,
        rejectionReason: null
      });
    }
    if (marketConfig.requiresTaxId) {
      initialReqs.push({
        requirementKey: "TAX_IDENTIFIER",
        title: marketConfig.taxIdLabel,
        description: "Simulated tax identifier compliance record.",
        isSatisfied: false,
        satisfiedAt: null,
        rejectionReason: null
      });
    }
    this.store.setRequirements(applicationId, initialReqs);
  }
  /**
   * Create or Resume Application
   */
  async createOrResumeApplication(userId, input = { customerType: "INDIVIDUAL", market: "US" }) {
    let app = this.store.findActiveApplicationByUserId(userId);
    if (!app) {
      app = this.store.createApplication({
        userId,
        customerType: input.customerType,
        market: input.market
      });
      this.setupInitialRequirements(app.id, app.market);
      this.logger.info("Created new onboarding application", { applicationId: app.id, userId });
    }
    return this.formatApplicationDetails(app.id);
  }
  /**
   * Get Current User's Application
   */
  async getMyApplication(userId) {
    let app = this.store.findActiveApplicationByUserId(userId);
    if (!app) {
      return this.createOrResumeApplication(userId);
    }
    return this.formatApplicationDetails(app.id);
  }
  /**
   * Get Application by ID
   */
  async getApplicationById(applicationId, requestingUserId, requestingRole) {
    const app = this.store.findApplicationById(applicationId);
    if (!app) {
      const error = new Error(`Application ${applicationId} not found.`);
      error.status = 404;
      throw error;
    }
    this.verifyAccess(app, requestingUserId, requestingRole);
    return this.formatApplicationDetails(app.id);
  }
  /**
   * Save Draft Profile and Preferences (Save-and-Resume)
   */
  async updateDraft(applicationId, requestingUserId, requestingRole, updates) {
    const app = this.store.findApplicationById(applicationId);
    if (!app) {
      const error = new Error(`Application ${applicationId} not found.`);
      error.status = 404;
      throw error;
    }
    this.verifyAccess(app, requestingUserId, requestingRole);
    if (["APPROVED", "REJECTED"].includes(app.status)) {
      const error = new Error(`Cannot modify application in status '${app.status}'.`);
      error.status = 400;
      throw error;
    }
    const newProfile = updates.individualProfile || updates.businessProfile ? { ...app.profileDraft, ...updates.individualProfile || updates.businessProfile } : app.profileDraft;
    const newServices = updates.selectedServices ? { ...app.selectedServices, ...updates.selectedServices } : app.selectedServices;
    const updated = this.store.updateApplication(applicationId, {
      ...updates.currentStep && { currentStep: updates.currentStep },
      ...updates.market && { market: updates.market },
      ...updates.customerType && { customerType: updates.customerType },
      profileDraft: newProfile,
      selectedServices: newServices,
      status: app.status === "DRAFT" ? "IN_PROGRESS" : app.status
    });
    if (newProfile && newProfile.firstName && newProfile.lastName && newProfile.addressLine1) {
      this.store.updateRequirementSatisfaction(applicationId, "PROFILE_COMPLETE", true);
    }
    if (newProfile && newProfile.taxIdentifierMasked) {
      this.store.updateRequirementSatisfaction(applicationId, "TAX_IDENTIFIER", true);
    }
    return this.formatApplicationDetails(updated.id);
  }
  /**
   * Complete Specific Onboarding Step
   */
  async completeStep(applicationId, requestingUserId, requestingRole, stepName, stepData) {
    const app = this.store.findApplicationById(applicationId);
    if (!app) {
      const error = new Error(`Application ${applicationId} not found.`);
      error.status = 404;
      throw error;
    }
    this.verifyAccess(app, requestingUserId, requestingRole);
    this.store.markStepCompleted(applicationId, stepName, stepData);
    const steps = [
      "WELCOME_COUNTRY",
      "CUSTOMER_TYPE",
      "PROFILE_INFO",
      "CONTACT_INFO",
      "SERVICE_PREFERENCES",
      "VERIFICATION_PREP",
      "SIMULATED_KYC",
      "ELIGIBILITY_ASSESSMENT",
      "REVIEW_DECISION",
      "COMPLETION"
    ];
    const currentIndex = steps.indexOf(stepName);
    const nextStep = currentIndex < steps.length - 1 ? steps[currentIndex + 1] : stepName;
    this.store.updateApplication(applicationId, {
      currentStep: nextStep,
      status: app.status === "DRAFT" ? "IN_PROGRESS" : app.status
    });
    return this.formatApplicationDetails(applicationId);
  }
  /**
   * Submit Application for Review
   */
  async submitApplication(applicationId, requestingUserId, requestingRole) {
    const app = this.store.findApplicationById(applicationId);
    if (!app) {
      const error = new Error(`Application ${applicationId} not found.`);
      error.status = 404;
      throw error;
    }
    this.verifyAccess(app, requestingUserId, requestingRole);
    if (["SUBMITTED", "UNDER_REVIEW", "APPROVED"].includes(app.status)) {
      const error = new Error(`Application has already been submitted (current status: ${app.status}).`);
      error.status = 400;
      throw error;
    }
    const p = app.profileDraft;
    if (!p || !p.firstName || !p.lastName || !p.dateOfBirth || !p.addressLine1) {
      const error = new Error("Cannot submit incomplete application. Profile information is missing required fields.");
      error.status = 400;
      throw error;
    }
    const user = authStore.findUserById(app.userId);
    const isEmailVerified = user ? user.isEmailVerified : false;
    this.store.updateRequirementSatisfaction(applicationId, "EMAIL_VERIFIED", isEmailVerified);
    const oldStatus = app.status;
    const newStatus = "UNDER_REVIEW";
    this.store.updateApplication(applicationId, {
      status: newStatus,
      submittedAt: /* @__PURE__ */ new Date(),
      currentStep: "REVIEW_DECISION"
    });
    this.store.recordStatusChange(applicationId, oldStatus, newStatus, "Customer submitted application for KYC review", requestingUserId, "CUSTOMER");
    this.logger.info("Application submitted for review", { applicationId, userId: app.userId });
    return this.formatApplicationDetails(applicationId);
  }
  /**
   * Run Rule-Based Eligibility Assessment
   */
  async runEligibility(applicationId, requestingUserId, requestingRole) {
    const app = this.store.findApplicationById(applicationId);
    if (!app) {
      const error = new Error(`Application ${applicationId} not found.`);
      error.status = 404;
      throw error;
    }
    this.verifyAccess(app, requestingUserId, requestingRole);
    const user = authStore.findUserById(app.userId);
    const isEmailVerified = user ? user.isEmailVerified : false;
    const docs = this.store.getSimulatedDocumentsForApplication(applicationId);
    const hasApprovedDoc = docs.some((d) => d.status === "APPROVED");
    const kycStatus = hasApprovedDoc ? "APPROVED" : docs.length > 0 ? docs[0].status : "NOT_STARTED";
    const result = EligibilityEngine.evaluate({
      market: app.market,
      customerType: app.customerType,
      isEmailVerified,
      individualProfile: app.customerType === "INDIVIDUAL" ? app.profileDraft : void 0,
      businessProfile: app.customerType === "BUSINESS" ? app.profileDraft : void 0,
      selectedServices: app.selectedServices,
      kycReviewStatus: kycStatus
    });
    this.store.saveEligibilityAssessment({
      applicationId,
      isEligible: result.isEligible,
      assessmentTier: result.assessmentTier,
      approvedServices: result.approvedServices,
      restrictedServices: result.restrictedServices,
      missingRequirements: result.missingRequirements,
      riskScore: result.riskScore,
      notes: result.notes || null
    });
    return result;
  }
  /**
   * Simulated KYC Document Submission & Automated Review
   */
  async processSimulatedVerification(applicationId, requestingUserId, requestingRole, input) {
    const app = this.store.findApplicationById(applicationId);
    if (!app) {
      const error = new Error(`Application ${applicationId} not found.`);
      error.status = 404;
      throw error;
    }
    this.verifyAccess(app, requestingUserId, requestingRole);
    const simulatedRef = `sim-vault://${input.issuingCountry.toLowerCase()}/${input.documentType.toLowerCase()}-${Date.now().toString(36)}`;
    const outcomeStatus = input.simulateOutcome === "APPROVE" ? "APPROVED" : input.simulateOutcome === "REQUEST_ADDITIONAL_INFO" ? "ADDITIONAL_INFORMATION_REQUIRED" : "REJECTED";
    const doc = this.store.createSimulatedDocument({
      applicationId,
      documentType: input.documentType,
      documentNumberMasked: input.documentNumberMasked,
      issuingCountry: input.issuingCountry,
      simulatedStorageRef: simulatedRef,
      status: outcomeStatus,
      rejectionReason: input.rejectionReason
    });
    if (outcomeStatus === "APPROVED") {
      this.store.updateRequirementSatisfaction(applicationId, "ID_DOCUMENT_SIMULATION", true);
      this.store.markStepCompleted(applicationId, "SIMULATED_KYC", { documentId: doc.id, status: "APPROVED" });
    } else {
      this.store.updateRequirementSatisfaction(
        applicationId,
        "ID_DOCUMENT_SIMULATION",
        false,
        input.rejectionReason || "Document simulation rejected by compliance verification check"
      );
    }
    return this.formatApplicationDetails(applicationId);
  }
  /**
   * Administrative Review (Approve, Reject, Request Additional Info)
   */
  async reviewApplication(applicationId, reviewerId, reviewerRole, input) {
    if (!["SUPER_ADMIN", "COMPLIANCE_OFFICER"].includes(reviewerRole)) {
      const error = new Error(`Forbidden: Role '${reviewerRole}' is not authorized to execute onboarding review decisions.`);
      error.status = 403;
      throw error;
    }
    const app = this.store.findApplicationById(applicationId);
    if (!app) {
      const error = new Error(`Application ${applicationId} not found.`);
      error.status = 404;
      throw error;
    }
    const targetStatus = input.decision === "APPROVE" ? "APPROVED" : input.decision === "REQUEST_ADDITIONAL_INFO" ? "ADDITIONAL_INFORMATION_REQUIRED" : "REJECTED";
    const updated = this.store.updateApplication(applicationId, {
      status: targetStatus,
      reviewedAt: /* @__PURE__ */ new Date(),
      reviewedBy: reviewerId,
      reviewNotes: input.reviewNotes,
      rejectionReason: input.rejectionReason || null,
      targetTier: input.decision === "APPROVE" ? input.approvedTier : app.targetTier,
      currentStep: input.decision === "APPROVE" ? "COMPLETION" : "REVIEW_DECISION"
    });
    this.store.recordStatusChange(
      applicationId,
      app.status,
      targetStatus,
      input.reviewNotes,
      reviewerId,
      reviewerRole
    );
    ledgerStore.recordAuditLog({
      actorId: reviewerId,
      targetId: applicationId,
      action: input.decision === "APPROVE" ? "COMPLIANCE_APPLICATION_APPROVED" : input.decision === "REJECT" ? "COMPLIANCE_APPLICATION_REJECTED" : "COMPLIANCE_APPLICATION_INFO_REQUESTED",
      resource: "onboarding_applications",
      metadata: {
        userId: app.userId,
        decision: input.decision,
        reviewNotes: input.reviewNotes,
        rejectionReason: input.rejectionReason,
        approvedTier: input.approvedTier
      }
    });
    const resolveSelectedCurrency = () => {
      const raw = app.selectedServices?.primaryCurrency;
      if (typeof raw === "string" && PLATFORM_CURRENCIES.includes(raw.toUpperCase())) {
        return raw.toUpperCase();
      }
      return app.market === "BR" ? "BRL" : app.market === "CM" ? "XAF" : "USD";
    };
    let autoProvisionedAccountNumber = null;
    let selectedCurrency = null;
    if (input.decision === "APPROVE") {
      const user = authStore.findUserById(app.userId);
      authStore.updateUser(app.userId, {
        status: "ACTIVE"
      });
      selectedCurrency = resolveSelectedCurrency();
      const rawAccountType = app.selectedServices?.accountType;
      const accountType = rawAccountType === "CHECKING" || rawAccountType === "SAVINGS" ? rawAccountType : "WALLET";
      let customerAccountId = `acc-cust-${app.userId}-${selectedCurrency.toLowerCase()}`;
      let ledgerAccountNumber = null;
      if (user && user.role !== "BUSINESS") {
        const existingAccount = await customerAccountRepository.findByCustomerAndCurrency(
          app.userId,
          selectedCurrency
        );
        if (existingAccount && existingAccount.status !== "CLOSED") {
          customerAccountId = existingAccount.id;
          autoProvisionedAccountNumber = existingAccount.accountNumber;
          const linkedLedger = ledgerStore.findAccountByCustomerAccountId(existingAccount.id);
          ledgerAccountNumber = linkedLedger?.accountNumber ?? null;
        } else {
          const provisioned = await accountsService.provisionAccount(
            {
              customerId: app.userId,
              currency: selectedCurrency,
              accountType,
              applicationId
            },
            reviewerId,
            reviewerRole
          );
          customerAccountId = provisioned.id;
          autoProvisionedAccountNumber = provisioned.accountNumber;
          const linkedLedger = ledgerStore.findAccountByCustomerAccountId(provisioned.id);
          ledgerAccountNumber = linkedLedger?.accountNumber ?? null;
          ledgerStore.recordAuditLog({
            actorId: reviewerId,
            targetId: provisioned.id,
            action: "KYC_AUTO_ACCOUNT_PROVISIONED",
            resource: "customer_accounts",
            metadata: {
              applicationId,
              userId: app.userId,
              currency: selectedCurrency,
              accountNumber: provisioned.accountNumber,
              ledgerAccountNumber
            }
          });
        }
      }
      this.store.markStepCompleted(applicationId, "COMPLETION", {
        activatedAt: /* @__PURE__ */ new Date(),
        simulatedCustomerAccountId: customerAccountId,
        simulatedLedgerAccountNumber: ledgerAccountNumber,
        autoProvisionedAccountNumber,
        currency: selectedCurrency
      });
    }
    const notifTitle = input.decision === "APPROVE" ? "KYC Approved & Account Ready" : input.decision === "REJECT" ? "KYC Application Rejected" : "Additional Information Requested";
    const notifMessage = input.decision === "APPROVE" ? autoProvisionedAccountNumber && selectedCurrency ? `Your identity verification is approved and your ${selectedCurrency} account (${autoProvisionedAccountNumber}) has been opened automatically.` : "Your Novara Financial KYC verification has been approved." : input.decision === "REJECT" ? `Your verification was not approved.${input.rejectionReason ? ` Reason: ${input.rejectionReason}` : ""}` : `Compliance review requires additional details: ${input.reviewNotes}`;
    notificationsService.create({
      userId: app.userId,
      category: "COMPLIANCE",
      title: notifTitle,
      message: notifMessage,
      referenceId: applicationId,
      referenceType: "ONBOARDING_APPLICATION"
    }).catch(() => {
    });
    this.logger.info(`Administrative review decision executed: ${targetStatus}`, {
      applicationId,
      reviewerId,
      reviewerRole
    });
    return this.formatApplicationDetails(applicationId);
  }
  /**
   * Get Application Status History
   */
  async getApplicationHistory(applicationId, requestingUserId, requestingRole) {
    const app = this.store.findApplicationById(applicationId);
    if (!app) {
      const error = new Error(`Application ${applicationId} not found.`);
      error.status = 404;
      throw error;
    }
    this.verifyAccess(app, requestingUserId, requestingRole);
    return this.store.getHistoryForApplication(applicationId);
  }
  /**
   * Helper to format detailed application response with completed steps, requirements, and documents
   */
  formatApplicationDetails(applicationId) {
    const app = this.store.findApplicationById(applicationId);
    const steps = this.store.getStepsForApplication(applicationId);
    const requirements = this.store.getRequirementsForApplication(applicationId);
    const documents = this.store.getSimulatedDocumentsForApplication(applicationId);
    const latestEligibility = this.store.getLatestEligibilityAssessment(applicationId);
    const completedSteps = steps.filter((s) => s.isCompleted).map((s) => s.stepName);
    const formattedReqs = requirements.map((r) => ({
      key: r.requirementKey,
      title: r.title,
      description: r.description,
      isSatisfied: r.isSatisfied,
      satisfiedAt: r.satisfiedAt ? r.satisfiedAt.toISOString() : null,
      rejectionReason: r.rejectionReason
    }));
    const formattedDocs = documents.map((d) => ({
      id: d.id,
      documentType: d.documentType,
      documentNumberMasked: d.documentNumberMasked,
      issuingCountry: d.issuingCountry,
      simulatedStorageRef: d.simulatedStorageRef,
      status: d.status,
      rejectionReason: d.rejectionReason,
      createdAt: d.createdAt.toISOString()
    }));
    const eligibilityResult = latestEligibility ? {
      isEligible: latestEligibility.isEligible,
      assessmentTier: latestEligibility.assessmentTier,
      approvedServices: latestEligibility.approvedServices,
      restrictedServices: latestEligibility.restrictedServices,
      missingRequirements: latestEligibility.missingRequirements,
      riskScore: latestEligibility.riskScore,
      notes: latestEligibility.notes || void 0,
      disclaimer: "NOTICE: This simulated eligibility assessment is generated strictly for development and testing demonstration. Novara Financial does not provide live banking services or make legal credit determinations in this environment."
    } : null;
    const sanitizedDraft = (() => {
      if (!app.profileDraft || typeof app.profileDraft !== "object") return app.profileDraft;
      const draft = { ...app.profileDraft };
      if (draft.kycFiles && typeof draft.kycFiles === "object") {
        const cleanFiles = {};
        for (const [k, v] of Object.entries(draft.kycFiles)) {
          if (v && typeof v === "object") {
            const { storedName: _ignored, ...rest } = v;
            cleanFiles[k] = rest;
          }
        }
        draft.kycFiles = cleanFiles;
      }
      return draft;
    })();
    return {
      id: app.id,
      userId: app.userId,
      customerType: app.customerType,
      market: app.market,
      currentStep: app.currentStep,
      status: app.status,
      targetTier: app.targetTier,
      selectedServices: app.selectedServices,
      profileDraft: sanitizedDraft,
      submittedAt: app.submittedAt ? app.submittedAt.toISOString() : null,
      reviewedAt: app.reviewedAt ? app.reviewedAt.toISOString() : null,
      reviewedBy: app.reviewedBy,
      reviewNotes: app.reviewNotes,
      rejectionReason: app.rejectionReason,
      expiresAt: app.expiresAt ? app.expiresAt.toISOString() : null,
      createdAt: app.createdAt.toISOString(),
      updatedAt: app.updatedAt.toISOString(),
      completedSteps,
      requirements: formattedReqs,
      simulatedDocuments: formattedDocs,
      eligibility: eligibilityResult
    };
  }
  getStore() {
    return this.store;
  }
};
var onboardingService = new OnboardingService();

// apps/api/src/onboarding/kyc-files.service.ts
import crypto11 from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
var MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
var UPLOAD_DIR = path.resolve(process.cwd(), ".novara-private", "kyc-uploads");
var EXT_BY_MIME = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "application/pdf": ".pdf"
};
var ALLOWED_MIMES_BY_KIND = {
  "identity-document": ["image/jpeg", "image/png", "image/webp", "application/pdf"],
  "passport-photo": ["image/jpeg", "image/png", "image/webp"]
};
var STAFF_ROLES = /* @__PURE__ */ new Set(["SUPER_ADMIN", "COMPLIANCE_OFFICER", "SUPPORT", "READ_ONLY_AUDITOR"]);
var EDIT_STAFF_ROLES = /* @__PURE__ */ new Set(["SUPER_ADMIN", "COMPLIANCE_OFFICER"]);
function detectMimeByMagicBytes(buf) {
  if (buf.length >= 3 && buf[0] === 255 && buf[1] === 216 && buf[2] === 255) {
    return "image/jpeg";
  }
  if (buf.length >= 8 && buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71 && buf[4] === 13 && buf[5] === 10 && buf[6] === 26 && buf[7] === 10) {
    return "image/png";
  }
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
    return "image/webp";
  }
  if (buf.length >= 5 && buf.toString("ascii", 0, 5) === "%PDF-") {
    return "application/pdf";
  }
  return null;
}
function sanitizeDisplayName(rawName, fallback) {
  if (!rawName) return fallback;
  let decoded = rawName;
  try {
    decoded = decodeURIComponent(rawName);
  } catch {
    decoded = rawName;
  }
  const base = decoded.replace(/[/\\]/g, "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (!base) return fallback;
  return base.slice(0, 120);
}
function resolveSafeFilePath(storedName) {
  if (!/^[a-f0-9-]+\.(jpg|png|webp|pdf)$/i.test(storedName)) {
    const err = new Error("Invalid stored file identifier.");
    err.status = 400;
    throw err;
  }
  const resolved = path.resolve(UPLOAD_DIR, storedName);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
    const err = new Error("Invalid file path.");
    err.status = 400;
    throw err;
  }
  return resolved;
}
function toPublicMetadata(meta) {
  return {
    id: meta.id,
    kind: meta.kind,
    originalName: meta.originalName,
    mimeType: meta.mimeType,
    sizeBytes: meta.sizeBytes,
    uploadedAt: meta.uploadedAt
  };
}
function getKycFilesMap(profileDraft) {
  if (!profileDraft || typeof profileDraft !== "object") return {};
  const raw = profileDraft.kycFiles;
  if (!raw || typeof raw !== "object") return {};
  return raw;
}
function isValidKycFileKind(value) {
  return value === "identity-document" || value === "passport-photo";
}
var KycFilesService = class {
  async ensureUploadDir() {
    await fs.mkdir(UPLOAD_DIR, { recursive: true, mode: 448 });
  }
  async saveFile(params) {
    const app = onboardingStore.findApplicationById(params.applicationId);
    if (!app) {
      const err = new Error(`Application ${params.applicationId} not found.`);
      err.status = 404;
      throw err;
    }
    const isOwner = app.userId === params.requestingUserId;
    const isEditorStaff = EDIT_STAFF_ROLES.has(params.requestingRole);
    if (!isOwner && !isEditorStaff) {
      const err = new Error("Access denied: You are not authorized to upload files for this application.");
      err.status = 403;
      throw err;
    }
    if (["APPROVED", "REJECTED"].includes(app.status)) {
      const err = new Error(`Cannot modify verification files for an application in status '${app.status}'.`);
      err.status = 400;
      throw err;
    }
    if (!Buffer.isBuffer(params.buffer) || params.buffer.length === 0) {
      const err = new Error("No file content received. Please choose a valid file.");
      err.status = 400;
      throw err;
    }
    if (params.buffer.length > MAX_FILE_SIZE_BYTES) {
      const err = new Error("File is too large. Maximum allowed size is 5 MB.");
      err.status = 413;
      throw err;
    }
    const detectedMime = detectMimeByMagicBytes(params.buffer);
    if (!detectedMime) {
      const err = new Error(
        params.kind === "passport-photo" ? "Unsupported file format. Upload a JPG, PNG, or WebP photo." : "Unsupported file format. Upload a JPG, PNG, WebP image, or PDF document."
      );
      err.status = 400;
      throw err;
    }
    const allowed = ALLOWED_MIMES_BY_KIND[params.kind];
    if (!allowed.includes(detectedMime)) {
      const err = new Error(
        params.kind === "passport-photo" ? "Passport-size photo must be a JPG, PNG, or WebP image." : "Identity document must be a JPG, PNG, WebP image, or PDF file."
      );
      err.status = 400;
      throw err;
    }
    if (params.declaredMimeType) {
      const normalizedDeclared = params.declaredMimeType.split(";")[0].trim().toLowerCase();
      if (normalizedDeclared !== detectedMime && !(normalizedDeclared === "image/jpg" && detectedMime === "image/jpeg")) {
        const err = new Error("File content does not match the declared file type.");
        err.status = 400;
        throw err;
      }
    }
    await this.ensureUploadDir();
    const ext = EXT_BY_MIME[detectedMime];
    const id = crypto11.randomUUID();
    const storedName = `${id}${ext}`;
    const fullPath = resolveSafeFilePath(storedName);
    await fs.writeFile(fullPath, params.buffer, { mode: 384 });
    const existingDraft = app.profileDraft && typeof app.profileDraft === "object" ? { ...app.profileDraft } : {};
    const existingFiles = { ...getKycFilesMap(existingDraft) };
    const previousFile = existingFiles[params.kind];
    const fallbackName = params.kind === "passport-photo" ? `passport-photo${ext}` : `identity-document${ext}`;
    const metadata = {
      id,
      kind: params.kind,
      originalName: sanitizeDisplayName(params.originalName, fallbackName),
      mimeType: detectedMime,
      sizeBytes: params.buffer.length,
      storedName,
      uploadedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    existingFiles[params.kind] = metadata;
    existingDraft.kycFiles = existingFiles;
    onboardingStore.updateApplication(params.applicationId, {
      profileDraft: existingDraft,
      status: app.status === "DRAFT" ? "IN_PROGRESS" : app.status
    });
    if (previousFile?.storedName && previousFile.storedName !== storedName) {
      try {
        await fs.unlink(resolveSafeFilePath(previousFile.storedName));
      } catch {
      }
    }
    return toPublicMetadata(metadata);
  }
  async readFile(params) {
    const app = onboardingStore.findApplicationById(params.applicationId);
    if (!app) {
      const err = new Error(`Application ${params.applicationId} not found.`);
      err.status = 404;
      throw err;
    }
    const isOwner = app.userId === params.requestingUserId;
    const isStaff = STAFF_ROLES.has(params.requestingRole);
    if (!isOwner && !isStaff) {
      const err = new Error("Access denied: You are not authorized to view files for this application.");
      err.status = 403;
      throw err;
    }
    const files = getKycFilesMap(app.profileDraft);
    const meta = files[params.kind];
    if (!meta) {
      const err = new Error("File not found.");
      err.status = 404;
      throw err;
    }
    const fullPath = resolveSafeFilePath(meta.storedName);
    let buffer;
    try {
      buffer = await fs.readFile(fullPath);
    } catch {
      const err = new Error("Stored file is no longer available. Please upload it again.");
      err.status = 404;
      throw err;
    }
    return { buffer, metadata: toPublicMetadata(meta) };
  }
  async deleteFile(params) {
    const app = onboardingStore.findApplicationById(params.applicationId);
    if (!app) {
      const err = new Error(`Application ${params.applicationId} not found.`);
      err.status = 404;
      throw err;
    }
    const isOwner = app.userId === params.requestingUserId;
    const isEditorStaff = EDIT_STAFF_ROLES.has(params.requestingRole);
    if (!isOwner && !isEditorStaff) {
      const err = new Error("Access denied: You are not authorized to remove files for this application.");
      err.status = 403;
      throw err;
    }
    if (["APPROVED", "REJECTED"].includes(app.status)) {
      const err = new Error(`Cannot modify verification files for an application in status '${app.status}'.`);
      err.status = 400;
      throw err;
    }
    const existingDraft = app.profileDraft && typeof app.profileDraft === "object" ? { ...app.profileDraft } : {};
    const existingFiles = { ...getKycFilesMap(existingDraft) };
    const previousFile = existingFiles[params.kind];
    if (previousFile) {
      delete existingFiles[params.kind];
      existingDraft.kycFiles = existingFiles;
      onboardingStore.updateApplication(params.applicationId, {
        profileDraft: existingDraft
      });
      try {
        await fs.unlink(resolveSafeFilePath(previousFile.storedName));
      } catch {
      }
    }
  }
};
var kycFilesService = new KycFilesService();

// apps/api/src/onboarding/onboarding.controller.ts
var OnboardingController = class {
  constructor(service = onboardingService) {
    this.service = service;
    this.createApplication = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Authentication required" });
          return;
        }
        const parsed = CreateApplicationInputSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: parsed.error.issues.map((i) => i.message).join(", "),
            error: "ValidationError"
          });
          return;
        }
        const application = await this.service.createOrResumeApplication(req.user.userId, parsed.data);
        const response = {
          success: true,
          data: application,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        };
        res.status(201).json(response);
      } catch (err) {
        next(err);
      }
    };
    this.getMyApplication = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Authentication required" });
          return;
        }
        const application = await this.service.getMyApplication(req.user.userId);
        const response = {
          success: true,
          data: application,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        };
        res.status(200).json(response);
      } catch (err) {
        next(err);
      }
    };
    this.getApplicationById = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Authentication required" });
          return;
        }
        const application = await this.service.getApplicationById(
          req.params.id,
          req.user.userId,
          req.user.role
        );
        const response = {
          success: true,
          data: application,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        };
        res.status(200).json(response);
      } catch (err) {
        next(err);
      }
    };
    this.updateDraft = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Authentication required" });
          return;
        }
        const parsed = UpdateApplicationDraftInputSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: parsed.error.issues.map((i) => i.message).join(", "),
            error: "ValidationError"
          });
          return;
        }
        const application = await this.service.updateDraft(
          req.params.id,
          req.user.userId,
          req.user.role,
          parsed.data
        );
        const response = {
          success: true,
          data: application,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        };
        res.status(200).json(response);
      } catch (err) {
        next(err);
      }
    };
    this.completeStep = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Authentication required" });
          return;
        }
        const stepName = req.params.step;
        const parsed = CompleteStepInputSchema.safeParse(req.body);
        const application = await this.service.completeStep(
          req.params.id,
          req.user.userId,
          req.user.role,
          stepName,
          parsed.success ? parsed.data.stepData : void 0
        );
        const response = {
          success: true,
          data: application,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        };
        res.status(200).json(response);
      } catch (err) {
        next(err);
      }
    };
    this.getRequirements = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Authentication required" });
          return;
        }
        const app = await this.service.getApplicationById(req.params.id, req.user.userId, req.user.role);
        const response = {
          success: true,
          data: { requirements: app.requirements },
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        };
        res.status(200).json(response);
      } catch (err) {
        next(err);
      }
    };
    this.submitApplication = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Authentication required" });
          return;
        }
        const application = await this.service.submitApplication(
          req.params.id,
          req.user.userId,
          req.user.role
        );
        const response = {
          success: true,
          data: application,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        };
        res.status(200).json(response);
      } catch (err) {
        next(err);
      }
    };
    this.getEligibility = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Authentication required" });
          return;
        }
        const assessment = await this.service.runEligibility(
          req.params.id,
          req.user.userId,
          req.user.role
        );
        const response = {
          success: true,
          data: assessment,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        };
        res.status(200).json(response);
      } catch (err) {
        next(err);
      }
    };
    this.processSimulatedVerification = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Authentication required" });
          return;
        }
        const parsed = SimulatedVerificationInputSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: parsed.error.issues.map((i) => i.message).join(", "),
            error: "ValidationError"
          });
          return;
        }
        const application = await this.service.processSimulatedVerification(
          req.params.id,
          req.user.userId,
          req.user.role,
          parsed.data
        );
        const response = {
          success: true,
          data: application,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        };
        res.status(200).json(response);
      } catch (err) {
        next(err);
      }
    };
    this.getApplicationHistory = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Authentication required" });
          return;
        }
        const history = await this.service.getApplicationHistory(
          req.params.id,
          req.user.userId,
          req.user.role
        );
        const response = {
          success: true,
          data: { history },
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        };
        res.status(200).json(response);
      } catch (err) {
        next(err);
      }
    };
    this.reviewApplication = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Authentication required" });
          return;
        }
        const parsed = ReviewApplicationInputSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: parsed.error.issues.map((i) => i.message).join(", "),
            error: "ValidationError"
          });
          return;
        }
        const application = await this.service.reviewApplication(
          req.params.id,
          req.user.userId,
          req.user.role,
          parsed.data
        );
        const response = {
          success: true,
          data: application,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        };
        res.status(200).json(response);
      } catch (err) {
        next(err);
      }
    };
    this.getMarkets = async (_req, res, next) => {
      try {
        const markets = getAllMarkets();
        const response = {
          success: true,
          data: markets,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        };
        res.status(200).json(response);
      } catch (err) {
        next(err);
      }
    };
    this.updateMyDraft = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Authentication required" });
          return;
        }
        const myApp = await this.service.getMyApplication(req.user.userId);
        const parsed = UpdateApplicationDraftInputSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: parsed.error.issues.map((i) => i.message).join(", "),
            error: "ValidationError"
          });
          return;
        }
        const application = await this.service.updateDraft(
          myApp.id,
          req.user.userId,
          req.user.role,
          parsed.data
        );
        res.status(200).json({
          success: true,
          data: application,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.completeMyStep = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Authentication required" });
          return;
        }
        const myApp = await this.service.getMyApplication(req.user.userId);
        const parsed = CompleteStepInputSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: parsed.error.issues.map((i) => i.message).join(", "),
            error: "ValidationError"
          });
          return;
        }
        const application = await this.service.completeStep(
          myApp.id,
          req.user.userId,
          req.user.role,
          req.params.step,
          parsed.data.stepData
        );
        res.status(200).json({
          success: true,
          data: application,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.processMySimulatedVerification = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Authentication required" });
          return;
        }
        const myApp = await this.service.getMyApplication(req.user.userId);
        const parsed = SimulatedVerificationInputSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: parsed.error.issues.map((i) => i.message).join(", "),
            error: "ValidationError"
          });
          return;
        }
        const result = await this.service.processSimulatedVerification(
          myApp.id,
          req.user.userId,
          req.user.role,
          parsed.data
        );
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getMyEligibility = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Authentication required" });
          return;
        }
        const myApp = await this.service.getMyApplication(req.user.userId);
        const eligibility = await this.service.runEligibility(
          myApp.id,
          req.user.userId,
          req.user.role
        );
        res.status(200).json({
          success: true,
          data: eligibility,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.submitMyApplication = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Authentication required" });
          return;
        }
        const myApp = await this.service.getMyApplication(req.user.userId);
        const application = await this.service.submitApplication(
          myApp.id,
          req.user.userId,
          req.user.role
        );
        res.status(200).json({
          success: true,
          data: application,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.uploadKycFile = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Authentication required" });
          return;
        }
        const kind = req.params.kind;
        if (!isValidKycFileKind(kind)) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid file type category.",
            error: "ValidationError"
          });
          return;
        }
        const fileMeta = await kycFilesService.saveFile({
          applicationId: req.params.id,
          kind,
          buffer: req.body,
          declaredMimeType: typeof req.headers["content-type"] === "string" ? req.headers["content-type"] : void 0,
          originalName: typeof req.headers["x-file-name"] === "string" ? req.headers["x-file-name"] : void 0,
          requestingUserId: req.user.userId,
          requestingRole: req.user.role
        });
        res.status(200).json({
          success: true,
          data: fileMeta,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getKycFile = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Authentication required" });
          return;
        }
        const kind = req.params.kind;
        if (!isValidKycFileKind(kind)) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid file type category.",
            error: "ValidationError"
          });
          return;
        }
        const { buffer, metadata } = await kycFilesService.readFile({
          applicationId: req.params.id,
          kind,
          requestingUserId: req.user.userId,
          requestingRole: req.user.role
        });
        const safeFilename = metadata.originalName.replace(/["\r\n]/g, "_");
        res.setHeader("Content-Type", metadata.mimeType);
        res.setHeader("Content-Length", String(buffer.length));
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Cache-Control", "private, max-age=300");
        res.setHeader("Content-Disposition", `inline; filename="${safeFilename}"`);
        res.status(200).send(buffer);
      } catch (err) {
        next(err);
      }
    };
    this.deleteKycFile = async (req, res, next) => {
      try {
        if (!req.user) {
          res.status(401).json({ success: false, statusCode: 401, message: "Authentication required" });
          return;
        }
        const kind = req.params.kind;
        if (!isValidKycFileKind(kind)) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid file type category.",
            error: "ValidationError"
          });
          return;
        }
        await kycFilesService.deleteFile({
          applicationId: req.params.id,
          kind,
          requestingUserId: req.user.userId,
          requestingRole: req.user.role
        });
        res.status(200).json({
          success: true,
          data: { deleted: true, kind },
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
  }
};

// apps/api/src/ledger/ledger.service.ts
var LedgerService = class {
  constructor(postingService = ledgerPostingService, store = ledgerStore) {
    this.postingService = postingService;
    this.store = store;
    this.logger = new StructuredLogger("LedgerService");
  }
  async postJournalEntry(input, actorId) {
    this.logger.info(`Received journal posting request: idempotencyKey=${input.idempotencyKey}`, {
      source: input.source,
      correlationId: input.correlationId,
      linesCount: input.lines?.length,
      actorId
    });
    const result = await this.postingService.postJournalEntry({
      ...input,
      actorId
    });
    return result;
  }
  async reverseJournalEntry(journalEntryId, reason, actorId, idempotencyKey) {
    this.logger.info(`Received journal reversal request: journalEntryId=${journalEntryId}`, {
      reason,
      actorId
    });
    const result = await this.postingService.reverseJournalEntry({
      journalEntryId,
      reason,
      actorId,
      idempotencyKey
    });
    return result;
  }
  getJournalEntryById(idOrNumber) {
    const details = this.postingService.getJournalEntryDetails(idOrNumber);
    if (!details) {
      const err = new Error(`Journal entry '${idOrNumber}' not found.`);
      err.status = 404;
      throw err;
    }
    return details;
  }
  listJournalEntries(filter) {
    return this.store.listJournalEntries(filter);
  }
  getAccountEntries(accountId, requestingUserId, requestingRole) {
    const account = this.store.findAccountById(accountId);
    if (!account) {
      const err = new Error(`Ledger account '${accountId}' not found.`);
      err.status = 404;
      throw err;
    }
    if (account.customerAccountId && requestingRole && ["INDIVIDUAL", "BUSINESS"].includes(requestingRole)) {
      if (!account.customerAccountId.includes(requestingUserId || "")) {
        const err = new Error("Access denied: You may only view entries for your own accounts.");
        err.status = 403;
        throw err;
      }
    }
    const lines = this.store.getLinesByAccountId(accountId);
    const enriched = lines.map((l) => {
      const entry = this.store.findJournalEntryById(l.journalEntryId);
      return {
        ...l,
        entryNumber: entry?.entryNumber,
        source: entry?.source,
        status: entry?.status,
        postedAt: entry?.postedAt
      };
    });
    return {
      account,
      entries: enriched
    };
  }
  getAccountBalance(accountId, requestingUserId, requestingRole) {
    const account = this.store.findAccountById(accountId);
    if (!account) {
      const err = new Error(`Ledger account '${accountId}' not found.`);
      err.status = 404;
      throw err;
    }
    if (account.customerAccountId && requestingRole && ["INDIVIDUAL", "BUSINESS"].includes(requestingRole)) {
      if (!account.customerAccountId.includes(requestingUserId || "")) {
        const err = new Error("Access denied: You may only view balance for your own accounts.");
        err.status = 403;
        throw err;
      }
    }
    const summary = this.postingService.getAccountBalance(accountId);
    return {
      account,
      balance: summary
    };
  }
  getTrialBalance(currency = "USD") {
    return this.postingService.getTrialBalance(currency);
  }
  listAccounts(filter) {
    const accounts = this.store.listAccounts(filter);
    return accounts.map((acc) => {
      const bal = this.postingService.getAccountBalance(acc.id);
      return {
        ...acc,
        balance: bal
      };
    });
  }
  getAuditHistory(filter) {
    return this.store.getAuditLogs(filter);
  }
  getReversalHistory(journalEntryId) {
    const original = this.store.findJournalEntryById(journalEntryId);
    if (!original) {
      const err = new Error(`Journal entry '${journalEntryId}' not found.`);
      err.status = 404;
      throw err;
    }
    const reversals = this.store.listJournalEntries({
      source: "REVERSAL",
      correlationId: original.correlationId
    });
    return {
      original,
      reversals: reversals.items
    };
  }
};
var ledgerService = new LedgerService();

// apps/api/src/ledger/ledger.controller.ts
var LedgerController = class {
  constructor(service = ledgerService) {
    this.service = service;
    this.postJournalEntry = async (req, res, next) => {
      try {
        const { entryNumber, idempotencyKey, source, description, correlationId, lines } = req.body;
        if (!idempotencyKey || !source || !description || !correlationId || !lines) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Missing required journal entry fields: idempotencyKey, source, description, correlationId, lines.",
            error: "BadRequest",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        const result = await this.service.postJournalEntry(
          {
            entryNumber,
            idempotencyKey,
            source,
            description,
            correlationId,
            lines
          },
          req.user?.userId
        );
        res.status(201).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.reverseJournalEntry = async (req, res, next) => {
      try {
        const { id } = req.params;
        const { reason, idempotencyKey } = req.body;
        if (!reason) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: "A clear reason is required to execute a journal entry reversal.",
            error: "BadRequest",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        const result = await this.service.reverseJournalEntry(id, reason, req.user?.userId, idempotencyKey);
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getJournalEntryById = async (req, res, next) => {
      try {
        const { id } = req.params;
        const result = this.service.getJournalEntryById(id);
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getReversalHistory = async (req, res, next) => {
      try {
        const { id } = req.params;
        const result = this.service.getReversalHistory(id);
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.listJournalEntries = async (req, res, next) => {
      try {
        const { status, source, correlationId, limit, offset } = req.query;
        const result = this.service.listJournalEntries({
          status,
          source,
          correlationId,
          limit: limit ? parseInt(limit, 10) : void 0,
          offset: offset ? parseInt(offset, 10) : void 0
        });
        res.status(200).json({
          success: true,
          data: result.items,
          total: result.total,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.listAccounts = async (req, res, next) => {
      try {
        const { currency, type } = req.query;
        const result = this.service.listAccounts({
          currency,
          type
        });
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getAccountEntries = async (req, res, next) => {
      try {
        const { id } = req.params;
        const result = this.service.getAccountEntries(id, req.user?.userId, req.user?.role);
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getAccountBalance = async (req, res, next) => {
      try {
        const { id } = req.params;
        const result = this.service.getAccountBalance(id, req.user?.userId, req.user?.role);
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getTrialBalance = async (req, res, next) => {
      try {
        const currency = req.query.currency || "USD";
        const result = this.service.getTrialBalance(currency);
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getAuditHistory = async (req, res, next) => {
      try {
        const { resource, targetId, limit } = req.query;
        const result = this.service.getAuditHistory({
          resource,
          targetId,
          limit: limit ? parseInt(limit, 10) : void 0
        });
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
  }
};
var ledgerController = new LedgerController();

// apps/api/src/accounts/accounts.controller.ts
var AccountsController = class {
  constructor(service = accountsService) {
    this.service = service;
    this.provisionAccount = async (req, res, next) => {
      try {
        const parsed = ProvisionAccountInputSchema.parse(req.body);
        const result = await this.service.provisionAccount(
          parsed,
          req.user.userId,
          req.user.role
        );
        res.status(201).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.listAccounts = async (req, res, next) => {
      try {
        const { customerId, currency, status, market, limit, offset } = req.query;
        const result = await this.service.listAccounts(
          {
            customerId,
            currency,
            status,
            market,
            limit: limit ? parseInt(limit, 10) : void 0,
            offset: offset ? parseInt(offset, 10) : void 0
          },
          req.user.userId,
          req.user.role
        );
        res.status(200).json({
          success: true,
          data: result,
          total: result.length,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getAccountById = async (req, res, next) => {
      try {
        const { id } = req.params;
        const result = await this.service.getAccountById(id, req.user.userId, req.user.role);
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getAccountHistory = async (req, res, next) => {
      try {
        const { id } = req.params;
        const result = await this.service.getAccountHistory(id, req.user.userId, req.user.role);
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.activateAccount = async (req, res, next) => {
      try {
        const { id } = req.params;
        const result = await this.service.activateAccount(id, req.user.userId, req.user.role);
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.restrictAccount = async (req, res, next) => {
      try {
        const { id } = req.params;
        const parsed = RestrictAccountInputSchema.parse(req.body);
        const result = await this.service.restrictAccount(
          id,
          parsed.reason,
          parsed.restrictionCode,
          req.user.userId,
          req.user.role
        );
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.liftRestriction = async (req, res, next) => {
      try {
        const { id } = req.params;
        const reason = req.body.reason || "Restriction lifted by authorized compliance officer";
        const result = await this.service.liftRestriction(id, reason, req.user.userId, req.user.role);
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.suspendAccount = async (req, res, next) => {
      try {
        const { id } = req.params;
        const parsed = SuspendAccountInputSchema.parse(req.body);
        const result = await this.service.suspendAccount(
          id,
          parsed.reason,
          req.user.userId,
          req.user.role
        );
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.unsuspendAccount = async (req, res, next) => {
      try {
        const { id } = req.params;
        const reason = req.body.reason || "Suspension lifted by authorized staff";
        const result = await this.service.unsuspendAccount(id, reason, req.user.userId, req.user.role);
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.closeAccount = async (req, res, next) => {
      try {
        const { id } = req.params;
        const parsed = CloseAccountInputSchema.parse(req.body);
        const result = await this.service.closeAccount(
          id,
          parsed.reason,
          req.user.userId,
          req.user.role
        );
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
  }
};
var accountsController = new AccountsController();

// apps/api/src/transfers/transfers.service.ts
import crypto13 from "node:crypto";
import Decimal7 from "decimal.js";

// apps/api/src/transfers/transfer.repository.ts
var InMemoryTransferRepository = class {
  constructor() {
    this.transfers = /* @__PURE__ */ new Map();
    this.idempotencyIndex = /* @__PURE__ */ new Map();
    // idempotencyKey -> transferId
    this.statusHistory = [];
    this.auditEvents = [];
    this.logger = new StructuredLogger("TransferRepository");
    this.warnEphemeralStorage();
  }
  warnEphemeralStorage() {
    const isProd = process.env.NODE_ENV === "production" && process.env.ALLOW_IN_MEMORY_REPO !== "true";
    if (isProd) {
      this.logger.error(
        "CRITICAL SECURITY WARNING: InMemoryTransferRepository instantiated in PRODUCTION environment. Transfer records will not persist across restarts!",
        { nodeEnv: process.env.NODE_ENV }
      );
    } else {
      this.logger.info(
        "TransferRepository initialized in Development In-Memory mode. Note: Database remediation deferred for Prompt 07.",
        { deferredPrismaRemediation: true, storageType: "IN_MEMORY_EPHEMERAL" }
      );
    }
  }
  isEphemeral() {
    return true;
  }
  clearForTesting() {
    this.transfers.clear();
    this.idempotencyIndex.clear();
    this.statusHistory.length = 0;
    this.auditEvents.length = 0;
  }
  async save(transfer) {
    this.transfers.set(transfer.id, { ...transfer });
    if (transfer.idempotencyKey) {
      this.idempotencyIndex.set(transfer.idempotencyKey, transfer.id);
    }
    return { ...transfer };
  }
  async findById(id) {
    const item = this.transfers.get(id);
    return item ? { ...item } : null;
  }
  async findByReference(reference) {
    for (const item of this.transfers.values()) {
      if (item.reference === reference) {
        return { ...item };
      }
    }
    return null;
  }
  async findByIdempotencyKey(key) {
    const id = this.idempotencyIndex.get(key);
    if (!id) return null;
    return this.findById(id);
  }
  async list(filter) {
    let result = Array.from(this.transfers.values());
    if (filter?.customerId) {
      result = result.filter(
        (t) => t.sourceCustomerId === filter.customerId || t.destinationCustomerId === filter.customerId
      );
    }
    if (filter?.accountId) {
      result = result.filter(
        (t) => t.sourceAccountId === filter.accountId || t.destinationAccountId === filter.accountId
      );
    }
    if (filter?.currency) {
      result = result.filter((t) => t.currency === filter.currency);
    }
    if (filter?.status) {
      result = result.filter((t) => t.status === filter.status);
    }
    result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const offset = filter?.offset ?? 0;
    const limit = filter?.limit ?? 50;
    return result.slice(offset, offset + limit);
  }
  async recordStatusHistory(record) {
    this.statusHistory.push({ ...record });
  }
  async getStatusHistory(transferId) {
    return this.statusHistory.filter((h) => h.transferId === transferId).sort((a, b) => new Date(a.changedAt).getTime() - new Date(b.changedAt).getTime());
  }
  async recordAuditEvent(event) {
    this.auditEvents.push({ ...event });
  }
  async getAuditEvents(transferId, limit = 50) {
    let list = this.auditEvents;
    if (transferId) {
      list = list.filter((e) => e.transferId === transferId);
    }
    return list.slice(-limit).reverse();
  }
};
var DynamicTransferRepository = class {
  get repo() {
    return repositoryFactory.createTransferRepository(inMemoryTransferRepository);
  }
  save(transfer) {
    return this.repo.save(transfer);
  }
  findById(id) {
    return this.repo.findById(id);
  }
  findByReference(reference) {
    return this.repo.findByReference(reference);
  }
  findByIdempotencyKey(key) {
    return this.repo.findByIdempotencyKey(key);
  }
  list(filter) {
    return this.repo.list(filter);
  }
  recordStatusHistory(record) {
    return this.repo.recordStatusHistory(record);
  }
  getStatusHistory(transferId) {
    return this.repo.getStatusHistory(transferId);
  }
  recordAuditEvent(event) {
    return this.repo.recordAuditEvent(event);
  }
  getAuditEvents(transferId, limit) {
    return this.repo.getAuditEvents(transferId, limit);
  }
  clearForTesting() {
    this.repo.clearForTesting();
  }
  isEphemeral() {
    return this.repo.isEphemeral();
  }
};
var inMemoryTransferRepository = new InMemoryTransferRepository();
var transferRepository = new DynamicTransferRepository();

// apps/api/src/transfers/transfers.types.ts
var TransferDomainError = class extends Error {
  constructor(message, status = 400, error = "TransferDomainError") {
    super(message);
    this.name = error;
    this.status = status;
    this.error = error;
    Object.setPrototypeOf(this, new.target.prototype);
  }
};
var InsufficientFundsError = class extends TransferDomainError {
  constructor(available, requested, currency) {
    super(
      `Insufficient available funds. Available balance is ${available} ${currency}, but transfer request requires ${requested} ${currency}. Overdrafts are strictly prohibited.`,
      400,
      "InsufficientFundsError"
    );
  }
};
var CrossCurrencyTransferNotSupportedError = class extends TransferDomainError {
  constructor(sourceCurrency, destCurrency) {
    super(
      `Cross-currency transfer from ${sourceCurrency} to ${destCurrency} is not supported in this milestone. Internal transfers are restricted to same-currency transactions only.`,
      400,
      "CrossCurrencyTransferNotSupportedError"
    );
  }
};
var SelfTransferProhibitedError = class extends TransferDomainError {
  constructor(accountNumber) {
    super(
      `Self-transfer to the same account (${accountNumber}) is prohibited. Source and destination accounts must be distinct.`,
      400,
      "SelfTransferProhibitedError"
    );
  }
};
var SourceAccountInactiveError = class extends TransferDomainError {
  constructor(accountId, status, reason) {
    super(
      `Cannot initiate transfer from account '${accountId}' because it is in status '${status}'.${reason ? ` Reason: ${reason}.` : ""} Only ACTIVE accounts can initiate outbound transfers.`,
      400,
      "SourceAccountInactiveError"
    );
  }
};
var DestinationAccountInactiveError = class extends TransferDomainError {
  constructor(accountNumber, status, reason) {
    super(
      `Cannot execute transfer to destination account '${accountNumber}' because it is in status '${status}'.${reason ? ` Reason: ${reason}.` : ""} Inactive or suspended accounts cannot receive inbound transfers.`,
      400,
      "DestinationAccountInactiveError"
    );
  }
};
var TransferAccountNotFoundError = class extends TransferDomainError {
  constructor(identifier) {
    super(`Account '${identifier}' was not found.`, 404, "TransferAccountNotFoundError");
  }
};
var UnauthorizedTransferError = class extends TransferDomainError {
  constructor(message = "Access denied: You may only initiate transfers from accounts that you own.") {
    super(message, 403, "UnauthorizedTransferError");
  }
};
var TransferLimitExceededError = class extends TransferDomainError {
  constructor(amount, limit, currency) {
    super(
      `Single transfer amount of ${amount} ${currency} exceeds the maximum single-transaction limit of ${limit} ${currency}.`,
      400,
      "TransferLimitExceededError"
    );
  }
};
var InvalidTransferAmountError = class extends TransferDomainError {
  constructor(message) {
    super(message, 400, "InvalidTransferAmountError");
  }
};

// apps/api/src/notifications/outbox.service.ts
import crypto12 from "node:crypto";
var NotificationOutboxService = class {
  constructor() {
    this.logger = new StructuredLogger("NotificationOutboxService");
    this.memoryOutbox = /* @__PURE__ */ new Map();
    this.maxRetries = 3;
  }
  /**
   * Enqueue an event into the transactional outbox.
   * If a transaction client (Prisma Tx) is passed, writes atomically within that transaction.
   * Duplicate eventIds are ignored gracefully (Idempotency).
   */
  async queueEvent(params, txClient) {
    const client = txClient || (databaseService.connectionState ? databaseService.prisma : null);
    const now = /* @__PURE__ */ new Date();
    const id = crypto12.randomUUID();
    const record = {
      id,
      eventId: params.eventId,
      eventType: params.eventType,
      userId: params.userId,
      category: params.category,
      title: params.title,
      message: params.message,
      referenceId: params.referenceId || null,
      referenceType: params.referenceType || null,
      metadata: params.metadata || null,
      status: "PENDING",
      retryCount: 0,
      lastError: null,
      createdAt: now.toISOString(),
      processedAt: null
    };
    if (client) {
      try {
        const created = await client.notificationOutbox.create({
          data: {
            id,
            eventId: params.eventId,
            eventType: params.eventType,
            userId: params.userId,
            category: params.category,
            title: params.title,
            message: params.message,
            referenceId: params.referenceId || null,
            referenceType: params.referenceType || null,
            metadata: params.metadata || void 0,
            status: "PENDING",
            retryCount: 0
          }
        });
        const mapped = {
          id: created.id,
          eventId: created.eventId,
          eventType: created.eventType,
          userId: created.userId,
          category: created.category,
          title: created.title,
          message: created.message,
          referenceId: created.referenceId,
          referenceType: created.referenceType,
          metadata: created.metadata,
          status: created.status,
          retryCount: created.retryCount,
          lastError: created.lastError,
          createdAt: created.createdAt.toISOString(),
          processedAt: created.processedAt ? created.processedAt.toISOString() : null
        };
        this.memoryOutbox.set(params.eventId, mapped);
        return mapped;
      } catch (err) {
        if (err.code === "P2002" || err.message?.includes("event_id")) {
          this.logger.info(`Duplicate outbox event suppressed: ${params.eventId}`);
          return this.memoryOutbox.get(params.eventId) || null;
        }
        this.logger.warn(`Failed to persist outbox event in database, saving to memory: ${err.message}`);
      }
    }
    if (this.memoryOutbox.has(params.eventId)) {
      this.logger.info(`Duplicate outbox event suppressed in memory: ${params.eventId}`);
      return this.memoryOutbox.get(params.eventId);
    }
    this.memoryOutbox.set(params.eventId, record);
    return record;
  }
  /**
   * Process pending outbox events and convert them to persistent in-app notifications
   */
  async processPending(limit = 20) {
    let pendingEvents = [];
    if (databaseService.connectionState) {
      try {
        const items = await databaseService.prisma.notificationOutbox.findMany({
          where: { status: "PENDING" },
          take: limit,
          orderBy: { createdAt: "asc" }
        });
        pendingEvents = items.map((i) => ({
          id: i.id,
          eventId: i.eventId,
          eventType: i.eventType,
          userId: i.userId,
          category: i.category,
          title: i.title,
          message: i.message,
          referenceId: i.referenceId,
          referenceType: i.referenceType,
          metadata: i.metadata,
          status: i.status,
          retryCount: i.retryCount,
          lastError: i.lastError,
          createdAt: i.createdAt.toISOString(),
          processedAt: i.processedAt ? i.processedAt.toISOString() : null
        }));
      } catch (err) {
        this.logger.warn(`Failed to read pending outbox items from database: ${err.message}`);
      }
    }
    if (pendingEvents.length === 0) {
      pendingEvents = Array.from(this.memoryOutbox.values()).filter((e) => e.status === "PENDING").slice(0, limit);
    }
    let processed = 0;
    let failed = 0;
    for (const event of pendingEvents) {
      try {
        await notificationsService.create({
          userId: event.userId,
          category: event.category,
          title: event.title,
          message: event.message,
          referenceId: event.referenceId,
          referenceType: event.referenceType,
          metadata: event.metadata
        });
        const now = /* @__PURE__ */ new Date();
        event.status = "PROCESSED";
        event.processedAt = now.toISOString();
        if (databaseService.connectionState) {
          try {
            await databaseService.prisma.notificationOutbox.update({
              where: { id: event.id },
              data: {
                status: "PROCESSED",
                processedAt: now
              }
            });
          } catch (dbErr) {
            this.logger.warn(`Failed to update outbox event to PROCESSED in DB: ${dbErr.message}`);
          }
        }
        this.memoryOutbox.set(event.eventId, event);
        processed++;
      } catch (err) {
        failed++;
        event.retryCount += 1;
        event.lastError = err.message || "Unknown processing error";
        if (event.retryCount >= this.maxRetries) {
          event.status = "FAILED";
        }
        if (databaseService.connectionState) {
          try {
            await databaseService.prisma.notificationOutbox.update({
              where: { id: event.id },
              data: {
                status: event.status,
                retryCount: event.retryCount,
                lastError: event.lastError
              }
            });
          } catch (dbErr) {
            this.logger.warn(`Failed to update outbox error in DB: ${dbErr.message}`);
          }
        }
        this.memoryOutbox.set(event.eventId, event);
      }
    }
    return { processed, failed };
  }
  /**
   * Reset failed events to PENDING so they can be retried
   */
  async retryFailed() {
    let retried = 0;
    if (databaseService.connectionState) {
      try {
        const updateResult = await databaseService.prisma.notificationOutbox.updateMany({
          where: { status: "FAILED" },
          data: {
            status: "PENDING",
            retryCount: 0,
            lastError: null
          }
        });
        retried = updateResult.count;
      } catch (err) {
        this.logger.warn(`Failed to retry outbox events in DB: ${err.message}`);
      }
    }
    for (const event of this.memoryOutbox.values()) {
      if (event.status === "FAILED") {
        event.status = "PENDING";
        event.retryCount = 0;
        event.lastError = null;
        retried++;
      }
    }
    return retried;
  }
  /**
   * Check status of an event by eventId
   */
  async getEventByEventId(eventId) {
    if (databaseService.connectionState) {
      try {
        const item = await databaseService.prisma.notificationOutbox.findUnique({
          where: { eventId }
        });
        if (item) {
          return {
            id: item.id,
            eventId: item.eventId,
            eventType: item.eventType,
            userId: item.userId,
            category: item.category,
            title: item.title,
            message: item.message,
            referenceId: item.referenceId,
            referenceType: item.referenceType,
            metadata: item.metadata,
            status: item.status,
            retryCount: item.retryCount,
            lastError: item.lastError,
            createdAt: item.createdAt.toISOString(),
            processedAt: item.processedAt ? item.processedAt.toISOString() : null
          };
        }
      } catch (err) {
        this.logger.warn(`Failed to fetch outbox event from DB: ${err.message}`);
      }
    }
    return this.memoryOutbox.get(eventId) || null;
  }
  clearForTesting() {
    this.memoryOutbox.clear();
  }
};
var notificationOutboxService = new NotificationOutboxService();

// apps/api/src/transfers/transfers.service.ts
var MAX_SINGLE_TRANSFER_LIMIT = "50000.0000";
var TransfersService = class _TransfersService {
  constructor(repository = transferRepository, accountRepo = customerAccountRepository, ledgerService2 = ledgerProvisioningService, postingService = ledgerPostingService) {
    this.repository = repository;
    this.accountRepo = accountRepo;
    this.ledgerService = ledgerService2;
    this.postingService = postingService;
    this.logger = new StructuredLogger("TransfersService");
  }
  /**
   * Helper to verify staff permissions
   */
  isStaffRole(role) {
    return [
      "SUPER_ADMIN",
      "COMPLIANCE_OFFICER",
      "FINANCE_OPERATOR",
      "READ_ONLY_AUDITOR",
      "SUPPORT"
    ].includes(role);
  }
  /**
   * Resolve and validate destination account
   */
  async resolveDestinationAccount(destinationAccountId, destinationAccountNumber) {
    let dest = null;
    if (destinationAccountId) {
      dest = await this.accountRepo.findById(destinationAccountId);
    } else if (destinationAccountNumber) {
      dest = await this.accountRepo.findByAccountNumber(destinationAccountNumber);
    }
    if (!dest) {
      throw new TransferAccountNotFoundError(
        destinationAccountNumber || destinationAccountId || "Destination Account"
      );
    }
    return dest;
  }
  /**
   * Pre-flight preview of a transfer without executing transactions
   */
  async previewTransfer(params, actorId, actorRole) {
    const sourceAccount = await this.accountRepo.findById(params.sourceAccountId);
    if (!sourceAccount) {
      throw new TransferAccountNotFoundError(params.sourceAccountId);
    }
    if (!this.isStaffRole(actorRole) && sourceAccount.customerId !== actorId) {
      throw new UnauthorizedTransferError("Access denied: You may only preview transfers from your own accounts.");
    }
    if (sourceAccount.status !== "ACTIVE") {
      throw new SourceAccountInactiveError(
        sourceAccount.id,
        sourceAccount.status,
        sourceAccount.restrictionReason || sourceAccount.suspendedReason
      );
    }
    const destinationAccount = await this.resolveDestinationAccount(
      params.destinationAccountId,
      params.destinationAccountNumber
    );
    if (destinationAccount.id === sourceAccount.id) {
      throw new SelfTransferProhibitedError(sourceAccount.accountNumber);
    }
    if (destinationAccount.status === "CLOSED" || destinationAccount.status === "SUSPENDED") {
      throw new DestinationAccountInactiveError(
        destinationAccount.accountNumber,
        destinationAccount.status,
        destinationAccount.closedReason || destinationAccount.suspendedReason
      );
    }
    if (sourceAccount.currency !== destinationAccount.currency) {
      throw new CrossCurrencyTransferNotSupportedError(
        sourceAccount.currency,
        destinationAccount.currency
      );
    }
    let decAmount;
    try {
      decAmount = new Decimal7(params.amount);
      if (decAmount.isNegative() || decAmount.isZero() || decAmount.isNaN()) {
        throw new InvalidTransferAmountError("Transfer amount must be strictly greater than 0.0000.");
      }
    } catch (e) {
      throw new InvalidTransferAmountError(e.message || "Invalid transfer amount format.");
    }
    const sourceBal = await this.ledgerService.getDerivedBalance(sourceAccount.ledgerAccountId);
    const destBal = await this.ledgerService.getDerivedBalance(destinationAccount.ledgerAccountId);
    const available = new Decimal7(sourceBal.netBalance);
    const isSufficient = available.greaterThanOrEqualTo(decAmount);
    const totalDebited = decAmount.toFixed(4);
    const projectedSender = available.minus(decAmount).toFixed(4);
    const projectedReceiver = new Decimal7(destBal.netBalance).plus(decAmount).toFixed(4);
    return {
      isEligible: isSufficient,
      sourceAccount: {
        id: sourceAccount.id,
        accountNumber: sourceAccount.accountNumber,
        currency: sourceAccount.currency,
        currentBalance: sourceBal.netBalance,
        availableBalance: sourceBal.netBalance,
        isSufficient
      },
      destinationAccount: {
        id: destinationAccount.id,
        accountNumber: destinationAccount.accountNumber,
        currency: destinationAccount.currency,
        customerMaskedName: `Customer ${destinationAccount.customerId.slice(-6)}`
      },
      transferAmount: decAmount.toFixed(4),
      currency: sourceAccount.currency,
      feeAmount: "0.0000",
      totalDebited,
      projectedSenderBalance: projectedSender,
      projectedReceiverBalance: projectedReceiver,
      ledgerLinesPreview: [
        {
          accountType: "LIABILITY (Sender)",
          accountName: `Customer Liability: ${sourceAccount.accountNumber}`,
          direction: "DEBIT",
          amount: decAmount.toFixed(4),
          currency: sourceAccount.currency
        },
        {
          accountType: "LIABILITY (Receiver)",
          accountName: `Customer Liability: ${destinationAccount.accountNumber}`,
          direction: "CREDIT",
          amount: decAmount.toFixed(4),
          currency: destinationAccount.currency
        }
      ]
    };
  }
  static {
    this.accountLocks = /* @__PURE__ */ new Map();
  }
  async acquireAccountLock(lockKey, action) {
    while (_TransfersService.accountLocks.has(lockKey)) {
      await _TransfersService.accountLocks.get(lockKey);
    }
    let resolveLock;
    const lockPromise = new Promise((resolve) => {
      resolveLock = resolve;
    });
    _TransfersService.accountLocks.set(lockKey, lockPromise);
    try {
      return await action();
    } finally {
      _TransfersService.accountLocks.delete(lockKey);
      resolveLock();
    }
  }
  /**
   * Execute a same-currency internal transfer atomically
   */
  async initiateTransfer(params, actorId, actorRole) {
    const idempotencyKey = params.idempotencyKey || `idemp-${crypto13.randomUUID()}`;
    return this.acquireAccountLock(params.sourceAccountId, async () => {
      const existingTransfer = await this.repository.findByIdempotencyKey(idempotencyKey);
      if (existingTransfer) {
        this.logger.info(`Idempotent replay detected for key '${idempotencyKey}'`, {
          transferId: existingTransfer.id,
          reference: existingTransfer.reference
        });
        const sourceAccount2 = await this.accountRepo.findById(existingTransfer.sourceAccountId);
        const sourceBal = sourceAccount2 ? await this.ledgerService.getDerivedBalance(sourceAccount2.ledgerAccountId) : { totalDebits: "0", totalCredits: "0", netBalance: "0.0000", currency: existingTransfer.currency };
        const lines = existingTransfer.journalEntryId ? ledgerStore.getLinesByJournalEntryId(existingTransfer.journalEntryId) : [];
        return {
          transfer: existingTransfer,
          sourceBalance: sourceBal,
          journalEntry: {
            id: existingTransfer.journalEntryId || "",
            entryNumber: existingTransfer.reference,
            status: "POSTED",
            lines: lines.map((l) => ({
              ledgerAccountId: l.ledgerAccountId,
              direction: l.direction,
              amount: l.amount,
              currency: l.currency,
              description: l.description ?? void 0
            }))
          }
        };
      }
      const sourceAccount = await this.accountRepo.findById(params.sourceAccountId);
      if (!sourceAccount) {
        throw new TransferAccountNotFoundError(params.sourceAccountId);
      }
      const isStaff = ["SUPER_ADMIN", "FINANCE_OPERATOR"].includes(actorRole);
      if (!isStaff && sourceAccount.customerId !== actorId) {
        throw new UnauthorizedTransferError("Access denied: You may only initiate transfers from accounts that you own.");
      }
      if (sourceAccount.status !== "ACTIVE") {
        throw new SourceAccountInactiveError(
          sourceAccount.id,
          sourceAccount.status,
          sourceAccount.restrictionReason || sourceAccount.suspendedReason
        );
      }
      const destinationAccount = await this.resolveDestinationAccount(
        params.destinationAccountId,
        params.destinationAccountNumber
      );
      if (destinationAccount.id === sourceAccount.id) {
        throw new SelfTransferProhibitedError(sourceAccount.accountNumber);
      }
      if (destinationAccount.status === "CLOSED" || destinationAccount.status === "SUSPENDED") {
        throw new DestinationAccountInactiveError(
          destinationAccount.accountNumber,
          destinationAccount.status,
          destinationAccount.closedReason || destinationAccount.suspendedReason
        );
      }
      if (sourceAccount.currency !== destinationAccount.currency) {
        throw new CrossCurrencyTransferNotSupportedError(
          sourceAccount.currency,
          destinationAccount.currency
        );
      }
      if (sourceAccount.currency !== params.currency) {
        throw new InvalidTransferAmountError(
          `Transfer currency '${params.currency}' does not match source account currency '${sourceAccount.currency}'.`
        );
      }
      let decAmount;
      try {
        decAmount = new Decimal7(params.amount);
        if (decAmount.isNegative() || decAmount.isZero() || decAmount.isNaN()) {
          throw new InvalidTransferAmountError("Transfer amount must be strictly greater than 0.0000.");
        }
        if (decAmount.greaterThan(new Decimal7(MAX_SINGLE_TRANSFER_LIMIT))) {
          throw new TransferLimitExceededError(
            decAmount.toFixed(4),
            MAX_SINGLE_TRANSFER_LIMIT,
            sourceAccount.currency
          );
        }
      } catch (e) {
        if (e instanceof TransferDomainError) throw e;
        throw new InvalidTransferAmountError(e.message || "Invalid transfer amount.");
      }
      const formattedAmount = decAmount.toFixed(4);
      if (!sourceAccount.ledgerAccountId && this.ledgerService.getLinkedLedgerAccount) {
        const linked = this.ledgerService.getLinkedLedgerAccount(sourceAccount.id);
        if (linked) {
          sourceAccount.ledgerAccountId = linked.ledgerAccountId;
        }
      }
      if (!destinationAccount.ledgerAccountId && this.ledgerService.getLinkedLedgerAccount) {
        const linked = this.ledgerService.getLinkedLedgerAccount(destinationAccount.id);
        if (linked) {
          destinationAccount.ledgerAccountId = linked.ledgerAccountId;
        }
      }
      const currentSourceBal = await this.ledgerService.getDerivedBalance(sourceAccount.ledgerAccountId);
      const available = new Decimal7(currentSourceBal.netBalance);
      if (available.lessThan(decAmount)) {
        throw new InsufficientFundsError(
          available.toFixed(4),
          formattedAmount,
          sourceAccount.currency
        );
      }
      const transferId = `trf-${crypto13.randomUUID()}`;
      const todayStr = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10).replace(/-/g, "");
      const randHex = crypto13.randomBytes(3).toString("hex").toUpperCase();
      const reference = `TRF-${todayStr}-${randHex}`;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const memo = params.description || `Internal transfer to ${destinationAccount.accountNumber}`;
      const journalResult = await this.postingService.postJournalEntry({
        idempotencyKey: `ledger-${idempotencyKey}`,
        source: "DOMESTIC_TRANSFER",
        description: `Internal Transfer [${reference}]: ${sourceAccount.accountNumber} -> ${destinationAccount.accountNumber}`,
        correlationId: transferId,
        actorId,
        lines: [
          {
            ledgerAccountId: sourceAccount.ledgerAccountId,
            direction: "DEBIT",
            amount: formattedAmount,
            currency: sourceAccount.currency,
            description: `Internal transfer debit to ${destinationAccount.accountNumber} (${memo})`
          },
          {
            ledgerAccountId: destinationAccount.ledgerAccountId,
            direction: "CREDIT",
            amount: formattedAmount,
            currency: destinationAccount.currency,
            description: `Internal transfer credit from ${sourceAccount.accountNumber} (${memo})`
          }
        ]
      });
      const newTransfer = {
        id: transferId,
        reference,
        idempotencyKey,
        sourceAccountId: sourceAccount.id,
        sourceAccountNumber: sourceAccount.accountNumber,
        sourceCustomerId: sourceAccount.customerId,
        destinationAccountId: destinationAccount.id,
        destinationAccountNumber: destinationAccount.accountNumber,
        destinationCustomerId: destinationAccount.customerId,
        amount: formattedAmount,
        currency: sourceAccount.currency,
        feeAmount: "0.0000",
        status: "COMPLETED",
        journalEntryId: journalResult.id,
        description: memo,
        failureReason: null,
        createdAt: nowIso,
        completedAt: nowIso,
        disclaimer: "Simulated internal transfer for testing and demonstration. No real banking network or fund transfer occurred."
      };
      await this.repository.save(newTransfer);
      await this.repository.recordStatusHistory({
        id: `tsh-${crypto13.randomUUID()}`,
        transferId,
        fromStatus: "INITIATED",
        toStatus: "COMPLETED",
        reason: "Atomic double-entry ledger posting successful",
        changedBy: actorId,
        changedAt: nowIso
      });
      await this.repository.recordAuditEvent({
        id: `taud-${crypto13.randomUUID()}`,
        transferId,
        actorId,
        action: "TRANSFER_COMPLETED",
        reason: `Transferred ${formattedAmount} ${sourceAccount.currency} from ${sourceAccount.accountNumber} to ${destinationAccount.accountNumber}`,
        metadata: {
          reference,
          journalEntryId: journalResult.id,
          entryNumber: journalResult.entryNumber,
          sourceAccountId: sourceAccount.id,
          destinationAccountId: destinationAccount.id
        },
        timestamp: nowIso
      });
      this.logger.info(`Transfer ${transferId} [${reference}] completed successfully`, {
        transferId,
        reference,
        amount: formattedAmount,
        currency: sourceAccount.currency,
        journalEntryId: journalResult.id
      });
      await notificationOutboxService.queueEvent({
        eventId: `evt-trf-sent-${transferId}`,
        eventType: "TRANSFER_COMPLETED",
        userId: sourceAccount.customerId,
        category: "TRANSFER",
        title: "Transfer Completed",
        message: `Successfully transferred ${formattedAmount} ${sourceAccount.currency} to ${destinationAccount.accountNumber}.`,
        referenceId: transferId,
        referenceType: "TRANSFER"
      }).catch(() => null);
      if (destinationAccount.customerId && destinationAccount.customerId !== sourceAccount.customerId) {
        await notificationOutboxService.queueEvent({
          eventId: `evt-trf-recv-${transferId}`,
          eventType: "FUNDS_RECEIVED",
          userId: destinationAccount.customerId,
          category: "TRANSFER",
          title: "Funds Received",
          message: `Received ${formattedAmount} ${sourceAccount.currency} from ${sourceAccount.accountNumber}.`,
          referenceId: transferId,
          referenceType: "TRANSFER"
        }).catch(() => null);
      }
      notificationOutboxService.processPending().catch(() => {
      });
      const updatedSourceBal = await this.ledgerService.getDerivedBalance(sourceAccount.ledgerAccountId);
      const updatedDestBal = await this.ledgerService.getDerivedBalance(destinationAccount.ledgerAccountId);
      return {
        transfer: newTransfer,
        sourceBalance: updatedSourceBal,
        destinationBalance: updatedDestBal,
        journalEntry: {
          id: journalResult.id,
          entryNumber: journalResult.entryNumber,
          status: journalResult.status,
          lines: journalResult.lines.map((l) => ({
            ledgerAccountId: l.ledgerAccountId,
            direction: l.direction,
            amount: l.amount,
            currency: l.currency,
            description: l.description ?? void 0
          }))
        }
      };
    });
  }
  /**
   * Get single transfer details with ownership check
   */
  async getTransferById(transferId, actorId, actorRole) {
    const transfer = await this.repository.findById(transferId);
    if (!transfer) {
      throw new TransferDomainError(`Transfer '${transferId}' was not found.`, 404, "TransferNotFoundError");
    }
    if (!this.isStaffRole(actorRole)) {
      const isParty = transfer.sourceCustomerId === actorId || transfer.destinationCustomerId === actorId;
      if (!isParty) {
        throw new UnauthorizedTransferError("Access denied: You may only view transfers for your own accounts.");
      }
    }
    const journalLines = transfer.journalEntryId ? ledgerStore.getLinesByJournalEntryId(transfer.journalEntryId) : [];
    return {
      ...transfer,
      journalLines
    };
  }
  /**
   * List transfers with customer ownership filtering
   */
  async listTransfers(filter, actorId, actorRole) {
    const effectiveFilter = { ...filter };
    if (!this.isStaffRole(actorRole)) {
      effectiveFilter.customerId = actorId;
    }
    return this.repository.list(effectiveFilter);
  }
  /**
   * Get transfer history and audit trail
   */
  async getTransferHistory(transferId, actorId, actorRole) {
    const transfer = await this.repository.findById(transferId);
    if (!transfer) {
      throw new TransferDomainError(`Transfer '${transferId}' was not found.`, 404, "TransferNotFoundError");
    }
    if (!this.isStaffRole(actorRole)) {
      const isParty = transfer.sourceCustomerId === actorId || transfer.destinationCustomerId === actorId;
      if (!isParty) {
        throw new UnauthorizedTransferError("Access denied: You may only view history for your own transfers.");
      }
    }
    const [statusHistory, auditEvents] = await Promise.all([
      this.repository.getStatusHistory(transferId),
      this.repository.getAuditEvents(transferId)
    ]);
    return { statusHistory, auditEvents };
  }
};
var transfersService = new TransfersService();

// apps/api/src/transfers/fx-conversion.service.ts
import crypto14 from "node:crypto";
import Decimal8 from "decimal.js";
var RATES_PER_USD = {
  USD: "1",
  BRL: "5.85",
  XAF: "615"
};
var CLEARING_ACCOUNTS = {
  USD: "asset-fx-clearing-usd",
  BRL: "asset-fx-clearing-brl",
  XAF: "asset-fx-clearing-xaf"
};
var CURRENCY_DECIMALS = {
  USD: 2,
  BRL: 2,
  XAF: 0
};
function getIndicativeRate(from, to) {
  return new Decimal8(RATES_PER_USD[to]).div(new Decimal8(RATES_PER_USD[from]));
}
var FxConversionService = class {
  constructor(accountRepo = customerAccountRepository, ledgerService2 = ledgerProvisioningService) {
    this.accountRepo = accountRepo;
    this.ledgerService = ledgerService2;
  }
  getRates() {
    return {
      baseCurrency: "USD",
      rates: { ...RATES_PER_USD },
      asOf: (/* @__PURE__ */ new Date()).toISOString(),
      disclaimer: "Indicative simulated FX rates for demo use."
    };
  }
  async convertCurrency(input, actorId, actorRole) {
    if (!input.sourceAccountId || !input.destinationAccountId) {
      const err = new Error("Both source and destination accounts are required.");
      err.status = 400;
      err.error = "ValidationError";
      throw err;
    }
    if (input.sourceAccountId === input.destinationAccountId) {
      const err = new Error("Choose two different currency accounts to convert.");
      err.status = 400;
      err.error = "ValidationError";
      throw err;
    }
    const sourceAccount = await this.accountRepo.findById(input.sourceAccountId);
    const destAccount = await this.accountRepo.findById(input.destinationAccountId);
    if (!sourceAccount || !destAccount) {
      const err = new Error("One or both selected accounts could not be found.");
      err.status = 404;
      err.error = "AccountNotFound";
      throw err;
    }
    const isAdmin = actorRole === "SUPER_ADMIN";
    if (!isAdmin && (sourceAccount.customerId !== actorId || destAccount.customerId !== actorId)) {
      const err = new Error("You can only convert funds between your own accounts.");
      err.status = 403;
      err.error = "Forbidden";
      throw err;
    }
    if (sourceAccount.customerId !== destAccount.customerId) {
      const err = new Error("Currency conversion is restricted to accounts owned by the same customer.");
      err.status = 400;
      err.error = "CrossCustomerConversionNotAllowed";
      throw err;
    }
    if (sourceAccount.status !== "ACTIVE" || destAccount.status !== "ACTIVE") {
      const err = new Error("Both accounts must be active to complete a conversion.");
      err.status = 400;
      err.error = "AccountNotActive";
      throw err;
    }
    const srcCurrency = sourceAccount.currency;
    const dstCurrency = destAccount.currency;
    if (!RATES_PER_USD[srcCurrency] || !RATES_PER_USD[dstCurrency]) {
      const err = new Error("Unsupported currency pair for conversion.");
      err.status = 400;
      err.error = "UnsupportedCurrency";
      throw err;
    }
    if (srcCurrency === dstCurrency) {
      const err = new Error("Select accounts in different currencies. Use Swift Transfer for same-currency moves.");
      err.status = 400;
      err.error = "SameCurrencyError";
      throw err;
    }
    let parsedAmount;
    try {
      parsedAmount = new Decimal8(String(input.amount || "").trim());
    } catch {
      const err = new Error("Enter a valid numeric conversion amount.");
      err.status = 400;
      err.error = "ValidationError";
      throw err;
    }
    if (!parsedAmount.isFinite() || parsedAmount.lte(0)) {
      const err = new Error("Conversion amount must be greater than zero.");
      err.status = 400;
      err.error = "ValidationError";
      throw err;
    }
    if (parsedAmount.gt(1e6)) {
      const err = new Error("Maximum single conversion amount is 1,000,000.");
      err.status = 400;
      err.error = "LimitExceeded";
      throw err;
    }
    const srcDecimals = CURRENCY_DECIMALS[srcCurrency];
    const dstDecimals = CURRENCY_DECIMALS[dstCurrency];
    if (parsedAmount.decimalPlaces() > (srcCurrency === "XAF" ? 0 : 4)) {
      const err = new Error(`Too many decimal places for ${srcCurrency}.`);
      err.status = 400;
      err.error = "ValidationError";
      throw err;
    }
    const currentSourceBalance = await this.ledgerService.getDerivedBalance(sourceAccount.ledgerAccountId);
    if (new Decimal8(currentSourceBalance.netBalance).lt(parsedAmount)) {
      const err = new Error(
        `Insufficient funds. Available balance: ${srcCurrency} ${new Decimal8(currentSourceBalance.netBalance).toFixed(srcDecimals)}.`
      );
      err.status = 400;
      err.error = "InsufficientFunds";
      throw err;
    }
    const rate = getIndicativeRate(srcCurrency, dstCurrency);
    const rawTarget = parsedAmount.mul(rate);
    const roundedTarget = new Decimal8(rawTarget.toFixed(dstDecimals, Decimal8.ROUND_HALF_UP));
    if (roundedTarget.lte(0)) {
      const err = new Error(`Amount is too small to convert into ${dstCurrency}.`);
      err.status = 400;
      err.error = "ValidationError";
      throw err;
    }
    const srcLedgerAmount = parsedAmount.toFixed(srcCurrency === "XAF" ? 0 : 4);
    const dstLedgerAmount = roundedTarget.toFixed(dstCurrency === "XAF" ? 0 : 4);
    const srcDisplay = parsedAmount.toFixed(srcDecimals);
    const dstDisplay = roundedTarget.toFixed(dstDecimals);
    const rateDisplay = rate.toFixed(dstCurrency === "XAF" ? 2 : 4);
    const reference = `FX-${crypto14.randomBytes(4).toString("hex").toUpperCase()}`;
    const baseKey = input.idempotencyKey?.trim() || `fx-${crypto14.randomUUID()}`;
    const correlationId = `corr-fx-${reference}`;
    const debitEntry = await ledgerPostingService.postAdjustmentEntry({
      idempotencyKey: `${baseKey}-debit`,
      correlationId,
      actorId,
      reason: `FX conversion ${reference} (${srcCurrency} to ${dstCurrency})`,
      description: `FX debit ${srcCurrency} ${srcDisplay} from ${sourceAccount.accountNumber} (${reference})`,
      lines: [
        {
          ledgerAccountId: sourceAccount.ledgerAccountId,
          direction: "DEBIT",
          amount: srcLedgerAmount,
          currency: srcCurrency,
          description: `Converted ${srcCurrency} ${srcDisplay} to ${dstCurrency} ${dstDisplay}`
        },
        {
          ledgerAccountId: CLEARING_ACCOUNTS[srcCurrency],
          direction: "CREDIT",
          amount: srcLedgerAmount,
          currency: srcCurrency,
          description: `FX clearing credit (${reference})`
        }
      ]
    });
    const creditEntry = await ledgerPostingService.postAdjustmentEntry({
      idempotencyKey: `${baseKey}-credit`,
      correlationId,
      actorId,
      reason: `FX conversion ${reference} (${srcCurrency} to ${dstCurrency})`,
      description: `FX credit ${dstCurrency} ${dstDisplay} to ${destAccount.accountNumber} (${reference})`,
      lines: [
        {
          ledgerAccountId: CLEARING_ACCOUNTS[dstCurrency],
          direction: "DEBIT",
          amount: dstLedgerAmount,
          currency: dstCurrency,
          description: `FX clearing debit (${reference})`
        },
        {
          ledgerAccountId: destAccount.ledgerAccountId,
          direction: "CREDIT",
          amount: dstLedgerAmount,
          currency: dstCurrency,
          description: `Received ${dstCurrency} ${dstDisplay} from ${srcCurrency} ${srcDisplay}`
        }
      ]
    });
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    await Promise.all([
      this.accountRepo.recordAuditEvent({
        id: `aud-${crypto14.randomUUID()}`,
        accountId: sourceAccount.id,
        actorId,
        action: "ACCOUNT_BALANCE_DEBITED",
        reason: `FX conversion ${reference} to ${dstCurrency}`,
        metadata: {
          reference,
          rate: rateDisplay,
          pair: `${srcCurrency}/${dstCurrency}`,
          amount: srcLedgerAmount,
          journalEntryId: debitEntry.id
        },
        timestamp: nowIso
      }),
      this.accountRepo.recordAuditEvent({
        id: `aud-${crypto14.randomUUID()}`,
        accountId: destAccount.id,
        actorId,
        action: "ACCOUNT_BALANCE_CREDITED",
        reason: `FX conversion ${reference} from ${srcCurrency}`,
        metadata: {
          reference,
          rate: rateDisplay,
          pair: `${srcCurrency}/${dstCurrency}`,
          amount: dstLedgerAmount,
          journalEntryId: creditEntry.id
        },
        timestamp: nowIso
      })
    ]);
    const updatedSource = await this.ledgerService.getDerivedBalance(sourceAccount.ledgerAccountId);
    const updatedDest = await this.ledgerService.getDerivedBalance(destAccount.ledgerAccountId);
    notificationsService.create({
      userId: sourceAccount.customerId,
      category: "TRANSFER",
      title: "Currency Converted",
      message: `Converted ${srcCurrency} ${srcDisplay} to ${dstCurrency} ${dstDisplay} at 1 ${srcCurrency} = ${rateDisplay} ${dstCurrency} (${reference}).`,
      referenceId: debitEntry.id,
      referenceType: "ACCOUNT"
    }).catch(() => {
    });
    return {
      reference,
      rate: rateDisplay,
      sourceCurrency: srcCurrency,
      targetCurrency: dstCurrency,
      sourceAmount: srcDisplay,
      targetAmount: dstDisplay,
      sourceAccountNumber: sourceAccount.accountNumber,
      destinationAccountNumber: destAccount.accountNumber,
      updatedSourceBalance: new Decimal8(updatedSource.netBalance).toFixed(srcDecimals),
      updatedDestinationBalance: new Decimal8(updatedDest.netBalance).toFixed(dstDecimals),
      debitJournalEntryId: debitEntry.id,
      creditJournalEntryId: creditEntry.id,
      timestamp: nowIso
    };
  }
};
var fxConversionService = new FxConversionService();

// apps/api/src/transfers/transfers.controller.ts
var TransfersController = class {
  constructor(service = transfersService) {
    this.service = service;
    this.previewTransfer = async (req, res, next) => {
      try {
        const parsed = PreviewTransferInputSchema.parse(req.body);
        const result = await this.service.previewTransfer(
          parsed,
          req.user.userId,
          req.user.role
        );
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.initiateTransfer = async (req, res, next) => {
      try {
        const parsed = InitiateTransferInputSchema.parse(req.body);
        const result = await this.service.initiateTransfer(
          parsed,
          req.user.userId,
          req.user.role
        );
        res.status(201).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.listTransfers = async (req, res, next) => {
      try {
        const { accountId, customerId, currency, status, limit, offset } = req.query;
        const result = await this.service.listTransfers(
          {
            accountId,
            customerId,
            currency,
            status,
            limit: limit ? parseInt(limit, 10) : void 0,
            offset: offset ? parseInt(offset, 10) : void 0
          },
          req.user.userId,
          req.user.role
        );
        res.status(200).json({
          success: true,
          data: result,
          total: result.length,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getTransferById = async (req, res, next) => {
      try {
        const { id } = req.params;
        const result = await this.service.getTransferById(id, req.user.userId, req.user.role);
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getTransferHistory = async (req, res, next) => {
      try {
        const { id } = req.params;
        const result = await this.service.getTransferHistory(id, req.user.userId, req.user.role);
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getFxRates = async (_req, res, next) => {
      try {
        const result = fxConversionService.getRates();
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.convertCurrency = async (req, res, next) => {
      try {
        const { sourceAccountId, destinationAccountId, amount, idempotencyKey } = req.body || {};
        const result = await fxConversionService.convertCurrency(
          {
            sourceAccountId: String(sourceAccountId || ""),
            destinationAccountId: String(destinationAccountId || ""),
            amount: String(amount || ""),
            idempotencyKey: idempotencyKey ? String(idempotencyKey) : void 0
          },
          req.user.userId,
          req.user.role
        );
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
  }
};
var transfersController = new TransfersController();

// apps/api/src/demo/rbac-demo.controller.ts
var RbacDemoController = class {
  constructor() {
    /**
     * Customer Profile endpoint with strict ownership isolation
     */
    this.getUserProfile = (req, res) => {
      const targetUserId = req.params.userId;
      const user = authStore.findUserById(targetUserId);
      if (!user) {
        res.status(404).json({
          success: false,
          statusCode: 404,
          message: "Customer record not found",
          error: "NotFound"
        });
        return;
      }
      const response = {
        success: true,
        data: {
          userId: user.id,
          email: user.email,
          role: user.role,
          status: user.status,
          market: user.market,
          isEmailVerified: user.isEmailVerified,
          accessedBy: req.user?.userId,
          callerRole: req.user?.role
        },
        meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
      };
      res.status(200).json(response);
    };
    /**
     * Auditor/Admin Read-Only Overview
     */
    this.getAuditOverview = (req, res) => {
      const events = authStore.getSecurityEvents(20);
      const response = {
        success: true,
        data: {
          totalEventsRecorded: events.length,
          systemAuditState: "NOMINAL",
          authorizedAuditor: req.user?.email,
          recentEvents: events
        },
        meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
      };
      res.status(200).json(response);
    };
    /**
     * Mutative administrative action — blocked for READ_ONLY_AUDITOR
     */
    this.performAdminMutation = (req, res) => {
      const response = {
        success: true,
        data: {
          action: req.body?.action || "COMPLIANCE_FLAG_REVIEW",
          executedBy: req.user?.email,
          role: req.user?.role,
          status: "COMPLETED"
        },
        meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
      };
      res.status(200).json(response);
    };
    /**
     * Arbitrary balance edit attempt — blocked by preventDirectBalanceEdit
     */
    this.attemptDirectBalanceEdit = (_req, res) => {
      res.status(200).json({
        success: true,
        data: { message: "Unexpected success" }
      });
    };
  }
};

// apps/api/src/admin/admin.service.ts
import crypto15 from "node:crypto";
import Decimal9 from "decimal.js";
var AdminCustomerError = class extends Error {
  constructor(statusCode, message, code = "ADMIN_CUSTOMER_ERROR") {
    super(message);
    this.name = "AdminCustomerError";
    this.statusCode = statusCode;
    this.code = code;
  }
};
var ALLOWED_CUSTOMER_ROLES = /* @__PURE__ */ new Set(["INDIVIDUAL", "BUSINESS"]);
var ALLOWED_CUSTOMER_MARKETS = /* @__PURE__ */ new Set(["US", "BR", "CM"]);
var ALLOWED_CUSTOMER_STATUSES = /* @__PURE__ */ new Set([
  "ACTIVE",
  "PENDING_VERIFICATION",
  "SUSPENDED",
  "DEACTIVATED"
]);
var EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
var AdminService = class {
  /**
   * Get consolidated executive overview metrics
   */
  async getExecutiveMetrics() {
    const allUsers = await authStore.getAllUsers();
    const customers = allUsers.filter((u) => u.role === "INDIVIDUAL" || u.role === "BUSINESS");
    const individuals = customers.filter((u) => u.role === "INDIVIDUAL");
    const businesses = customers.filter((u) => u.role === "BUSINESS");
    const staff = allUsers.filter((u) => u.role !== "INDIVIDUAL" && u.role !== "BUSINESS");
    const accounts = await customerAccountRepository.list();
    const activeAccounts = accounts.filter((a) => a.status === "ACTIVE").length;
    const pendingAccounts = accounts.filter((a) => a.status === "PENDING_ACTIVATION").length;
    const restrictedAccounts = accounts.filter((a) => a.status === "RESTRICTED").length;
    const suspendedAccounts = accounts.filter((a) => a.status === "SUSPENDED").length;
    const closedAccounts = accounts.filter((a) => a.status === "CLOSED").length;
    const transfers = await transferRepository.list();
    const transfersByStatus = {
      INITIATED: transfers.filter((t) => t.status === "INITIATED").length,
      PROCESSING: transfers.filter((t) => t.status === "PROCESSING").length,
      COMPLETED: transfers.filter((t) => t.status === "COMPLETED").length,
      FAILED: transfers.filter((t) => t.status === "FAILED").length,
      REJECTED: transfers.filter((t) => t.status === "REJECTED").length
    };
    const volumeByCurrency = {
      USD: "0.0000",
      BRL: "0.0000",
      XAF: "0"
    };
    let usdSum = new Decimal9(0);
    let brlSum = new Decimal9(0);
    let xafSum = new Decimal9(0);
    for (const t of transfers) {
      if (t.status === "COMPLETED") {
        const amt = new Decimal9(t.amount);
        if (t.currency === "USD") usdSum = usdSum.plus(amt);
        else if (t.currency === "BRL") brlSum = brlSum.plus(amt);
        else if (t.currency === "XAF") xafSum = xafSum.plus(amt);
      }
    }
    volumeByCurrency.USD = usdSum.toFixed(4);
    volumeByCurrency.BRL = brlSum.toFixed(4);
    volumeByCurrency.XAF = xafSum.toFixed(0);
    const usdTrial = ledgerService.getTrialBalance("USD");
    const brlTrial = ledgerService.getTrialBalance("BRL");
    const xafTrial = ledgerService.getTrialBalance("XAF");
    const allCurrenciesBalanced = usdTrial.isBalanced && brlTrial.isBalanced && xafTrial.isBalanced;
    const allApps = await onboardingStore.getAllApplications();
    const pendingApps = allApps.filter((a) => a.status === "SUBMITTED" || a.status === "UNDER_REVIEW").length;
    const securityEvents = authStore.getSecurityEvents(100);
    let totalSecurityEvents = securityEvents.length;
    let activeSessions = authStore.getTotalActiveSessions();
    if (databaseService.connectionState) {
      try {
        const [dbSecurityEventCount, dbActiveSessionCount] = await Promise.all([
          databaseService.prisma.loginSecurityEvent.count(),
          databaseService.prisma.session.count({
            where: {
              isRevoked: false,
              expiresAt: { gt: /* @__PURE__ */ new Date() }
            }
          })
        ]);
        totalSecurityEvents = Math.max(dbSecurityEventCount, totalSecurityEvents);
        activeSessions = dbActiveSessionCount;
      } catch {
      }
    }
    return {
      overview: {
        totalCustomers: customers.length,
        individualCustomers: individuals.length,
        businessCustomers: businesses.length,
        totalStaff: staff.length,
        activeAccounts,
        pendingAccounts,
        restrictedAccounts,
        suspendedAccounts,
        closedAccounts,
        totalTransfers: transfers.length,
        pendingApplications: pendingApps
      },
      financialOperations: {
        volumeByCurrency,
        transfersByStatus,
        ledgerIntegrity: {
          USD: {
            isBalanced: usdTrial.isBalanced,
            netDelta: usdTrial.netDelta,
            totalDebits: usdTrial.totalDebits,
            totalCredits: usdTrial.totalCredits
          },
          BRL: {
            isBalanced: brlTrial.isBalanced,
            netDelta: brlTrial.netDelta,
            totalDebits: brlTrial.totalDebits,
            totalCredits: brlTrial.totalCredits
          },
          XAF: {
            isBalanced: xafTrial.isBalanced,
            netDelta: xafTrial.netDelta,
            totalDebits: xafTrial.totalDebits,
            totalCredits: xafTrial.totalCredits
          },
          allCurrenciesBalanced
        }
      },
      security: {
        totalSecurityEvents,
        activeSessions
      }
    };
  }
  /**
   * List all registered customers with account summaries and KYC states
   */
  async listCustomers(filter) {
    const allUsers = await authStore.getAllUsers();
    await onboardingStore.getAllApplications();
    let customers = allUsers.filter((u) => u.role === "INDIVIDUAL" || u.role === "BUSINESS");
    if (filter?.role && filter.role !== "ALL") {
      customers = customers.filter((c) => c.role === filter.role);
    }
    if (filter?.status && filter.status !== "ALL") {
      customers = customers.filter((c) => c.status === filter.status);
    }
    if (filter?.market && filter.market !== "ALL") {
      customers = customers.filter((c) => c.market === filter.market);
    }
    if (filter?.search) {
      const q = filter.search.toLowerCase().trim();
      customers = customers.filter(
        (c) => c.email.toLowerCase().includes(q) || c.id.toLowerCase().includes(q)
      );
    }
    const summaries = [];
    for (const c of customers) {
      const userAccounts = await customerAccountRepository.findByCustomerId(c.id);
      const app = onboardingStore.findActiveApplicationByUserId(c.id);
      const accountsSummary = [];
      for (const acc of userAccounts) {
        const bal = await ledgerProvisioningService.getDerivedBalance(acc.ledgerAccountId);
        accountsSummary.push({
          id: acc.id,
          accountNumber: acc.accountNumber,
          currency: acc.currency,
          status: acc.status,
          balance: bal.netBalance
        });
      }
      summaries.push({
        id: c.id,
        email: c.email,
        role: c.role,
        status: c.status,
        market: c.market,
        isEmailVerified: c.isEmailVerified,
        registeredAt: c.createdAt ? new Date(c.createdAt).toISOString() : (/* @__PURE__ */ new Date()).toISOString(),
        accountsCount: userAccounts.length,
        kycStatus: app?.status || "NOT_STARTED",
        kycTier: app?.targetTier || void 0,
        accounts: accountsSummary
      });
    }
    return summaries;
  }
  /**
   * Get complete customer details for administrative inspection
   */
  async getCustomerById(customerId) {
    await authStore.getAllUsers();
    await onboardingStore.getAllApplications();
    const user = authStore.findUserById(customerId);
    if (!user) {
      throw new AdminCustomerError(
        404,
        `Customer '${customerId}' was not found.`,
        "CUSTOMER_NOT_FOUND"
      );
    }
    const accounts = await customerAccountRepository.findByCustomerId(customerId);
    const enrichedAccounts = [];
    for (const acc of accounts) {
      const bal = await ledgerProvisioningService.getDerivedBalance(acc.ledgerAccountId);
      const history = await customerAccountRepository.getStatusHistory(acc.id);
      enrichedAccounts.push({
        ...acc,
        balance: bal,
        statusHistory: history
      });
    }
    const app = onboardingStore.findActiveApplicationByUserId(customerId);
    const appHistory = app ? onboardingStore.getHistoryForApplication(app.id) : [];
    const transfers = await transferRepository.list({ customerId });
    return {
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        status: user.status,
        market: user.market,
        isEmailVerified: user.isEmailVerified,
        createdAt: user.createdAt,
        lastLoginAt: user.lastLoginAt
      },
      accounts: enrichedAccounts,
      onboarding: app ? { ...app, history: appHistory } : null,
      recentTransfers: transfers.slice(0, 10)
    };
  }
  /**
   * Update a customer's profile fields (email, type, market, status, verification state).
   * Strictly limited to INDIVIDUAL/BUSINESS customer records; blocks staff/self edits and role escalation.
   */
  async updateCustomer(customerId, updates, actorId) {
    await authStore.getAllUsers();
    const existing = authStore.findUserById(customerId);
    if (!existing) {
      throw new AdminCustomerError(404, `Customer '${customerId}' was not found.`, "CUSTOMER_NOT_FOUND");
    }
    if (customerId === actorId) {
      throw new AdminCustomerError(
        403,
        "You cannot modify your own account from the customer directory.",
        "SELF_EDIT_FORBIDDEN"
      );
    }
    if (!ALLOWED_CUSTOMER_ROLES.has(existing.role)) {
      throw new AdminCustomerError(
        403,
        "Staff accounts cannot be edited through the customer directory.",
        "STAFF_EDIT_FORBIDDEN"
      );
    }
    const sanitized = {};
    const changedFields = {};
    if (updates.email !== void 0) {
      if (typeof updates.email !== "string") {
        throw new AdminCustomerError(400, "Email must be a valid string.", "VALIDATION_ERROR");
      }
      const normalizedEmail = updates.email.trim().toLowerCase();
      if (!normalizedEmail || normalizedEmail.length > 254 || !EMAIL_PATTERN.test(normalizedEmail)) {
        throw new AdminCustomerError(400, "Please enter a valid email address.", "VALIDATION_ERROR");
      }
      if (normalizedEmail !== existing.email.toLowerCase()) {
        const conflict = await authStore.findUserByEmailAsync(normalizedEmail);
        if (conflict && conflict.id !== customerId) {
          throw new AdminCustomerError(
            409,
            `Another account is already registered with '${normalizedEmail}'.`,
            "EMAIL_ALREADY_EXISTS"
          );
        }
        changedFields.email = { from: existing.email, to: normalizedEmail };
        sanitized.email = normalizedEmail;
      }
    }
    if (updates.role !== void 0) {
      if (typeof updates.role !== "string" || !ALLOWED_CUSTOMER_ROLES.has(updates.role)) {
        throw new AdminCustomerError(
          400,
          "Customer type must be INDIVIDUAL or BUSINESS.",
          "VALIDATION_ERROR"
        );
      }
      if (updates.role !== existing.role) {
        changedFields.role = { from: existing.role, to: updates.role };
        sanitized.role = updates.role;
      }
    }
    if (updates.market !== void 0) {
      const market = typeof updates.market === "string" ? updates.market.trim().toUpperCase() : "";
      if (!ALLOWED_CUSTOMER_MARKETS.has(market)) {
        throw new AdminCustomerError(400, "Market must be US, BR, or CM.", "VALIDATION_ERROR");
      }
      if (market !== existing.market) {
        changedFields.market = { from: existing.market, to: market };
        sanitized.market = market;
      }
    }
    if (updates.status !== void 0) {
      const status = typeof updates.status === "string" ? updates.status.trim().toUpperCase() : "";
      if (!ALLOWED_CUSTOMER_STATUSES.has(status)) {
        throw new AdminCustomerError(
          400,
          "Status must be ACTIVE, PENDING_VERIFICATION, SUSPENDED, or DEACTIVATED.",
          "VALIDATION_ERROR"
        );
      }
      if (status !== existing.status) {
        changedFields.status = { from: existing.status, to: status };
        sanitized.status = status;
      }
    }
    if (updates.isEmailVerified !== void 0) {
      if (typeof updates.isEmailVerified !== "boolean") {
        throw new AdminCustomerError(
          400,
          "Email verification flag must be a boolean.",
          "VALIDATION_ERROR"
        );
      }
      if (updates.isEmailVerified !== existing.isEmailVerified) {
        changedFields.isEmailVerified = {
          from: existing.isEmailVerified,
          to: updates.isEmailVerified
        };
        sanitized.isEmailVerified = updates.isEmailVerified;
      }
    }
    if (Object.keys(sanitized).length === 0) {
      throw new AdminCustomerError(400, "No changes were provided.", "NO_CHANGES");
    }
    let updated;
    try {
      updated = await authStore.updateUserAsync(customerId, sanitized);
    } catch (err) {
      if (err?.code === "P2002") {
        throw new AdminCustomerError(
          409,
          "That email address is already in use by another account.",
          "EMAIL_ALREADY_EXISTS"
        );
      }
      throw err;
    }
    if (sanitized.status === "SUSPENDED" || sanitized.status === "DEACTIVATED") {
      authStore.revokeAllUserSessions(customerId, "ADMIN_STATUS_CHANGE");
    }
    if (databaseService.connectionState) {
      try {
        const actorRecord = await databaseService.prisma.user.findUnique({
          where: { id: actorId },
          select: { id: true }
        });
        await databaseService.prisma.auditLog.create({
          data: {
            id: `aud-${crypto15.randomUUID()}`,
            actorId: actorRecord ? actorId : null,
            targetId: customerId,
            action: "CUSTOMER_UPDATED",
            resource: `Customer: ${customerId}`,
            metadata: {
              rawActorId: actorId,
              changedFields
            }
          }
        });
      } catch {
      }
    }
    const userAccounts = await customerAccountRepository.findByCustomerId(customerId);
    const app = onboardingStore.findActiveApplicationByUserId(customerId);
    const accountsSummary = [];
    for (const acc of userAccounts) {
      const bal = await ledgerProvisioningService.getDerivedBalance(acc.ledgerAccountId);
      accountsSummary.push({
        id: acc.id,
        accountNumber: acc.accountNumber,
        currency: acc.currency,
        status: acc.status,
        balance: bal.netBalance
      });
    }
    return {
      id: updated.id,
      email: updated.email,
      role: updated.role,
      status: updated.status,
      market: updated.market,
      isEmailVerified: updated.isEmailVerified,
      registeredAt: updated.createdAt ? new Date(updated.createdAt).toISOString() : (/* @__PURE__ */ new Date()).toISOString(),
      accountsCount: userAccounts.length,
      kycStatus: app?.status || "NOT_STARTED",
      kycTier: app?.targetTier || void 0,
      accounts: accountsSummary
    };
  }
  /**
   * Permanently delete a customer account and dependent records when no immutable
   * financial ledger history (posted journal entry lines, transactions, or transfers) exists.
   * Strictly limited to SUPER_ADMIN at the route layer.
   */
  async deleteCustomer(customerId, actorId) {
    await authStore.getAllUsers();
    const existing = authStore.findUserById(customerId);
    if (!existing) {
      throw new AdminCustomerError(404, `Customer '${customerId}' was not found.`, "CUSTOMER_NOT_FOUND");
    }
    if (customerId === actorId) {
      throw new AdminCustomerError(
        403,
        "You cannot delete your own administrator account.",
        "SELF_DELETE_FORBIDDEN"
      );
    }
    if (!ALLOWED_CUSTOMER_ROLES.has(existing.role)) {
      throw new AdminCustomerError(
        403,
        "Staff accounts cannot be deleted through the customer directory.",
        "STAFF_DELETE_FORBIDDEN"
      );
    }
    let accountsDeleted = 0;
    if (databaseService.connectionState) {
      const dbUser = await databaseService.prisma.user.findUnique({
        where: { id: customerId },
        select: {
          id: true,
          email: true,
          role: true,
          market: true,
          accounts: {
            select: {
              id: true,
              ledgerAccount: { select: { id: true } }
            }
          }
        }
      });
      if (dbUser) {
        const accountIds = dbUser.accounts.map((a) => a.id);
        const ledgerAccountIds = dbUser.accounts.map((a) => a.ledgerAccount?.id).filter((id) => Boolean(id));
        accountsDeleted = accountIds.length;
        const [journalLineCount, txCount, transferCount] = await Promise.all([
          ledgerAccountIds.length > 0 ? databaseService.prisma.journalEntryLine.count({
            where: { ledgerAccountId: { in: ledgerAccountIds } }
          }) : Promise.resolve(0),
          accountIds.length > 0 ? databaseService.prisma.transaction.count({
            where: { accountId: { in: accountIds } }
          }) : Promise.resolve(0),
          accountIds.length > 0 ? databaseService.prisma.transfer.count({
            where: {
              OR: [
                { sourceAccountId: { in: accountIds } },
                { destinationAccountId: { in: accountIds } }
              ]
            }
          }) : Promise.resolve(0)
        ]);
        if (journalLineCount > 0 || txCount > 0 || transferCount > 0) {
          throw new AdminCustomerError(
            409,
            "This customer has posted transactions or ledger history and cannot be permanently deleted. Deactivate their account instead to preserve the financial audit trail.",
            "FINANCIAL_HISTORY_EXISTS"
          );
        }
        await databaseService.prisma.$transaction(async (tx) => {
          const customerTickets = await tx.supportTicket.findMany({
            where: { customerId },
            select: { id: true }
          });
          const ticketIds = customerTickets.map((t) => t.id);
          await tx.supportMessage.deleteMany({
            where: {
              OR: [
                { senderId: customerId },
                ...ticketIds.length > 0 ? [{ ticketId: { in: ticketIds } }] : []
              ]
            }
          });
          await tx.supportTicketHistory.deleteMany({
            where: {
              OR: [
                { actorId: customerId },
                ...ticketIds.length > 0 ? [{ ticketId: { in: ticketIds } }] : []
              ]
            }
          });
          await tx.supportTicket.deleteMany({ where: { customerId } });
          await tx.statementRecord.deleteMany({
            where: {
              OR: [
                { customerId },
                ...accountIds.length > 0 ? [{ accountId: { in: accountIds } }] : []
              ]
            }
          });
          await tx.accountRestriction.deleteMany({
            where: {
              OR: [
                { appliedByUserId: customerId },
                ...accountIds.length > 0 ? [{ accountId: { in: accountIds } }] : []
              ]
            }
          });
          await tx.accountClosure.deleteMany({
            where: {
              OR: [
                { closedByUserId: customerId },
                ...accountIds.length > 0 ? [{ accountId: { in: accountIds } }] : []
              ]
            }
          });
          if (accountIds.length > 0) {
            await tx.accountStatusHistory.deleteMany({ where: { accountId: { in: accountIds } } });
            await tx.accountAuditEvent.deleteMany({ where: { accountId: { in: accountIds } } });
          }
          if (ledgerAccountIds.length > 0) {
            await tx.ledgerAccount.updateMany({
              where: { parentAccountId: { in: ledgerAccountIds } },
              data: { parentAccountId: null }
            });
            await tx.ledgerAccount.deleteMany({
              where: { id: { in: ledgerAccountIds } }
            });
          }
          if (accountIds.length > 0) {
            await tx.account.deleteMany({ where: { id: { in: accountIds } } });
          }
          await tx.beneficiary.deleteMany({ where: { userId: customerId } });
          await tx.verificationRecord.deleteMany({ where: { userId: customerId } });
          await tx.complianceCheck.deleteMany({ where: { userId: customerId } });
          await tx.individualProfile.deleteMany({ where: { userId: customerId } });
          await tx.businessProfile.deleteMany({ where: { userId: customerId } });
          await tx.adminRoleAssignment.deleteMany({ where: { userId: customerId } });
          await tx.notification.deleteMany({ where: { userId: customerId } });
          await tx.notificationOutbox.deleteMany({ where: { userId: customerId } });
          const actorRecord = await tx.user.findUnique({
            where: { id: actorId },
            select: { id: true }
          });
          await tx.auditLog.create({
            data: {
              id: `aud-${crypto15.randomUUID()}`,
              actorId: actorRecord ? actorId : null,
              targetId: null,
              action: "CUSTOMER_DELETED",
              resource: `Customer: ${customerId}`,
              metadata: {
                rawActorId: actorId,
                deletedEmail: dbUser.email,
                deletedRole: dbUser.role,
                deletedMarket: dbUser.market,
                accountsDeleted: accountIds.length
              }
            }
          });
          await tx.user.delete({ where: { id: customerId } });
        });
      }
    } else {
      const transfers = await transferRepository.list({ customerId });
      if (transfers.length > 0) {
        throw new AdminCustomerError(
          409,
          "This customer has posted transactions or ledger history and cannot be permanently deleted. Deactivate their account instead to preserve the financial audit trail.",
          "FINANCIAL_HISTORY_EXISTS"
        );
      }
      if (customerAccountRepository.isEphemeral()) {
        accountsDeleted = inMemoryCustomerAccountRepository.deleteByCustomerId(customerId);
      }
    }
    if (customerAccountRepository.isEphemeral() && accountsDeleted === 0) {
      inMemoryCustomerAccountRepository.deleteByCustomerId(customerId);
    }
    authStore.deleteUserFromCache(customerId);
    onboardingStore.deleteApplicationsForUser(customerId);
    return {
      deleted: true,
      id: customerId,
      email: existing.email,
      accountsDeleted
    };
  }
  /**
   * List staff members and role assignments
   */
  async listStaff() {
    const allUsers = await authStore.getAllUsers();
    const staff = allUsers.filter((u) => u.role !== "INDIVIDUAL" && u.role !== "BUSINESS");
    const rolePermissions = {
      SUPER_ADMIN: [
        "MANAGE_ALL_ACCOUNTS",
        "LIFECYCLE_MUTATION",
        "COMPLIANCE_REVIEW",
        "LEDGER_REVERSAL",
        "POST_JOURNAL_ENTRY",
        "MANAGE_STAFF",
        "VIEW_AUDIT_LOGS",
        "VIEW_SECURITY_METRICS"
      ],
      COMPLIANCE_OFFICER: [
        "COMPLIANCE_REVIEW",
        "RESTRICT_ACCOUNT",
        "LIFT_RESTRICTION",
        "SUSPEND_ACCOUNT",
        "UNSUSPEND_ACCOUNT",
        "VIEW_AUDIT_LOGS",
        "VIEW_CUSTOMER_PROFILES"
      ],
      FINANCE_OPERATOR: [
        "POST_JOURNAL_ENTRY",
        "REVERSE_JOURNAL_ENTRY",
        "ACTIVATE_ACCOUNT",
        "SUSPEND_ACCOUNT",
        "UNSUSPEND_ACCOUNT",
        "TRIAL_BALANCE_REPORT"
      ],
      SUPPORT: [
        "READ_CUSTOMER_ACCOUNTS",
        "READ_CUSTOMER_TRANSFERS",
        "READ_CUSTOMER_PROFILES",
        "SUPPORT_TICKET_MANAGEMENT"
      ],
      READ_ONLY_AUDITOR: [
        "AUDIT_LEDGER_READ",
        "AUDIT_ACCOUNTS_READ",
        "AUDIT_TRANSFERS_READ",
        "AUDIT_LOGS_READ",
        "AUDIT_TRIAL_BALANCE_READ",
        "MUTATIONS_STRICTLY_PROHIBITED"
      ]
    };
    return staff.map((s) => ({
      id: s.id,
      email: s.email,
      role: s.role,
      status: s.status,
      market: s.market,
      isEmailVerified: s.isEmailVerified,
      lastLoginAt: s.lastLoginAt ? new Date(s.lastLoginAt).toISOString() : null,
      createdAt: s.createdAt ? new Date(s.createdAt).toISOString() : (/* @__PURE__ */ new Date()).toISOString(),
      permissions: rolePermissions[s.role] || []
    }));
  }
  /**
   * Multi-source forensic audit log query
   */
  async listAuditLogs(filter) {
    const requestedLimit = Number.isFinite(filter?.limit) && filter?.limit > 0 ? Math.min(Math.floor(filter.limit), 500) : 50;
    const hasNarrowingFilter = Boolean(
      filter?.source && filter.source !== "ALL" || filter?.action && filter.action.trim().length > 0 || filter?.actor && filter.actor.trim().length > 0
    );
    const fetchLimit = hasNarrowingFilter ? Math.min(Math.max(requestedLimit * 4, 200), 500) : requestedLimit;
    const entries = [];
    const seenIds = /* @__PURE__ */ new Set();
    const pushUnique = (entry) => {
      if (!seenIds.has(entry.id)) {
        seenIds.add(entry.id);
        entries.push(entry);
      }
    };
    const accountEvents = await customerAccountRepository.getAuditEvents(void 0, fetchLimit);
    for (const e of accountEvents) {
      pushUnique({
        id: e.id,
        source: "ACCOUNT",
        actorId: e.actorId,
        action: e.action,
        resource: `Account: ${e.accountId}`,
        reason: e.reason ?? void 0,
        metadata: e.metadata ?? void 0,
        timestamp: e.timestamp
      });
    }
    const transferEvents = await transferRepository.getAuditEvents(void 0, fetchLimit);
    for (const e of transferEvents) {
      pushUnique({
        id: e.id,
        source: "TRANSFER",
        actorId: e.actorId,
        action: e.action,
        resource: `Transfer: ${e.transferId}`,
        reason: e.reason ?? void 0,
        metadata: e.metadata ?? void 0,
        timestamp: e.timestamp
      });
    }
    const secEvents = authStore.getSecurityEvents(fetchLimit);
    for (const s of secEvents) {
      pushUnique({
        id: s.id,
        source: "SECURITY",
        actorId: s.userId || "ANONYMOUS",
        action: s.eventType,
        resource: s.email || "unknown",
        reason: s.details?.reason ? String(s.details.reason) : void 0,
        metadata: { ipAddress: s.ipAddress, userAgent: s.userAgent, details: s.details },
        timestamp: s.createdAt ? new Date(s.createdAt).toISOString() : (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    if (databaseService.connectionState) {
      try {
        const dbSecEvents = await databaseService.prisma.loginSecurityEvent.findMany({
          take: fetchLimit,
          orderBy: { createdAt: "desc" }
        });
        for (const s of dbSecEvents) {
          pushUnique({
            id: s.id,
            source: "SECURITY",
            actorId: s.userId || "ANONYMOUS",
            action: s.eventType,
            resource: s.email || "unknown",
            reason: s.details?.reason ? String(s.details.reason) : void 0,
            metadata: { ipAddress: s.ipAddress, userAgent: s.userAgent, details: s.details },
            timestamp: s.createdAt.toISOString()
          });
        }
      } catch {
      }
    }
    const ledgerLogs = ledgerService.getAuditHistory({ limit: fetchLimit });
    for (const l of ledgerLogs) {
      pushUnique({
        id: l.id,
        source: "LEDGER",
        actorId: l.actorId || "SYSTEM",
        action: l.action,
        resource: l.resource,
        reason: l.metadata?.reason ? String(l.metadata.reason) : void 0,
        metadata: l.metadata ?? void 0,
        timestamp: l.createdAt ? new Date(l.createdAt).toISOString() : (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    if (databaseService.connectionState) {
      try {
        const dbLogs = await databaseService.prisma.auditLog.findMany({
          take: fetchLimit,
          orderBy: { createdAt: "desc" }
        });
        for (const dl of dbLogs) {
          pushUnique({
            id: dl.id,
            source: "LEDGER",
            actorId: dl.actorId || dl.metadata?.rawActorId || "SYSTEM",
            action: dl.action,
            resource: dl.resource,
            reason: dl.metadata?.reason ? String(dl.metadata.reason) : void 0,
            metadata: dl.metadata ?? void 0,
            timestamp: dl.createdAt.toISOString()
          });
        }
      } catch {
      }
    }
    entries.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    let filtered = entries;
    if (filter?.source && filter.source !== "ALL") {
      filtered = filtered.filter((e) => e.source === filter.source);
    }
    if (filter?.action && filter.action.trim()) {
      const q = filter.action.trim().toLowerCase();
      filtered = filtered.filter((e) => e.action.toLowerCase().includes(q));
    }
    if (filter?.actor && filter.actor.trim()) {
      const q = filter.actor.trim().toLowerCase();
      filtered = filtered.filter((e) => e.actorId.toLowerCase().includes(q));
    }
    return filtered.slice(0, requestedLimit);
  }
  /**
   * List onboarding applications for compliance workspace
   */
  async listComplianceApplications() {
    await authStore.getAllUsers();
    const allApps = await onboardingStore.getAllApplications();
    return allApps.map((app) => {
      const user = authStore.findUserById(app.userId);
      const history = onboardingStore.getHistoryForApplication(app.id);
      const docs = onboardingStore.getSimulatedDocumentsForApplication(app.id);
      const sanitizedDraft = (() => {
        if (!app.profileDraft || typeof app.profileDraft !== "object") return app.profileDraft;
        const draft = { ...app.profileDraft };
        if (draft.kycFiles && typeof draft.kycFiles === "object") {
          const cleanFiles = {};
          for (const [k, v] of Object.entries(draft.kycFiles)) {
            if (v && typeof v === "object") {
              const { storedName: _ignored, ...rest } = v;
              cleanFiles[k] = rest;
            }
          }
          draft.kycFiles = cleanFiles;
        }
        return draft;
      })();
      return {
        ...app,
        profileDraft: sanitizedDraft,
        userEmail: user?.email || "unknown@novara.dev",
        userMarket: user?.market || app.market,
        history,
        documents: docs
      };
    });
  }
  /**
   * Review application using existing OnboardingService
   */
  async reviewApplication(applicationId, actorId, actorRole, decision, reviewNotes, rejectionReason, approvedTier) {
    return onboardingService.reviewApplication(applicationId, actorId, actorRole, {
      decision,
      reviewNotes,
      rejectionReason,
      approvedTier
    });
  }
};
var adminService = new AdminService();

// apps/api/src/admin/admin.controller.ts
var AdminController = class {
  constructor(service = adminService) {
    this.service = service;
    this.getOverview = async (req, res, next) => {
      try {
        const metrics = await this.service.getExecutiveMetrics();
        res.status(200).json({
          success: true,
          data: metrics,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.listCustomers = async (req, res, next) => {
      try {
        const { search, role, status, market } = req.query;
        const customers = await this.service.listCustomers({
          search,
          role,
          status,
          market
        });
        res.status(200).json({
          success: true,
          data: customers,
          total: customers.length,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getCustomerById = async (req, res, next) => {
      try {
        const { id } = req.params;
        const customer = await this.service.getCustomerById(id);
        res.status(200).json({
          success: true,
          data: customer,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        if (err instanceof AdminCustomerError) {
          res.status(err.statusCode).json({
            success: false,
            statusCode: err.statusCode,
            message: err.message,
            error: err.code
          });
          return;
        }
        next(err);
      }
    };
    this.updateCustomer = async (req, res, next) => {
      try {
        const { id } = req.params;
        const body = req.body && typeof req.body === "object" ? req.body : {};
        const updated = await this.service.updateCustomer(
          id,
          {
            email: body.email,
            role: body.role,
            market: body.market,
            status: body.status,
            isEmailVerified: body.isEmailVerified
          },
          req.user.userId
        );
        res.status(200).json({
          success: true,
          data: updated,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        if (err instanceof AdminCustomerError) {
          res.status(err.statusCode).json({
            success: false,
            statusCode: err.statusCode,
            message: err.message,
            error: err.code
          });
          return;
        }
        next(err);
      }
    };
    this.deleteCustomer = async (req, res, next) => {
      try {
        const { id } = req.params;
        const result = await this.service.deleteCustomer(id, req.user.userId);
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        if (err instanceof AdminCustomerError) {
          res.status(err.statusCode).json({
            success: false,
            statusCode: err.statusCode,
            message: err.message,
            error: err.code
          });
          return;
        }
        next(err);
      }
    };
    this.listStaff = async (req, res, next) => {
      try {
        const staff = await this.service.listStaff();
        res.status(200).json({
          success: true,
          data: staff,
          total: staff.length,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.listAuditLogs = async (req, res, next) => {
      try {
        const { actor, action, source, limit } = req.query;
        const logs = await this.service.listAuditLogs({
          actor,
          action,
          source,
          limit: limit ? parseInt(limit, 10) : void 0
        });
        res.status(200).json({
          success: true,
          data: logs,
          total: logs.length,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.listComplianceApplications = async (req, res, next) => {
      try {
        const apps = await this.service.listComplianceApplications();
        res.status(200).json({
          success: true,
          data: apps,
          total: apps.length,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.reviewComplianceApplication = async (req, res, next) => {
      try {
        const { id } = req.params;
        const parsed = ReviewApplicationInputSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: parsed.error.issues.map((i) => i.message).join(", "),
            error: "ValidationError"
          });
          return;
        }
        const result = await this.service.reviewApplication(
          id,
          req.user.userId,
          req.user.role,
          parsed.data.decision,
          parsed.data.reviewNotes,
          parsed.data.rejectionReason,
          parsed.data.approvedTier
        );
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.adjustAccountBalance = async (req, res, next) => {
      try {
        const { id } = req.params;
        const { direction, amount, reason, idempotencyKey } = req.body || {};
        if (!direction || !amount || !reason) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: "direction (CREDIT or DEBIT), amount, and reason are required.",
            error: "ValidationError"
          });
          return;
        }
        const result = await accountsService.adjustAccountBalance(
          id,
          {
            direction,
            amount: String(amount),
            reason: String(reason),
            idempotencyKey: idempotencyKey ? String(idempotencyKey) : void 0
          },
          req.user.userId,
          req.user.role
        );
        res.status(200).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
  }
};
var adminController = new AdminController();

// apps/api/src/beneficiaries/beneficiaries.controller.ts
import { Router } from "express";

// apps/api/src/beneficiaries/beneficiaries.service.ts
import crypto16 from "node:crypto";
var DuplicateBeneficiaryError = class extends Error {
  constructor(message = "An active beneficiary with this account identifier and currency already exists.") {
    super(message);
    this.name = "DuplicateBeneficiaryError";
  }
};
var BeneficiaryNotFoundError = class extends Error {
  constructor(message = "Beneficiary not found or access denied.") {
    super(message);
    this.name = "BeneficiaryNotFoundError";
  }
};
var BeneficiariesService = class {
  constructor() {
    this.logger = new StructuredLogger("BeneficiariesService");
    this.inMemoryStore = /* @__PURE__ */ new Map();
  }
  /**
   * Helper to mask destination account numbers for privacy and security
   */
  maskAccountIdentifier(accountIdentifier) {
    if (!accountIdentifier || accountIdentifier.length <= 8) {
      return "\u2022\u2022\u2022\u2022 " + accountIdentifier.slice(-4);
    }
    const parts = accountIdentifier.split("-");
    if (parts.length >= 4) {
      return `${parts[0]}-${parts[1]}-\u2022\u2022\u2022\u2022-${parts[parts.length - 1]}`;
    }
    return `${accountIdentifier.slice(0, 4)}\u2022\u2022\u2022\u2022${accountIdentifier.slice(-4)}`;
  }
  /**
   * Helper to convert Prisma record to shared BeneficiaryRecord
   */
  toRecord(item) {
    return {
      id: item.id,
      userId: item.userId,
      beneficiaryName: item.beneficiaryName,
      beneficiaryType: item.beneficiaryType,
      accountIdentifier: item.accountIdentifier,
      maskedAccountIdentifier: this.maskAccountIdentifier(item.accountIdentifier),
      bankCode: item.bankCode || null,
      countryCode: item.countryCode,
      currency: item.currency,
      routingType: item.routingType,
      description: item.description || null,
      status: item.status,
      isVerified: Boolean(item.isVerified),
      createdAt: item.createdAt instanceof Date ? item.createdAt.toISOString() : String(item.createdAt),
      updatedAt: item.updatedAt instanceof Date ? item.updatedAt.toISOString() : String(item.updatedAt)
    };
  }
  /**
   * Create a new persistent beneficiary with strict ownership and duplicate prevention
   */
  async create(userId, input) {
    if (databaseService.connectionState) {
      try {
        const existing = await databaseService.prisma.beneficiary.findFirst({
          where: {
            userId,
            accountIdentifier: input.accountIdentifier,
            currency: input.currency,
            status: "ACTIVE"
          }
        });
        if (existing) {
          throw new DuplicateBeneficiaryError();
        }
      } catch (err) {
        if (err instanceof DuplicateBeneficiaryError) throw err;
        this.logger.warn("Prisma check failed, falling back to in-memory check", { error: err.message });
      }
    }
    for (const b of this.inMemoryStore.values()) {
      if (b.userId === userId && b.accountIdentifier === input.accountIdentifier && b.currency === input.currency && b.status === "ACTIVE") {
        throw new DuplicateBeneficiaryError();
      }
    }
    const id = crypto16.randomUUID();
    const now = /* @__PURE__ */ new Date();
    const record = {
      id,
      userId,
      beneficiaryName: input.beneficiaryName,
      beneficiaryType: input.beneficiaryType || "INDIVIDUAL",
      accountIdentifier: input.accountIdentifier,
      maskedAccountIdentifier: this.maskAccountIdentifier(input.accountIdentifier),
      bankCode: input.bankCode || null,
      countryCode: input.countryCode,
      currency: input.currency,
      routingType: input.routingType || "LOCAL",
      description: input.description || null,
      status: "ACTIVE",
      isVerified: false,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString()
    };
    let savedRecord = record;
    if (databaseService.connectionState) {
      try {
        const created = await databaseService.prisma.beneficiary.create({
          data: {
            id,
            userId,
            beneficiaryName: input.beneficiaryName,
            beneficiaryType: input.beneficiaryType || "INDIVIDUAL",
            accountIdentifier: input.accountIdentifier,
            bankCode: input.bankCode || null,
            countryCode: input.countryCode,
            currency: input.currency,
            routingType: input.routingType || "LOCAL",
            description: input.description || null,
            status: "ACTIVE",
            isVerified: false
          }
        });
        savedRecord = this.toRecord(created);
        this.inMemoryStore.set(id, savedRecord);
      } catch (err) {
        if (err.code === "P2002" || err.message?.includes("unique constraint") || err.message?.includes("duplicate key")) {
          throw new DuplicateBeneficiaryError();
        }
        this.logger.warn("Prisma create failed, storing in memory", { error: err.message });
        this.inMemoryStore.set(id, record);
      }
    } else {
      this.inMemoryStore.set(id, record);
    }
    ledgerStore.recordAuditLog({
      actorId: userId,
      targetId: id,
      action: "BENEFICIARY_CREATED",
      resource: "BENEFICIARY",
      metadata: {
        beneficiaryName: input.beneficiaryName,
        currency: input.currency,
        accountIdentifier: this.maskAccountIdentifier(input.accountIdentifier)
      }
    });
    return savedRecord;
  }
  /**
   * List all beneficiaries owned by the authenticated customer
   */
  async listByUser(userId, filter) {
    if (databaseService.connectionState) {
      try {
        const whereClause = { userId };
        if (filter?.status && filter.status !== "ALL") {
          whereClause.status = filter.status;
        }
        if (filter?.currency && filter.currency !== "ALL") {
          whereClause.currency = filter.currency;
        }
        if (filter?.search) {
          whereClause.OR = [
            { beneficiaryName: { contains: filter.search, mode: "insensitive" } },
            { accountIdentifier: { contains: filter.search, mode: "insensitive" } }
          ];
        }
        const items = await databaseService.prisma.beneficiary.findMany({
          where: whereClause,
          orderBy: { createdAt: "desc" }
        });
        return items.map((i) => this.toRecord(i));
      } catch (err) {
        this.logger.warn("Prisma findMany failed, falling back to in-memory", { error: err.message });
      }
    }
    let results = Array.from(this.inMemoryStore.values()).filter((b) => b.userId === userId);
    if (filter?.status && filter.status !== "ALL") {
      results = results.filter((b) => b.status === filter.status);
    }
    if (filter?.currency && filter.currency !== "ALL") {
      results = results.filter((b) => b.currency === filter.currency);
    }
    if (filter?.search) {
      const q = filter.search.toLowerCase();
      results = results.filter(
        (b) => b.beneficiaryName.toLowerCase().includes(q) || b.accountIdentifier.toLowerCase().includes(q)
      );
    }
    return results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
  /**
   * Get single beneficiary by ID with customer ownership validation
   */
  async getById(userId, id) {
    if (databaseService.connectionState) {
      try {
        const item = await databaseService.prisma.beneficiary.findFirst({
          where: { id, userId }
        });
        if (item) {
          return this.toRecord(item);
        }
      } catch (err) {
        this.logger.warn("Prisma findFirst failed, checking in-memory", { error: err.message });
      }
    }
    const mem = this.inMemoryStore.get(id);
    if (mem && mem.userId === userId) {
      return mem;
    }
    return null;
  }
  /**
   * Update beneficiary details with customer ownership validation
   */
  async update(userId, id, input) {
    const existing = await this.getById(userId, id);
    if (!existing) {
      throw new BeneficiaryNotFoundError();
    }
    const now = /* @__PURE__ */ new Date();
    const updatedRecord = {
      ...existing,
      beneficiaryName: input.beneficiaryName ?? existing.beneficiaryName,
      description: input.description !== void 0 ? input.description : existing.description,
      bankCode: input.bankCode !== void 0 ? input.bankCode : existing.bankCode,
      updatedAt: now.toISOString()
    };
    if (databaseService.connectionState) {
      try {
        const updated = await databaseService.prisma.beneficiary.update({
          where: { id },
          data: {
            beneficiaryName: updatedRecord.beneficiaryName,
            description: updatedRecord.description,
            bankCode: updatedRecord.bankCode,
            updatedAt: now
          }
        });
        const mapped = this.toRecord(updated);
        this.inMemoryStore.set(id, mapped);
        this.recordAudit(userId, id, "BENEFICIARY_UPDATED", input);
        return mapped;
      } catch (err) {
        this.logger.warn("Prisma update failed, updating in memory", { error: err.message });
      }
    }
    this.inMemoryStore.set(id, updatedRecord);
    this.recordAudit(userId, id, "BENEFICIARY_UPDATED", input);
    return updatedRecord;
  }
  /**
   * Soft delete beneficiary by setting status to INACTIVE
   */
  async delete(userId, id) {
    const existing = await this.getById(userId, id);
    if (!existing) {
      throw new BeneficiaryNotFoundError();
    }
    const now = /* @__PURE__ */ new Date();
    if (databaseService.connectionState) {
      try {
        await databaseService.prisma.beneficiary.update({
          where: { id },
          data: {
            status: "INACTIVE",
            updatedAt: now
          }
        });
      } catch (err) {
        this.logger.warn("Prisma soft delete failed, setting in-memory status", { error: err.message });
      }
    }
    this.inMemoryStore.set(id, {
      ...existing,
      status: "INACTIVE",
      updatedAt: now.toISOString()
    });
    this.recordAudit(userId, id, "BENEFICIARY_DELETED", {
      beneficiaryName: existing.beneficiaryName
    });
  }
  recordAudit(actorId, targetId, action, metadata) {
    ledgerStore.recordAuditLog({
      actorId,
      targetId,
      action,
      resource: "BENEFICIARY",
      metadata
    });
  }
  clearForTesting() {
    this.inMemoryStore.clear();
  }
};
var beneficiariesService = new BeneficiariesService();

// apps/api/src/auth/guards.ts
var jwtService = new JwtService();
function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.substring(7).trim();
  }
  if (req.headers.cookie) {
    const cookies = Object.fromEntries(
      req.headers.cookie.split(";").map((c) => {
        const [k, ...v] = c.trim().split("=");
        return [k, v.join("=")];
      })
    );
    if (cookies.novara_access_token) {
      return cookies.novara_access_token;
    }
  }
  return null;
}
function authenticate(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({
      success: false,
      statusCode: 401,
      message: "Authentication token is missing. Please provide a valid Bearer token.",
      error: "Unauthorized",
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      path: req.originalUrl
    });
    return;
  }
  if (token.startsWith("sim-token-")) {
    if (process.env.NODE_ENV !== "test") {
      res.status(401).json({
        success: false,
        statusCode: 401,
        message: "Simulated tokens are disabled. Please sign in with a valid account.",
        error: "UnauthorizedSimulatedTokenProhibited",
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        path: req.originalUrl
      });
      return;
    }
    const userId = token.replace("sim-token-", "");
    const user = authStore.findUserById(userId);
    if (user) {
      req.user = {
        userId: user.id,
        email: user.email,
        role: user.role,
        sessionId: `ses-sim-${user.id}`,
        mfaVerified: true
      };
      next();
      return;
    }
  }
  try {
    const payload = jwtService.verify(token);
    const session = authStore.findSessionById(payload.sessionId);
    if (!session || session.isRevoked || session.expiresAt < /* @__PURE__ */ new Date()) {
      res.status(401).json({
        success: false,
        statusCode: 401,
        message: "Session has been revoked or expired. Please re-authenticate.",
        error: "SessionRevoked",
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        path: req.originalUrl
      });
      return;
    }
    req.user = {
      userId: payload.sub,
      email: payload.email,
      role: payload.role,
      sessionId: payload.sessionId,
      mfaVerified: payload.mfaVerified
    };
    next();
  } catch (err) {
    res.status(401).json({
      success: false,
      statusCode: 401,
      message: err?.message || "Invalid or expired authentication token.",
      error: "Unauthorized",
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      path: req.originalUrl
    });
  }
}
function requireRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        statusCode: 401,
        message: "Authentication required before role verification.",
        error: "Unauthorized",
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        path: req.originalUrl
      });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        success: false,
        statusCode: 403,
        message: `Forbidden: role '${req.user.role}' lacks permission for this resource. Required: [${allowedRoles.join(", ")}]`,
        error: "Forbidden",
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        path: req.originalUrl
      });
      return;
    }
    next();
  };
}
function requireOwnershipOrAdmin(paramKey = "userId") {
  return (req, res, next) => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        statusCode: 401,
        message: "Authentication required.",
        error: "Unauthorized",
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        path: req.originalUrl
      });
      return;
    }
    const targetUserId = req.params[paramKey] || req.body?.[paramKey];
    const isOwner = targetUserId && req.user.userId === targetUserId;
    const isPrivilegedStaff = ["SUPER_ADMIN", "SUPPORT"].includes(req.user.role);
    if (!isOwner && !isPrivilegedStaff) {
      res.status(403).json({
        success: false,
        statusCode: 403,
        message: "Access denied: Customer resources may only be accessed by the authorized owner.",
        error: "ForbiddenCustomerIsolation",
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        path: req.originalUrl
      });
      return;
    }
    next();
  };
}
function readOnlyAuditorGuard(req, res, next) {
  if (!req.user) return next();
  if (req.user.role === "READ_ONLY_AUDITOR" || req.user.role === "AUDITOR") {
    const mutativeMethods = ["POST", "PUT", "PATCH", "DELETE"];
    if (mutativeMethods.includes(req.method.toUpperCase())) {
      res.status(403).json({
        success: false,
        statusCode: 403,
        message: "Forbidden: READ_ONLY_AUDITOR is strictly prohibited from mutating records.",
        error: "AuditorMutationProhibited",
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        path: req.originalUrl
      });
      return;
    }
  }
  next();
}
function preventDirectBalanceEdit(req, res, next) {
  if (req.path.includes("/balance") && ["POST", "PUT", "PATCH"].includes(req.method.toUpperCase())) {
    res.status(403).json({
      success: false,
      statusCode: 403,
      message: "Prohibited: Direct balance modifications are forbidden. All financial movements must execute via balanced double-entry journal entries.",
      error: "UnrestrictedBalanceModificationProhibited",
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      path: req.originalUrl
    });
    return;
  }
  next();
}

// apps/api/src/beneficiaries/beneficiaries.controller.ts
var BeneficiariesController = class {
  constructor() {
    this.create = async (req, res, next) => {
      try {
        const userId = req.user.userId;
        const parsed = CreateBeneficiaryInputSchema.parse(req.body);
        const record = await beneficiariesService.create(userId, parsed);
        res.status(201).json({
          success: true,
          data: record,
          meta: {
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        if (err instanceof DuplicateBeneficiaryError) {
          res.status(409).json({
            success: false,
            statusCode: 409,
            message: err.message,
            error: "DuplicateBeneficiary",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        next(err);
      }
    };
    this.list = async (req, res, next) => {
      try {
        const userId = req.user.userId;
        const status = typeof req.query.status === "string" ? req.query.status : void 0;
        const currency = typeof req.query.currency === "string" ? req.query.currency : void 0;
        const search = typeof req.query.search === "string" ? req.query.search : void 0;
        const records = await beneficiariesService.listByUser(userId, { status, currency, search });
        res.status(200).json({
          success: true,
          data: records,
          meta: {
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getById = async (req, res, next) => {
      try {
        const userId = req.user.userId;
        const record = await beneficiariesService.getById(userId, req.params.id);
        if (!record) {
          res.status(404).json({
            success: false,
            statusCode: 404,
            message: "Beneficiary not found or access denied.",
            error: "NotFound",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        res.status(200).json({
          success: true,
          data: record,
          meta: {
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        next(err);
      }
    };
    this.update = async (req, res, next) => {
      try {
        const userId = req.user.userId;
        const parsed = UpdateBeneficiaryInputSchema.parse(req.body);
        const record = await beneficiariesService.update(userId, req.params.id, parsed);
        res.status(200).json({
          success: true,
          data: record,
          meta: {
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        if (err instanceof BeneficiaryNotFoundError) {
          res.status(404).json({
            success: false,
            statusCode: 404,
            message: err.message,
            error: "NotFound",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        next(err);
      }
    };
    this.delete = async (req, res, next) => {
      try {
        const userId = req.user.userId;
        await beneficiariesService.delete(userId, req.params.id);
        res.status(200).json({
          success: true,
          data: { message: "Beneficiary deactivated successfully." },
          meta: {
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        if (err instanceof BeneficiaryNotFoundError) {
          res.status(404).json({
            success: false,
            statusCode: 404,
            message: err.message,
            error: "NotFound",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        next(err);
      }
    };
    this.router = Router();
    this.setupRoutes();
  }
  setupRoutes() {
    this.router.post(
      "/",
      authenticate,
      readOnlyAuditorGuard,
      requireRoles("INDIVIDUAL", "BUSINESS"),
      this.create
    );
    this.router.get(
      "/",
      authenticate,
      requireRoles("INDIVIDUAL", "BUSINESS"),
      this.list
    );
    this.router.get(
      "/:id",
      authenticate,
      requireRoles("INDIVIDUAL", "BUSINESS"),
      this.getById
    );
    this.router.patch(
      "/:id",
      authenticate,
      readOnlyAuditorGuard,
      requireRoles("INDIVIDUAL", "BUSINESS"),
      this.update
    );
    this.router.delete(
      "/:id",
      authenticate,
      readOnlyAuditorGuard,
      requireRoles("INDIVIDUAL", "BUSINESS"),
      this.delete
    );
  }
};
var beneficiariesController = new BeneficiariesController();

// apps/api/src/notifications/notifications.controller.ts
import { Router as Router2 } from "express";
var NotificationsController = class {
  constructor() {
    this.list = async (req, res, next) => {
      try {
        const userId = req.user.userId;
        const page = req.query.page ? parseInt(String(req.query.page), 10) : 1;
        const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 20;
        const category = typeof req.query.category === "string" ? req.query.category : void 0;
        const unreadOnly = req.query.unreadOnly === "true";
        const result = await notificationsService.listByUser(userId, {
          page,
          limit,
          category,
          unreadOnly
        });
        res.status(200).json({
          success: true,
          data: result.notifications,
          meta: {
            total: result.total,
            page: result.page,
            limit: result.limit,
            unreadCount: result.unreadCount,
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getUnreadCount = async (req, res, next) => {
      try {
        const userId = req.user.userId;
        const count = await notificationsService.getUnreadCount(userId);
        res.status(200).json({
          success: true,
          data: { unreadCount: count },
          meta: {
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        next(err);
      }
    };
    this.markAsRead = async (req, res, next) => {
      try {
        const userId = req.user.userId;
        const record = await notificationsService.markAsRead(userId, req.params.id);
        res.status(200).json({
          success: true,
          data: record,
          meta: {
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        if (err instanceof NotificationNotFoundError) {
          res.status(404).json({
            success: false,
            statusCode: 404,
            message: err.message,
            error: "NotFound",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        next(err);
      }
    };
    this.markAllAsRead = async (req, res, next) => {
      try {
        const userId = req.user.userId;
        const result = await notificationsService.markAllAsRead(userId);
        res.status(200).json({
          success: true,
          data: result,
          meta: {
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        next(err);
      }
    };
    this.delete = async (req, res, next) => {
      try {
        const userId = req.user.userId;
        await notificationsService.delete(userId, req.params.id);
        res.status(200).json({
          success: true,
          data: { message: "Notification removed successfully." },
          meta: {
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        if (err instanceof NotificationNotFoundError) {
          res.status(404).json({
            success: false,
            statusCode: 404,
            message: err.message,
            error: "NotFound",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        next(err);
      }
    };
    this.router = Router2();
    this.setupRoutes();
  }
  setupRoutes() {
    this.router.get("/", authenticate, this.list);
    this.router.get("/unread-count", authenticate, this.getUnreadCount);
    this.router.patch("/read-all", authenticate, this.markAllAsRead);
    this.router.patch("/:id/read", authenticate, this.markAsRead);
    this.router.delete("/:id", authenticate, this.delete);
  }
};
var notificationsController = new NotificationsController();

// apps/api/src/support/support.controller.ts
import { Router as Router3 } from "express";

// apps/api/src/support/support.service.ts
import crypto17 from "node:crypto";
var SupportTicketNotFoundError = class extends Error {
  constructor(message = "Support ticket not found or access denied.") {
    super(message);
    this.name = "SupportTicketNotFoundError";
  }
};
var InvalidTicketStatusTransitionError = class extends Error {
  constructor(fromStatus, toStatus) {
    super(`Invalid ticket status transition from ${fromStatus} to ${toStatus}.`);
    this.name = "InvalidTicketStatusTransitionError";
  }
};
var ClosedTicketModificationError = class extends Error {
  constructor(message = "Cannot modify or add messages to a closed support ticket.") {
    super(message);
    this.name = "ClosedTicketModificationError";
  }
};
var SupportTicketService = class {
  constructor() {
    this.logger = new StructuredLogger("SupportTicketService");
    // In-memory stores for fallback
    this.tickets = /* @__PURE__ */ new Map();
    this.messages = /* @__PURE__ */ new Map();
    this.history = /* @__PURE__ */ new Map();
  }
  generateTicketReference() {
    const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10).replace(/-/g, "");
    const rand = crypto17.randomBytes(3).toString("hex").toUpperCase();
    return `TKT-${today}-${rand}`;
  }
  isValidTransition(from, to) {
    if (from === to) return true;
    switch (from) {
      case "OPEN":
        return to === "IN_PROGRESS" || to === "CLOSED";
      case "IN_PROGRESS":
        return to === "WAITING_FOR_CUSTOMER" || to === "RESOLVED" || to === "CLOSED";
      case "WAITING_FOR_CUSTOMER":
        return to === "IN_PROGRESS" || to === "RESOLVED" || to === "CLOSED";
      case "RESOLVED":
        return to === "CLOSED" || to === "OPEN";
      case "CLOSED":
        return false;
      // Terminal state
      default:
        return false;
    }
  }
  /**
   * Customer creates a new support ticket
   */
  async createTicket(customerId, customerEmail, input) {
    const id = crypto17.randomUUID();
    const reference = this.generateTicketReference();
    const now = /* @__PURE__ */ new Date();
    const record = {
      id,
      ticketReference: reference,
      customerId,
      customerEmail,
      subject: input.subject,
      category: input.category,
      description: input.description,
      priority: input.priority || "MEDIUM",
      status: "OPEN",
      assignedStaffId: null,
      assignedStaffEmail: null,
      closedAt: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      messages: [],
      history: []
    };
    const initialHistory = {
      id: crypto17.randomUUID(),
      ticketId: id,
      actorId: customerId,
      actorEmail: customerEmail,
      previousStatus: "NONE",
      newStatus: "OPEN",
      action: "TICKET_CREATED",
      reason: "Initial ticket submission",
      createdAt: now.toISOString()
    };
    if (databaseService.connectionState) {
      try {
        const created = await databaseService.prisma.supportTicket.create({
          data: {
            id,
            ticketReference: reference,
            customerId,
            subject: input.subject,
            category: input.category,
            description: input.description,
            priority: input.priority || "MEDIUM",
            status: "OPEN",
            assignedStaffId: null,
            closedAt: null
          }
        });
        await databaseService.prisma.supportTicketHistory.create({
          data: {
            id: initialHistory.id,
            ticketId: id,
            actorId: customerId,
            previousStatus: "NONE",
            newStatus: "OPEN",
            action: "TICKET_CREATED",
            reason: "Initial ticket submission"
          }
        });
        record.id = created.id;
      } catch (err) {
        this.logger.warn("Prisma create support ticket failed, saving to memory", { error: err.message });
      }
    }
    record.history = [initialHistory];
    this.tickets.set(id, record);
    this.messages.set(id, []);
    this.history.set(id, [initialHistory]);
    await notificationsService.create({
      userId: customerId,
      category: "SUPPORT",
      title: `Support Ticket Received: ${reference}`,
      message: `Your ticket regarding "${input.subject}" has been received. Our team will review it shortly.`,
      referenceId: id,
      referenceType: "SUPPORT_TICKET"
    });
    ledgerStore.recordAuditLog({
      actorId: customerId,
      targetId: id,
      action: "SUPPORT_TICKET_CREATED",
      resource: "SUPPORT_TICKET",
      metadata: { ticketReference: reference, category: input.category }
    });
    return record;
  }
  /**
   * List customer's own tickets
   */
  async listCustomerTickets(customerId, filter) {
    if (databaseService.connectionState) {
      try {
        const whereClause = { customerId };
        if (filter?.status && filter.status !== "ALL") {
          whereClause.status = filter.status;
        }
        const items = await databaseService.prisma.supportTicket.findMany({
          where: whereClause,
          include: {
            customer: { select: { email: true } },
            assignedStaff: { select: { email: true } }
          },
          orderBy: { createdAt: "desc" }
        });
        return items.map((t) => ({
          id: t.id,
          ticketReference: t.ticketReference,
          customerId: t.customerId,
          customerEmail: t.customer?.email,
          subject: t.subject,
          category: t.category,
          description: t.description,
          priority: t.priority,
          status: t.status,
          assignedStaffId: t.assignedStaffId,
          assignedStaffEmail: t.assignedStaff?.email || null,
          closedAt: t.closedAt ? t.closedAt.toISOString() : null,
          createdAt: t.createdAt.toISOString(),
          updatedAt: t.updatedAt.toISOString()
        }));
      } catch (err) {
        this.logger.warn("Prisma listCustomerTickets failed, checking memory", { error: err.message });
      }
    }
    let results = Array.from(this.tickets.values()).filter((t) => t.customerId === customerId);
    if (filter?.status && filter.status !== "ALL") {
      results = results.filter((t) => t.status === filter.status);
    }
    return results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
  /**
   * Get single ticket by ID with messages and history
   */
  async getTicketById(userId, ticketId, isStaff = false) {
    if (databaseService.connectionState) {
      try {
        const whereClause = { id: ticketId };
        if (!isStaff) {
          whereClause.customerId = userId;
        }
        const ticket = await databaseService.prisma.supportTicket.findFirst({
          where: whereClause,
          include: {
            customer: { select: { email: true } },
            assignedStaff: { select: { email: true } },
            messages: {
              include: { sender: { select: { email: true } } },
              orderBy: { createdAt: "asc" }
            },
            history: {
              include: { actor: { select: { email: true } } },
              orderBy: { createdAt: "asc" }
            }
          }
        });
        if (ticket) {
          return {
            id: ticket.id,
            ticketReference: ticket.ticketReference,
            customerId: ticket.customerId,
            customerEmail: ticket.customer?.email,
            subject: ticket.subject,
            category: ticket.category,
            description: ticket.description,
            priority: ticket.priority,
            status: ticket.status,
            assignedStaffId: ticket.assignedStaffId,
            assignedStaffEmail: ticket.assignedStaff?.email || null,
            closedAt: ticket.closedAt ? ticket.closedAt.toISOString() : null,
            createdAt: ticket.createdAt.toISOString(),
            updatedAt: ticket.updatedAt.toISOString(),
            messages: ticket.messages.map((m) => ({
              id: m.id,
              ticketId: m.ticketId,
              senderId: m.senderId,
              senderEmail: m.sender?.email,
              senderRole: m.senderRole,
              message: m.message,
              isStaff: m.isStaff,
              createdAt: m.createdAt.toISOString()
            })),
            history: ticket.history.map((h) => ({
              id: h.id,
              ticketId: h.ticketId,
              actorId: h.actorId,
              actorEmail: h.actor?.email,
              previousStatus: h.previousStatus,
              newStatus: h.newStatus,
              action: h.action,
              reason: h.reason,
              createdAt: h.createdAt.toISOString()
            }))
          };
        }
      } catch (err) {
        this.logger.warn("Prisma getTicketById failed, checking memory", { error: err.message });
      }
    }
    const mem = this.tickets.get(ticketId);
    if (!mem || !isStaff && mem.customerId !== userId) {
      throw new SupportTicketNotFoundError();
    }
    return {
      ...mem,
      messages: this.messages.get(ticketId) || [],
      history: this.history.get(ticketId) || []
    };
  }
  /**
   * Add message to a ticket
   */
  async addMessage(ticketId, senderId, senderEmail, senderRole, message, isStaff) {
    const ticket = await this.getTicketById(senderId, ticketId, isStaff);
    if (!ticket) {
      throw new SupportTicketNotFoundError();
    }
    if (!isStaff && ticket.customerId !== senderId) {
      throw new SupportTicketNotFoundError();
    }
    if (ticket.status === "CLOSED") {
      throw new ClosedTicketModificationError("Cannot add messages to a closed support ticket.");
    }
    const messageId = crypto17.randomUUID();
    const now = /* @__PURE__ */ new Date();
    const messageRecord = {
      id: messageId,
      ticketId,
      senderId,
      senderEmail,
      senderRole,
      message,
      isStaff,
      createdAt: now.toISOString()
    };
    if (databaseService.connectionState) {
      try {
        await databaseService.prisma.supportMessage.create({
          data: {
            id: messageId,
            ticketId,
            senderId,
            senderRole,
            message,
            isStaff
          }
        });
      } catch (err) {
        this.logger.warn("Prisma create support message failed, saving in memory", { error: err.message });
      }
    }
    const ticketMessages = this.messages.get(ticketId) || [];
    ticketMessages.push(messageRecord);
    this.messages.set(ticketId, ticketMessages);
    if (!isStaff && ticket.status === "WAITING_FOR_CUSTOMER") {
      await this.updateStatus(ticketId, "IN_PROGRESS", senderId, senderEmail, "Customer responded to ticket");
    }
    if (isStaff) {
      await notificationsService.create({
        userId: ticket.customerId,
        category: "SUPPORT",
        title: `Support Update: ${ticket.ticketReference}`,
        message: `A staff member replied to your ticket: "${ticket.subject}".`,
        referenceId: ticketId,
        referenceType: "SUPPORT_TICKET"
      });
    }
    return messageRecord;
  }
  /**
   * Staff/Admin lists all tickets with filtering and pagination
   */
  async listAllTickets(filter) {
    const page = Math.max(1, filter?.page || 1);
    const limit = Math.min(100, Math.max(1, filter?.limit || 20));
    const skip = (page - 1) * limit;
    if (databaseService.connectionState) {
      try {
        const whereClause = {};
        if (filter?.status && filter.status !== "ALL") {
          whereClause.status = filter.status;
        }
        if (filter?.category && filter.category !== "ALL") {
          whereClause.category = filter.category;
        }
        if (filter?.assignedStaffId && filter.assignedStaffId !== "ALL") {
          whereClause.assignedStaffId = filter.assignedStaffId;
        }
        if (filter?.search) {
          whereClause.OR = [
            { ticketReference: { contains: filter.search, mode: "insensitive" } },
            { subject: { contains: filter.search, mode: "insensitive" } }
          ];
        }
        const [items, total2] = await Promise.all([
          databaseService.prisma.supportTicket.findMany({
            where: whereClause,
            include: {
              customer: { select: { email: true } },
              assignedStaff: { select: { email: true } }
            },
            orderBy: { createdAt: "desc" },
            skip,
            take: limit
          }),
          databaseService.prisma.supportTicket.count({ where: whereClause })
        ]);
        return {
          tickets: items.map((t) => ({
            id: t.id,
            ticketReference: t.ticketReference,
            customerId: t.customerId,
            customerEmail: t.customer?.email,
            subject: t.subject,
            category: t.category,
            description: t.description,
            priority: t.priority,
            status: t.status,
            assignedStaffId: t.assignedStaffId,
            assignedStaffEmail: t.assignedStaff?.email || null,
            closedAt: t.closedAt ? t.closedAt.toISOString() : null,
            createdAt: t.createdAt.toISOString(),
            updatedAt: t.updatedAt.toISOString()
          })),
          total: total2,
          page,
          limit
        };
      } catch (err) {
        this.logger.warn("Prisma listAllTickets failed, checking memory", { error: err.message });
      }
    }
    let results = Array.from(this.tickets.values());
    if (filter?.status && filter.status !== "ALL") {
      results = results.filter((t) => t.status === filter.status);
    }
    if (filter?.category && filter.category !== "ALL") {
      results = results.filter((t) => t.category === filter.category);
    }
    if (filter?.assignedStaffId && filter.assignedStaffId !== "ALL") {
      results = results.filter((t) => t.assignedStaffId === filter.assignedStaffId);
    }
    if (filter?.search) {
      const q = filter.search.toLowerCase();
      results = results.filter(
        (t) => t.ticketReference.toLowerCase().includes(q) || t.subject.toLowerCase().includes(q)
      );
    }
    const total = results.length;
    results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const paginated = results.slice(skip, skip + limit);
    return { tickets: paginated, total, page, limit };
  }
  /**
   * Update ticket status with state machine enforcement
   */
  async updateStatus(ticketId, newStatus, actorId, actorEmail, reason) {
    const ticket = await this.getTicketById(actorId, ticketId, true);
    if (!ticket) {
      throw new SupportTicketNotFoundError();
    }
    if (!this.isValidTransition(ticket.status, newStatus)) {
      throw new InvalidTicketStatusTransitionError(ticket.status, newStatus);
    }
    const now = /* @__PURE__ */ new Date();
    const isClosed = newStatus === "CLOSED";
    const closedAt = isClosed ? now.toISOString() : ticket.closedAt;
    const historyRecord = {
      id: crypto17.randomUUID(),
      ticketId,
      actorId,
      actorEmail,
      previousStatus: ticket.status,
      newStatus,
      action: "STATUS_CHANGED",
      reason: reason || null,
      createdAt: now.toISOString()
    };
    if (databaseService.connectionState) {
      try {
        await databaseService.prisma.supportTicket.update({
          where: { id: ticketId },
          data: {
            status: newStatus,
            closedAt: isClosed ? now : newStatus === "OPEN" ? null : void 0,
            updatedAt: now
          }
        });
        await databaseService.prisma.supportTicketHistory.create({
          data: {
            id: historyRecord.id,
            ticketId,
            actorId,
            previousStatus: ticket.status,
            newStatus,
            action: "STATUS_CHANGED",
            reason: reason || null
          }
        });
      } catch (err) {
        this.logger.warn("Prisma update status failed, updating memory", { error: err.message });
      }
    }
    const updatedTicket = {
      ...ticket,
      status: newStatus,
      closedAt: isClosed ? now.toISOString() : newStatus === "OPEN" ? null : ticket.closedAt,
      updatedAt: now.toISOString()
    };
    this.tickets.set(ticketId, updatedTicket);
    const ticketHistory = this.history.get(ticketId) || [];
    ticketHistory.push(historyRecord);
    this.history.set(ticketId, ticketHistory);
    await notificationsService.create({
      userId: ticket.customerId,
      category: "SUPPORT",
      title: `Ticket Status Updated: ${ticket.ticketReference}`,
      message: `Your ticket status changed from ${ticket.status} to ${newStatus}.${reason ? ` Note: ${reason}` : ""}`,
      referenceId: ticketId,
      referenceType: "SUPPORT_TICKET"
    });
    ledgerStore.recordAuditLog({
      actorId,
      targetId: ticketId,
      action: "SUPPORT_TICKET_STATUS_UPDATED",
      resource: "SUPPORT_TICKET",
      metadata: { previousStatus: ticket.status, newStatus, reason }
    });
    return updatedTicket;
  }
  /**
   * Assign staff member to ticket
   */
  async assignTicket(ticketId, staffId, staffEmail, actorId, actorEmail) {
    const ticket = await this.getTicketById(actorId, ticketId, true);
    if (!ticket) {
      throw new SupportTicketNotFoundError();
    }
    if (ticket.status === "CLOSED") {
      throw new ClosedTicketModificationError("Cannot assign staff to a closed support ticket.");
    }
    const now = /* @__PURE__ */ new Date();
    const historyRecord = {
      id: crypto17.randomUUID(),
      ticketId,
      actorId,
      actorEmail,
      previousStatus: ticket.status,
      newStatus: ticket.status,
      action: "TICKET_ASSIGNED",
      reason: `Assigned to staff ${staffEmail}`,
      createdAt: now.toISOString()
    };
    if (databaseService.connectionState) {
      try {
        await databaseService.prisma.supportTicket.update({
          where: { id: ticketId },
          data: {
            assignedStaffId: staffId,
            updatedAt: now
          }
        });
        await databaseService.prisma.supportTicketHistory.create({
          data: {
            id: historyRecord.id,
            ticketId,
            actorId,
            previousStatus: ticket.status,
            newStatus: ticket.status,
            action: "TICKET_ASSIGNED",
            reason: `Assigned to staff ${staffEmail}`
          }
        });
      } catch (err) {
        this.logger.warn("Prisma assign ticket failed, updating memory", { error: err.message });
      }
    }
    const updatedTicket = {
      ...ticket,
      assignedStaffId: staffId,
      assignedStaffEmail: staffEmail,
      updatedAt: now.toISOString()
    };
    this.tickets.set(ticketId, updatedTicket);
    const ticketHistory = this.history.get(ticketId) || [];
    ticketHistory.push(historyRecord);
    this.history.set(ticketId, ticketHistory);
    ledgerStore.recordAuditLog({
      actorId,
      targetId: ticketId,
      action: "SUPPORT_TICKET_ASSIGNED",
      resource: "SUPPORT_TICKET",
      metadata: { assignedStaffId: staffId, assignedStaffEmail: staffEmail }
    });
    return updatedTicket;
  }
  clearForTesting() {
    this.tickets.clear();
    this.messages.clear();
    this.history.clear();
  }
};
var supportTicketService = new SupportTicketService();

// apps/api/src/support/support.controller.ts
var SupportController = class {
  constructor() {
    this.createTicket = async (req, res, next) => {
      try {
        const user = req.user;
        const parsed = CreateSupportTicketInputSchema.parse(req.body);
        const ticket = await supportTicketService.createTicket(user.userId, user.email, parsed);
        res.status(201).json({
          success: true,
          data: ticket,
          meta: {
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        next(err);
      }
    };
    this.listTickets = async (req, res, next) => {
      try {
        const user = req.user;
        const status = typeof req.query.status === "string" ? req.query.status : void 0;
        const tickets = await supportTicketService.listCustomerTickets(user.userId, { status });
        res.status(200).json({
          success: true,
          data: tickets,
          meta: {
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getTicketById = async (req, res, next) => {
      try {
        const user = req.user;
        const ticket = await supportTicketService.getTicketById(user.userId, req.params.id, false);
        res.status(200).json({
          success: true,
          data: ticket,
          meta: {
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        if (err instanceof ClosedTicketModificationError) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: err.message,
            error: "ClosedTicketModification",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        if (err instanceof SupportTicketNotFoundError) {
          res.status(404).json({
            success: false,
            statusCode: 404,
            message: err.message,
            error: "NotFound",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        next(err);
      }
    };
    this.addMessage = async (req, res, next) => {
      try {
        const user = req.user;
        const parsed = CreateSupportMessageInputSchema.parse(req.body);
        const message = await supportTicketService.addMessage(
          req.params.id,
          user.userId,
          user.email,
          user.role,
          parsed.message,
          false
        );
        res.status(201).json({
          success: true,
          data: message,
          meta: {
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        if (err instanceof ClosedTicketModificationError) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: err.message,
            error: "ClosedTicketModification",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        if (err instanceof SupportTicketNotFoundError) {
          res.status(404).json({
            success: false,
            statusCode: 404,
            message: err.message,
            error: "NotFound",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        next(err);
      }
    };
    this.router = Router3();
    this.setupRoutes();
  }
  setupRoutes() {
    this.router.post(
      "/tickets",
      authenticate,
      readOnlyAuditorGuard,
      requireRoles("INDIVIDUAL", "BUSINESS"),
      this.createTicket
    );
    this.router.get(
      "/tickets",
      authenticate,
      requireRoles("INDIVIDUAL", "BUSINESS"),
      this.listTickets
    );
    this.router.get(
      "/tickets/:id",
      authenticate,
      requireRoles("INDIVIDUAL", "BUSINESS"),
      this.getTicketById
    );
    this.router.post(
      "/tickets/:id/messages",
      authenticate,
      readOnlyAuditorGuard,
      requireRoles("INDIVIDUAL", "BUSINESS"),
      this.addMessage
    );
  }
};
var supportController = new SupportController();

// apps/api/src/support/support-admin.controller.ts
import { Router as Router4 } from "express";
var SupportAdminController = class {
  constructor() {
    this.listAllTickets = async (req, res, next) => {
      try {
        const page = req.query.page ? parseInt(String(req.query.page), 10) : 1;
        const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 20;
        const status = typeof req.query.status === "string" ? req.query.status : void 0;
        const category = typeof req.query.category === "string" ? req.query.category : void 0;
        const assignedStaffId = typeof req.query.assignedStaffId === "string" ? req.query.assignedStaffId : void 0;
        const search = typeof req.query.search === "string" ? req.query.search : void 0;
        const result = await supportTicketService.listAllTickets({
          page,
          limit,
          status,
          category,
          assignedStaffId,
          search
        });
        res.status(200).json({
          success: true,
          data: result.tickets,
          meta: {
            total: result.total,
            page: result.page,
            limit: result.limit,
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getTicketById = async (req, res, next) => {
      try {
        const user = req.user;
        const ticket = await supportTicketService.getTicketById(user.userId, req.params.id, true);
        res.status(200).json({
          success: true,
          data: ticket,
          meta: {
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        if (err instanceof ClosedTicketModificationError) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: err.message,
            error: "ClosedTicketModification",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        if (err instanceof SupportTicketNotFoundError) {
          res.status(404).json({
            success: false,
            statusCode: 404,
            message: err.message,
            error: "NotFound",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        next(err);
      }
    };
    this.assignTicket = async (req, res, next) => {
      try {
        const actor = req.user;
        const parsed = AssignSupportTicketInputSchema.parse(req.body);
        const staffUser = await authStore.findUserById(parsed.staffId);
        const staffEmail = staffUser ? staffUser.email : "support@novarafinance.org";
        const updated = await supportTicketService.assignTicket(
          req.params.id,
          parsed.staffId,
          staffEmail,
          actor.userId,
          actor.email
        );
        res.status(200).json({
          success: true,
          data: updated,
          meta: {
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        if (err instanceof ClosedTicketModificationError) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: err.message,
            error: "ClosedTicketModification",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        if (err instanceof SupportTicketNotFoundError) {
          res.status(404).json({
            success: false,
            statusCode: 404,
            message: err.message,
            error: "NotFound",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        next(err);
      }
    };
    this.updateStatus = async (req, res, next) => {
      try {
        const actor = req.user;
        const parsed = UpdateSupportTicketStatusInputSchema.parse(req.body);
        const updated = await supportTicketService.updateStatus(
          req.params.id,
          parsed.status,
          actor.userId,
          actor.email,
          parsed.reason
        );
        res.status(200).json({
          success: true,
          data: updated,
          meta: {
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        if (err instanceof ClosedTicketModificationError) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: err.message,
            error: "ClosedTicketModification",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        if (err instanceof SupportTicketNotFoundError) {
          res.status(404).json({
            success: false,
            statusCode: 404,
            message: err.message,
            error: "NotFound",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        if (err instanceof InvalidTicketStatusTransitionError) {
          res.status(409).json({
            success: false,
            statusCode: 409,
            message: err.message,
            error: "ConflictInvalidTransition",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        next(err);
      }
    };
    this.addStaffMessage = async (req, res, next) => {
      try {
        const actor = req.user;
        const parsed = CreateSupportMessageInputSchema.parse(req.body);
        const message = await supportTicketService.addMessage(
          req.params.id,
          actor.userId,
          actor.email,
          actor.role,
          parsed.message,
          true
        );
        res.status(201).json({
          success: true,
          data: message,
          meta: {
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        if (err instanceof ClosedTicketModificationError) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: err.message,
            error: "ClosedTicketModification",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        if (err instanceof SupportTicketNotFoundError) {
          res.status(404).json({
            success: false,
            statusCode: 404,
            message: err.message,
            error: "NotFound",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        next(err);
      }
    };
    this.router = Router4();
    this.setupRoutes();
  }
  setupRoutes() {
    this.router.get(
      "/tickets",
      authenticate,
      requireRoles("SUPER_ADMIN", "SUPPORT", "READ_ONLY_AUDITOR"),
      this.listAllTickets
    );
    this.router.get(
      "/tickets/:id",
      authenticate,
      requireRoles("SUPER_ADMIN", "SUPPORT", "READ_ONLY_AUDITOR"),
      this.getTicketById
    );
    this.router.patch(
      "/tickets/:id/assign",
      authenticate,
      readOnlyAuditorGuard,
      requireRoles("SUPER_ADMIN", "SUPPORT"),
      this.assignTicket
    );
    this.router.patch(
      "/tickets/:id/status",
      authenticate,
      readOnlyAuditorGuard,
      requireRoles("SUPER_ADMIN", "SUPPORT"),
      this.updateStatus
    );
    this.router.post(
      "/tickets/:id/messages",
      authenticate,
      readOnlyAuditorGuard,
      requireRoles("SUPER_ADMIN", "SUPPORT"),
      this.addStaffMessage
    );
  }
};
var supportAdminController = new SupportAdminController();

// apps/api/src/statements/statements.controller.ts
import { Router as Router5 } from "express";

// apps/api/src/statements/statements.service.ts
import crypto18 from "node:crypto";
import Decimal10 from "decimal.js";

// apps/api/src/statements/pdf-generator.service.ts
var PdfGeneratorService = class {
  /**
   * Escape parentheses and backslashes for PDF literal text strings
   */
  escapePdfText(str) {
    return str.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  }
  /**
   * Generates a genuine valid binary PDF document buffer for a statement preview
   */
  generateStatementPdf(preview, reference) {
    const textLines = [];
    textLines.push({ text: "NOVARA FINANCIAL SERVICES", size: 16, isBold: true });
    textLines.push({ text: "SIMULATED ACCOUNT ACTIVITY STATEMENT REPORT", size: 11, isBold: true });
    textLines.push({ text: "--------------------------------------------------------------------------------", size: 9 });
    textLines.push({ text: `Statement Reference : ${reference}`, size: 9 });
    textLines.push({ text: `Account Number      : ${preview.account.maskedAccountNumber}`, size: 9 });
    textLines.push({ text: `Customer Name       : ${preview.account.customerName}`, size: 9 });
    textLines.push({ text: `Currency            : ${preview.account.currency}`, size: 9 });
    textLines.push({ text: `Statement Period    : ${preview.period.startDate} to ${preview.period.endDate}`, size: 9 });
    textLines.push({ text: `Generated At        : ${preview.generatedAt}`, size: 8 });
    textLines.push({ text: "--------------------------------------------------------------------------------", size: 9 });
    textLines.push({ text: "FINANCIAL SUMMARY (DERIVED FROM IMMUTABLE LEDGER):", size: 10, isBold: true });
    textLines.push({ text: `Opening Balance     : ${preview.summary.currency} ${preview.summary.openingBalance}`, size: 9 });
    textLines.push({ text: `Total Inflows (+)   : ${preview.summary.currency} ${preview.summary.totalCredits}`, size: 9 });
    textLines.push({ text: `Total Outflows (-)  : ${preview.summary.currency} ${preview.summary.totalDebits}`, size: 9 });
    textLines.push({ text: `Net Movement        : ${preview.summary.currency} ${preview.summary.netDelta}`, size: 9 });
    textLines.push({ text: `Closing Balance     : ${preview.summary.currency} ${preview.summary.closingBalance}`, size: 10, isBold: true });
    textLines.push({ text: `Transaction Count   : ${preview.summary.transactionCount}`, size: 9 });
    textLines.push({ text: "--------------------------------------------------------------------------------", size: 9 });
    textLines.push({ text: "DATE        REFERENCE           DESCRIPTION             DEBIT      CREDIT     BALANCE", size: 8, isBold: true });
    textLines.push({ text: "--------------------------------------------------------------------------------", size: 8 });
    if (preview.transactions.length === 0) {
      textLines.push({ text: "No ledger transactions recorded during this statement period.", size: 8 });
    } else {
      for (const tx of preview.transactions.slice(0, 35)) {
        const d = tx.date.padEnd(11);
        const r = tx.reference.padEnd(19);
        const desc = (tx.description.length > 20 ? tx.description.slice(0, 17) + "..." : tx.description).padEnd(23);
        const dr = (tx.debit === "0.00" ? "-" : tx.debit).padStart(10);
        const cr = (tx.credit === "0.00" ? "-" : tx.credit).padStart(10);
        const bal = tx.balance.padStart(11);
        textLines.push({ text: `${d} ${r} ${desc} ${dr} ${cr} ${bal}`, size: 7.5 });
      }
      if (preview.transactions.length > 35) {
        textLines.push({ text: `... and ${preview.transactions.length - 35} additional transactions ...`, size: 8 });
      }
    }
    textLines.push({ text: "================================================================================", size: 8 });
    textLines.push({ text: "MANDATORY REGULATORY NOTICE:", size: 8, isBold: true });
    textLines.push({ text: SIMULATION_DISCLAIMER, size: 7.5 });
    textLines.push({ text: "================================================================================", size: 8 });
    let contentStream = "BT\n";
    let currentY = 750;
    const startX = 40;
    for (const line of textLines) {
      const escaped = this.escapePdfText(line.text);
      const fontRef = line.isBold ? "/F2" : "/F1";
      contentStream += `${fontRef} ${line.size} Tf
`;
      contentStream += `1 0 0 1 ${startX} ${currentY} Tm
`;
      contentStream += `(${escaped}) Tj
`;
      currentY -= line.size + 4.5;
    }
    contentStream += "ET\n";
    const streamLength = Buffer.byteLength(contentStream, "utf8");
    const objects = [];
    objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
    objects.push("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");
    objects.push(
      "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n"
    );
    objects.push("4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n");
    objects.push("5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n");
    objects.push(`6 0 obj
<< /Length ${streamLength} >>
stream
${contentStream}endstream
endobj
`);
    const header = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
    let currentOffset = Buffer.byteLength(header, "binary");
    const offsets = [0];
    for (const obj of objects) {
      offsets.push(currentOffset);
      currentOffset += Buffer.byteLength(obj, "utf8");
    }
    let xref = `xref
0 ${objects.length + 1}
0000000000 65535 f 
`;
    for (let i = 1; i <= objects.length; i++) {
      const offStr = String(offsets[i]).padStart(10, "0");
      xref += `${offStr} 00000 n 
`;
    }
    const startXrefOffset = currentOffset;
    const trailer = `trailer
<< /Size ${objects.length + 1} /Root 1 0 R >>
startxref
${startXrefOffset}
%%EOF
`;
    const fullPdf = header + objects.join("") + xref + trailer;
    return Buffer.from(fullPdf, "binary");
  }
};
var pdfGeneratorService = new PdfGeneratorService();

// apps/api/src/statements/statements.service.ts
var SIMULATION_DISCLAIMER = "SIMULATED ACCOUNT ACTIVITY REPORT \u2014 NOT AN OFFICIAL BANK STATEMENT. FOR DEMONSTRATION PURPOSES ONLY.";
var StatementNotFoundError = class extends Error {
  constructor(message = "Statement record not found or access token expired.") {
    super(message);
    this.statusCode = 404;
    this.name = "StatementNotFoundError";
    if (message.includes("already been consumed")) {
      this.statusCode = 410;
    }
  }
};
var AccountAccessDeniedError = class extends Error {
  constructor(message = "Account not found or access denied.") {
    super(message);
    this.name = "AccountAccessDeniedError";
  }
};
var StatementsService = class {
  constructor() {
    this.logger = new StructuredLogger("StatementsService");
    this.statementStore = /* @__PURE__ */ new Map();
    this.tokenHashMap = /* @__PURE__ */ new Map();
    // tokenHash -> statementId
    this.consumptionLocks = /* @__PURE__ */ new Set();
  }
  // Lock for in-memory single-use concurrency
  generateReference() {
    const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10).replace(/-/g, "");
    const rand = crypto18.randomBytes(3).toString("hex").toUpperCase();
    return `STM-${today}-${rand}`;
  }
  /**
   * Preview activity report for a date range without generating download records
   */
  async previewStatement(customerId, accountId, startDateStr, endDateStr) {
    const account = await customerAccountRepository.findById(accountId);
    if (!account || account.customerId !== customerId) {
      throw new AccountAccessDeniedError();
    }
    const customer = await authStore.findUserById(customerId);
    const customerName = customer ? customer.email.split("@")[0].toUpperCase() : "VALUED CUSTOMER";
    const startDate = new Date(startDateStr);
    startDate.setUTCHours(0, 0, 0, 0);
    const endDate = new Date(endDateStr);
    endDate.setUTCHours(23, 59, 59, 999);
    let ledgerAccountId = account.ledgerAccountId;
    if (!ledgerAccountId) {
      const ledgerAcc = ledgerStore.findAccountByCustomerAccountId(account.id);
      if (ledgerAcc) ledgerAccountId = ledgerAcc.id;
    }
    const lines = ledgerAccountId ? ledgerStore.getLinesByAccountId(ledgerAccountId) : [];
    let openingBal = new Decimal10(0);
    const periodEntries = [];
    for (const line of lines) {
      const entry = ledgerStore.findJournalEntryById(line.journalEntryId);
      if (!entry || !["POSTED", "REVERSED"].includes(entry.status) || !entry.postedAt) continue;
      const entryDate = entry.postedAt;
      const lineAmt = new Decimal10(line.amount);
      if (entryDate < startDate) {
        if (line.direction === "CREDIT") {
          openingBal = openingBal.plus(lineAmt);
        } else {
          openingBal = openingBal.minus(lineAmt);
        }
      } else if (entryDate <= endDate) {
        periodEntries.push({
          date: entryDate,
          entryNumber: entry.entryNumber,
          description: line.description || entry.description,
          direction: line.direction,
          amount: lineAmt,
          status: entry.status
        });
      }
    }
    periodEntries.sort((a, b) => a.date.getTime() - b.date.getTime());
    let runningBal = new Decimal10(openingBal);
    let totalDebits = new Decimal10(0);
    let totalCredits = new Decimal10(0);
    const transactionLines = [];
    for (const pe of periodEntries) {
      let debit = "0.00";
      let credit = "0.00";
      if (pe.direction === "CREDIT") {
        credit = pe.amount.toFixed(2);
        runningBal = runningBal.plus(pe.amount);
        totalCredits = totalCredits.plus(pe.amount);
      } else {
        debit = pe.amount.toFixed(2);
        runningBal = runningBal.minus(pe.amount);
        totalDebits = totalDebits.plus(pe.amount);
      }
      transactionLines.push({
        date: pe.date.toISOString().slice(0, 10),
        reference: pe.entryNumber,
        description: pe.description,
        type: pe.direction === "CREDIT" ? "DEPOSIT/INWARD" : "PAYMENT/OUTWARD",
        debit,
        credit,
        balance: runningBal.toFixed(2),
        currency: account.currency,
        status: pe.status
      });
    }
    const closingBal = runningBal;
    const netDelta = totalCredits.minus(totalDebits);
    return {
      account: {
        id: account.id,
        accountNumber: account.accountNumber,
        maskedAccountNumber: `\u2022\u2022\u2022\u2022 ${account.accountNumber.slice(-4)}`,
        currency: account.currency,
        market: account.market,
        customerName
      },
      period: {
        startDate: startDateStr,
        endDate: endDateStr
      },
      summary: {
        openingBalance: openingBal.toFixed(2),
        closingBalance: closingBal.toFixed(2),
        totalDebits: totalDebits.toFixed(2),
        totalCredits: totalCredits.toFixed(2),
        netDelta: netDelta.toFixed(2),
        transactionCount: transactionLines.length,
        currency: account.currency
      },
      transactions: transactionLines,
      disclaimer: SIMULATION_DISCLAIMER,
      generatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  /**
   * Export statement as CSV or formatted document, generating persistent record & secure token
   */
  async exportStatement(customerId, input) {
    const preview = await this.previewStatement(
      customerId,
      input.accountId,
      input.startDate,
      input.endDate
    );
    const statementId = crypto18.randomUUID();
    const reference = this.generateReference();
    const downloadToken = crypto18.randomBytes(32).toString("hex");
    const downloadTokenHash = crypto18.createHash("sha256").update(downloadToken).digest("hex");
    const downloadExpiresAt = new Date(Date.now() + 15 * 60 * 1e3);
    const now = /* @__PURE__ */ new Date();
    let content = "";
    if (input.format === "CSV") {
      content = this.generateCsvContent(preview, reference);
    } else {
      content = pdfGeneratorService.generateStatementPdf(preview, reference);
    }
    const record = {
      id: statementId,
      statementReference: reference,
      customerId,
      accountId: input.accountId,
      accountNumber: preview.account.accountNumber,
      currency: preview.account.currency,
      format: input.format,
      startDate: input.startDate,
      endDate: input.endDate,
      openingBalance: preview.summary.openingBalance,
      closingBalance: preview.summary.closingBalance,
      transactionCount: preview.summary.transactionCount,
      downloadToken,
      createdAt: now.toISOString(),
      disclaimer: SIMULATION_DISCLAIMER
    };
    if (databaseService.connectionState) {
      try {
        await databaseService.prisma.statementRecord.create({
          data: {
            id: statementId,
            statementReference: reference,
            customerId,
            accountId: input.accountId,
            currency: preview.account.currency,
            format: input.format,
            startDate: new Date(input.startDate),
            endDate: new Date(input.endDate),
            openingBalance: new Decimal10(preview.summary.openingBalance),
            closingBalance: new Decimal10(preview.summary.closingBalance),
            transactionCount: preview.summary.transactionCount,
            downloadToken: null,
            // Zero plaintext token in persistent DB storage
            downloadTokenHash,
            downloadExpiresAt,
            isConsumed: false
          }
        });
      } catch (err) {
        this.logger.warn("Prisma statement record create failed, saving to memory", { error: err.message });
      }
    }
    this.statementStore.set(statementId, {
      record,
      content,
      downloadTokenHash,
      downloadExpiresAt,
      isConsumed: false,
      consumedAt: null
    });
    this.tokenHashMap.set(downloadTokenHash, statementId);
    this.tokenHashMap.set(downloadToken, statementId);
    ledgerStore.recordAuditLog({
      actorId: customerId,
      targetId: statementId,
      action: "STATEMENT_GENERATED",
      resource: "STATEMENT",
      metadata: {
        statementReference: reference,
        accountId: input.accountId,
        currency: preview.account.currency,
        format: input.format
      }
    });
    return { record, content };
  }
  /**
   * List previously generated statements for customer
   */
  async listStatements(customerId) {
    if (databaseService.connectionState) {
      try {
        const items = await databaseService.prisma.statementRecord.findMany({
          where: { customerId },
          include: { account: { select: { accountNumber: true } } },
          orderBy: { createdAt: "desc" }
        });
        return items.map((s) => ({
          id: s.id,
          statementReference: s.statementReference,
          customerId: s.customerId,
          accountId: s.accountId,
          accountNumber: s.account?.accountNumber,
          currency: s.currency,
          format: s.format,
          startDate: s.startDate.toISOString().slice(0, 10),
          endDate: s.endDate.toISOString().slice(0, 10),
          openingBalance: s.openingBalance.toString(),
          closingBalance: s.closingBalance.toString(),
          transactionCount: s.transactionCount,
          downloadToken: s.downloadToken,
          createdAt: s.createdAt.toISOString(),
          disclaimer: SIMULATION_DISCLAIMER
        }));
      } catch (err) {
        this.logger.warn("Prisma listStatements failed, checking memory", { error: err.message });
      }
    }
    return Array.from(this.statementStore.values()).filter((s) => s.record.customerId === customerId).map((s) => s.record).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
  /**
   * Get single statement by ID with customer ownership validation
   */
  async getStatementById(customerId, id) {
    if (databaseService.connectionState) {
      try {
        const s = await databaseService.prisma.statementRecord.findFirst({
          where: { id, customerId },
          include: { account: { select: { accountNumber: true } } }
        });
        if (s) {
          return {
            id: s.id,
            statementReference: s.statementReference,
            customerId: s.customerId,
            accountId: s.accountId,
            accountNumber: s.account?.accountNumber,
            currency: s.currency,
            format: s.format,
            startDate: s.startDate.toISOString().slice(0, 10),
            endDate: s.endDate.toISOString().slice(0, 10),
            openingBalance: s.openingBalance.toString(),
            closingBalance: s.closingBalance.toString(),
            transactionCount: s.transactionCount,
            downloadToken: s.downloadToken,
            createdAt: s.createdAt.toISOString(),
            disclaimer: SIMULATION_DISCLAIMER
          };
        }
      } catch (err) {
        this.logger.warn("Prisma getStatementById failed, checking memory", { error: err.message });
      }
    }
    const item = this.statementStore.get(id);
    if (!item || item.record.customerId !== customerId) {
      throw new StatementNotFoundError();
    }
    return item.record;
  }
  /**
   * Fetch statement content via secure single-use download token.
   * Atomically consumes the token to prevent replay attacks.
   */
  async getStatementByToken(token) {
    const tokenHash = crypto18.createHash("sha256").update(token).digest("hex");
    if (databaseService.connectionState) {
      try {
        const updatedRows = await databaseService.prisma.$queryRaw`
          UPDATE statement_records
          SET is_consumed = true, consumed_at = NOW()
          WHERE (download_token_hash = ${tokenHash} OR download_token = ${token})
            AND is_consumed = false
            AND (download_expires_at IS NULL OR download_expires_at > NOW())
          RETURNING *;
        `;
        if (updatedRows && updatedRows.length > 0) {
          const s = updatedRows[0];
          const preview = await this.previewStatement(
            s.customer_id || s.customerId,
            s.account_id || s.accountId,
            s.start_date instanceof Date ? s.start_date.toISOString().slice(0, 10) : String(s.start_date).slice(0, 10),
            s.end_date instanceof Date ? s.end_date.toISOString().slice(0, 10) : String(s.end_date).slice(0, 10)
          );
          const content = s.format === "CSV" ? this.generateCsvContent(preview, s.statement_reference || s.statementReference) : pdfGeneratorService.generateStatementPdf(preview, s.statement_reference || s.statementReference);
          const record = {
            id: s.id,
            statementReference: s.statement_reference || s.statementReference,
            customerId: s.customer_id || s.customerId,
            accountId: s.account_id || s.accountId,
            accountNumber: preview.account.accountNumber,
            currency: s.currency,
            format: s.format,
            startDate: preview.period.startDate,
            endDate: preview.period.endDate,
            openingBalance: preview.summary.openingBalance,
            closingBalance: preview.summary.closingBalance,
            transactionCount: preview.summary.transactionCount,
            downloadToken: token,
            createdAt: s.created_at instanceof Date ? s.created_at.toISOString() : String(s.created_at),
            disclaimer: SIMULATION_DISCLAIMER
          };
          return { record, content };
        }
        const check = await databaseService.prisma.statementRecord.findFirst({
          where: {
            OR: [
              { downloadTokenHash: tokenHash },
              { downloadToken: token }
            ]
          }
        });
        if (check) {
          if (check.isConsumed) {
            throw new StatementNotFoundError("Download token has already been consumed (single-use only).");
          }
          if (check.downloadExpiresAt && check.downloadExpiresAt < /* @__PURE__ */ new Date()) {
            throw new StatementNotFoundError("Download token has expired.");
          }
        }
      } catch (err) {
        if (err instanceof StatementNotFoundError) throw err;
        this.logger.warn("Prisma atomic download consumption failed, falling back to memory", { error: err.message });
      }
    }
    const statementId = this.tokenHashMap.get(tokenHash) || this.tokenHashMap.get(token);
    if (statementId) {
      if (this.consumptionLocks.has(statementId)) {
        throw new StatementNotFoundError("Download token has already been consumed (single-use only).");
      }
      const stored = this.statementStore.get(statementId);
      if (stored) {
        if (stored.isConsumed) {
          throw new StatementNotFoundError("Download token has already been consumed (single-use only).");
        }
        if (stored.downloadExpiresAt && stored.downloadExpiresAt < /* @__PURE__ */ new Date()) {
          throw new StatementNotFoundError("Download token has expired.");
        }
        this.consumptionLocks.add(statementId);
        stored.isConsumed = true;
        stored.consumedAt = /* @__PURE__ */ new Date();
        return { record: stored.record, content: stored.content };
      }
    }
    throw new StatementNotFoundError("Invalid or expired download token.");
  }
  generateCsvContent(preview, ref) {
    const lines = [];
    lines.push(`NOVARA FINANCIAL - ACCOUNT ACTIVITY REPORT (SIMULATION)`);
    lines.push(`Reference,${ref}`);
    lines.push(`Account Number,${preview.account.accountNumber}`);
    lines.push(`Currency,${preview.account.currency}`);
    lines.push(`Period,${preview.period.startDate} to ${preview.period.endDate}`);
    lines.push(`Opening Balance,${preview.summary.openingBalance}`);
    lines.push(`Closing Balance,${preview.summary.closingBalance}`);
    lines.push(`Total Debits,${preview.summary.totalDebits}`);
    lines.push(`Total Credits,${preview.summary.totalCredits}`);
    lines.push(`Net Delta,${preview.summary.netDelta}`);
    lines.push(`Disclaimer,"${SIMULATION_DISCLAIMER}"`);
    lines.push("");
    lines.push("Date,Reference,Description,Type,Debit,Credit,Balance,Currency,Status");
    for (const tx of preview.transactions) {
      lines.push(
        `"${tx.date}","${tx.reference}","${tx.description.replace(/"/g, '""')}","${tx.type}",${tx.debit},${tx.credit},${tx.balance},${tx.currency},${tx.status}`
      );
    }
    return lines.join("\n");
  }
  generatePdfTextContent(preview, ref) {
    const sep = "=".repeat(78);
    const lineSep = "-".repeat(78);
    const rows = preview.transactions.map((tx) => {
      const d = tx.date.padEnd(10);
      const r = tx.reference.padEnd(18);
      const desc = (tx.description.length > 20 ? tx.description.slice(0, 17) + "..." : tx.description).padEnd(20);
      const dr = tx.debit.padStart(9);
      const cr = tx.credit.padStart(9);
      const bal = tx.balance.padStart(10);
      return `${d} ${r} ${desc} ${dr} ${cr} ${bal}`;
    });
    return [
      sep,
      "                      NOVARA FINANCIAL SERVICES                       ",
      "             SIMULATED ACCOUNT ACTIVITY STATEMENT REPORT              ",
      sep,
      ` Statement Reference : ${ref}`,
      ` Customer            : ${preview.account.customerName}`,
      ` Account Number      : ${preview.account.accountNumber} (${preview.account.maskedAccountNumber})`,
      ` Currency            : ${preview.account.currency}`,
      ` Statement Period    : ${preview.period.startDate} to ${preview.period.endDate}`,
      ` Generated At        : ${preview.generatedAt}`,
      lineSep,
      " FINANCIAL SUMMARY",
      ` Opening Balance     : ${preview.summary.currency} ${preview.summary.openingBalance}`,
      ` Total Inflows (+)   : ${preview.summary.currency} ${preview.summary.totalCredits}`,
      ` Total Outflows (-)  : ${preview.summary.currency} ${preview.summary.totalDebits}`,
      ` Net Movement        : ${preview.summary.currency} ${preview.summary.netDelta}`,
      ` Closing Balance     : ${preview.summary.currency} ${preview.summary.closingBalance}`,
      ` Transaction Count   : ${preview.summary.transactionCount}`,
      lineSep,
      " DATE       REFERENCE          DESCRIPTION          DEBIT     CREDIT    BALANCE   ",
      lineSep,
      rows.length > 0 ? rows.join("\n") : " No transactions posted during this period.",
      lineSep,
      " IMPORTANT NOTICE:",
      ` ${SIMULATION_DISCLAIMER}`,
      sep
    ].join("\n");
  }
  clearForTesting() {
    this.statementStore.clear();
    this.tokenHashMap.clear();
    this.consumptionLocks.clear();
  }
};
var statementsService = new StatementsService();

// apps/api/src/statements/statements.controller.ts
var StatementsController = class {
  constructor() {
    this.listStatements = async (req, res, next) => {
      try {
        const user = req.user;
        const list = await statementsService.listStatements(user.userId);
        res.status(200).json({
          success: true,
          data: list,
          meta: {
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        next(err);
      }
    };
    this.previewStatement = async (req, res, next) => {
      try {
        const user = req.user;
        const { accountId, startDate, endDate } = req.body;
        if (!accountId || !startDate || !endDate) {
          res.status(400).json({
            success: false,
            statusCode: 400,
            message: "accountId, startDate (YYYY-MM-DD), and endDate (YYYY-MM-DD) are required.",
            error: "BadRequest",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        const preview = await statementsService.previewStatement(
          user.userId,
          accountId,
          startDate,
          endDate
        );
        res.status(200).json({
          success: true,
          data: preview,
          meta: {
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        if (err instanceof AccountAccessDeniedError) {
          res.status(403).json({
            success: false,
            statusCode: 403,
            message: err.message,
            error: "Forbidden",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        next(err);
      }
    };
    this.exportStatement = async (req, res, next) => {
      try {
        const user = req.user;
        const parsed = ExportStatementInputSchema.parse(req.body);
        const { record } = await statementsService.exportStatement(user.userId, parsed);
        res.status(201).json({
          success: true,
          data: record,
          meta: {
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        if (err instanceof AccountAccessDeniedError) {
          res.status(403).json({
            success: false,
            statusCode: 403,
            message: err.message,
            error: "Forbidden",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        next(err);
      }
    };
    this.getStatementById = async (req, res, next) => {
      try {
        const user = req.user;
        const record = await statementsService.getStatementById(user.userId, req.params.id);
        res.status(200).json({
          success: true,
          data: record,
          meta: {
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            correlationId: req.headers["x-correlation-id"] || void 0
          }
        });
      } catch (err) {
        if (err instanceof StatementNotFoundError) {
          res.status(404).json({
            success: false,
            statusCode: 404,
            message: err.message,
            error: "NotFound",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        next(err);
      }
    };
    this.downloadByToken = async (req, res, next) => {
      try {
        const token = req.params.token;
        const { record, content } = await statementsService.getStatementByToken(token);
        const extension = record.format === "CSV" ? "csv" : "pdf";
        const filename = `novara-statement-${record.statementReference}.${extension}`;
        const contentType = record.format === "CSV" ? "text/csv; charset=utf-8" : "application/pdf";
        res.setHeader("Content-Type", contentType);
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        res.status(200).send(content);
      } catch (err) {
        if (err instanceof StatementNotFoundError) {
          const statusCode = err.statusCode || 404;
          res.status(statusCode).json({
            success: false,
            statusCode,
            message: err.message,
            error: statusCode === 410 ? "GoneConsumed" : "NotFound",
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        next(err);
      }
    };
    this.router = Router5();
    this.setupRoutes();
  }
  setupRoutes() {
    this.router.get(
      "/",
      authenticate,
      requireRoles("INDIVIDUAL", "BUSINESS"),
      this.listStatements
    );
    this.router.post(
      "/preview",
      authenticate,
      requireRoles("INDIVIDUAL", "BUSINESS"),
      this.previewStatement
    );
    this.router.post(
      "/export",
      authenticate,
      readOnlyAuditorGuard,
      requireRoles("INDIVIDUAL", "BUSINESS"),
      this.exportStatement
    );
    this.router.get(
      "/download/:token",
      this.downloadByToken
    );
    this.router.get(
      "/:id",
      authenticate,
      requireRoles("INDIVIDUAL", "BUSINESS"),
      this.getStatementById
    );
  }
};
var statementsController = new StatementsController();

// apps/api/src/cards/cards.service.ts
import crypto19 from "node:crypto";
import Decimal11 from "decimal.js";
var CLEARING_ACCOUNTS2 = {
  USD: "asset-clearing-usd",
  BRL: "asset-clearing-brl",
  XAF: "asset-clearing-xaf"
};
var CURRENCY_DECIMALS2 = {
  USD: 2,
  BRL: 2,
  XAF: 0
};
function formatCardNumber(raw16) {
  return raw16.replace(/(\d{4})(?=\d)/g, "$1 ");
}
function generateCardDigits(cardType) {
  const prefix = cardType === "METAL" ? "453289" : "453241";
  let body = "";
  for (let i = 0; i < 10; i++) {
    body += crypto19.randomInt(0, 10).toString();
  }
  const raw = prefix + body;
  const cvv = crypto19.randomInt(100, 999).toString();
  return {
    fullNumber: formatCardNumber(raw),
    last4: raw.slice(-4),
    cvv
  };
}
function createHttpError(message, status, error = "BadRequest") {
  const err = new Error(message);
  err.status = status;
  err.error = error;
  return err;
}
var MERCHANT_PRESETS = [
  {
    name: "Cloudflare Pro",
    category: "Software & Cloud",
    channel: "ONLINE",
    suggestedAmount: { USD: "20.00", BRL: "115.00", XAF: "12300" }
  },
  {
    name: "Blue Bottle Coffee",
    category: "Dining & Coffee",
    channel: "IN_STORE",
    suggestedAmount: { USD: "8.50", BRL: "42.00", XAF: "4500" }
  },
  {
    name: "Delta Air Lines",
    category: "Travel & Transit",
    channel: "INTERNATIONAL",
    suggestedAmount: { USD: "145.00", BRL: "850.00", XAF: "89000" }
  },
  {
    name: "Amazon Marketplace",
    category: "Retail & Supplies",
    channel: "ONLINE",
    suggestedAmount: { USD: "54.00", BRL: "310.00", XAF: "33000" }
  },
  {
    name: "Uber City Ride",
    category: "Transport",
    channel: "IN_STORE",
    suggestedAmount: { USD: "18.75", BRL: "68.00", XAF: "6500" }
  }
];
var CardsService = class {
  constructor(accountRepo = customerAccountRepository, ledgerService2 = ledgerProvisioningService) {
    this.accountRepo = accountRepo;
    this.ledgerService = ledgerService2;
    this.cards = /* @__PURE__ */ new Map();
    this.transactions = [];
    this.seedDefaults();
  }
  seedDefaults() {
    if (this.cards.size > 0) return;
    const now = "2026-01-12T09:00:00.000Z";
    const virtualUsd = {
      id: "card-ind-001-usd-virt",
      customerId: "usr-ind-001",
      accountId: "acc-cust-ind-001-usd",
      accountNumber: "SIM-NOVARA-1010-USD-581920",
      currency: "USD",
      cardType: "VIRTUAL",
      nickname: "Everyday Virtual",
      cardholderName: "INDIVIDUAL",
      brand: "NOVARA PAY",
      fullNumber: "4532 4190 8821 9024",
      last4: "9024",
      expiryMonth: "11",
      expiryYear: "29",
      cvv: "482",
      status: "ACTIVE",
      monthlyLimit: "5000.00",
      dailyLimit: "1500.00",
      controls: {
        onlinePayments: true,
        internationalPayments: true,
        contactlessPayments: true
      },
      frozenReason: null,
      frozenBy: null,
      createdAt: now,
      updatedAt: now
    };
    const sophiaCard = {
      id: "card-ind-003-usd-metal",
      customerId: "usr-ind-003",
      accountId: "acc-cust-ind-003-usd",
      accountNumber: "SIM-NOVARA-US-USD-847291",
      currency: "USD",
      cardType: "METAL",
      nickname: "Travel Metal",
      cardholderName: "SOPHIA MARTINEZ",
      brand: "NOVARA PAY",
      fullNumber: "4532 8941 6610 1842",
      last4: "1842",
      expiryMonth: "08",
      expiryYear: "30",
      cvv: "719",
      status: "ACTIVE",
      monthlyLimit: "10000.00",
      dailyLimit: "2500.00",
      controls: {
        onlinePayments: true,
        internationalPayments: true,
        contactlessPayments: true
      },
      frozenReason: null,
      frozenBy: null,
      createdAt: now,
      updatedAt: now
    };
    this.cards.set(virtualUsd.id, virtualUsd);
    this.cards.set(sophiaCard.id, sophiaCard);
  }
  getSpendTotals(cardId, currency) {
    const now = /* @__PURE__ */ new Date();
    const monthPrefix = now.toISOString().slice(0, 7);
    const dayPrefix = now.toISOString().slice(0, 10);
    let month = new Decimal11(0);
    let today = new Decimal11(0);
    for (const tx of this.transactions) {
      if (tx.cardId !== cardId || tx.status !== "SETTLED" || tx.currency !== currency) continue;
      const amt = new Decimal11(tx.amount);
      if (tx.createdAt.startsWith(monthPrefix)) {
        month = month.plus(amt);
      }
      if (tx.createdAt.startsWith(dayPrefix)) {
        today = today.plus(amt);
      }
    }
    return { month, today };
  }
  toDto(card, includeSecrets = false) {
    const decimals = CURRENCY_DECIMALS2[card.currency];
    const totals = this.getSpendTotals(card.id, card.currency);
    const owner = authStore.findUserById(card.customerId);
    const derivedName = owner?.email ? owner.email.split("@")[0].replace(/[._-]/g, " ").toUpperCase() : card.cardholderName;
    return {
      id: card.id,
      customerId: card.customerId,
      customerEmail: owner?.email,
      accountId: card.accountId,
      accountNumber: card.accountNumber,
      currency: card.currency,
      cardType: card.cardType,
      nickname: card.nickname,
      cardholderName: derivedName,
      brand: card.brand,
      maskedNumber: `\u2022\u2022\u2022\u2022 \u2022\u2022\u2022\u2022 \u2022\u2022\u2022\u2022 ${card.last4}`,
      last4: card.last4,
      ...includeSecrets ? { fullNumber: card.fullNumber, cvv: card.cvv } : {},
      expiryMonth: card.expiryMonth,
      expiryYear: card.expiryYear,
      status: card.status,
      monthlyLimit: new Decimal11(card.monthlyLimit).toFixed(decimals),
      dailyLimit: new Decimal11(card.dailyLimit).toFixed(decimals),
      spentThisMonth: totals.month.toFixed(decimals),
      spentToday: totals.today.toFixed(decimals),
      controls: { ...card.controls },
      frozenReason: card.frozenReason,
      frozenBy: card.frozenBy,
      createdAt: card.createdAt,
      updatedAt: card.updatedAt
    };
  }
  getMerchantPresets() {
    return MERCHANT_PRESETS;
  }
  listCustomerCards(customerId) {
    return Array.from(this.cards.values()).filter((c) => c.customerId === customerId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((c) => this.toDto(c, false));
  }
  getCardDetails(cardId, actorId, actorRole, revealSecrets = false) {
    const card = this.cards.get(cardId);
    if (!card) throw createHttpError("Card not found.", 404, "NotFound");
    const isStaff = ["SUPER_ADMIN", "COMPLIANCE_OFFICER", "FINANCE_OPERATOR", "SUPPORT", "READ_ONLY_AUDITOR"].includes(actorRole);
    if (card.customerId !== actorId && !isStaff) {
      throw createHttpError("You do not have access to this card.", 403, "Forbidden");
    }
    const allowSecrets = revealSecrets && card.customerId === actorId;
    return this.toDto(card, allowSecrets);
  }
  listCustomerTransactions(customerId, cardId) {
    return this.transactions.filter((tx) => tx.customerId === customerId && (!cardId || tx.cardId === cardId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async issueCard(input, actorId) {
    if (!input.accountId) {
      throw createHttpError("Select an active account to link this card to.", 400, "ValidationError");
    }
    const account = await this.accountRepo.findById(input.accountId);
    if (!account) {
      throw createHttpError("Selected account could not be found.", 404, "AccountNotFound");
    }
    if (account.customerId !== actorId) {
      throw createHttpError("You can only issue cards linked to your own accounts.", 403, "Forbidden");
    }
    if (account.status !== "ACTIVE" || account.isRestricted) {
      throw createHttpError("The linked account must be active and unrestricted.", 400, "AccountNotActive");
    }
    const currency = account.currency;
    const decimals = CURRENCY_DECIMALS2[currency] ?? 2;
    const cardType = input.cardType === "METAL" ? "METAL" : "VIRTUAL";
    const nickname = (input.nickname || "").trim().slice(0, 32) || (cardType === "METAL" ? "Metal Card" : "Virtual Card");
    let monthlyLimit;
    let dailyLimit;
    try {
      monthlyLimit = new Decimal11(String(input.monthlyLimit || (currency === "XAF" ? "1500000" : currency === "BRL" ? "15000" : "5000")));
      dailyLimit = new Decimal11(String(input.dailyLimit || (currency === "XAF" ? "500000" : currency === "BRL" ? "5000" : "1500")));
    } catch {
      throw createHttpError("Spending limits must be valid numbers.", 400, "ValidationError");
    }
    if (monthlyLimit.lte(0) || dailyLimit.lte(0)) {
      throw createHttpError("Spending limits must be greater than zero.", 400, "ValidationError");
    }
    if (dailyLimit.gt(monthlyLimit)) {
      throw createHttpError("Daily limit cannot exceed the monthly limit.", 400, "ValidationError");
    }
    const ownerCards = Array.from(this.cards.values()).filter(
      (c) => c.customerId === actorId && c.status !== "CANCELLED"
    );
    if (ownerCards.length >= 6) {
      throw createHttpError("Maximum of 6 active or frozen cards reached.", 400, "LimitExceeded");
    }
    const digits = generateCardDigits(cardType);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const expiryYear = String(((/* @__PURE__ */ new Date()).getFullYear() + 4) % 100).padStart(2, "0");
    const expiryMonth = String((/* @__PURE__ */ new Date()).getMonth() + 1).padStart(2, "0");
    const owner = authStore.findUserById(actorId);
    const cardholderName = (owner?.email ? owner.email.split("@")[0] : "MEMBER").replace(/[._-]/g, " ").toUpperCase();
    const record = {
      id: `card-${crypto19.randomBytes(6).toString("hex")}`,
      customerId: actorId,
      accountId: account.id,
      accountNumber: account.accountNumber,
      currency,
      cardType,
      nickname,
      cardholderName,
      brand: "NOVARA PAY",
      fullNumber: digits.fullNumber,
      last4: digits.last4,
      expiryMonth,
      expiryYear,
      cvv: digits.cvv,
      status: "ACTIVE",
      monthlyLimit: monthlyLimit.toFixed(decimals),
      dailyLimit: dailyLimit.toFixed(decimals),
      controls: {
        onlinePayments: true,
        internationalPayments: true,
        contactlessPayments: true
      },
      frozenReason: null,
      frozenBy: null,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    this.cards.set(record.id, record);
    notificationsService.create({
      userId: actorId,
      category: "ACCOUNT",
      title: "New Card Issued",
      message: `${record.nickname} (\u2022\u2022\u2022\u2022 ${record.last4}) is now active and linked to ${record.accountNumber}.`,
      referenceId: record.id,
      referenceType: "ACCOUNT"
    }).catch(() => {
    });
    return this.toDto(record, false);
  }
  updateControls(cardId, input, actorId, actorRole) {
    const card = this.cards.get(cardId);
    if (!card) throw createHttpError("Card not found.", 404, "NotFound");
    const isAdmin = actorRole === "SUPER_ADMIN";
    if (card.customerId !== actorId && !isAdmin) {
      throw createHttpError("You cannot modify this card.", 403, "Forbidden");
    }
    if (card.status === "CANCELLED") {
      throw createHttpError("Cancelled cards cannot be updated.", 400, "CardCancelled");
    }
    const decimals = CURRENCY_DECIMALS2[card.currency];
    let nextMonthly = new Decimal11(card.monthlyLimit);
    let nextDaily = new Decimal11(card.dailyLimit);
    if (input.monthlyLimit !== void 0) {
      try {
        nextMonthly = new Decimal11(String(input.monthlyLimit));
      } catch {
        throw createHttpError("Invalid monthly limit.", 400, "ValidationError");
      }
      if (nextMonthly.lte(0)) throw createHttpError("Monthly limit must be positive.", 400, "ValidationError");
    }
    if (input.dailyLimit !== void 0) {
      try {
        nextDaily = new Decimal11(String(input.dailyLimit));
      } catch {
        throw createHttpError("Invalid daily limit.", 400, "ValidationError");
      }
      if (nextDaily.lte(0)) throw createHttpError("Daily limit must be positive.", 400, "ValidationError");
    }
    if (nextDaily.gt(nextMonthly)) {
      throw createHttpError("Daily limit cannot exceed monthly limit.", 400, "ValidationError");
    }
    if (typeof input.nickname === "string" && input.nickname.trim()) {
      card.nickname = input.nickname.trim().slice(0, 32);
    }
    card.monthlyLimit = nextMonthly.toFixed(decimals);
    card.dailyLimit = nextDaily.toFixed(decimals);
    if (input.controls) {
      if (typeof input.controls.onlinePayments === "boolean") {
        card.controls.onlinePayments = input.controls.onlinePayments;
      }
      if (typeof input.controls.internationalPayments === "boolean") {
        card.controls.internationalPayments = input.controls.internationalPayments;
      }
      if (typeof input.controls.contactlessPayments === "boolean") {
        card.controls.contactlessPayments = input.controls.contactlessPayments;
      }
    }
    card.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    return this.toDto(card, false);
  }
  setCardStatus(cardId, status, actorId, actorRole, reason) {
    const card = this.cards.get(cardId);
    if (!card) throw createHttpError("Card not found.", 404, "NotFound");
    const isStaffAdmin = ["SUPER_ADMIN", "COMPLIANCE_OFFICER", "SUPPORT"].includes(actorRole);
    if (card.customerId !== actorId && !isStaffAdmin) {
      throw createHttpError("You do not have permission to change this card status.", 403, "Forbidden");
    }
    if (card.status === "CANCELLED") {
      throw createHttpError("Cancelled cards cannot be reactivated.", 400, "CardCancelled");
    }
    if (status === "ACTIVE" && card.frozenBy === "ADMIN" && !isStaffAdmin) {
      throw createHttpError(
        "This card was frozen by Novara Operations. Contact support to restore access.",
        403,
        "AdminFrozenCard"
      );
    }
    card.status = status;
    if (status === "FROZEN") {
      card.frozenReason = (reason || "").trim() || (isStaffAdmin && card.customerId !== actorId ? "Frozen by operations review" : "Frozen by cardholder");
      card.frozenBy = isStaffAdmin && card.customerId !== actorId ? "ADMIN" : "CUSTOMER";
    } else {
      card.frozenReason = null;
      card.frozenBy = null;
    }
    card.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    const isExternalAdminAction = isStaffAdmin && card.customerId !== actorId;
    const title = status === "FROZEN" ? isExternalAdminAction ? "Card Frozen by Operations" : "Card Frozen" : status === "CANCELLED" ? "Card Cancelled" : "Card Unfrozen";
    notificationsService.create({
      userId: card.customerId,
      category: "SECURITY",
      title,
      message: `${card.nickname} (\u2022\u2022\u2022\u2022 ${card.last4}) is now ${status.toLowerCase()}.${card.frozenReason ? ` Reason: ${card.frozenReason}` : ""}`,
      referenceId: card.id,
      referenceType: "ACCOUNT"
    }).catch(() => {
    });
    return this.toDto(card, false);
  }
  async simulateSpend(cardId, input, actorId) {
    const card = this.cards.get(cardId);
    if (!card) throw createHttpError("Card not found.", 404, "NotFound");
    if (card.customerId !== actorId) {
      throw createHttpError("You can only simulate purchases on your own cards.", 403, "Forbidden");
    }
    const merchantName = (input.merchantName || "").trim().slice(0, 48);
    const merchantCategory = (input.merchantCategory || "General Retail").trim().slice(0, 32);
    const channel = input.channel === "INTERNATIONAL" || input.channel === "IN_STORE" ? input.channel : "ONLINE";
    if (!merchantName) {
      throw createHttpError("Enter a merchant name.", 400, "ValidationError");
    }
    let parsedAmount;
    try {
      parsedAmount = new Decimal11(String(input.amount || "").trim());
    } catch {
      throw createHttpError("Enter a valid purchase amount.", 400, "ValidationError");
    }
    if (!parsedAmount.isFinite() || parsedAmount.lte(0)) {
      throw createHttpError("Purchase amount must be greater than zero.", 400, "ValidationError");
    }
    const currency = card.currency;
    const decimals = CURRENCY_DECIMALS2[currency];
    const displayAmt = parsedAmount.toFixed(decimals);
    const ledgerAmt = parsedAmount.toFixed(currency === "XAF" ? 0 : 4);
    const reference = `CRD-${crypto19.randomBytes(4).toString("hex").toUpperCase()}`;
    const recordDecline = (reason) => {
      const declinedTx = {
        id: `ctx-${crypto19.randomUUID()}`,
        cardId: card.id,
        cardLast4: card.last4,
        cardNickname: card.nickname,
        customerId: card.customerId,
        accountId: card.accountId,
        accountNumber: card.accountNumber,
        merchantName,
        merchantCategory,
        channel,
        amount: displayAmt,
        currency,
        status: "DECLINED",
        declineReason: reason,
        reference,
        journalEntryId: null,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      this.transactions.unshift(declinedTx);
      const err = createHttpError(reason, 400, "CardSpendDeclined");
      err.declinedTransaction = declinedTx;
      throw err;
    };
    if (card.status === "FROZEN") recordDecline("Card is currently frozen.");
    if (card.status === "CANCELLED") recordDecline("Card has been cancelled.");
    if (channel === "ONLINE" && !card.controls.onlinePayments) {
      recordDecline("Online payments are disabled for this card.");
    }
    if (channel === "INTERNATIONAL" && !card.controls.internationalPayments) {
      recordDecline("International payments are disabled for this card.");
    }
    if (channel === "IN_STORE" && !card.controls.contactlessPayments) {
      recordDecline("Contactless / in-store payments are disabled for this card.");
    }
    const totals = this.getSpendTotals(card.id, currency);
    if (totals.today.plus(parsedAmount).gt(new Decimal11(card.dailyLimit))) {
      recordDecline(`Exceeds daily card limit (${currency} ${card.dailyLimit}).`);
    }
    if (totals.month.plus(parsedAmount).gt(new Decimal11(card.monthlyLimit))) {
      recordDecline(`Exceeds monthly card limit (${currency} ${card.monthlyLimit}).`);
    }
    const account = await this.accountRepo.findById(card.accountId);
    if (!account || account.status !== "ACTIVE" || account.isRestricted) {
      recordDecline("Linked wallet is inactive or restricted.");
    }
    const derived = await this.ledgerService.getDerivedBalance(account.ledgerAccountId);
    if (new Decimal11(derived.netBalance).lt(parsedAmount)) {
      recordDecline(
        `Insufficient balance in ${currency} wallet (available: ${currency} ${new Decimal11(derived.netBalance).toFixed(decimals)}).`
      );
    }
    const entry = await ledgerPostingService.postAdjustmentEntry({
      idempotencyKey: `card-spend-${reference}`,
      correlationId: `corr-${reference}`,
      actorId,
      reason: `Card purchase at ${merchantName} (\u2022\u2022\u2022\u2022 ${card.last4})`,
      description: `Card spend ${currency} ${displayAmt} at ${merchantName} (${reference})`,
      lines: [
        {
          ledgerAccountId: account.ledgerAccountId,
          direction: "DEBIT",
          amount: ledgerAmt,
          currency,
          description: `${merchantName} \xB7 Card \u2022\u2022\u2022\u2022 ${card.last4}`
        },
        {
          ledgerAccountId: CLEARING_ACCOUNTS2[currency],
          direction: "CREDIT",
          amount: ledgerAmt,
          currency,
          description: `Card settlement clearing (${reference})`
        }
      ]
    });
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    await this.accountRepo.recordAuditEvent({
      id: `aud-${crypto19.randomUUID()}`,
      accountId: account.id,
      actorId,
      action: "ACCOUNT_BALANCE_DEBITED",
      reason: `Card purchase at ${merchantName} (\u2022\u2022\u2022\u2022 ${card.last4})`,
      metadata: {
        reference,
        merchantName,
        channel,
        amount: ledgerAmt,
        cardId: card.id,
        journalEntryId: entry.id
      },
      timestamp: nowIso
    });
    const settledTx = {
      id: `ctx-${crypto19.randomUUID()}`,
      cardId: card.id,
      cardLast4: card.last4,
      cardNickname: card.nickname,
      customerId: card.customerId,
      accountId: card.accountId,
      accountNumber: card.accountNumber,
      merchantName,
      merchantCategory,
      channel,
      amount: displayAmt,
      currency,
      status: "SETTLED",
      declineReason: null,
      reference,
      journalEntryId: entry.id,
      createdAt: nowIso
    };
    this.transactions.unshift(settledTx);
    const updatedBalance = await this.ledgerService.getDerivedBalance(account.ledgerAccountId);
    const updatedBalStr = new Decimal11(updatedBalance.netBalance).toFixed(decimals);
    notificationsService.create({
      userId: card.customerId,
      category: "TRANSFER",
      title: "Card Purchase Settled",
      message: `${currency} ${displayAmt} spent at ${merchantName} on \u2022\u2022\u2022\u2022 ${card.last4}. New balance: ${currency} ${updatedBalStr}.`,
      referenceId: entry.id,
      referenceType: "ACCOUNT"
    }).catch(() => {
    });
    return {
      transaction: settledTx,
      card: this.toDto(card, false),
      updatedAccountBalance: updatedBalStr
    };
  }
  getAdminOverview() {
    const allCards = Array.from(this.cards.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((c) => this.toDto(c, false));
    const volume = {
      USD: new Decimal11(0),
      BRL: new Decimal11(0),
      XAF: new Decimal11(0)
    };
    for (const tx of this.transactions) {
      if (tx.status !== "SETTLED") continue;
      volume[tx.currency] = (volume[tx.currency] || new Decimal11(0)).plus(new Decimal11(tx.amount));
    }
    const totalSettledVolumeByCurrency = {
      USD: volume.USD.toFixed(2),
      BRL: volume.BRL.toFixed(2),
      XAF: volume.XAF.toFixed(0)
    };
    return {
      totalCards: allCards.length,
      activeCards: allCards.filter((c) => c.status === "ACTIVE").length,
      frozenCards: allCards.filter((c) => c.status === "FROZEN").length,
      cancelledCards: allCards.filter((c) => c.status === "CANCELLED").length,
      totalSettledVolumeByCurrency,
      cards: allCards,
      recentTransactions: this.transactions.slice(0, 50)
    };
  }
};
var cardsService = new CardsService();

// apps/api/src/cards/cards.controller.ts
function getActor(req) {
  const user = req.user || {};
  return {
    userId: user.userId || user.id || "",
    role: user.role || ""
  };
}
var CardsController = class {
  constructor() {
    this.listMyCards = async (req, res, next) => {
      try {
        const { userId } = getActor(req);
        const cards = cardsService.listCustomerCards(userId);
        res.status(200).json({
          success: true,
          data: {
            cards,
            merchants: cardsService.getMerchantPresets()
          },
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.listMyTransactions = async (req, res, next) => {
      try {
        const { userId } = getActor(req);
        const cardId = typeof req.query.cardId === "string" ? req.query.cardId : void 0;
        const transactions = cardsService.listCustomerTransactions(userId, cardId);
        res.status(200).json({
          success: true,
          data: { transactions },
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getCardById = async (req, res, next) => {
      try {
        const { userId, role } = getActor(req);
        const reveal = req.query.reveal === "true";
        const card = cardsService.getCardDetails(String(req.params.id), userId, role, reveal);
        res.status(200).json({
          success: true,
          data: card,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.issueCard = async (req, res, next) => {
      try {
        const { userId } = getActor(req);
        const card = await cardsService.issueCard(req.body || {}, userId);
        res.status(201).json({
          success: true,
          data: card,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.updateControls = async (req, res, next) => {
      try {
        const { userId, role } = getActor(req);
        const card = cardsService.updateControls(String(req.params.id), req.body || {}, userId, role);
        res.status(200).json({
          success: true,
          data: card,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.freezeCard = async (req, res, next) => {
      try {
        const { userId, role } = getActor(req);
        const card = cardsService.setCardStatus(
          String(req.params.id),
          "FROZEN",
          userId,
          role,
          req.body?.reason
        );
        res.status(200).json({
          success: true,
          data: card,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.unfreezeCard = async (req, res, next) => {
      try {
        const { userId, role } = getActor(req);
        const card = cardsService.setCardStatus(
          String(req.params.id),
          "ACTIVE",
          userId,
          role,
          req.body?.reason
        );
        res.status(200).json({
          success: true,
          data: card,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.cancelCard = async (req, res, next) => {
      try {
        const { userId, role } = getActor(req);
        const card = cardsService.setCardStatus(
          String(req.params.id),
          "CANCELLED",
          userId,
          role,
          req.body?.reason
        );
        res.status(200).json({
          success: true,
          data: card,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.simulateSpend = async (req, res, next) => {
      try {
        const { userId } = getActor(req);
        const result = await cardsService.simulateSpend(String(req.params.id), req.body || {}, userId);
        res.status(201).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        if (err?.declinedTransaction) {
          res.status(err.status || 400).json({
            success: false,
            statusCode: err.status || 400,
            message: err.message,
            error: err.error || "CardSpendDeclined",
            data: { declinedTransaction: err.declinedTransaction },
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            path: req.originalUrl
          });
          return;
        }
        next(err);
      }
    };
    this.adminOverview = async (_req, res, next) => {
      try {
        const overview = cardsService.getAdminOverview();
        res.status(200).json({
          success: true,
          data: overview,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
  }
};
var cardsController = new CardsController();

// apps/api/src/crypto/crypto.service.ts
import crypto20 from "node:crypto";
import Decimal12 from "decimal.js";

// apps/api/src/transfers/fx-market.service.ts
var FX_TICKER_BASE_CURRENCIES = ["USD", "EUR", "GBP", "BRL", "XAF"];
var GLOBAL_FX_CURRENCIES = [
  { code: "EUR", name: "Euro", region: "Eurozone", decimals: 4, defaultPerUsd: 0.9365 },
  { code: "GBP", name: "British Pound", region: "United Kingdom", decimals: 4, defaultPerUsd: 0.7836 },
  { code: "JPY", name: "Japanese Yen", region: "Japan", decimals: 2, defaultPerUsd: 161.76 },
  { code: "CHF", name: "Swiss Franc", region: "Switzerland", decimals: 4, defaultPerUsd: 0.8662 },
  { code: "CAD", name: "Canadian Dollar", region: "Canada", decimals: 4, defaultPerUsd: 1.4381 },
  { code: "AUD", name: "Australian Dollar", region: "Australia", decimals: 4, defaultPerUsd: 1.5393 },
  { code: "CNY", name: "Chinese Yuan", region: "China", decimals: 4, defaultPerUsd: 6.703 },
  { code: "BRL", name: "Brazilian Real", region: "Brazil", decimals: 4, defaultPerUsd: 5.85 },
  { code: "XAF", name: "Central African CFA Franc", region: "CEMAC", decimals: 2, defaultPerUsd: 615 },
  { code: "AED", name: "UAE Dirham", region: "United Arab Emirates", decimals: 4, defaultPerUsd: 3.6725 },
  { code: "ZAR", name: "South African Rand", region: "South Africa", decimals: 4, defaultPerUsd: 17.7864 },
  { code: "NGN", name: "Nigerian Naira", region: "Nigeria", decimals: 2, defaultPerUsd: 1585 },
  { code: "USD", name: "US Dollar", region: "United States", decimals: 4, defaultPerUsd: 1 }
];
var CACHE_TTL_MS = 10 * 60 * 1e3;
var FETCH_TIMEOUT_MS = 4500;
var UPSTREAM_URL = "https://open.er-api.com/v6/latest/USD";
var WALLET_CURRENCIES = /* @__PURE__ */ new Set(["USD", "BRL", "XAF"]);
function buildFallbackRates() {
  const map = {};
  for (const item of GLOBAL_FX_CURRENCIES) {
    map[item.code] = item.defaultPerUsd;
  }
  return map;
}
function resolveDecimals(base, quote, defaultDecimals) {
  if (quote === "XAF" || quote === "NGN") return 2;
  if (quote === "JPY") return base === "XAF" ? 4 : 2;
  if (base === "XAF") return quote === "USD" || quote === "EUR" || quote === "GBP" ? 6 : 4;
  return defaultDecimals;
}
function normalizeBase(input) {
  const candidate = String(input || "USD").trim().toUpperCase();
  if (FX_TICKER_BASE_CURRENCIES.includes(candidate)) {
    return candidate;
  }
  return "USD";
}
var FxMarketService = class {
  constructor() {
    this.cache = null;
    this.inflight = null;
  }
  async fetchUpstreamBaseline() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(UPSTREAM_URL, {
        signal: controller.signal,
        headers: { Accept: "application/json" }
      });
      if (!response.ok) {
        throw new Error(`Upstream HTTP ${response.status}`);
      }
      const payload = await response.json();
      if (payload?.result !== "success" || !payload?.rates || typeof payload.rates !== "object") {
        throw new Error("Malformed upstream FX response");
      }
      const ratesPerUsd = buildFallbackRates();
      for (const item of GLOBAL_FX_CURRENCIES) {
        const val = payload.rates[item.code];
        if (typeof val === "number" && Number.isFinite(val) && val > 0) {
          ratesPerUsd[item.code] = val;
        }
      }
      ratesPerUsd.USD = 1;
      const updatedAt = payload.time_last_update_unix ? new Date(payload.time_last_update_unix * 1e3).toISOString() : (/* @__PURE__ */ new Date()).toISOString();
      return {
        ratesPerUsd,
        source: "open_er_api",
        sourceUpdatedAt: updatedAt,
        fetchedAtMs: Date.now()
      };
    } catch {
      if (this.cache) {
        return {
          ...this.cache,
          fetchedAtMs: Date.now()
        };
      }
      return {
        ratesPerUsd: buildFallbackRates(),
        source: "indicative_fallback",
        sourceUpdatedAt: (/* @__PURE__ */ new Date()).toISOString(),
        fetchedAtMs: Date.now()
      };
    } finally {
      clearTimeout(timer);
    }
  }
  async getBaseline(forceRefresh = false) {
    const isFresh = this.cache && Date.now() - this.cache.fetchedAtMs < CACHE_TTL_MS;
    if (!forceRefresh && isFresh && this.cache) {
      return this.cache;
    }
    if (!this.inflight) {
      this.inflight = this.fetchUpstreamBaseline().then((result) => {
        this.cache = result;
        return result;
      }).finally(() => {
        this.inflight = null;
      });
    }
    return this.inflight;
  }
  async getTicker(baseInput, forceRefresh = false) {
    const baseCurrency = normalizeBase(baseInput);
    const baseline = await this.getBaseline(forceRefresh);
    const basePerUsd = baseline.ratesPerUsd[baseCurrency] || 1;
    const quotes = GLOBAL_FX_CURRENCIES.filter((c) => c.code !== baseCurrency).map((item) => {
      const quotePerUsd = baseline.ratesPerUsd[item.code] || item.defaultPerUsd;
      const rate = quotePerUsd / basePerUsd;
      const inverseRate = rate > 0 ? 1 / rate : 0;
      const decimals = resolveDecimals(baseCurrency, item.code, item.decimals);
      return {
        code: item.code,
        name: item.name,
        region: item.region,
        decimals,
        rate,
        baselineRate: rate,
        inverseRate,
        changePct: 0,
        isWalletSupported: WALLET_CURRENCIES.has(baseCurrency) && WALLET_CURRENCIES.has(item.code)
      };
    });
    return {
      baseCurrency,
      source: baseline.source,
      sourceUpdatedAt: baseline.sourceUpdatedAt,
      fetchedAt: new Date(baseline.fetchedAtMs).toISOString(),
      quotes,
      disclaimer: baseline.source === "open_er_api" ? "Live daily mid-market reference with simulated intraday tick fluctuations." : "Indicative reference rates with simulated intraday tick fluctuations."
    };
  }
};
var fxMarketService = new FxMarketService();
var fxMarketController = {
  getTicker: async (req, res) => {
    try {
      const base = typeof req.query.base === "string" ? req.query.base : "USD";
      const forceRefresh = req.query.refresh === "1" || req.query.refresh === "true";
      const data = await fxMarketService.getTicker(base, forceRefresh);
      res.setHeader("Cache-Control", "public, max-age=30, stale-while-revalidate=120");
      res.status(200).json({
        success: true,
        data,
        meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
      });
    } catch {
      res.status(503).json({
        success: false,
        statusCode: 503,
        message: "Unable to load foreign exchange rates right now.",
        error: "FxFeedUnavailable"
      });
    }
  }
};

// apps/api/src/crypto/crypto.service.ts
var SUPPORTED_CRYPTO_ASSETS = [
  {
    symbol: "BTC",
    coingeckoId: "bitcoin",
    name: "Bitcoin",
    network: "Bitcoin Mainnet",
    category: "Store of Value",
    accentColor: "#d97706",
    quantityDecimals: 8,
    priceDecimals: 2,
    fallbackPriceUsd: 94280.5,
    fallbackChange24hPct: 2.14,
    fallbackVolume24hUsd: 384e8,
    fallbackMarketCapUsd: 1865e9
  },
  {
    symbol: "ETH",
    coingeckoId: "ethereum",
    name: "Ethereum",
    network: "Ethereum ERC-20",
    category: "Smart Contracts",
    accentColor: "#4f46e5",
    quantityDecimals: 6,
    priceDecimals: 2,
    fallbackPriceUsd: 3340.25,
    fallbackChange24hPct: 1.68,
    fallbackVolume24hUsd: 192e8,
    fallbackMarketCapUsd: 402e9
  },
  {
    symbol: "SOL",
    coingeckoId: "solana",
    name: "Solana",
    network: "Solana SPL",
    category: "Smart Contracts",
    accentColor: "#059669",
    quantityDecimals: 4,
    priceDecimals: 2,
    fallbackPriceUsd: 192.4,
    fallbackChange24hPct: 3.42,
    fallbackVolume24hUsd: 51e8,
    fallbackMarketCapUsd: 918e8
  },
  {
    symbol: "USDC",
    coingeckoId: "usd-coin",
    name: "USD Coin",
    network: "Ethereum / Base",
    category: "Stablecoin",
    accentColor: "#2563eb",
    quantityDecimals: 2,
    priceDecimals: 4,
    fallbackPriceUsd: 1,
    fallbackChange24hPct: 0.01,
    fallbackVolume24hUsd: 76e8,
    fallbackMarketCapUsd: 425e8
  },
  {
    symbol: "USDT",
    coingeckoId: "tether",
    name: "Tether",
    network: "Ethereum / Tron",
    category: "Stablecoin",
    accentColor: "#0d9488",
    quantityDecimals: 2,
    priceDecimals: 4,
    fallbackPriceUsd: 1,
    fallbackChange24hPct: 0,
    fallbackVolume24hUsd: 624e8,
    fallbackMarketCapUsd: 1382e8
  },
  {
    symbol: "XRP",
    coingeckoId: "ripple",
    name: "XRP",
    network: "XRP Ledger",
    category: "Payments",
    accentColor: "#475569",
    quantityDecimals: 4,
    priceDecimals: 4,
    fallbackPriceUsd: 2.245,
    fallbackChange24hPct: -0.85,
    fallbackVolume24hUsd: 68e8,
    fallbackMarketCapUsd: 1285e8
  }
];
var ASSET_MAP = new Map(
  SUPPORTED_CRYPTO_ASSETS.map((a) => [a.symbol, a])
);
var CLEARING_ACCOUNTS3 = {
  USD: "asset-clearing-usd",
  BRL: "asset-clearing-brl",
  XAF: "asset-clearing-xaf"
};
var FIAT_DECIMALS = {
  USD: 2,
  BRL: 2,
  XAF: 0
};
var TRADING_FEE_RATE = new Decimal12("0.0025");
var MAX_SINGLE_TRADE_USD = new Decimal12("250000");
var MARKET_CACHE_TTL_MS = 2 * 60 * 1e3;
var CHART_CACHE_TTL_MS = 10 * 60 * 1e3;
var FETCH_TIMEOUT_MS2 = 4500;
function createHttpError2(message, status, error = "BadRequest") {
  const err = new Error(message);
  err.status = status;
  err.error = error;
  return err;
}
function deriveVaultAddress(customerId, symbol) {
  const digest = crypto20.createHash("sha256").update(`novara-vault-v1:${customerId}:${symbol}`).digest("hex");
  if (symbol === "BTC") return `bc1q${digest.slice(0, 34)}`;
  if (symbol === "ETH" || symbol === "USDC" || symbol === "USDT") return `0x${digest.slice(0, 40)}`;
  if (symbol === "SOL") {
    const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
    let out = "";
    for (let i = 0; i < 40; i++) {
      out += alphabet[parseInt(digest.slice(i % 60, i % 60 + 2), 16) % alphabet.length];
    }
    return out;
  }
  return `r${digest.slice(0, 33)}`;
}
function buildIndicativeAssets() {
  return SUPPORTED_CRYPTO_ASSETS.map((a) => ({
    symbol: a.symbol,
    name: a.name,
    network: a.network,
    category: a.category,
    accentColor: a.accentColor,
    quantityDecimals: a.quantityDecimals,
    priceDecimals: a.priceDecimals,
    priceUsd: a.fallbackPriceUsd,
    change24hPct: a.fallbackChange24hPct,
    volume24hUsd: a.fallbackVolume24hUsd,
    marketCapUsd: a.fallbackMarketCapUsd
  }));
}
function buildSeededChartSeries(def, livePriceUsd, range) {
  const now = Date.now();
  const pointsCount = range === "24H" ? 24 : range === "7D" ? 28 : 30;
  const stepMs = range === "24H" ? 60 * 60 * 1e3 : range === "7D" ? 6 * 60 * 60 * 1e3 : 24 * 60 * 60 * 1e3;
  const isStable = def.category === "Stablecoin";
  const volatility = isStable ? 12e-4 : range === "24H" ? 0.018 : range === "7D" ? 0.048 : 0.095;
  const driftPct = def.fallbackChange24hPct / 100;
  const startFactor = isStable ? 1 : 1 - driftPct * (range === "24H" ? 1 : range === "7D" ? 2.1 : 3.2);
  const seed = crypto20.createHash("sha256").update(`${def.symbol}:${range}:${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}`).digest();
  const rawPoints = [];
  for (let i = 0; i < pointsCount; i++) {
    const progress = i / Math.max(1, pointsCount - 1);
    const wave = Math.sin(progress * Math.PI * 2.5 + seed[0] / 30) * 0.45;
    const jitter = (seed[i % seed.length] / 255 - 0.5) * 1.1;
    const base = startFactor + (1 - startFactor) * progress;
    const dampenedNoise = (1 - progress) * (wave + jitter) * volatility;
    rawPoints.push(livePriceUsd * Math.max(0.5, base + dampenedNoise));
  }
  rawPoints[rawPoints.length - 1] = livePriceUsd;
  const points = rawPoints.map((price, idx) => {
    const ts = new Date(now - (pointsCount - 1 - idx) * stepMs);
    const label = range === "24H" ? ts.toISOString().slice(11, 16) : ts.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    return {
      timestamp: ts.toISOString(),
      label,
      priceUsd: Number(price.toFixed(def.priceDecimals))
    };
  });
  const prices = points.map((p) => p.priceUsd);
  const first = prices[0] || livePriceUsd;
  const last = prices[prices.length - 1] || livePriceUsd;
  const changePct = first > 0 ? Number(((last - first) / first * 100).toFixed(2)) : 0;
  return {
    symbol: def.symbol,
    range,
    source: "indicative_fallback",
    changePct,
    highUsd: Math.max(...prices),
    lowUsd: Math.min(...prices),
    points
  };
}
var CryptoService = class {
  constructor(accountRepo = customerAccountRepository, ledgerService2 = ledgerProvisioningService) {
    this.accountRepo = accountRepo;
    this.ledgerService = ledgerService2;
    this.marketCache = null;
    this.inflightMarket = null;
    this.chartCache = /* @__PURE__ */ new Map();
    this.tradesByCustomer = /* @__PURE__ */ new Map();
    this.dbSynced = false;
  }
  async syncTradesFromDatabase() {
    if (!databaseService.connectionState) {
      this.dbSynced = true;
      return;
    }
    try {
      const rows = await databaseService.prisma.accountAuditEvent.findMany({
        where: {
          action: { in: ["CRYPTO_BUY_EXECUTED", "CRYPTO_SELL_EXECUTED"] }
        },
        orderBy: { timestamp: "asc" }
      });
      const rebuilt = /* @__PURE__ */ new Map();
      for (const row of rows) {
        const meta = row.metadata || {};
        const trade = meta.cryptoTrade;
        if (!trade || !trade.customerId || !trade.id) continue;
        const list = rebuilt.get(trade.customerId) || [];
        list.push(trade);
        rebuilt.set(trade.customerId, list);
      }
      for (const [customerId, list] of rebuilt.entries()) {
        list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        this.tradesByCustomer.set(customerId, list);
      }
      this.dbSynced = true;
    } catch (err) {
      console.warn("[CryptoService] Could not sync crypto trades from database:", err?.message);
    }
  }
  async ensureSynced() {
    if (!this.dbSynced && databaseService.connectionState) {
      await this.syncTradesFromDatabase();
    }
  }
  async fetchLiveMarketCache() {
    const ids = SUPPORTED_CRYPTO_ASSETS.map((a) => a.coingeckoId).join(",");
    const url = `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(ids)}&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true&include_market_cap=true`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS2);
    try {
      const res = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: controller.signal
      });
      if (!res.ok) throw new Error(`CoinGecko status ${res.status}`);
      const json = await res.json();
      const assets = SUPPORTED_CRYPTO_ASSETS.map((def) => {
        const row = json[def.coingeckoId];
        const priceUsd = typeof row?.usd === "number" && row.usd > 0 ? row.usd : def.fallbackPriceUsd;
        const change24hPct = typeof row?.usd_24h_change === "number" ? Number(row.usd_24h_change.toFixed(2)) : def.fallbackChange24hPct;
        const volume24hUsd = typeof row?.usd_24h_vol === "number" && row.usd_24h_vol > 0 ? row.usd_24h_vol : def.fallbackVolume24hUsd;
        const marketCapUsd = typeof row?.usd_market_cap === "number" && row.usd_market_cap > 0 ? row.usd_market_cap : def.fallbackMarketCapUsd;
        return {
          symbol: def.symbol,
          name: def.name,
          network: def.network,
          category: def.category,
          accentColor: def.accentColor,
          quantityDecimals: def.quantityDecimals,
          priceDecimals: def.priceDecimals,
          priceUsd,
          change24hPct,
          volume24hUsd,
          marketCapUsd
        };
      });
      return {
        source: "coingecko_live",
        updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
        fetchedAtMs: Date.now(),
        assets
      };
    } catch {
      return {
        source: "indicative_fallback",
        updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
        fetchedAtMs: Date.now(),
        assets: buildIndicativeAssets()
      };
    } finally {
      clearTimeout(timeout);
    }
  }
  async getMarketCache() {
    if (this.marketCache && Date.now() - this.marketCache.fetchedAtMs < MARKET_CACHE_TTL_MS) {
      return this.marketCache;
    }
    if (!this.inflightMarket) {
      this.inflightMarket = this.fetchLiveMarketCache().finally(() => {
        this.inflightMarket = null;
      });
    }
    const fresh = await this.inflightMarket;
    this.marketCache = fresh;
    return fresh;
  }
  async getFxPerUsd() {
    try {
      const ticker = await fxMarketService.getTicker("USD");
      const brl = ticker.quotes.find((q) => q.code === "BRL")?.rate || 5.85;
      const xaf = ticker.quotes.find((q) => q.code === "XAF")?.rate || 615;
      return { USD: 1, BRL: brl, XAF: xaf };
    } catch {
      return { USD: 1, BRL: 5.85, XAF: 615 };
    }
  }
  async getMarkets() {
    const [cache, fxPerUsd] = await Promise.all([this.getMarketCache(), this.getFxPerUsd()]);
    return {
      source: cache.source,
      updatedAt: cache.updatedAt,
      feeRatePct: Number(TRADING_FEE_RATE.times(100).toFixed(2)),
      fxPerUsd,
      assets: cache.assets
    };
  }
  async getAssetChart(rawSymbol, rawRange) {
    const symbol = String(rawSymbol || "").trim().toUpperCase();
    const def = ASSET_MAP.get(symbol);
    if (!def) {
      throw createHttpError2(`Unsupported digital asset '${rawSymbol}'.`, 404, "UnsupportedAsset");
    }
    const rangeNorm = String(rawRange || "7D").trim().toUpperCase();
    const range = rangeNorm === "24H" || rangeNorm === "30D" ? rangeNorm : "7D";
    const cacheKey = `${symbol}:${range}`;
    const existing = this.chartCache.get(cacheKey);
    if (existing && Date.now() - existing.fetchedAtMs < CHART_CACHE_TTL_MS) {
      return existing.data;
    }
    const market = await this.getMarketCache();
    const quote = market.assets.find((a) => a.symbol === symbol);
    const livePriceUsd = quote?.priceUsd || def.fallbackPriceUsd;
    const days = range === "24H" ? "1" : range === "7D" ? "7" : "30";
    const url = `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(def.coingeckoId)}/market_chart?vs_currency=usd&days=${days}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS2);
    try {
      const res = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: controller.signal
      });
      if (!res.ok) throw new Error(`CoinGecko chart status ${res.status}`);
      const json = await res.json();
      const rawPrices = Array.isArray(json.prices) ? json.prices : [];
      if (rawPrices.length < 4) throw new Error("Insufficient chart points");
      const maxPoints = 36;
      const step = Math.max(1, Math.floor(rawPrices.length / maxPoints));
      const sampled = rawPrices.filter((_, idx) => idx % step === 0 || idx === rawPrices.length - 1);
      const points = sampled.map(([ms, price]) => {
        const ts = new Date(ms);
        const label = range === "24H" ? ts.toISOString().slice(11, 16) : ts.toLocaleDateString("en-US", { month: "short", day: "numeric" });
        return {
          timestamp: ts.toISOString(),
          label,
          priceUsd: Number(price.toFixed(def.priceDecimals))
        };
      });
      const values = points.map((p) => p.priceUsd);
      const first = values[0] || livePriceUsd;
      const last = values[values.length - 1] || livePriceUsd;
      const changePct = first > 0 ? Number(((last - first) / first * 100).toFixed(2)) : 0;
      const data = {
        symbol,
        range,
        source: "coingecko_live",
        changePct,
        highUsd: Math.max(...values),
        lowUsd: Math.min(...values),
        points
      };
      this.chartCache.set(cacheKey, { fetchedAtMs: Date.now(), data });
      return data;
    } catch {
      const fallback = buildSeededChartSeries(def, livePriceUsd, range);
      this.chartCache.set(cacheKey, { fetchedAtMs: Date.now(), data: fallback });
      return fallback;
    } finally {
      clearTimeout(timeout);
    }
  }
  computePositions(tradesDesc) {
    const chrono = [...tradesDesc].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const positions = /* @__PURE__ */ new Map();
    let realizedPnlUsd = new Decimal12(0);
    for (const trade of chrono) {
      const qty = new Decimal12(trade.assetQuantity);
      const current = positions.get(trade.symbol) || {
        qty: new Decimal12(0),
        costBasisUsd: new Decimal12(0)
      };
      if (trade.side === "BUY") {
        current.qty = current.qty.plus(qty);
        current.costBasisUsd = current.costBasisUsd.plus(new Decimal12(trade.totalUsdValue));
      } else {
        const avgCost = current.qty.gt(0) ? current.costBasisUsd.div(current.qty) : new Decimal12(0);
        const soldCost = avgCost.times(qty);
        const proceedsUsd = new Decimal12(trade.totalUsdValue);
        realizedPnlUsd = realizedPnlUsd.plus(proceedsUsd.minus(soldCost));
        current.qty = Decimal12.max(new Decimal12(0), current.qty.minus(qty));
        current.costBasisUsd = Decimal12.max(new Decimal12(0), current.costBasisUsd.minus(soldCost));
      }
      positions.set(trade.symbol, current);
    }
    return { positions, realizedPnlUsd };
  }
  async getPortfolio(customerId) {
    await this.ensureSynced();
    const market = await this.getMarketCache();
    const trades = [...this.tradesByCustomer.get(customerId) || []].sort(
      (a, b) => b.createdAt.localeCompare(a.createdAt)
    );
    const { positions, realizedPnlUsd } = this.computePositions(trades);
    let totalValueUsd = new Decimal12(0);
    let totalCostBasisUsd = new Decimal12(0);
    const interimHoldings = [];
    for (const def of SUPPORTED_CRYPTO_ASSETS) {
      const pos = positions.get(def.symbol);
      const qty = pos?.qty || new Decimal12(0);
      const costBasisUsd = pos?.costBasisUsd || new Decimal12(0);
      const quote = market.assets.find((a) => a.symbol === def.symbol);
      const priceUsd = quote?.priceUsd || def.fallbackPriceUsd;
      const marketValueUsd = qty.times(priceUsd);
      totalValueUsd = totalValueUsd.plus(marketValueUsd);
      if (qty.gt(0)) {
        totalCostBasisUsd = totalCostBasisUsd.plus(costBasisUsd);
      }
      interimHoldings.push({ def, qty, costBasisUsd, priceUsd, marketValueUsd });
    }
    const holdings = interimHoldings.map((item) => {
      const avgCostUsd = item.qty.gt(0) ? item.costBasisUsd.div(item.qty).toNumber() : 0;
      const unrealizedPnl = item.qty.gt(0) ? item.marketValueUsd.minus(item.costBasisUsd) : new Decimal12(0);
      const unrealizedPnlPct = item.qty.gt(0) && item.costBasisUsd.gt(0) ? unrealizedPnl.div(item.costBasisUsd).times(100).toNumber() : 0;
      const allocationPct = totalValueUsd.gt(0) ? item.marketValueUsd.div(totalValueUsd).times(100).toNumber() : 0;
      return {
        symbol: item.def.symbol,
        name: item.def.name,
        network: item.def.network,
        accentColor: item.def.accentColor,
        quantity: item.qty.toFixed(item.def.quantityDecimals),
        avgCostUsd: Number(avgCostUsd.toFixed(item.def.priceDecimals)),
        priceUsd: item.priceUsd,
        marketValueUsd: Number(item.marketValueUsd.toFixed(2)),
        costBasisUsd: Number(item.costBasisUsd.toFixed(2)),
        unrealizedPnlUsd: Number(unrealizedPnl.toFixed(2)),
        unrealizedPnlPct: Number(unrealizedPnlPct.toFixed(2)),
        allocationPct: Number(allocationPct.toFixed(2)),
        vaultAddress: deriveVaultAddress(customerId, item.def.symbol)
      };
    });
    const totalUnrealized = totalValueUsd.minus(totalCostBasisUsd);
    const totalUnrealizedPct = totalCostBasisUsd.gt(0) ? totalUnrealized.div(totalCostBasisUsd).times(100).toNumber() : 0;
    return {
      totalValueUsd: Number(totalValueUsd.toFixed(2)),
      totalCostBasisUsd: Number(totalCostBasisUsd.toFixed(2)),
      totalUnrealizedPnlUsd: Number(totalUnrealized.toFixed(2)),
      totalUnrealizedPnlPct: Number(totalUnrealizedPct.toFixed(2)),
      realizedPnlUsd: Number(realizedPnlUsd.toFixed(2)),
      assetsHeldCount: holdings.filter((h) => Number(h.quantity) > 0).length,
      source: market.source,
      updatedAt: market.updatedAt,
      holdings,
      trades: trades.slice(0, 100)
    };
  }
  async executeTrade(input, actorId) {
    await this.ensureSynced();
    const side = input.side === "BUY" || input.side === "SELL" ? input.side : (() => {
      throw createHttpError2("Trade side must be 'BUY' or 'SELL'.", 400, "ValidationError");
    })();
    const symbol = String(input.symbol || "").trim().toUpperCase();
    const def = ASSET_MAP.get(symbol);
    if (!def) {
      throw createHttpError2(`Unsupported digital asset '${input.symbol}'.`, 400, "UnsupportedAsset");
    }
    if (!input.accountId) {
      throw createHttpError2("Select an active Novara wallet to settle this trade.", 400, "ValidationError");
    }
    const account = await this.accountRepo.findById(input.accountId);
    if (!account) {
      throw createHttpError2("Selected Novara wallet could not be found.", 404, "AccountNotFound");
    }
    if (account.customerId !== actorId) {
      throw createHttpError2("You can only trade using your own Novara accounts.", 403, "Forbidden");
    }
    if (account.status !== "ACTIVE" || account.isRestricted) {
      throw createHttpError2("The selected Novara wallet must be active and unrestricted.", 400, "AccountNotActive");
    }
    const currency = account.currency;
    if (!CLEARING_ACCOUNTS3[currency]) {
      throw createHttpError2(`Unsupported settlement currency '${currency}'.`, 400, "UnsupportedCurrency");
    }
    const fiatDecimals = FIAT_DECIMALS[currency];
    const ledgerDecimals = currency === "XAF" ? 0 : 4;
    if (!account.ledgerAccountId) {
      const provisioned = await this.ledgerService.provisionCustomerLedgerAccount({
        customerAccountId: account.id,
        customerId: account.customerId,
        currency,
        accountType: account.accountType,
        simulatedAccountNumber: account.accountNumber
      });
      await ledgerStore.awaitPendingWrites(provisioned.ledgerAccountId);
      account.ledgerAccountId = provisioned.ledgerAccountId;
    }
    const [market, fxPerUsd] = await Promise.all([this.getMarketCache(), this.getFxPerUsd()]);
    const quote = market.assets.find((a) => a.symbol === symbol);
    const unitPriceUsd = new Decimal12(quote?.priceUsd || def.fallbackPriceUsd);
    const fxRate = new Decimal12(fxPerUsd[currency] || 1);
    let assetQty;
    let fiatSubtotal;
    let feeAmountFiat;
    let fiatTotal;
    let totalUsdValue;
    if (side === "BUY") {
      let spendFiat;
      try {
        spendFiat = new Decimal12(String(input.fiatAmount || "").trim());
      } catch {
        throw createHttpError2("Enter a valid amount to spend.", 400, "ValidationError");
      }
      if (!spendFiat.isFinite() || spendFiat.lte(0)) {
        throw createHttpError2("Order amount must be greater than zero.", 400, "ValidationError");
      }
      const spendUsd = spendFiat.div(fxRate);
      if (spendUsd.lt(new Decimal12("1"))) {
        throw createHttpError2("Minimum buy order is $1.00 equivalent.", 400, "ValidationError");
      }
      if (spendUsd.gt(MAX_SINGLE_TRADE_USD)) {
        throw createHttpError2("Single trade cannot exceed $250,000 equivalent.", 400, "LimitExceeded");
      }
      fiatTotal = spendFiat.toDecimalPlaces(fiatDecimals, Decimal12.ROUND_HALF_UP);
      feeAmountFiat = fiatTotal.times(TRADING_FEE_RATE).toDecimalPlaces(fiatDecimals, Decimal12.ROUND_HALF_UP);
      fiatSubtotal = fiatTotal.minus(feeAmountFiat);
      const subtotalUsd = fiatSubtotal.div(fxRate);
      assetQty = subtotalUsd.div(unitPriceUsd).toDecimalPlaces(def.quantityDecimals, Decimal12.ROUND_DOWN);
      if (assetQty.lte(0)) {
        throw createHttpError2(`Order amount is too small for ${symbol}.`, 400, "ValidationError");
      }
      totalUsdValue = assetQty.times(unitPriceUsd);
      const balance = await this.ledgerService.getDerivedBalance(account.ledgerAccountId);
      if (new Decimal12(balance.netBalance).lt(fiatTotal)) {
        throw createHttpError2(
          `Insufficient balance in ${currency} wallet. Available: ${currency} ${new Decimal12(balance.netBalance).toFixed(fiatDecimals)}.`,
          400,
          "InsufficientFunds"
        );
      }
    } else {
      try {
        assetQty = new Decimal12(String(input.assetQuantity || "").trim());
      } catch {
        throw createHttpError2(`Enter a valid ${symbol} quantity to sell.`, 400, "ValidationError");
      }
      if (!assetQty.isFinite() || assetQty.lte(0)) {
        throw createHttpError2("Sell quantity must be greater than zero.", 400, "ValidationError");
      }
      const existingTrades = this.tradesByCustomer.get(actorId) || [];
      const { positions } = this.computePositions(existingTrades);
      const heldQty = positions.get(symbol)?.qty || new Decimal12(0);
      if (assetQty.gt(heldQty)) {
        throw createHttpError2(
          `Insufficient ${symbol} balance. Available: ${heldQty.toFixed(def.quantityDecimals)} ${symbol}.`,
          400,
          "InsufficientAssetBalance"
        );
      }
      const grossUsd = assetQty.times(unitPriceUsd);
      if (grossUsd.lt(new Decimal12("1"))) {
        throw createHttpError2("Minimum sell order is $1.00 equivalent.", 400, "ValidationError");
      }
      if (grossUsd.gt(MAX_SINGLE_TRADE_USD)) {
        throw createHttpError2("Single trade cannot exceed $250,000 equivalent.", 400, "LimitExceeded");
      }
      fiatSubtotal = grossUsd.times(fxRate).toDecimalPlaces(fiatDecimals, Decimal12.ROUND_HALF_UP);
      feeAmountFiat = fiatSubtotal.times(TRADING_FEE_RATE).toDecimalPlaces(fiatDecimals, Decimal12.ROUND_HALF_UP);
      fiatTotal = fiatSubtotal.minus(feeAmountFiat);
      totalUsdValue = fiatTotal.div(fxRate);
    }
    const reference = `CRY-${crypto20.randomBytes(4).toString("hex").toUpperCase()}`;
    const ledgerAmt = fiatTotal.toFixed(ledgerDecimals);
    const displayFiatTotal = fiatTotal.toFixed(fiatDecimals);
    const displayQty = assetQty.toFixed(def.quantityDecimals);
    const lines = side === "BUY" ? [
      {
        ledgerAccountId: account.ledgerAccountId,
        direction: "DEBIT",
        amount: ledgerAmt,
        currency,
        description: `Crypto buy ${displayQty} ${symbol} (${reference})`
      },
      {
        ledgerAccountId: CLEARING_ACCOUNTS3[currency],
        direction: "CREDIT",
        amount: ledgerAmt,
        currency,
        description: `Digital asset desk clearing (${reference})`
      }
    ] : [
      {
        ledgerAccountId: CLEARING_ACCOUNTS3[currency],
        direction: "DEBIT",
        amount: ledgerAmt,
        currency,
        description: `Digital asset desk payout clearing (${reference})`
      },
      {
        ledgerAccountId: account.ledgerAccountId,
        direction: "CREDIT",
        amount: ledgerAmt,
        currency,
        description: `Crypto sell ${displayQty} ${symbol} (${reference})`
      }
    ];
    const journalEntry = await ledgerPostingService.postAdjustmentEntry({
      idempotencyKey: `crypto-trade-${reference}`,
      correlationId: `corr-${reference}`,
      actorId,
      reason: `Crypto ${side.toLowerCase()} ${displayQty} ${symbol} @ $${unitPriceUsd.toFixed(def.priceDecimals)}`,
      description: `Crypto ${side} ${displayQty} ${symbol} (${currency} ${displayFiatTotal})`,
      lines
    });
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const trade = {
      id: `ctrd-${crypto20.randomUUID()}`,
      reference,
      customerId: actorId,
      accountId: account.id,
      accountNumber: account.accountNumber,
      side,
      symbol,
      assetName: def.name,
      assetQuantity: displayQty,
      unitPriceUsd: Number(unitPriceUsd.toFixed(def.priceDecimals)),
      fiatCurrency: currency,
      fiatSubtotal: fiatSubtotal.toFixed(fiatDecimals),
      feeAmountFiat: feeAmountFiat.toFixed(fiatDecimals),
      fiatTotal: displayFiatTotal,
      fxRatePerUsd: Number(fxRate.toFixed(4)),
      totalUsdValue: Number(totalUsdValue.toFixed(2)),
      feeRatePct: Number(TRADING_FEE_RATE.times(100).toFixed(2)),
      journalEntryId: journalEntry.id,
      createdAt: nowIso
    };
    await this.accountRepo.recordAuditEvent({
      id: `aud-${crypto20.randomUUID()}`,
      accountId: account.id,
      actorId,
      action: side === "BUY" ? "CRYPTO_BUY_EXECUTED" : "CRYPTO_SELL_EXECUTED",
      reason: `${side} ${displayQty} ${symbol} (${currency} ${displayFiatTotal})`,
      metadata: {
        reference,
        journalEntryId: journalEntry.id,
        cryptoTrade: trade
      },
      timestamp: nowIso
    });
    const existingList = this.tradesByCustomer.get(actorId) || [];
    this.tradesByCustomer.set(actorId, [trade, ...existingList]);
    const updatedBalance = await this.ledgerService.getDerivedBalance(account.ledgerAccountId);
    const updatedBalStr = new Decimal12(updatedBalance.netBalance).toFixed(fiatDecimals);
    notificationsService.create({
      userId: actorId,
      category: "TRANSFER",
      title: side === "BUY" ? `${symbol} Purchase Executed` : `${symbol} Sale Executed`,
      message: `${side === "BUY" ? "Bought" : "Sold"} ${displayQty} ${symbol} for ${currency} ${displayFiatTotal}. Wallet balance: ${currency} ${updatedBalStr}.`,
      referenceId: journalEntry.id,
      referenceType: "ACCOUNT"
    }).catch(() => {
    });
    const portfolio = await this.getPortfolio(actorId);
    return {
      trade,
      portfolio,
      updatedAccountBalance: updatedBalStr
    };
  }
};
var cryptoService = new CryptoService();

// apps/api/src/crypto/crypto.controller.ts
function getActorId(req) {
  const user = req.user || {};
  return user.userId || user.id || "";
}
var CryptoController = class {
  constructor() {
    this.getMarkets = async (_req, res, next) => {
      try {
        const markets = await cryptoService.getMarkets();
        res.status(200).json({
          success: true,
          data: markets,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getAssetChart = async (req, res, next) => {
      try {
        const symbol = String(req.params.symbol || "");
        const range = typeof req.query.range === "string" ? req.query.range : "7D";
        const chart = await cryptoService.getAssetChart(symbol, range);
        res.status(200).json({
          success: true,
          data: chart,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.getPortfolio = async (req, res, next) => {
      try {
        const actorId = getActorId(req);
        const portfolio = await cryptoService.getPortfolio(actorId);
        res.status(200).json({
          success: true,
          data: portfolio,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
    this.executeTrade = async (req, res, next) => {
      try {
        const actorId = getActorId(req);
        const result = await cryptoService.executeTrade(req.body || {}, actorId);
        res.status(201).json({
          success: true,
          data: result,
          meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
        });
      } catch (err) {
        next(err);
      }
    };
  }
};
var cryptoController = new CryptoController();

// apps/api/src/social-proof/social-proof.service.ts
import fs2 from "node:fs";
import path2 from "node:path";
var DEFAULT_CONFIG = {
  enabled: true,
  displaySeconds: 7,
  startDelaySeconds: 2,
  intervalSeconds: 12,
  maxPerSession: 6,
  dataWindowDays: 14,
  minimumDelayMinutes: 15,
  minOrdersToEnablePurchases: 5,
  kThreshold: 3,
  locationGranularityByCountry: {
    US: "state",
    GB: "city_or_region",
    CA: "province",
    AU: "state",
    NG: "state",
    EU: "country",
    DEFAULT: "country"
  },
  productKindsEnabled: { retail: false, wholesale: false, promo: false },
  showQuantity: false,
  excludeCategories: [
    "financial-services",
    "banking",
    "transfers",
    "cards",
    "health",
    "medical",
    "sexual-wellness",
    "pregnancy-fertility",
    "adult",
    "legal",
    "children",
    "medications"
  ],
  excludeProducts: [],
  excludePages: [
    "cart",
    "checkout",
    "payment",
    "account",
    "portal",
    "admin",
    "login",
    "register",
    "thank-you",
    "order-confirmation",
    "privacy",
    "terms",
    "cookies",
    "404"
  ],
  fallbackTypesEnabled: {
    aggregatePurchases: false,
    bestseller: false,
    newArrival: false,
    customerRating: false,
    lowStock: false,
    supportedMarkets: true,
    platformHighlight: true
  },
  position: "bottom-left",
  theme: "editorial-light",
  previewMode: false,
  privacyDisclosure: "We display anonymized platform notices only (public product capabilities and supported market information). No personal customer or transaction information is shown."
};
function loadSocialProofConfig() {
  try {
    const configPath = path2.resolve(process.cwd(), "seo", "social-proof.config.json");
    if (!fs2.existsSync(configPath)) return DEFAULT_CONFIG;
    const raw = JSON.parse(fs2.readFileSync(configPath, "utf-8"));
    return {
      ...DEFAULT_CONFIG,
      ...raw,
      displaySeconds: Math.max(3, Number(raw.displaySeconds ?? DEFAULT_CONFIG.displaySeconds)),
      startDelaySeconds: Math.max(1, Number(raw.startDelaySeconds ?? DEFAULT_CONFIG.startDelaySeconds)),
      intervalSeconds: Math.max(8, Number(raw.intervalSeconds ?? DEFAULT_CONFIG.intervalSeconds)),
      maxPerSession: Math.min(10, Math.max(1, Number(raw.maxPerSession ?? DEFAULT_CONFIG.maxPerSession))),
      dataWindowDays: Math.min(30, Math.max(1, Number(raw.dataWindowDays ?? DEFAULT_CONFIG.dataWindowDays))),
      minimumDelayMinutes: Math.max(15, Number(raw.minimumDelayMinutes ?? DEFAULT_CONFIG.minimumDelayMinutes)),
      minOrdersToEnablePurchases: Math.max(1, Number(raw.minOrdersToEnablePurchases ?? DEFAULT_CONFIG.minOrdersToEnablePurchases)),
      kThreshold: Math.max(1, Number(raw.kThreshold ?? DEFAULT_CONFIG.kThreshold)),
      productKindsEnabled: { ...DEFAULT_CONFIG.productKindsEnabled, ...raw.productKindsEnabled },
      fallbackTypesEnabled: { ...DEFAULT_CONFIG.fallbackTypesEnabled, ...raw.fallbackTypesEnabled },
      locationGranularityByCountry: {
        ...DEFAULT_CONFIG.locationGranularityByCountry,
        ...raw.locationGranularityByCountry
      },
      excludeCategories: Array.isArray(raw.excludeCategories) ? raw.excludeCategories.map((c) => String(c).toLowerCase()) : DEFAULT_CONFIG.excludeCategories,
      excludeProducts: Array.isArray(raw.excludeProducts) ? raw.excludeProducts.map((p) => String(p)) : DEFAULT_CONFIG.excludeProducts,
      excludePages: Array.isArray(raw.excludePages) ? raw.excludePages.map((p) => String(p).toLowerCase()) : DEFAULT_CONFIG.excludePages
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}
var SocialProofService = class {
  constructor() {
    this.cache = null;
    this.cacheTtlMs = 2 * 60 * 1e3;
  }
  // 2 minutes
  isKillSwitchActive() {
    const envVal = (process.env.SOCIAL_PROOF_ENABLED ?? "").trim().toLowerCase();
    return envVal === "false" || envVal === "0" || envVal === "off";
  }
  async readCatalogFacts() {
    if (!databaseService.connectionState && process.env.DATABASE_URL?.trim()) {
      await databaseService.connect();
    }
    if (!databaseService.connectionState) {
      return {
        databaseConnected: false,
        transferCount: 0,
        currencies: []
      };
    }
    try {
      const [currencies, transferCount] = await databaseService.runWithReconnect(
        () => Promise.all([
          databaseService.prisma.currencyDefinition.findMany({
            orderBy: [{ isPrimaryMarket: "desc" }, { code: "asc" }],
            select: { code: true, name: true, region: true, isPrimaryMarket: true }
          }),
          databaseService.prisma.transfer.count({
            where: { status: "COMPLETED" }
          })
        ])
      );
      return {
        databaseConnected: true,
        transferCount,
        currencies: currencies.map((c) => ({
          code: String(c.code),
          name: c.name,
          region: c.region,
          isPrimaryMarket: Boolean(c.isPrimaryMarket)
        }))
      };
    } catch {
      return {
        databaseConnected: false,
        transferCount: 0,
        currencies: []
      };
    }
  }
  /**
   * Builds strictly truthful, verifiable non-personal notices from live platform catalog data.
   * Zero fabricated buyers, zero invented order counts, zero fake ratings or urgency.
   */
  buildTruthfulFallbacks(config, catalog) {
    const items = [];
    const primary = catalog.currencies.filter((c) => c.isPrimaryMarket);
    const expansion = catalog.currencies.filter((c) => !c.isPrimaryMarket);
    if (config.fallbackTypesEnabled.supportedMarkets && primary.length > 0) {
      items.push({
        type: "supported_markets",
        productId: "market-primary-launch",
        productName: `Multi-currency wallets in ${primary.map((c) => c.code).join(", ")}`,
        productImage: null,
        productUrl: "#/accounts",
        productKind: "retail",
        locationLabel: primary.map((c) => c.region).join(" \xB7 "),
        timeBucket: "Live in catalog",
        detail: `${catalog.currencies.length} currencies registered`
      });
    }
    if (config.fallbackTypesEnabled.supportedMarkets && expansion.length > 0) {
      items.push({
        type: "supported_markets",
        productId: "market-catalog-coverage",
        productName: `${catalog.currencies.length} global currencies supported in schema`,
        productImage: null,
        productUrl: "#/about",
        productKind: "retail",
        locationLabel: "Global catalog",
        timeBucket: "Updated from database",
        detail: `Includes ${expansion.slice(0, 4).map((c) => c.code).join(", ")}`
      });
    }
    if (config.fallbackTypesEnabled.platformHighlight) {
      items.push({
        type: "platform_highlight",
        productId: "feature-cards-controls",
        productName: "Instant virtual card freeze & spending controls",
        productImage: null,
        productUrl: "#/cards",
        productKind: "retail",
        locationLabel: "Card controls",
        timeBucket: "Available now",
        detail: "Explore Cards & Lending"
      });
      items.push({
        type: "platform_highlight",
        productId: "feature-security-ledger",
        productName: "Double-entry ledger & TLS-encrypted PostgreSQL",
        productImage: null,
        productUrl: "#/security",
        productKind: "retail",
        locationLabel: "Platform security",
        timeBucket: "Verified architecture",
        detail: "Review security practices"
      });
    }
    return items;
  }
  async getPublicFeed() {
    const config = loadSocialProofConfig();
    const publicConfig = {
      displaySeconds: config.displaySeconds,
      startDelaySeconds: config.startDelaySeconds,
      intervalSeconds: config.intervalSeconds,
      maxPerSession: config.maxPerSession,
      position: config.position,
      theme: config.theme,
      excludePages: config.excludePages
    };
    if (this.isKillSwitchActive() || !config.enabled) {
      return {
        enabled: false,
        source: "disabled",
        purchaseNoticesEnabled: false,
        config: publicConfig,
        items: [],
        cachedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
    }
    const now = Date.now();
    if (this.cache && this.cache.expiresAt > now) {
      return this.cache.payload;
    }
    const catalog = await this.readCatalogFacts();
    const purchaseItems = [];
    const fallbackItems = this.buildTruthfulFallbacks(config, catalog);
    const payload = {
      enabled: true,
      source: purchaseItems.length > 0 ? "real_orders" : fallbackItems.length > 0 ? "truthful_fallback" : "empty",
      purchaseNoticesEnabled: purchaseItems.length > 0,
      config: publicConfig,
      items: purchaseItems.length > 0 ? purchaseItems : fallbackItems,
      cachedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.cache = {
      expiresAt: now + this.cacheTtlMs,
      payload
    };
    return payload;
  }
  async getAdminPreview() {
    const config = loadSocialProofConfig();
    const killSwitchActive = this.isKillSwitchActive();
    const isProduction = process.env.NODE_ENV === "production";
    const previewBlockedInProduction = isProduction && config.previewMode;
    const catalog = await this.readCatalogFacts();
    const feed = await this.getPublicFeed();
    const purchaseDisabledReasons = [];
    if (config.excludeCategories.includes("financial-services") || config.excludeCategories.includes("banking")) {
      purchaseDisabledReasons.push("Sensitive-category rule excludes financial services and banking activity by default.");
    }
    if (!config.productKindsEnabled.retail && !config.productKindsEnabled.wholesale && !config.productKindsEnabled.promo) {
      purchaseDisabledReasons.push("E-commerce product kinds (retail, wholesale, promo) are disabled in config.");
    }
    purchaseDisabledReasons.push(
      `0 qualifying e-commerce orders found (minimum required: ${config.minOrdersToEnablePurchases}).`
    );
    return {
      killSwitchActive,
      enabled: !killSwitchActive && config.enabled,
      previewBlockedInProduction,
      purchaseNoticesEnabled: feed.purchaseNoticesEnabled,
      purchaseDisabledReasons,
      databaseConnected: catalog.databaseConnected,
      realOrderCount: 0,
      realTransferCount: catalog.transferCount,
      realCurrencyCount: catalog.currencies.length,
      primaryCurrencies: catalog.currencies.filter((c) => c.isPrimaryMarket).map((c) => c.code),
      expansionCurrencies: catalog.currencies.filter((c) => !c.isPrimaryMarket).map((c) => c.code),
      config: {
        ...config,
        // Guard ensures preview mode is never surfaced as active in production
        previewMode: isProduction ? false : config.previewMode
      },
      nextNotices: feed.items,
      complianceSummary: {
        lawsReferenced: [
          "US FTC Endorsement & Fake Review Rules",
          "EU Unfair Commercial Practices Directive (UCPD)",
          "UK DMCC Act & CMA Guidance",
          "GDPR / UK GDPR Data Minimization",
          "Nigeria FCCPC Consumer Protection Rules"
        ],
        piiExposed: false,
        sensitiveCategoriesExcluded: config.excludeCategories,
        privacyDisclosure: config.privacyDisclosure
      }
    };
  }
  clearCacheForTesting() {
    this.cache = null;
  }
};
var socialProofService = new SocialProofService();

// apps/api/src/social-proof/social-proof.controller.ts
var RATE_LIMIT_MAX = 60;
var RATE_LIMIT_WINDOW_MS = 60 * 1e3;
var rateBuckets = /* @__PURE__ */ new Map();
function isRateLimited(clientKey) {
  const now = Date.now();
  const bucket = rateBuckets.get(clientKey);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(clientKey, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return false;
  }
  bucket.count += 1;
  return bucket.count > RATE_LIMIT_MAX;
}
var socialProofController = {
  getPublicFeed: async (req, res) => {
    const clientIp = (req.ip || req.socket?.remoteAddress || "unknown").toString();
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        success: false,
        statusCode: 429,
        message: "Too many requests. Please wait before retrying."
      });
      return;
    }
    res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=120");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const payload = await socialProofService.getPublicFeed();
    res.status(200).json({
      success: true,
      data: payload,
      meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
    });
  },
  getAdminPreview: async (_req, res) => {
    const preview = await socialProofService.getAdminPreview();
    res.status(200).json({
      success: true,
      data: preview,
      meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
    });
  }
};

// apps/api/src/email/email.controller.ts
import { z as z3 } from "zod";

// apps/api/src/email/email.service.ts
import crypto21 from "node:crypto";
import { Resend } from "resend";

// emails/brand.config.ts
var EMAIL_BRAND = {
  name: "Novara Financial",
  shortName: "Novara",
  tagline: "Your World. Your Money. Your Future.",
  tone: "Clear, calm, institutional, and concise \u2014 never hype or fake urgency.",
  colors: {
    primary: "#064e3b",
    // emerald-900
    primaryHover: "#022c22",
    // emerald-950
    accentSoft: "#ecfdf5",
    // emerald-50
    accentBorder: "#a7f3d0",
    // emerald-200
    background: "#f8fafc",
    // slate-50
    surface: "#ffffff",
    // white
    surfaceDark: "#0f172a",
    // slate-900
    text: "#0f172a",
    // slate-900
    heading: "#020617",
    // slate-950
    muted: "#64748b",
    // slate-500
    border: "#e2e8f0",
    // slate-200
    danger: "#be123c",
    // rose-700
    dangerSoft: "#fff1f2"
    // rose-50
  },
  fonts: {
    display: '"Fraunces", Georgia, "Times New Roman", serif',
    body: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    mono: '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
  },
  radii: {
    card: "14px",
    button: "8px",
    badge: "6px"
  },
  logo: {
    // Provide a hosted 2x PNG URL once deployed (SVG is stripped by many email clients)
    pngUrl: "",
    alt: "Novara Financial",
    width: 128,
    height: 32
  },
  footer: {
    address: "www.novarafinance.org \xB7 support@novarafinance.org",
    supportEmailPlaceholder: "support@novarafinance.org",
    websiteUrl: "https://www.novarafinance.org",
    websiteDisplay: "www.novarafinance.org",
    websitePath: "/",
    privacyPath: "/#/security",
    supportPath: "/#/contact"
  },
  supportedCurrencies: ["USD", "BRL", "XAF"],
  locales: ["en", "pt", "fr"]
};

// apps/api/src/email/templates.ts
function escapeHtml(input) {
  const str = String(input ?? "");
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function safeHref(rawUrl, fallback) {
  if (!rawUrl) return fallback;
  const trimmed = rawUrl.trim();
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("/")) {
    return escapeHtml(trimmed);
  }
  return fallback;
}
function renderLayout(opts) {
  const { preheader, heading, eyebrow, bodyHtml, ctaLabel, ctaUrl, siteUrl, lang = "en" } = opts;
  const c = EMAIL_BRAND.colors;
  const logoHtml = EMAIL_BRAND.logo.pngUrl ? `<img src="${escapeHtml(EMAIL_BRAND.logo.pngUrl)}" width="${EMAIL_BRAND.logo.width}" height="${EMAIL_BRAND.logo.height}" alt="${escapeHtml(EMAIL_BRAND.logo.alt)}" style="display:block;border:0;outline:none;text-decoration:none;height:auto;" />` : `<span style="font-family:${EMAIL_BRAND.fonts.display};font-size:22px;font-weight:600;color:${c.heading};letter-spacing:-0.02em;">${escapeHtml(EMAIL_BRAND.shortName)}</span>`;
  const buttonHtml = ctaLabel && ctaUrl ? `
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 8px 0;">
        <tr>
          <td align="center" bgcolor="${c.primary}" style="border-radius:${EMAIL_BRAND.radii.button};">
            <!--[if mso]>
            <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${safeHref(ctaUrl, siteUrl)}" style="height:44px;v-text-anchor:middle;width:220px;" arcsize="18%" strokecolor="${c.primary}" fillcolor="${c.primary}">
              <w:anchorlock/>
              <center style="color:#ffffff;font-family:Arial,sans-serif;font-size:14px;font-weight:bold;">${escapeHtml(ctaLabel)}</center>
            </v:roundrect>
            <![endif]-->
            <!--[if !mso]><!-->
            <a href="${safeHref(ctaUrl, siteUrl)}" style="display:inline-block;padding:12px 24px;font-family:${EMAIL_BRAND.fonts.body};font-size:14px;font-weight:600;line-height:20px;color:#ffffff;text-decoration:none;border-radius:${EMAIL_BRAND.radii.button};background-color:${c.primary};">
              ${escapeHtml(ctaLabel)}
            </a>
            <!--<![endif]-->
          </td>
        </tr>
      </table>` : "";
  return `<!doctype html>
<html lang="${escapeHtml(lang)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <title>${escapeHtml(heading)}</title>
  <style>
    @media (prefers-color-scheme: dark) {
      body, .nv-bg { background-color: #0b1120 !important; }
      .nv-card { background-color: #111827 !important; border-color: #1f2937 !important; }
      .nv-text { color: #e2e8f0 !important; }
      .nv-heading { color: #f8fafc !important; }
      .nv-muted { color: #94a3b8 !important; }
      .nv-divider { border-color: #1f2937 !important; }
    }
    @media only screen and (max-width: 620px) {
      .nv-pad { padding: 22px 18px !important; }
    }
  </style>
</head>
<body class="nv-bg" style="margin:0;padding:0;background-color:${c.background};font-family:${EMAIL_BRAND.fonts.body};color:${c.text};-webkit-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">
    ${escapeHtml(preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="nv-bg" style="background-color:${c.background};">
    <tr>
      <td align="center" style="padding:28px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="nv-card" style="max-width:600px;background-color:${c.surface};border:1px solid ${c.border};border-radius:${EMAIL_BRAND.radii.card};overflow:hidden;">
          <tr>
            <td style="height:4px;background-color:${c.primary};font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td class="nv-pad nv-divider" style="padding:24px 32px 16px 32px;border-bottom:1px solid ${c.border};">
              ${logoHtml}
            </td>
          </tr>
          <tr>
            <td class="nv-pad" style="padding:28px 32px 30px 32px;">
              ${eyebrow ? `<p style="margin:0 0 8px 0;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${c.primary};">${escapeHtml(eyebrow)}</p>` : ""}
              <h1 class="nv-heading" style="margin:0 0 14px 0;font-family:${EMAIL_BRAND.fonts.display};font-size:24px;line-height:1.25;font-weight:500;color:${c.heading};">
                ${escapeHtml(heading)}
              </h1>
              <div class="nv-text" style="font-size:14px;line-height:1.6;color:${c.text};">
                ${bodyHtml}
              </div>
              ${buttonHtml}
            </td>
          </tr>
          <tr>
            <td class="nv-pad nv-divider" style="padding:18px 32px 24px 32px;border-top:1px solid ${c.border};background-color:${c.background};font-size:12px;line-height:1.5;color:${c.muted};">
              <p style="margin:0 0 6px 0;font-weight:600;color:${c.text};">${escapeHtml(EMAIL_BRAND.name)}</p>
              <p style="margin:0 0 8px 0;" class="nv-muted">${escapeHtml(EMAIL_BRAND.footer.address)}</p>
              <p style="margin:0;" class="nv-muted">
                <a href="${safeHref(siteUrl + EMAIL_BRAND.footer.supportPath, siteUrl)}" style="color:${c.primary};text-decoration:underline;">Support</a>
                &nbsp;&middot;&nbsp;
                <a href="${safeHref(siteUrl + EMAIL_BRAND.footer.privacyPath, siteUrl)}" style="color:${c.primary};text-decoration:underline;">Security &amp; Privacy</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
function renderOrderItemsTable(data) {
  const c = EMAIL_BRAND.colors;
  const rows = data.items.map(
    (item) => `
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid ${c.border};vertical-align:top;">
          <strong style="color:${c.heading};font-size:13px;">${escapeHtml(item.name)}</strong>
          ${item.sku ? `<div style="font-size:11px;color:${c.muted};font-family:${EMAIL_BRAND.fonts.mono};">SKU: ${escapeHtml(item.sku)}</div>` : ""}
          ${item.variant ? `<div style="font-size:12px;color:${c.muted};">${escapeHtml(item.variant)}</div>` : ""}
        </td>
        <td align="center" style="padding:10px 8px;border-bottom:1px solid ${c.border};font-size:13px;color:${c.text};vertical-align:top;">${escapeHtml(item.quantity)}</td>
        <td align="right" style="padding:10px 0;border-bottom:1px solid ${c.border};font-size:13px;color:${c.heading};font-weight:600;vertical-align:top;white-space:nowrap;">${escapeHtml(item.lineTotal)}</td>
      </tr>`
  ).join("");
  const summaryRow = (label, value, bold = false) => value ? `<tr>
          <td colspan="2" align="right" style="padding:4px 12px 4px 0;font-size:13px;color:${bold ? c.heading : c.muted};font-weight:${bold ? "700" : "400"};">${escapeHtml(label)}</td>
          <td align="right" style="padding:4px 0;font-size:13px;color:${bold ? c.heading : c.text};font-weight:${bold ? "700" : "500"};white-space:nowrap;">${escapeHtml(value)}</td>
        </tr>` : "";
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0;border-top:1px solid ${c.border};">
      <thead>
        <tr>
          <th align="left" style="padding:8px 0;font-size:11px;text-transform:uppercase;color:${c.muted};border-bottom:1px solid ${c.border};">Item</th>
          <th align="center" style="padding:8px;font-size:11px;text-transform:uppercase;color:${c.muted};border-bottom:1px solid ${c.border};">Qty</th>
          <th align="right" style="padding:8px 0;font-size:11px;text-transform:uppercase;color:${c.muted};border-bottom:1px solid ${c.border};">Total</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
        ${summaryRow("Subtotal", data.subtotal)}
        ${summaryRow("Discounts", data.discount)}
        ${summaryRow("Shipping", data.shipping)}
        ${summaryRow("Tax", data.tax)}
        ${summaryRow(`Total (${data.currency})`, data.total, true)}
      </tbody>
    </table>`;
}
function renderOrderEmail(template, data, siteUrl) {
  const ord = escapeHtml(data.orderNumber);
  const name = escapeHtml(data.customerName);
  const tableHtml = renderOrderItemsTable(data);
  const plainItems = data.items.map((i) => `- ${i.name}${i.variant ? ` (${i.variant})` : ""} x${i.quantity}: ${i.lineTotal}`).join("\n");
  if (template === "admin_new_order") {
    const subject = `New order #${data.orderNumber} - ${data.total} ${data.currency} - ${data.customerName}`;
    const bodyHtml2 = `
      <p style="margin:0 0 12px 0;">A new order has been placed and recorded.</p>
      <p style="margin:0 0 6px 0;"><strong>Customer:</strong> ${name}${data.customerEmail ? ` (${escapeHtml(data.customerEmail)})` : ""}${data.customerPhone ? ` \xB7 ${escapeHtml(data.customerPhone)}` : ""}</p>
      <p style="margin:0 0 6px 0;"><strong>Date:</strong> ${escapeHtml(data.orderDate)} \xB7 <strong>Payment:</strong> ${escapeHtml(data.paymentMethod || "N/A")}</p>
      ${data.shippingAddress ? `<p style="margin:0 0 6px 0;"><strong>Shipping:</strong> ${escapeHtml(data.shippingAddress)}</p>` : ""}
      ${data.billingAddress ? `<p style="margin:0 0 6px 0;"><strong>Billing:</strong> ${escapeHtml(data.billingAddress)}</p>` : ""}
      ${data.isWholesale ? `<p style="margin:0 0 6px 0;"><strong>Type:</strong> Wholesale order</p>` : ""}
      ${data.promoLabel ? `<p style="margin:0 0 6px 0;"><strong>Promo:</strong> ${escapeHtml(data.promoLabel)}</p>` : ""}
      ${data.notes ? `<p style="margin:8px 0 0 0;padding:10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;"><strong>Notes:</strong> ${escapeHtml(data.notes)}</p>` : ""}
      ${tableHtml}`;
    const text2 = `${subject}

Customer: ${data.customerName}
Date: ${data.orderDate}
${plainItems}
Total: ${data.total} ${data.currency}
${data.adminOrderUrl ? `Admin URL: ${data.adminOrderUrl}` : ""}`;
    return {
      subject,
      html: renderLayout({
        preheader: `Operational alert for order #${data.orderNumber} (${data.total} ${data.currency})`,
        eyebrow: "Admin Operations",
        heading: `New order #${data.orderNumber}`,
        bodyHtml: bodyHtml2,
        ctaLabel: "Open in Admin Console",
        ctaUrl: data.adminOrderUrl || `${siteUrl}/#/admin`,
        siteUrl
      }),
      text: text2
    };
  }
  const copyMap = {
    order_received: {
      subject: `Order #${data.orderNumber} received`,
      eyebrow: "Order Confirmation",
      heading: `We received order #${data.orderNumber}`,
      intro: `Hello ${name}, thank you for your order placed on ${escapeHtml(data.orderDate)}.`,
      extra: data.paymentInstructions ? `<p style="margin:12px 0;padding:12px;background:${EMAIL_BRAND.colors.accentSoft};border:1px solid ${EMAIL_BRAND.colors.accentBorder};border-radius:8px;"><strong>Payment instructions:</strong> ${escapeHtml(data.paymentInstructions)}</p>` : void 0,
      cta: "View your order"
    },
    paid: {
      subject: `Payment confirmed for order #${data.orderNumber}`,
      eyebrow: "Receipt",
      heading: `Payment confirmed for #${data.orderNumber}`,
      intro: `Hello ${name}, we have verified payment for your order (${escapeHtml(data.total)} ${escapeHtml(data.currency)}). This email serves as your receipt.`,
      cta: "View receipt"
    },
    processing: {
      subject: `Your order #${data.orderNumber} is being prepared`,
      eyebrow: "Status Update",
      heading: `Order #${data.orderNumber} is being prepared`,
      intro: `Hello ${name}, our team is preparing your order.${data.deliveryEstimate ? ` Estimated delivery: ${escapeHtml(data.deliveryEstimate)}.` : ""}`,
      cta: "View order status"
    },
    shipped: {
      subject: `Your order #${data.orderNumber} has shipped`,
      eyebrow: "Shipped",
      heading: `Order #${data.orderNumber} is on the way`,
      intro: `Hello ${name}, your order has shipped.`,
      extra: data.trackingNumber ? `<p style="margin:12px 0;"><strong>Carrier:</strong> ${escapeHtml(data.trackingCarrier || "Carrier")}<br/><strong>Tracking:</strong> <span style="font-family:${EMAIL_BRAND.fonts.mono};">${escapeHtml(data.trackingNumber)}</span></p>` : void 0,
      cta: data.trackingUrl ? "Track your package" : "View your order"
    },
    delivered: {
      subject: `Your order #${data.orderNumber} was delivered`,
      eyebrow: "Delivered",
      heading: `Order #${data.orderNumber} was delivered`,
      intro: `Hello ${name}, your order has been marked delivered. If anything looks wrong, reply to this email or contact our support team.`,
      cta: "View order details"
    },
    cancelled: {
      subject: `Your order #${data.orderNumber} was cancelled`,
      eyebrow: "Order Cancelled",
      heading: `Order #${data.orderNumber} has been cancelled`,
      intro: `Hello ${name}, order #${ord} has been cancelled.${data.reason ? ` Reason: ${escapeHtml(data.reason)}.` : ""}${data.refundTiming ? ` ${escapeHtml(data.refundTiming)}` : ""}`,
      cta: "View order details"
    },
    refunded: {
      subject: `Refund issued for order #${data.orderNumber}`,
      eyebrow: "Refund Issued",
      heading: `Refund confirmed for #${data.orderNumber}`,
      intro: `Hello ${name}, a full refund of ${escapeHtml(data.refundAmount || data.total)} ${escapeHtml(data.currency)} has been issued.${data.refundTiming ? ` ${escapeHtml(data.refundTiming)}` : ""}`,
      cta: "View order details"
    },
    partially_refunded: {
      subject: `Partial refund issued for order #${data.orderNumber}`,
      eyebrow: "Partial Refund",
      heading: `Partial refund for #${data.orderNumber}`,
      intro: `Hello ${name}, a partial refund of ${escapeHtml(data.refundAmount || "")} ${escapeHtml(data.currency)} has been issued.${data.refundTiming ? ` ${escapeHtml(data.refundTiming)}` : ""}`,
      cta: "View order details"
    }
  };
  const c = copyMap[template];
  const ctaUrl = template === "shipped" && data.trackingUrl ? data.trackingUrl : data.orderUrl || `${siteUrl}/#/portal`;
  const bodyHtml = `
    <p style="margin:0 0 12px 0;">${c.intro}</p>
    ${c.extra || ""}
    ${tableHtml}
    ${data.shippingAddress ? `<p style="margin:12px 0 0 0;font-size:13px;color:${EMAIL_BRAND.colors.muted};"><strong style="color:${EMAIL_BRAND.colors.text};">Shipping address:</strong> ${escapeHtml(data.shippingAddress)}</p>` : ""}`;
  const text = `${c.heading}

${c.intro.replace(/<[^>]+>/g, "")}

${plainItems}
Total: ${data.total} ${data.currency}
${ctaUrl}`;
  return {
    subject: c.subject,
    html: renderLayout({
      preheader: `${c.heading} \u2014 ${data.total} ${data.currency}`,
      eyebrow: c.eyebrow,
      heading: c.heading,
      bodyHtml,
      ctaLabel: c.cta,
      ctaUrl,
      siteUrl
    }),
    text
  };
}
function renderContactEmails(data, siteUrl) {
  const adminHtml = renderLayout({
    preheader: `New inquiry from ${data.name} (${data.topic})`,
    eyebrow: "Contact Inquiry",
    heading: `New message: ${data.topic}`,
    bodyHtml: `
      <p style="margin:0 0 8px 0;"><strong>Reference:</strong> <span style="font-family:${EMAIL_BRAND.fonts.mono};">${escapeHtml(data.referenceId)}</span></p>
      <p style="margin:0 0 8px 0;"><strong>From:</strong> ${escapeHtml(data.name)} &lt;${escapeHtml(data.email)}&gt;</p>
      <p style="margin:14px 0 0 0;padding:14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;white-space:pre-wrap;">${escapeHtml(data.message)}</p>
      <p style="margin:12px 0 0 0;font-size:12px;color:#64748b;">Reply directly to this email to respond to the sender.</p>`,
    ctaLabel: "Open Admin Console",
    ctaUrl: `${siteUrl}/#/admin`,
    siteUrl
  });
  const autoHtml = renderLayout({
    preheader: `We received your message (${data.referenceId})`,
    eyebrow: "Support Confirmation",
    heading: "We received your message",
    bodyHtml: `
      <p style="margin:0 0 12px 0;">Hello ${escapeHtml(data.name)},</p>
      <p style="margin:0 0 12px 0;">Thank you for contacting ${escapeHtml(EMAIL_BRAND.name)} about <strong>${escapeHtml(data.topic)}</strong>. Our team will respond as soon as possible.</p>
      <p style="margin:0;font-size:13px;color:#64748b;">Reference: <strong style="font-family:${EMAIL_BRAND.fonts.mono};color:#0f172a;">${escapeHtml(data.referenceId)}</strong></p>`,
    ctaLabel: "Visit Help Center",
    ctaUrl: `${siteUrl}/#/contact`,
    siteUrl
  });
  return {
    admin: {
      subject: `[Contact ${data.referenceId}] ${data.topic} \u2014 ${data.name}`,
      html: adminHtml,
      text: `Reference: ${data.referenceId}
From: ${data.name} <${data.email}>
Topic: ${data.topic}

${data.message}`
    },
    autoReply: {
      subject: `We received your message (${data.referenceId})`,
      html: autoHtml,
      text: `Hello ${data.name},

We received your message about "${data.topic}". Reference: ${data.referenceId}.

${EMAIL_BRAND.name}`
    }
  };
}
function renderAuthEmail(template, data, siteUrl) {
  const safeName = escapeHtml(data.name || "there");
  if (template === "email_verification") {
    return {
      subject: `Verify your email address \u2014 ${EMAIL_BRAND.shortName}`,
      html: renderLayout({
        preheader: "Confirm your email address to activate your account.",
        eyebrow: "Account Security",
        heading: "Verify your email address",
        bodyHtml: `<p style="margin:0 0 12px 0;">Hello ${safeName}, please confirm your email address using the button below.${data.expiresIn ? ` This link expires in ${escapeHtml(data.expiresIn)}.` : ""}</p><p style="margin:0;font-size:12px;color:#64748b;">If you did not request this, you can safely ignore this email.</p>`,
        ctaLabel: "Verify email",
        ctaUrl: data.actionUrl || `${siteUrl}/#/portal`,
        siteUrl
      }),
      text: `Hello ${data.name || "there"}, verify your email: ${data.actionUrl || siteUrl}`
    };
  }
  if (template === "password_reset") {
    return {
      subject: `Reset your password \u2014 ${EMAIL_BRAND.shortName}`,
      html: renderLayout({
        preheader: "A password reset was requested for your account.",
        eyebrow: "Account Security",
        heading: "Reset your password",
        bodyHtml: `<p style="margin:0 0 12px 0;">Hello ${safeName}, use the button below to choose a new password.${data.expiresIn ? ` This single-use link expires in ${escapeHtml(data.expiresIn)}.` : ""}</p><p style="margin:0;font-size:12px;color:#64748b;">If you did not request a reset, no action is needed.</p>`,
        ctaLabel: "Reset password",
        ctaUrl: data.actionUrl || `${siteUrl}/#/portal`,
        siteUrl
      }),
      text: `Hello ${data.name || "there"}, reset your password: ${data.actionUrl || siteUrl}`
    };
  }
  return {
    subject: `Welcome to ${EMAIL_BRAND.name}`,
    html: renderLayout({
      preheader: "Your account is ready to explore.",
      eyebrow: "Welcome",
      heading: `Welcome, ${safeName}`,
      bodyHtml: `<p style="margin:0 0 12px 0;">Your ${escapeHtml(EMAIL_BRAND.name)} workspace is ready. You can review accounts, currency wallets, and security settings anytime.</p>`,
      ctaLabel: "Open your workspace",
      ctaUrl: data.actionUrl || `${siteUrl}/#/portal`,
      siteUrl
    }),
    text: `Welcome, ${data.name || "there"}. Open your workspace: ${data.actionUrl || siteUrl}`
  };
}

// apps/api/src/email/email.service.ts
var CUSTOMER_ONLY_STATUS_EVENTS = /* @__PURE__ */ new Set([
  "paid",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
  "partially_refunded"
]);
function maskEmail(address) {
  const [local, domain] = address.split("@");
  if (!local || !domain) return "***";
  const visible = local.length <= 2 ? local[0] : local.slice(0, 2);
  return `${visible}***@${domain}`;
}
var EmailService = class {
  constructor() {
    this.logger = new StructuredLogger("EmailService");
    this.logsByKey = /* @__PURE__ */ new Map();
    this.logsById = /* @__PURE__ */ new Map();
    this.logsByProviderId = /* @__PURE__ */ new Map();
    this.bouncedEmails = /* @__PURE__ */ new Set();
    this.contactInquiries = [];
    this.maxRetries = 3;
    this.resendClient = null;
    this.customSendFn = null;
  }
  getConfig() {
    const enabledEnv = (process.env.EMAIL_ENABLED ?? "true").trim().toLowerCase();
    const enabled = !(enabledEnv === "false" || enabledEnv === "0" || enabledEnv === "off");
    const apiKey = (process.env.RESEND_API_KEY ?? "").trim();
    const from = (process.env.EMAIL_FROM ?? "Novara Financial <support@novarafinance.org>").trim();
    const replyTo = (process.env.EMAIL_REPLY_TO ?? "support@novarafinance.org").trim() || void 0;
    const rawAdminEmails = (process.env.ADMIN_ORDER_EMAILS ?? "support@novarafinance.org").split(",").map((s) => s.trim()).filter(Boolean);
    const adminEmails = rawAdminEmails.length > 0 ? rawAdminEmails : ["support@novarafinance.org"];
    const siteUrl = (process.env.SITE_URL ?? "https://www.novarafinance.org").trim().replace(/\/+$/, "");
    const webhookSecret = (process.env.RESEND_WEBHOOK_SECRET ?? "").trim();
    const testRecipient = (process.env.EMAIL_TEST_RECIPIENT ?? "").trim();
    const isProduction = process.env.NODE_ENV === "production";
    const newOrderAdminTrigger = (process.env.NEW_ORDER_ADMIN_TRIGGER ?? "created").trim().toLowerCase() === "paid" ? "paid" : "created";
    return {
      enabled,
      configured: Boolean(apiKey),
      from,
      replyTo,
      adminEmails,
      siteUrl,
      webhookConfigured: Boolean(webhookSecret),
      webhookSecret,
      testRecipient: !isProduction && testRecipient ? testRecipient : null,
      newOrderAdminTrigger,
      isProduction
    };
  }
  getResendClient() {
    if (this.resendClient) return this.resendClient;
    const { configured } = this.getConfig();
    if (!configured) return null;
    this.resendClient = new Resend(process.env.RESEND_API_KEY);
    return this.resendClient;
  }
  /** Used exclusively by automated tests to simulate provider responses / errors. */
  setSendAdapterForTesting(fn) {
    this.customSendFn = fn;
  }
  clearForTesting() {
    this.logsByKey.clear();
    this.logsById.clear();
    this.logsByProviderId.clear();
    this.bouncedEmails.clear();
    this.contactInquiries.length = 0;
    this.customSendFn = null;
  }
  isEmailFlaggedBounced(email) {
    return this.bouncedEmails.has(email.trim().toLowerCase());
  }
  getPublicConfigSummary() {
    const cfg = this.getConfig();
    return {
      enabled: cfg.enabled,
      configured: cfg.configured,
      from: cfg.from,
      replyToConfigured: Boolean(cfg.replyTo),
      adminRecipientCount: cfg.adminEmails.length,
      webhookConfigured: cfg.webhookConfigured,
      testRedirectActive: Boolean(cfg.testRecipient),
      newOrderAdminTrigger: cfg.newOrderAdminTrigger,
      planWarnings: [
        "Resend Free tier caps at 100 emails/day and 3,000/month (hard stop at midnight UTC). Upgrade to Pro before peak volume.",
        "API rate limit is 10 requests/second per team across all tiers."
      ]
    };
  }
  /**
   * Core idempotent sender with strict recipient-rule guard.
   */
  async sendOnce(params) {
    if (CUSTOMER_ONLY_STATUS_EVENTS.has(params.eventType) && params.recipientRole === "admin") {
      throw new Error(
        `RECIPIENT_RULE_VIOLATION: Status event "${params.eventType}" must go to customer only, never admin.`
      );
    }
    const baseKey = `${params.entityId}:${params.eventType}:${params.recipientRole}`;
    const idempotencyKey = params.forceResend ? `${baseKey}:resend:${Date.now()}` : baseKey;
    if (!params.forceResend) {
      const existing = this.logsByKey.get(baseKey);
      if (existing) {
        return existing;
      }
    }
    const cfg = this.getConfig();
    const finalRecipient = cfg.testRecipient || params.to;
    const redirected = Boolean(cfg.testRecipient);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const entry = {
      id: crypto21.randomUUID(),
      idempotencyKey,
      entityId: params.entityId,
      eventType: params.eventType,
      template: params.template,
      recipientRole: params.recipientRole,
      recipientMasked: maskEmail(params.to),
      bouncedHard: false,
      subject: params.rendered.subject,
      status: "queued",
      providerMessageId: null,
      attempts: 0,
      lastError: null,
      redirectedToTestInbox: redirected,
      createdAt: now,
      updatedAt: now,
      _toAddress: params.to,
      _replyTo: params.replyTo ?? cfg.replyTo,
      _html: params.rendered.html,
      _text: params.rendered.text
    };
    this.logsByKey.set(idempotencyKey, entry);
    this.logsById.set(entry.id, entry);
    if (params.forceResend && params.resendActor) {
      this.logger.info("Explicit admin resend triggered", {
        logId: entry.id,
        eventType: params.eventType,
        actor: params.resendActor
      });
    }
    if (!cfg.enabled) {
      entry.status = "skipped_disabled";
      entry.lastError = "EMAIL_ENABLED=false kill switch active";
      entry.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      return entry;
    }
    const senderFn = this.customSendFn || this.getResendSendFn();
    if (!senderFn) {
      entry.status = "skipped_unconfigured";
      entry.lastError = "RESEND_API_KEY not configured yet";
      entry.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      return entry;
    }
    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      entry.attempts = attempt;
      try {
        const result = await senderFn(
          {
            from: cfg.from,
            to: [finalRecipient],
            replyTo: entry._replyTo,
            subject: entry.subject,
            html: entry._html,
            text: entry._text,
            tags: [
              { name: "event", value: params.eventType },
              { name: "role", value: params.recipientRole }
            ]
          },
          { idempotencyKey }
        );
        if (result?.error) {
          throw new Error(result.error.message || `Resend error (${result.error.statusCode || "unknown"})`);
        }
        entry.status = "sent";
        entry.providerMessageId = result?.data?.id || null;
        entry.lastError = null;
        entry.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        if (entry.providerMessageId) {
          this.logsByProviderId.set(entry.providerMessageId, entry);
        }
        return entry;
      } catch (err) {
        entry.lastError = err?.message || "Email delivery failed";
        entry.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        if (attempt < this.maxRetries) {
          await new Promise((r) => setTimeout(r, 25 * attempt));
        } else {
          entry.status = "failed";
        }
      }
    }
    return entry;
  }
  getResendSendFn() {
    const client = this.getResendClient();
    if (!client) return null;
    return async (payload, options) => {
      const res = await client.emails.send(
        {
          from: payload.from,
          to: payload.to,
          replyTo: payload.replyTo,
          subject: payload.subject,
          html: payload.html,
          text: payload.text,
          tags: payload.tags
        },
        options?.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : void 0
      );
      return res;
    };
  }
  /**
   * Dispatch new order emails: TWO separate sends (customer + admin).
   */
  async dispatchNewOrder(orderId, data, customerEmail) {
    const cfg = this.getConfig();
    const customerEntry = await this.sendOnce({
      entityId: orderId,
      eventType: "order_received",
      template: "order_received",
      recipientRole: "customer",
      to: customerEmail,
      rendered: renderOrderEmail("order_received", data, cfg.siteUrl)
    });
    let adminEntries = [];
    if (cfg.newOrderAdminTrigger === "created" && cfg.adminEmails.length > 0) {
      const adminData = { ...data, customerEmail: void 0 };
      const renderedAdmin = renderOrderEmail("admin_new_order", adminData, cfg.siteUrl);
      adminEntries = await Promise.all(
        cfg.adminEmails.map(
          (adminAddr, idx) => this.sendOnce({
            entityId: orderId,
            eventType: `new_order_admin_${idx}`,
            template: "admin_new_order",
            recipientRole: "admin",
            to: adminAddr,
            rendered: renderedAdmin
          })
        )
      );
    }
    return { customerEntry, adminEntries };
  }
  /**
   * Dispatch order status transition email: STRICTLY customer only.
   */
  async dispatchOrderStatusChange(orderId, status, data, customerEmail) {
    const cfg = this.getConfig();
    return this.sendOnce({
      entityId: orderId,
      eventType: status,
      template: status,
      recipientRole: "customer",
      to: customerEmail,
      rendered: renderOrderEmail(status, data, cfg.siteUrl)
    });
  }
  /**
   * Persist contact inquiry and send admin notification (reply-to = sender) + sender auto-reply.
   */
  async handleContactInquiry(input) {
    const cfg = this.getConfig();
    const referenceId = `INQ-${crypto21.randomBytes(4).toString("hex").toUpperCase()}`;
    const record = {
      id: crypto21.randomUUID(),
      referenceId,
      name: input.name,
      email: input.email,
      topic: input.topic,
      message: input.message,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.contactInquiries.unshift(record);
    const rendered = renderContactEmails({ ...input, referenceId }, cfg.siteUrl);
    const autoReply = await this.sendOnce({
      entityId: referenceId,
      eventType: "contact_auto_reply",
      template: "contact_auto_reply",
      recipientRole: "sender",
      to: input.email,
      rendered: rendered.autoReply
    });
    const adminNotifications = await Promise.all(
      cfg.adminEmails.map(
        (adminAddr, idx) => this.sendOnce({
          entityId: referenceId,
          eventType: `contact_admin_${idx}`,
          template: "contact_admin_notification",
          recipientRole: "admin",
          to: adminAddr,
          replyTo: input.email,
          rendered: rendered.admin
        })
      )
    );
    return { referenceId, autoReplyStatus: autoReply.status, adminSentCount: adminNotifications.length };
  }
  async sendAuthTemplate(entityId, template, to, data) {
    const cfg = this.getConfig();
    return this.sendOnce({
      entityId,
      eventType: template,
      template,
      recipientRole: "customer",
      to,
      rendered: renderAuthEmail(template, data, cfg.siteUrl)
    });
  }
  async resendByLogId(logId, actor) {
    const original = this.logsById.get(logId);
    if (!original) return null;
    return this.sendOnce({
      entityId: original.entityId,
      eventType: original.eventType,
      template: original.template,
      recipientRole: original.recipientRole,
      to: original._toAddress,
      replyTo: original._replyTo,
      rendered: {
        subject: original.subject,
        html: original._html,
        text: original._text
      },
      forceResend: true,
      resendActor: actor
    });
  }
  /**
   * Verify Svix signature via Resend SDK and update delivery status in email log.
   */
  verifyAndProcessWebhook(rawPayload, headers) {
    const cfg = this.getConfig();
    if (!cfg.webhookSecret) {
      throw new Error("RESEND_WEBHOOK_SECRET is not configured.");
    }
    const client = this.getResendClient() || new Resend("re_webhook_verify_only");
    const event = client.webhooks.verify({
      payload: rawPayload,
      headers: {
        id: headers.id || "",
        timestamp: headers.timestamp || "",
        signature: headers.signature || ""
      },
      webhookSecret: cfg.webhookSecret
    });
    const providerId = event?.data?.email_id;
    const entry = providerId ? this.logsByProviderId.get(providerId) : void 0;
    if (entry && event?.type) {
      this.applyDeliveryEvent(entry, event.type, event.data?.bounce?.type === "hard");
    }
    return {
      verified: true,
      eventType: event?.type,
      updatedLogId: entry?.id
    };
  }
  applyDeliveryEvent(entry, eventType, isHardBounce = false) {
    if (eventType === "email.delivered") entry.status = "delivered";
    else if (eventType === "email.bounced") {
      entry.status = "bounced";
      if (isHardBounce) {
        entry.bouncedHard = true;
        this.bouncedEmails.add(entry._toAddress.trim().toLowerCase());
      }
    } else if (eventType === "email.complained") entry.status = "complained";
    else if (eventType === "email.failed") entry.status = "failed";
    entry.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  }
  listSanitizedLogs() {
    return Array.from(this.logsById.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((entry) => ({
      id: entry.id,
      idempotencyKey: entry.idempotencyKey,
      entityId: entry.entityId,
      eventType: entry.eventType,
      template: entry.template,
      recipientRole: entry.recipientRole,
      recipientMasked: entry.recipientMasked,
      bouncedHard: entry.bouncedHard,
      subject: entry.subject,
      status: entry.status,
      providerMessageId: entry.providerMessageId,
      attempts: entry.attempts,
      lastError: entry.lastError,
      redirectedToTestInbox: entry.redirectedToTestInbox,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt
    }));
  }
  getContactInquiryCount() {
    return this.contactInquiries.length;
  }
};
var emailService = new EmailService();

// apps/api/src/email/email.controller.ts
var contactSchema = z3.object({
  name: z3.string().trim().min(2, "Please enter your name.").max(120, "Name is too long."),
  email: z3.string().trim().email("Please enter a valid email address.").max(200),
  topic: z3.string().trim().min(2).max(120),
  message: z3.string().trim().min(10, "Message must be at least 10 characters.").max(4e3, "Message is too long."),
  // Hidden honeypot field — must stay empty for real users
  website: z3.string().optional().default("")
});
var CONTACT_LIMIT = 5;
var CONTACT_WINDOW_MS = 10 * 60 * 1e3;
var contactBuckets = /* @__PURE__ */ new Map();
function isContactRateLimited(ip) {
  const now = Date.now();
  const bucket = contactBuckets.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    contactBuckets.set(ip, { count: 1, resetAt: now + CONTACT_WINDOW_MS });
    return false;
  }
  bucket.count += 1;
  return bucket.count > CONTACT_LIMIT;
}
var emailController = {
  submitContact: async (req, res) => {
    const ip = (req.ip || req.socket?.remoteAddress || "unknown").toString();
    if (isContactRateLimited(ip)) {
      res.status(429).json({
        success: false,
        statusCode: 429,
        message: "Too many messages sent recently. Please try again in a few minutes."
      });
      return;
    }
    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        statusCode: 400,
        message: "Please review the highlighted fields.",
        errors: parsed.error.flatten().fieldErrors
      });
      return;
    }
    if (parsed.data.website && parsed.data.website.trim() !== "") {
      res.status(200).json({
        success: true,
        data: { referenceId: "INQ-RECEIVED" },
        meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
      });
      return;
    }
    const result = await emailService.handleContactInquiry({
      name: parsed.data.name,
      email: parsed.data.email,
      topic: parsed.data.topic,
      message: parsed.data.message
    });
    res.status(201).json({
      success: true,
      data: result,
      meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
    });
  },
  handleResendWebhook: (req, res) => {
    try {
      const rawBody = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : String(req.body || "");
      const result = emailService.verifyAndProcessWebhook(rawBody, {
        id: req.header("svix-id"),
        timestamp: req.header("svix-timestamp"),
        signature: req.header("svix-signature")
      });
      res.status(200).json({ received: true, ...result });
    } catch (err) {
      const isUnconfigured = String(err?.message || "").includes("not configured");
      res.status(isUnconfigured ? 503 : 400).json({
        received: false,
        error: isUnconfigured ? "Webhook secret not configured" : "Invalid webhook signature"
      });
    }
  },
  getAdminEmailLogs: (_req, res) => {
    res.status(200).json({
      success: true,
      data: {
        config: emailService.getPublicConfigSummary(),
        contactInquiryCount: emailService.getContactInquiryCount(),
        logs: emailService.listSanitizedLogs()
      },
      meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
    });
  },
  resendEmail: async (req, res) => {
    const actor = req.user?.email || req.user?.userId || "admin";
    const entry = await emailService.resendByLogId(req.params.id, String(actor));
    if (!entry) {
      res.status(404).json({
        success: false,
        statusCode: 404,
        message: "Email log record not found."
      });
      return;
    }
    res.status(200).json({
      success: true,
      data: {
        id: entry.id,
        status: entry.status,
        attempts: entry.attempts,
        lastError: entry.lastError
      },
      meta: { timestamp: (/* @__PURE__ */ new Date()).toISOString() }
    });
  },
  devPreviewTemplate: (req, res) => {
    if (process.env.NODE_ENV === "production") {
      res.status(403).json({ success: false, message: "Preview disabled in production." });
      return;
    }
    const template = String(req.query.template || "order_received");
    const siteUrl = emailService.getConfig().siteUrl;
    const sampleOrder = {
      orderNumber: "NV-1042",
      orderDate: "2026-12-23",
      currency: "USD",
      customerName: "Sophia Martinez",
      customerEmail: "sophia@example.com",
      items: [{ name: "Sample Item", sku: "NV-SKU-01", variant: "Standard", quantity: 1, unitPrice: "$120.00", lineTotal: "$120.00" }],
      subtotal: "$120.00",
      total: "$120.00",
      paymentMethod: "Card",
      shippingAddress: "Austin, TX, United States",
      trackingCarrier: "DHL",
      trackingNumber: "SAMPLE-TRK-001"
    };
    let html;
    if (template === "contact_admin_notification" || template === "contact_auto_reply") {
      const rendered = renderContactEmails(
        { name: "Sophia Martinez", email: "sophia@example.com", topic: "Multi-Currency Accounts", message: "Sample preview message for layout testing.", referenceId: "INQ-PREVIEW" },
        siteUrl
      );
      html = template === "contact_admin_notification" ? rendered.admin.html : rendered.autoReply.html;
    } else if (template === "welcome" || template === "email_verification" || template === "password_reset") {
      html = renderAuthEmail(template, { name: "Sophia Martinez", actionUrl: `${siteUrl}/#/portal`, expiresIn: "30 minutes" }, siteUrl).html;
    } else {
      html = renderOrderEmail(template, sampleOrder, siteUrl).html;
    }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.status(200).send(html);
  }
};

// apps/api/src/main.ts
var logger2 = new StructuredLogger("Bootstrap");
function createApiApp(options = {}) {
  const env = validateEnvironment();
  logger2.info("Environment validated successfully", { env: env.NODE_ENV, prefix: env.API_PREFIX });
  const app = express();
  app.use(securityHeadersMiddleware);
  app.post(
    `${env.API_PREFIX}/webhooks/resend`,
    express.raw({ type: "application/json" }),
    emailController.handleResendWebhook
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));
  const allowedOrigins = env.CORS_ORIGIN.split(",").map((o) => o.trim());
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && (allowedOrigins.includes(origin) || env.NODE_ENV !== "production")) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization,X-Correlation-Id");
      res.setHeader("Access-Control-Allow-Credentials", "true");
    }
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use((req, res, next) => {
    const correlationId = req.headers["x-correlation-id"] || `req-${Date.now()}`;
    res.setHeader("X-Correlation-Id", correlationId);
    const startTime = Date.now();
    res.on("finish", () => {
      if (!req.originalUrl.startsWith("/api")) {
        return;
      }
      const durationMs = Date.now() - startTime;
      logger2.info(`${req.method} ${req.originalUrl} ${res.statusCode} - ${durationMs}ms`, {
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs
      }, correlationId);
    });
    next();
  });
  const healthService = new HealthService();
  const healthController = new HealthController(healthService);
  const authController = new AuthController();
  const onboardingController = new OnboardingController();
  const ledgerController2 = new LedgerController();
  const rbacDemoController = new RbacDemoController();
  const apiRouter = express.Router();
  apiRouter.get("/health", healthController.getHealth);
  apiRouter.get("/social-proof", socialProofController.getPublicFeed);
  apiRouter.get("/fx/ticker", fxMarketController.getTicker);
  apiRouter.post("/contact", emailController.submitContact);
  apiRouter.get("/dev/emails/preview", emailController.devPreviewTemplate);
  const authRouter = express.Router();
  authRouter.post("/register", authController.register);
  authRouter.post("/login", authController.login);
  authRouter.post("/logout", authController.logout);
  authRouter.post("/refresh", authController.refresh);
  authRouter.post("/verify-email", authController.verifyEmail);
  authRouter.post("/forgot-password", authController.forgotPassword);
  authRouter.post("/reset-password", authController.resetPassword);
  authRouter.post("/mfa/enroll", authenticate, authController.enrollMfa);
  authRouter.post("/mfa/verify", authController.verifyMfa);
  authRouter.get("/sessions", authenticate, authController.getSessions);
  authRouter.delete("/sessions/:id", authenticate, authController.revokeSession);
  authRouter.get("/me", authenticate, authController.getMe);
  authRouter.get("/dev-outbox", authController.getDevOutbox);
  authRouter.get("/security-events", authenticate, authController.getSecurityEvents);
  apiRouter.use("/auth", authRouter);
  const onboardingRouter = express.Router();
  onboardingRouter.get("/markets", onboardingController.getMarkets);
  onboardingRouter.get("/my-application", authenticate, onboardingController.getMyApplication);
  onboardingRouter.put("/draft", authenticate, onboardingController.updateMyDraft);
  onboardingRouter.post("/steps/:step/complete", authenticate, onboardingController.completeMyStep);
  onboardingRouter.post("/verify-document", authenticate, onboardingController.processMySimulatedVerification);
  onboardingRouter.get("/eligibility", authenticate, onboardingController.getMyEligibility);
  onboardingRouter.post("/submit", authenticate, onboardingController.submitMyApplication);
  onboardingRouter.post("/applications", authenticate, onboardingController.createApplication);
  onboardingRouter.get("/applications/me", authenticate, onboardingController.getMyApplication);
  onboardingRouter.get("/applications/:id", authenticate, onboardingController.getApplicationById);
  onboardingRouter.patch("/applications/:id", authenticate, onboardingController.updateDraft);
  onboardingRouter.post("/applications/:id/steps/:step/complete", authenticate, onboardingController.completeStep);
  onboardingRouter.get("/applications/:id/requirements", authenticate, onboardingController.getRequirements);
  onboardingRouter.post("/applications/:id/submit", authenticate, onboardingController.submitApplication);
  onboardingRouter.get("/applications/:id/eligibility", authenticate, onboardingController.getEligibility);
  onboardingRouter.post("/applications/:id/simulated-verification", authenticate, onboardingController.processSimulatedVerification);
  onboardingRouter.post(
    "/applications/:id/files/:kind",
    authenticate,
    express.raw({
      type: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
      limit: "5mb"
    }),
    onboardingController.uploadKycFile
  );
  onboardingRouter.get("/applications/:id/files/:kind", authenticate, onboardingController.getKycFile);
  onboardingRouter.delete("/applications/:id/files/:kind", authenticate, onboardingController.deleteKycFile);
  onboardingRouter.get("/applications/:id/history", authenticate, onboardingController.getApplicationHistory);
  onboardingRouter.post("/applications/:id/review", authenticate, requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER"), onboardingController.reviewApplication);
  apiRouter.use("/onboarding", onboardingRouter);
  const ledgerRouter = express.Router();
  ledgerRouter.post(
    "/journal-entries",
    authenticate,
    readOnlyAuditorGuard,
    requireRoles("SUPER_ADMIN", "FINANCE_OPERATOR"),
    ledgerController2.postJournalEntry
  );
  ledgerRouter.get("/journal-entries/:id", authenticate, ledgerController2.getJournalEntryById);
  ledgerRouter.get("/journal-entries/:id/reversals", authenticate, ledgerController2.getReversalHistory);
  ledgerRouter.get(
    "/journal-entries",
    authenticate,
    requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER", "FINANCE_OPERATOR", "READ_ONLY_AUDITOR"),
    ledgerController2.listJournalEntries
  );
  ledgerRouter.post(
    "/journal-entries/:id/reverse",
    authenticate,
    readOnlyAuditorGuard,
    requireRoles("SUPER_ADMIN", "FINANCE_OPERATOR"),
    ledgerController2.reverseJournalEntry
  );
  ledgerRouter.get(
    "/accounts",
    authenticate,
    requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER", "FINANCE_OPERATOR", "READ_ONLY_AUDITOR"),
    ledgerController2.listAccounts
  );
  ledgerRouter.get("/accounts/:id/entries", authenticate, ledgerController2.getAccountEntries);
  ledgerRouter.get("/accounts/:id/balance", authenticate, ledgerController2.getAccountBalance);
  ledgerRouter.get(
    "/reports/trial-balance",
    authenticate,
    requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER", "FINANCE_OPERATOR", "READ_ONLY_AUDITOR"),
    ledgerController2.getTrialBalance
  );
  ledgerRouter.get(
    "/reports/audit-history",
    authenticate,
    requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER", "FINANCE_OPERATOR", "READ_ONLY_AUDITOR"),
    ledgerController2.getAuditHistory
  );
  ledgerRouter.post("/accounts/:id/balance", preventDirectBalanceEdit, rbacDemoController.attemptDirectBalanceEdit);
  ledgerRouter.put("/accounts/:id/balance", preventDirectBalanceEdit, rbacDemoController.attemptDirectBalanceEdit);
  ledgerRouter.patch("/accounts/:id/balance", preventDirectBalanceEdit, rbacDemoController.attemptDirectBalanceEdit);
  apiRouter.use("/ledger", ledgerRouter);
  const accountsRouter = express.Router();
  accountsRouter.post("/", authenticate, readOnlyAuditorGuard, accountsController.provisionAccount);
  accountsRouter.get("/", authenticate, accountsController.listAccounts);
  accountsRouter.get("/:id", authenticate, accountsController.getAccountById);
  accountsRouter.get("/:id/history", authenticate, accountsController.getAccountHistory);
  accountsRouter.post(
    "/:id/activate",
    authenticate,
    readOnlyAuditorGuard,
    requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER", "FINANCE_OPERATOR"),
    accountsController.activateAccount
  );
  accountsRouter.post(
    "/:id/restrict",
    authenticate,
    readOnlyAuditorGuard,
    requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER"),
    accountsController.restrictAccount
  );
  accountsRouter.post(
    "/:id/lift-restriction",
    authenticate,
    readOnlyAuditorGuard,
    requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER"),
    accountsController.liftRestriction
  );
  accountsRouter.post(
    "/:id/suspend",
    authenticate,
    readOnlyAuditorGuard,
    requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER", "FINANCE_OPERATOR"),
    accountsController.suspendAccount
  );
  accountsRouter.post(
    "/:id/unsuspend",
    authenticate,
    readOnlyAuditorGuard,
    requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER", "FINANCE_OPERATOR"),
    accountsController.unsuspendAccount
  );
  accountsRouter.post(
    "/:id/close",
    authenticate,
    readOnlyAuditorGuard,
    accountsController.closeAccount
  );
  apiRouter.use("/accounts", accountsRouter);
  const transfersRouter = express.Router();
  transfersRouter.get("/fx-rates", authenticate, transfersController.getFxRates);
  transfersRouter.post("/convert", authenticate, readOnlyAuditorGuard, transfersController.convertCurrency);
  transfersRouter.post("/preview", authenticate, transfersController.previewTransfer);
  transfersRouter.post("/", authenticate, readOnlyAuditorGuard, transfersController.initiateTransfer);
  transfersRouter.get("/", authenticate, transfersController.listTransfers);
  transfersRouter.get("/:id", authenticate, transfersController.getTransferById);
  transfersRouter.get("/:id/history", authenticate, transfersController.getTransferHistory);
  apiRouter.use("/transfers", transfersRouter);
  apiRouter.get("/users/:userId/profile", authenticate, requireOwnershipOrAdmin("userId"), rbacDemoController.getUserProfile);
  apiRouter.get("/admin/audit-overview", authenticate, requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER", "READ_ONLY_AUDITOR"), rbacDemoController.getAuditOverview);
  apiRouter.post("/admin/actions", authenticate, readOnlyAuditorGuard, requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER", "FINANCE_OPERATOR", "READ_ONLY_AUDITOR"), rbacDemoController.performAdminMutation);
  apiRouter.post("/admin/accounts/:accountId/balance", preventDirectBalanceEdit, rbacDemoController.attemptDirectBalanceEdit);
  const adminRouter = express.Router();
  adminRouter.get(
    "/overview",
    authenticate,
    requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER", "FINANCE_OPERATOR", "SUPPORT", "READ_ONLY_AUDITOR"),
    adminController.getOverview
  );
  adminRouter.get(
    "/customers",
    authenticate,
    requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER", "SUPPORT", "READ_ONLY_AUDITOR"),
    adminController.listCustomers
  );
  adminRouter.get(
    "/customers/:id",
    authenticate,
    requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER", "SUPPORT", "READ_ONLY_AUDITOR"),
    adminController.getCustomerById
  );
  adminRouter.patch(
    "/customers/:id",
    authenticate,
    readOnlyAuditorGuard,
    requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER"),
    adminController.updateCustomer
  );
  adminRouter.delete(
    "/customers/:id",
    authenticate,
    readOnlyAuditorGuard,
    requireRoles("SUPER_ADMIN"),
    adminController.deleteCustomer
  );
  adminRouter.get(
    "/staff",
    authenticate,
    requireRoles("SUPER_ADMIN", "READ_ONLY_AUDITOR"),
    adminController.listStaff
  );
  adminRouter.post(
    "/accounts/:id/adjust",
    authenticate,
    readOnlyAuditorGuard,
    requireRoles("SUPER_ADMIN", "FINANCE_OPERATOR"),
    adminController.adjustAccountBalance
  );
  adminRouter.get(
    "/audit-logs",
    authenticate,
    requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER", "FINANCE_OPERATOR", "READ_ONLY_AUDITOR"),
    adminController.listAuditLogs
  );
  adminRouter.get(
    "/compliance/applications",
    authenticate,
    requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER", "READ_ONLY_AUDITOR"),
    adminController.listComplianceApplications
  );
  adminRouter.post(
    "/compliance/applications/:id/review",
    authenticate,
    readOnlyAuditorGuard,
    requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER"),
    adminController.reviewComplianceApplication
  );
  adminRouter.get(
    "/cards",
    authenticate,
    requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER", "FINANCE_OPERATOR", "SUPPORT", "READ_ONLY_AUDITOR"),
    cardsController.adminOverview
  );
  adminRouter.post(
    "/cards/:id/freeze",
    authenticate,
    readOnlyAuditorGuard,
    requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER", "SUPPORT"),
    cardsController.freezeCard
  );
  adminRouter.post(
    "/cards/:id/unfreeze",
    authenticate,
    readOnlyAuditorGuard,
    requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER", "SUPPORT"),
    cardsController.unfreezeCard
  );
  adminRouter.get(
    "/social-proof/preview",
    authenticate,
    requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER", "FINANCE_OPERATOR", "SUPPORT", "READ_ONLY_AUDITOR"),
    socialProofController.getAdminPreview
  );
  adminRouter.get(
    "/emails/logs",
    authenticate,
    requireRoles("SUPER_ADMIN", "COMPLIANCE_OFFICER", "FINANCE_OPERATOR", "SUPPORT", "READ_ONLY_AUDITOR"),
    emailController.getAdminEmailLogs
  );
  adminRouter.post(
    "/emails/:id/resend",
    authenticate,
    readOnlyAuditorGuard,
    requireRoles("SUPER_ADMIN", "SUPPORT", "FINANCE_OPERATOR"),
    emailController.resendEmail
  );
  adminRouter.use("/support", supportAdminController.router);
  apiRouter.use("/admin", adminRouter);
  apiRouter.use("/beneficiaries", beneficiariesController.router);
  apiRouter.use("/notifications", notificationsController.router);
  apiRouter.use("/support", supportController.router);
  apiRouter.use("/statements", statementsController.router);
  const cardsRouter = express.Router();
  cardsRouter.get("/", authenticate, cardsController.listMyCards);
  cardsRouter.get("/transactions", authenticate, cardsController.listMyTransactions);
  cardsRouter.get("/:id", authenticate, cardsController.getCardById);
  cardsRouter.post("/", authenticate, readOnlyAuditorGuard, cardsController.issueCard);
  cardsRouter.patch("/:id/controls", authenticate, readOnlyAuditorGuard, cardsController.updateControls);
  cardsRouter.post("/:id/freeze", authenticate, readOnlyAuditorGuard, cardsController.freezeCard);
  cardsRouter.post("/:id/unfreeze", authenticate, readOnlyAuditorGuard, cardsController.unfreezeCard);
  cardsRouter.post("/:id/cancel", authenticate, readOnlyAuditorGuard, cardsController.cancelCard);
  cardsRouter.post("/:id/spend", authenticate, readOnlyAuditorGuard, cardsController.simulateSpend);
  apiRouter.use("/cards", cardsRouter);
  const cryptoRouter = express.Router();
  cryptoRouter.get("/markets", authenticate, cryptoController.getMarkets);
  cryptoRouter.get("/markets/:symbol/chart", authenticate, cryptoController.getAssetChart);
  cryptoRouter.get("/portfolio", authenticate, cryptoController.getPortfolio);
  cryptoRouter.post("/trade", authenticate, readOnlyAuditorGuard, cryptoController.executeTrade);
  apiRouter.use("/crypto", cryptoRouter);
  apiRouter.use((req, res) => {
    res.status(404).json({
      success: false,
      statusCode: 404,
      message: `Cannot ${req.method} ${req.originalUrl}`,
      error: "NotFound",
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      path: req.originalUrl
    });
  });
  app.use(env.API_PREFIX, apiRouter);
  if (options.isStandalone) {
    app.use((req, res) => {
      res.status(404).json({
        success: false,
        statusCode: 404,
        message: `Cannot ${req.method} ${req.originalUrl}`,
        error: "NotFound",
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        path: req.originalUrl
      });
    });
  }
  app.use(allExceptionsFilter);
  return { app, healthService };
}
if (!process.env.VERCEL && import.meta.url === `file://${process.argv[1]}`) {
  const { app } = createApiApp({ isStandalone: true });
  const port = process.env.API_PORT || 3333;
  const server = app.listen(port, () => {
    logger2.info(`Novara API Server operational on port ${port} with prefix ${process.env.API_PREFIX || "/api/v1"}`);
  });
  const shutdown = (signal) => {
    logger2.info(`Received ${signal}. Initiating graceful shutdown...`);
    server.close(() => {
      logger2.info("HTTP server closed. Exiting process gracefully.");
      process.exit(0);
    });
    setTimeout(() => {
      logger2.error("Forced shutdown after 10s timeout.");
      process.exit(1);
    }, 1e4).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

// server/vercel-entry.ts
var cachedApp = null;
var initPromise = null;
async function getInitializedApp() {
  if (cachedApp) return cachedApp;
  if (!initPromise) {
    initPromise = (async () => {
      try {
        await databaseService.connect();
        if (databaseService.connectionState) {
          await databaseService.seedCurrencyCatalog();
          await authStore.syncUsersFromDatabase();
          authStore.ensureAdminRoleForConfiguredEmails();
          await onboardingStore.syncApplicationsFromDatabase();
          await ledgerStore.syncFromDatabase();
          await cryptoService.syncTradesFromDatabase();
        }
      } catch (err) {
        console.warn("[Novara Vercel API] Database initialization warning:", err);
      }
      const { app } = createApiApp();
      cachedApp = app;
      return app;
    })();
  }
  return initPromise;
}
async function handler(req, res) {
  try {
    const app = await getInitializedApp();
    app(req, res);
  } catch (err) {
    console.error("[Novara Vercel API] Unhandled invocation error:", err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          success: false,
          statusCode: 500,
          message: "Internal server error initializing API.",
          error: "ServerInitError"
        })
      );
    }
  }
}
export {
  handler as default
};
