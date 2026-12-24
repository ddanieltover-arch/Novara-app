-- Novara Financial — Initial Database Schema Migration
-- Migration: 0_init
-- Description: Establishes Customer Identities, Multi-Currency Accounts, Double-Entry Ledger,
-- Transactions, Beneficiaries, Compliance and Forensic Audit logs.

-- CreateEnums
CREATE TYPE "Currency" AS ENUM ('USD', 'BRL', 'XAF', 'AED', 'ZAR', 'NGN', 'CAD', 'GBP', 'EUR');
CREATE TYPE "UserRole" AS ENUM ('INDIVIDUAL', 'BUSINESS', 'ADMIN', 'AUDITOR');
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'DEACTIVATED', 'PENDING_VERIFICATION');
CREATE TYPE "AccountType" AS ENUM ('CHECKING', 'SAVINGS', 'WALLET', 'MERCHANT');
CREATE TYPE "AccountStatus" AS ENUM ('PENDING_VERIFICATION', 'ACTIVE', 'RESTRICTED', 'SUSPENDED', 'CLOSED');
CREATE TYPE "RestrictionType" AS ENUM ('TOTAL_FREEZE', 'DEBIT_BLOCK', 'CREDIT_BLOCK', 'FX_BLOCK');
CREATE TYPE "LedgerAccountType" AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE');
CREATE TYPE "JournalEntryStatus" AS ENUM ('PENDING', 'POSTED', 'REVERSED', 'VOIDED');
CREATE TYPE "JournalSource" AS ENUM ('DOMESTIC_TRANSFER', 'INTERNATIONAL_TRANSFER', 'FEE_ASSESSMENT', 'REVERSAL', 'ADJUSTMENT', 'INITIAL_DEPOSIT', 'SYSTEM_SETTLEMENT');
CREATE TYPE "LedgerDirection" AS ENUM ('DEBIT', 'CREDIT');
CREATE TYPE "TransactionType" AS ENUM ('DEPOSIT', 'WITHDRAWAL', 'DOMESTIC_TRANSFER', 'INTERNATIONAL_TRANSFER', 'FEE', 'FX_CONVERSION', 'ADJUSTMENT');
CREATE TYPE "TransactionStatus" AS ENUM ('PENDING', 'PROCESSING', 'SETTLED', 'FAILED', 'REVERSED', 'CANCELLED');
CREATE TYPE "TransferType" AS ENUM ('DOMESTIC', 'CROSS_BORDER');
CREATE TYPE "TransferStatus" AS ENUM ('INITIATED', 'SCREENING', 'APPROVED', 'PROCESSING', 'COMPLETED', 'FAILED', 'REJECTED');
CREATE TYPE "VerificationTier" AS ENUM ('TIER_0_UNVERIFIED', 'TIER_1_BASIC', 'TIER_2_ENHANCED', 'TIER_3_FULL');
CREATE TYPE "VerificationStatus" AS ENUM ('NOT_STARTED', 'PENDING', 'APPROVED', 'REJECTED', 'EXPIRED');
CREATE TYPE "ComplianceCheckType" AS ENUM ('AML_SCREENING', 'PEP_CHECK', 'SANCTIONS_LIST', 'VELOCITY_CHECK');
CREATE TYPE "ComplianceStatus" AS ENUM ('CLEAR', 'FLAGGED', 'BLOCKED', 'ESCALATED_TO_AUDIT');
CREATE TYPE "AdminRole" AS ENUM ('SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'FINANCE_OPERATOR', 'READ_ONLY_AUDITOR');

-- CreateTable: currency_definitions
CREATE TABLE "currency_definitions" (
    "code" "Currency" NOT NULL,
    "name" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "minor_units" INTEGER NOT NULL,
    "region" TEXT NOT NULL,
    "is_primary_market" BOOLEAN NOT NULL DEFAULT false,
    "is_issuable" BOOLEAN NOT NULL DEFAULT true,
    "exchange_rate_decimals" INTEGER NOT NULL DEFAULT 6,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "currency_definitions_pkey" PRIMARY KEY ("code")
);

-- CreateTable: users
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'INDIVIDUAL',
    "status" "UserStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "market" TEXT NOT NULL DEFAULT 'US',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable: individual_profiles
CREATE TABLE "individual_profiles" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT NOT NULL,
    "date_of_birth" TIMESTAMP(3),
    "nationality" TEXT NOT NULL DEFAULT 'US',
    "phone_number" TEXT,
    "address_line_1" TEXT,
    "address_line_2" TEXT,
    "city" TEXT,
    "state_or_province" TEXT,
    "postal_code" TEXT,
    "country_code" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "individual_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable: business_profiles
CREATE TABLE "business_profiles" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "legal_business_name" TEXT NOT NULL,
    "registration_number" TEXT NOT NULL,
    "tax_identifier" TEXT NOT NULL,
    "industry_code" TEXT,
    "business_type" TEXT NOT NULL,
    "registered_address" TEXT NOT NULL,
    "country_code" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "business_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable: accounts
CREATE TABLE "accounts" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "currency" "Currency" NOT NULL,
    "account_type" "AccountType" NOT NULL DEFAULT 'WALLET',
    "status" "AccountStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "account_number" TEXT NOT NULL,
    "tier_level" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "opened_at" TIMESTAMP(3),
    "closed_at" TIMESTAMP(3),
    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable: account_restrictions
CREATE TABLE "account_restrictions" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "restriction_type" "RestrictionType" NOT NULL,
    "reason" TEXT NOT NULL,
    "applied_by_user_id" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "account_restrictions_pkey" PRIMARY KEY ("id")
);

