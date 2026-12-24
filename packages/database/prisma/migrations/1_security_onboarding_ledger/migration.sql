-- Novara Financial — Security, Onboarding & Accounting Integrity Migration
-- Migration: 1_security_onboarding_ledger
-- Description: Establishes sessions, MFA, security audit events, onboarding applications,
-- simulated verification documents, and database-level accounting immutability triggers.

-- 1. Security & Onboarding Enums
DO $$ BEGIN
  CREATE TYPE "SecurityEventType" AS ENUM (
    'LOGIN_SUCCESS',
    'LOGIN_FAILED',
    'ACCOUNT_LOCKED',
    'ACCOUNT_UNLOCKED',
    'PASSWORD_RESET_REQUESTED',
    'PASSWORD_RESET_COMPLETED',
    'EMAIL_VERIFIED',
    'EMAIL_VERIFICATION_SENT',
    'MFA_ENROLLED',
    'MFA_VERIFIED',
    'MFA_FAILED',
    'MFA_RECOVERY_USED',
    'SESSION_REVOKED',
    'TOKEN_REFRESHED',
    'TOKEN_REUSE_DETECTED'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "CustomerType" AS ENUM ('INDIVIDUAL', 'BUSINESS');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "OnboardingStatus" AS ENUM (
    'DRAFT',
    'IN_PROGRESS',
    'SUBMITTED',
    'UNDER_REVIEW',
    'ADDITIONAL_INFORMATION_REQUIRED',
    'APPROVED',
    'REJECTED',
    'EXPIRED'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "OnboardingStepName" AS ENUM (
    'WELCOME_COUNTRY',
    'CUSTOMER_TYPE',
    'PROFILE_INFO',
    'CONTACT_INFO',
    'SERVICE_PREFERENCES',
    'VERIFICATION_PREP',
    'SIMULATED_KYC',
    'ELIGIBILITY_ASSESSMENT',
    'REVIEW_DECISION',
    'COMPLETION'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "KycReviewStatus" AS ENUM (
    'NOT_STARTED',
    'PENDING',
    'UNDER_REVIEW',
    'ADDITIONAL_INFORMATION_REQUIRED',
    'APPROVED',
    'REJECTED',
    'EXPIRED'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 2. Sessions & Authentication Tables
CREATE TABLE IF NOT EXISTS "sessions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "refresh_token_hash" TEXT NOT NULL,
    "token_family_id" TEXT NOT NULL,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "device_info" TEXT,
    "is_revoked" BOOLEAN NOT NULL DEFAULT false,
    "revoked_reason" TEXT,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "last_active_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "email_verification_tokens" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "email_verification_tokens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "password_reset_tokens" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "user_mfa" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "secret_encrypted" TEXT NOT NULL,
    "secret_iv" TEXT NOT NULL,
    "secret_tag" TEXT NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT false,
    "verified_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "user_mfa_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "mfa_recovery_codes" (
    "id" TEXT NOT NULL,
    "user_mfa_id" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "mfa_recovery_codes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "login_security_events" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "email" TEXT,
    "event_type" "SecurityEventType" NOT NULL,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "details" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "login_security_events_pkey" PRIMARY KEY ("id")
);

-- 3. Customer Onboarding & KYC Tables
CREATE TABLE IF NOT EXISTS "onboarding_applications" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "customer_type" "CustomerType" NOT NULL DEFAULT 'INDIVIDUAL',
    "market" TEXT NOT NULL DEFAULT 'US',
    "current_step" "OnboardingStepName" NOT NULL DEFAULT 'WELCOME_COUNTRY',
    "status" "OnboardingStatus" NOT NULL DEFAULT 'DRAFT',
    "target_tier" "VerificationTier" NOT NULL DEFAULT 'TIER_1_BASIC',
    "selected_services" JSONB,
    "profile_draft" JSONB,
    "submitted_at" TIMESTAMP(3),
    "reviewed_at" TIMESTAMP(3),
    "reviewed_by" TEXT,
    "review_notes" TEXT,
    "rejection_reason" TEXT,
    "expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "onboarding_applications_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "onboarding_steps" (
    "id" TEXT NOT NULL,
    "application_id" TEXT NOT NULL,
    "step_name" "OnboardingStepName" NOT NULL,
    "step_number" INTEGER NOT NULL,
    "is_completed" BOOLEAN NOT NULL DEFAULT false,
    "completed_at" TIMESTAMP(3),
    "step_data" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "onboarding_steps_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "onboarding_status_history" (
    "id" TEXT NOT NULL,
    "application_id" TEXT NOT NULL,
    "from_status" "OnboardingStatus" NOT NULL,
    "to_status" "OnboardingStatus" NOT NULL,
    "reason" TEXT,
    "actor_id" TEXT,
    "actor_role" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "onboarding_status_history_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "verification_requirements" (
    "id" TEXT NOT NULL,
    "application_id" TEXT NOT NULL,
    "requirement_key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "is_satisfied" BOOLEAN NOT NULL DEFAULT false,
    "satisfied_at" TIMESTAMP(3),
    "rejection_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "verification_requirements_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "eligibility_assessments" (
    "id" TEXT NOT NULL,
    "application_id" TEXT NOT NULL,
    "is_eligible" BOOLEAN NOT NULL,
    "assessment_tier" "VerificationTier" NOT NULL,
    "approved_services" JSONB NOT NULL,
    "restricted_services" JSONB NOT NULL,
    "missing_requirements" JSONB NOT NULL,
    "risk_score" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "assessed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "eligibility_assessments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "simulated_document_references" (
    "id" TEXT NOT NULL,
    "application_id" TEXT NOT NULL,
    "document_type" TEXT NOT NULL,
    "document_number_masked" TEXT NOT NULL,
    "issuing_country" TEXT NOT NULL,
    "simulated_storage_ref" TEXT NOT NULL,
    "status" "KycReviewStatus" NOT NULL DEFAULT 'PENDING',
    "rejection_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "simulated_document_references_pkey" PRIMARY KEY ("id")
);

-- Unique Indexes
CREATE UNIQUE INDEX IF NOT EXISTS "sessions_refresh_token_hash_key" ON "sessions"("refresh_token_hash");
CREATE UNIQUE INDEX IF NOT EXISTS "email_verification_tokens_token_hash_key" ON "email_verification_tokens"("token_hash");
CREATE UNIQUE INDEX IF NOT EXISTS "password_reset_tokens_token_hash_key" ON "password_reset_tokens"("token_hash");
CREATE UNIQUE INDEX IF NOT EXISTS "user_mfa_user_id_key" ON "user_mfa"("user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "onboarding_steps_app_step_key" ON "onboarding_steps"("application_id", "step_name");

-- Performance Indexes
CREATE INDEX IF NOT EXISTS "sessions_user_id_idx" ON "sessions"("user_id");
CREATE INDEX IF NOT EXISTS "sessions_token_family_id_idx" ON "sessions"("token_family_id");
CREATE INDEX IF NOT EXISTS "mfa_recovery_codes_user_mfa_id_idx" ON "mfa_recovery_codes"("user_mfa_id");
CREATE INDEX IF NOT EXISTS "login_security_events_user_id_idx" ON "login_security_events"("user_id");
CREATE INDEX IF NOT EXISTS "login_security_events_event_type_idx" ON "login_security_events"("event_type");
CREATE INDEX IF NOT EXISTS "login_security_events_created_at_idx" ON "login_security_events"("created_at");
CREATE INDEX IF NOT EXISTS "onboarding_applications_user_id_idx" ON "onboarding_applications"("user_id");
CREATE INDEX IF NOT EXISTS "onboarding_applications_status_idx" ON "onboarding_applications"("status");
CREATE INDEX IF NOT EXISTS "onboarding_steps_application_id_idx" ON "onboarding_steps"("application_id");
CREATE INDEX IF NOT EXISTS "onboarding_status_history_application_id_idx" ON "onboarding_status_history"("application_id");
CREATE INDEX IF NOT EXISTS "verification_requirements_application_id_idx" ON "verification_requirements"("application_id");
CREATE INDEX IF NOT EXISTS "eligibility_assessments_application_id_idx" ON "eligibility_assessments"("application_id");
CREATE INDEX IF NOT EXISTS "simulated_document_references_application_id_idx" ON "simulated_document_references"("application_id");

-- Foreign Keys
ALTER TABLE "sessions" DROP CONSTRAINT IF EXISTS "sessions_user_id_fkey";
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "email_verification_tokens" DROP CONSTRAINT IF EXISTS "email_verification_tokens_user_id_fkey";
ALTER TABLE "email_verification_tokens" ADD CONSTRAINT "email_verification_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "password_reset_tokens" DROP CONSTRAINT IF EXISTS "password_reset_tokens_user_id_fkey";
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "user_mfa" DROP CONSTRAINT IF EXISTS "user_mfa_user_id_fkey";
ALTER TABLE "user_mfa" ADD CONSTRAINT "user_mfa_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mfa_recovery_codes" DROP CONSTRAINT IF EXISTS "mfa_recovery_codes_user_mfa_id_fkey";
ALTER TABLE "mfa_recovery_codes" ADD CONSTRAINT "mfa_recovery_codes_user_mfa_id_fkey" FOREIGN KEY ("user_mfa_id") REFERENCES "user_mfa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "login_security_events" DROP CONSTRAINT IF EXISTS "login_security_events_user_id_fkey";
ALTER TABLE "login_security_events" ADD CONSTRAINT "login_security_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "onboarding_applications" DROP CONSTRAINT IF EXISTS "onboarding_applications_user_id_fkey";
ALTER TABLE "onboarding_applications" ADD CONSTRAINT "onboarding_applications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "onboarding_steps" DROP CONSTRAINT IF EXISTS "onboarding_steps_application_id_fkey";
ALTER TABLE "onboarding_steps" ADD CONSTRAINT "onboarding_steps_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "onboarding_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "onboarding_status_history" DROP CONSTRAINT IF EXISTS "onboarding_status_history_application_id_fkey";
ALTER TABLE "onboarding_status_history" ADD CONSTRAINT "onboarding_status_history_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "onboarding_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "verification_requirements" DROP CONSTRAINT IF EXISTS "verification_requirements_application_id_fkey";
ALTER TABLE "verification_requirements" ADD CONSTRAINT "verification_requirements_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "onboarding_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "eligibility_assessments" DROP CONSTRAINT IF EXISTS "eligibility_assessments_application_id_fkey";
ALTER TABLE "eligibility_assessments" ADD CONSTRAINT "eligibility_assessments_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "onboarding_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "simulated_document_references" DROP CONSTRAINT IF EXISTS "simulated_document_references_application_id_fkey";
ALTER TABLE "simulated_document_references" ADD CONSTRAINT "simulated_document_references_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "onboarding_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ==============================================================================
-- 4. DATABASE-LEVEL ACCOUNTING INTEGRITY TRIGGERS
-- ==============================================================================

-- Trigger function enforcing immutability of POSTED journal entries
CREATE OR REPLACE FUNCTION trg_enforce_journal_immutability()
RETURNS TRIGGER AS $$
BEGIN
    -- Block deletion of POSTED or REVERSED entries
    IF TG_OP = 'DELETE' THEN
        IF OLD.status = 'POSTED' OR OLD.status = 'REVERSED' THEN
            RAISE EXCEPTION 'Database Integrity Violation: Cannot delete financial journal entry % in status %', OLD.entry_number, OLD.status
                USING ERRCODE = '23506'; -- foreign_key_violation / integrity error
        END IF;
        RETURN OLD;
    END IF;

    -- Block updates to POSTED entries, except transitioning to REVERSED
    IF TG_OP = 'UPDATE' THEN
        IF OLD.status = 'POSTED' THEN
            -- Only status change to REVERSED and timestamp update is allowed
            IF NEW.status = 'REVERSED' AND NEW.id = OLD.id AND NEW.entry_number = OLD.entry_number THEN
                RETURN NEW;
            ELSE
                RAISE EXCEPTION 'Database Integrity Violation: Posted journal entry % is immutable and cannot be updated.', OLD.entry_number
                    USING ERRCODE = '23506';
            END IF;
        END IF;

        IF OLD.status = 'REVERSED' THEN
            RAISE EXCEPTION 'Database Integrity Violation: Reversed journal entry % is permanently sealed.', OLD.entry_number
                USING ERRCODE = '23506';
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS check_journal_entry_immutability ON journal_entries;
CREATE TRIGGER check_journal_entry_immutability
BEFORE UPDATE OR DELETE ON journal_entries
FOR EACH ROW EXECUTE FUNCTION trg_enforce_journal_immutability();

-- Trigger function enforcing immutability of lines linked to POSTED entries
CREATE OR REPLACE FUNCTION trg_enforce_journal_lines_immutability()
RETURNS TRIGGER AS $$
DECLARE
    entry_status VARCHAR(20);
BEGIN
    IF TG_OP = 'DELETE' THEN
        SELECT status INTO entry_status FROM journal_entries WHERE id = OLD.journal_entry_id;
        IF entry_status IN ('POSTED', 'REVERSED') THEN
            RAISE EXCEPTION 'Database Integrity Violation: Cannot delete lines of posted journal entry %', OLD.journal_entry_id
                USING ERRCODE = '23506';
        END IF;
        RETURN OLD;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        SELECT status INTO entry_status FROM journal_entries WHERE id = OLD.journal_entry_id;
        IF entry_status IN ('POSTED', 'REVERSED') THEN
            RAISE EXCEPTION 'Database Integrity Violation: Cannot modify lines of posted journal entry %', OLD.journal_entry_id
                USING ERRCODE = '23506';
        END IF;
        RETURN NEW;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS check_journal_lines_immutability ON journal_entry_lines;
CREATE TRIGGER check_journal_lines_immutability
BEFORE UPDATE OR DELETE ON journal_entry_lines
FOR EACH ROW EXECUTE FUNCTION trg_enforce_journal_lines_immutability();