-- CreateTable: account_closures
CREATE TABLE "account_closures" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "closed_by_user_id" TEXT NOT NULL,
    "reconciliation_status" TEXT NOT NULL DEFAULT 'RECONCILED',
    "closed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "account_closures_pkey" PRIMARY KEY ("id")
);

-- CreateTable: ledger_accounts
CREATE TABLE "ledger_accounts" (
    "id" TEXT NOT NULL,
    "account_number" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "LedgerAccountType" NOT NULL,
    "currency" "Currency" NOT NULL,
    "description" TEXT,
    "is_system_account" BOOLEAN NOT NULL DEFAULT false,
    "parent_account_id" TEXT,
    "customer_account_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ledger_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable: journal_entries
CREATE TABLE "journal_entries" (
    "id" TEXT NOT NULL,
    "entry_number" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "status" "JournalEntryStatus" NOT NULL DEFAULT 'PENDING',
    "source" "JournalSource" NOT NULL,
    "description" TEXT NOT NULL,
    "correlation_id" TEXT NOT NULL,
    "posted_at" TIMESTAMP(3),
    "reversed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable: journal_entry_lines
CREATE TABLE "journal_entry_lines" (
    "id" TEXT NOT NULL,
    "journal_entry_id" TEXT NOT NULL,
    "ledger_account_id" TEXT NOT NULL,
    "direction" "LedgerDirection" NOT NULL,
    "amount" DECIMAL(28,4) NOT NULL,
    "currency" "Currency" NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "journal_entry_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable: transactions
CREATE TABLE "transactions" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "journal_entry_id" TEXT,
    "type" "TransactionType" NOT NULL,
    "amount" DECIMAL(28,4) NOT NULL,
    "currency" "Currency" NOT NULL,
    "fee_amount" DECIMAL(28,4) NOT NULL DEFAULT 0,
    "status" "TransactionStatus" NOT NULL DEFAULT 'PENDING',
    "failure_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable: transfers
CREATE TABLE "transfers" (
    "id" TEXT NOT NULL,
    "transaction_id" TEXT NOT NULL,
    "source_account_id" TEXT NOT NULL,
    "destination_account_id" TEXT,
    "beneficiary_id" TEXT,
    "transfer_type" "TransferType" NOT NULL,
    "sender_currency" "Currency" NOT NULL,
    "receiver_currency" "Currency" NOT NULL,
    "source_amount" DECIMAL(28,4) NOT NULL,
    "dest_amount" DECIMAL(28,4) NOT NULL,
    "exchange_rate" DECIMAL(18,8),
    "status" "TransferStatus" NOT NULL DEFAULT 'INITIATED',
    "reconciliation_ref" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable: transfer_status_history
CREATE TABLE "transfer_status_history" (
    "id" TEXT NOT NULL,
    "transfer_id" TEXT NOT NULL,
    "from_status" TEXT NOT NULL,
    "to_status" TEXT NOT NULL,
    "reason" TEXT,
    "changed_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "transfer_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable: beneficiaries
CREATE TABLE "beneficiaries" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "beneficiary_name" TEXT NOT NULL,
    "account_identifier" TEXT NOT NULL,
    "bank_code" TEXT,
    "country_code" TEXT NOT NULL,
    "currency" "Currency" NOT NULL,
    "routing_type" TEXT NOT NULL DEFAULT 'LOCAL',
    "is_verified" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "beneficiaries_pkey" PRIMARY KEY ("id")
);

-- CreateTable: verification_records
CREATE TABLE "verification_records" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "tier_level" "VerificationTier" NOT NULL DEFAULT 'TIER_0_UNVERIFIED',
    "status" "VerificationStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "document_type" TEXT,
    "verification_provider" TEXT,
    "reviewed_by_user_id" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "rejection_reason" TEXT,
    "expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "verification_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable: compliance_checks
CREATE TABLE "compliance_checks" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "transaction_id" TEXT,
    "check_type" "ComplianceCheckType" NOT NULL,
    "status" "ComplianceStatus" NOT NULL DEFAULT 'CLEAR',
    "risk_score" INTEGER NOT NULL DEFAULT 0,
    "flags" JSONB,
    "notes" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "compliance_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable: audit_logs
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "actor_id" TEXT,
    "target_id" TEXT,
    "action" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable: admin_role_assignments
CREATE TABLE "admin_role_assignments" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" "AdminRole" NOT NULL,
    "granted_by" TEXT NOT NULL,
    "granted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMP(3),
    CONSTRAINT "admin_role_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable: idempotency_records
CREATE TABLE "idempotency_records" (
    "key" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "status_code" INTEGER,
    "response_body" JSONB,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "idempotency_records_pkey" PRIMARY KEY ("key")
);

-- Unique & Secondary Indexes
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE UNIQUE INDEX "individual_profiles_user_id_key" ON "individual_profiles"("user_id");
CREATE UNIQUE INDEX "business_profiles_user_id_key" ON "business_profiles"("user_id");
CREATE UNIQUE INDEX "accounts_account_number_key" ON "accounts"("account_number");
CREATE UNIQUE INDEX "account_closures_account_id_key" ON "account_closures"("account_id");
CREATE UNIQUE INDEX "ledger_accounts_account_number_key" ON "ledger_accounts"("account_number");
CREATE UNIQUE INDEX "ledger_accounts_customer_account_id_key" ON "ledger_accounts"("customer_account_id");
CREATE UNIQUE INDEX "journal_entries_entry_number_key" ON "journal_entries"("entry_number");
CREATE UNIQUE INDEX "journal_entries_idempotency_key_key" ON "journal_entries"("idempotency_key");
CREATE UNIQUE INDEX "transactions_reference_key" ON "transactions"("reference");
CREATE UNIQUE INDEX "transactions_idempotency_key_key" ON "transactions"("idempotency_key");
CREATE UNIQUE INDEX "transfers_transaction_id_key" ON "transfers"("transaction_id");

-- Performance Indexes
CREATE INDEX "accounts_user_id_idx" ON "accounts"("user_id");
CREATE INDEX "accounts_currency_idx" ON "accounts"("currency");
CREATE INDEX "accounts_status_idx" ON "accounts"("status");
CREATE INDEX "journal_entries_status_idx" ON "journal_entries"("status");
CREATE INDEX "journal_entries_correlation_id_idx" ON "journal_entries"("correlation_id");
CREATE INDEX "journal_entry_lines_journal_entry_id_idx" ON "journal_entry_lines"("journal_entry_id");
CREATE INDEX "journal_entry_lines_ledger_account_id_idx" ON "journal_entry_lines"("ledger_account_id");
CREATE INDEX "journal_entry_lines_currency_idx" ON "journal_entry_lines"("currency");
CREATE INDEX "transactions_account_id_idx" ON "transactions"("account_id");
CREATE INDEX "transactions_status_idx" ON "transactions"("status");
CREATE INDEX "transfers_source_account_id_idx" ON "transfers"("source_account_id");
CREATE INDEX "transfers_status_idx" ON "transfers"("status");
CREATE INDEX "audit_logs_actor_id_idx" ON "audit_logs"("actor_id");
CREATE INDEX "audit_logs_action_idx" ON "audit_logs"("action");
CREATE INDEX "idempotency_records_expires_at_idx" ON "idempotency_records"("expires_at");

-- Foreign Key Constraints (with strict ON DELETE RESTRICT on financial ledger tables)
ALTER TABLE "individual_profiles" ADD CONSTRAINT "individual_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "business_profiles" ADD CONSTRAINT "business_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_currency_fkey" FOREIGN KEY ("currency") REFERENCES "currency_definitions"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "account_restrictions" ADD CONSTRAINT "account_restrictions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "account_restrictions" ADD CONSTRAINT "account_restrictions_applied_by_user_id_fkey" FOREIGN KEY ("applied_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "account_closures" ADD CONSTRAINT "account_closures_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "account_closures" ADD CONSTRAINT "account_closures_closed_by_user_id_fkey" FOREIGN KEY ("closed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_currency_fkey" FOREIGN KEY ("currency") REFERENCES "currency_definitions"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_customer_account_id_fkey" FOREIGN KEY ("customer_account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_parent_account_id_fkey" FOREIGN KEY ("parent_account_id") REFERENCES "ledger_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "journal_entry_lines" ADD CONSTRAINT "journal_entry_lines_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "journal_entry_lines" ADD CONSTRAINT "journal_entry_lines_ledger_account_id_fkey" FOREIGN KEY ("ledger_account_id") REFERENCES "ledger_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "journal_entry_lines" ADD CONSTRAINT "journal_entry_lines_currency_fkey" FOREIGN KEY ("currency") REFERENCES "currency_definitions"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_source_account_id_fkey" FOREIGN KEY ("source_account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_destination_account_id_fkey" FOREIGN KEY ("destination_account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_beneficiary_id_fkey" FOREIGN KEY ("beneficiary_id") REFERENCES "beneficiaries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "transfer_status_history" ADD CONSTRAINT "transfer_status_history_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "transfers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "beneficiaries" ADD CONSTRAINT "beneficiaries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "verification_records" ADD CONSTRAINT "verification_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "compliance_checks" ADD CONSTRAINT "compliance_checks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "compliance_checks" ADD CONSTRAINT "compliance_checks_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_target_id_fkey" FOREIGN KEY ("target_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "admin_role_assignments" ADD CONSTRAINT "admin_role_assignments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
