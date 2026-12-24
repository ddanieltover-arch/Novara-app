-- Novara Financial — Verification Gate & Schema Alignment Remediation
-- Migration: 3_verification_remediation
-- Description:
-- 1. Aligns enum values and table columns with schema.prisma (UserRole, AdminRole, User security fields).
-- 2. Closes the journal-line immutability loophole: prevents inserting new lines into POSTED/REVERSED entries.
-- 3. Establishes append-only triggers on all audit and history tables.
-- 4. Adds CHECK constraints enforcing strictly positive monetary amounts.
-- 5. Adds missing performance indexes and index renames.

-- ==============================================================================
-- 1. ENUM VALUES & USER SCHEMA REMEDIATION
-- ==============================================================================

DO $$ BEGIN
  ALTER TYPE "AdminRole" ADD VALUE IF NOT EXISTS 'SUPPORT';
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'SUPER_ADMIN';
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'COMPLIANCE_OFFICER';
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'FINANCE_OPERATOR';
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'SUPPORT';
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'READ_ONLY_AUDITOR';
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "transfer_status_history" ALTER COLUMN "from_status" DROP NOT NULL;

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "is_email_verified" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "last_login_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "locked_until" TIMESTAMP(3);

-- ==============================================================================
-- 2. PERFORMANCE INDEXES
-- ==============================================================================

CREATE INDEX IF NOT EXISTS "account_restrictions_account_id_idx" ON "account_restrictions"("account_id");
CREATE INDEX IF NOT EXISTS "account_restrictions_is_active_idx" ON "account_restrictions"("is_active");
CREATE INDEX IF NOT EXISTS "admin_role_assignments_user_id_idx" ON "admin_role_assignments"("user_id");
CREATE INDEX IF NOT EXISTS "admin_role_assignments_role_idx" ON "admin_role_assignments"("role");
CREATE INDEX IF NOT EXISTS "audit_logs_target_id_idx" ON "audit_logs"("target_id");
CREATE INDEX IF NOT EXISTS "audit_logs_created_at_idx" ON "audit_logs"("created_at");
CREATE INDEX IF NOT EXISTS "beneficiaries_user_id_idx" ON "beneficiaries"("user_id");
CREATE INDEX IF NOT EXISTS "beneficiaries_country_code_idx" ON "beneficiaries"("country_code");
CREATE INDEX IF NOT EXISTS "business_profiles_country_code_idx" ON "business_profiles"("country_code");
CREATE INDEX IF NOT EXISTS "compliance_checks_user_id_idx" ON "compliance_checks"("user_id");
CREATE INDEX IF NOT EXISTS "compliance_checks_status_idx" ON "compliance_checks"("status");
CREATE INDEX IF NOT EXISTS "compliance_checks_check_type_idx" ON "compliance_checks"("check_type");
CREATE INDEX IF NOT EXISTS "eligibility_assessments_is_eligible_idx" ON "eligibility_assessments"("is_eligible");
CREATE INDEX IF NOT EXISTS "email_verification_tokens_user_id_idx" ON "email_verification_tokens"("user_id");
CREATE INDEX IF NOT EXISTS "email_verification_tokens_token_hash_idx" ON "email_verification_tokens"("token_hash");
CREATE INDEX IF NOT EXISTS "individual_profiles_country_code_idx" ON "individual_profiles"("country_code");
CREATE INDEX IF NOT EXISTS "journal_entries_posted_at_idx" ON "journal_entries"("posted_at");
CREATE INDEX IF NOT EXISTS "journal_entry_lines_direction_idx" ON "journal_entry_lines"("direction");
CREATE INDEX IF NOT EXISTS "ledger_accounts_type_idx" ON "ledger_accounts"("type");
CREATE INDEX IF NOT EXISTS "ledger_accounts_currency_idx" ON "ledger_accounts"("currency");
CREATE INDEX IF NOT EXISTS "ledger_accounts_is_system_account_idx" ON "ledger_accounts"("is_system_account");
CREATE INDEX IF NOT EXISTS "onboarding_applications_market_idx" ON "onboarding_applications"("market");
CREATE INDEX IF NOT EXISTS "onboarding_status_history_created_at_idx" ON "onboarding_status_history"("created_at");
CREATE INDEX IF NOT EXISTS "password_reset_tokens_user_id_idx" ON "password_reset_tokens"("user_id");
CREATE INDEX IF NOT EXISTS "password_reset_tokens_token_hash_idx" ON "password_reset_tokens"("token_hash");
CREATE INDEX IF NOT EXISTS "sessions_refresh_token_hash_idx" ON "sessions"("refresh_token_hash");
CREATE INDEX IF NOT EXISTS "simulated_document_references_status_idx" ON "simulated_document_references"("status");
CREATE INDEX IF NOT EXISTS "transactions_type_idx" ON "transactions"("type");
CREATE INDEX IF NOT EXISTS "transactions_created_at_idx" ON "transactions"("created_at");
CREATE INDEX IF NOT EXISTS "transfers_destination_account_id_idx" ON "transfers"("destination_account_id");
CREATE INDEX IF NOT EXISTS "verification_records_user_id_idx" ON "verification_records"("user_id");
CREATE INDEX IF NOT EXISTS "verification_records_status_idx" ON "verification_records"("status");
CREATE INDEX IF NOT EXISTS "verification_requirements_requirement_key_idx" ON "verification_requirements"("requirement_key");

DO $$ BEGIN
  ALTER INDEX "onboarding_steps_app_step_key" RENAME TO "onboarding_steps_application_id_step_name_key";
EXCEPTION
  WHEN undefined_object THEN null;
END $$;

-- ==============================================================================
-- 3. JOURNAL LINES IMMUTABILITY: CLOSE THE INSERT LOOPHOLE
-- ==============================================================================

CREATE OR REPLACE FUNCTION trg_enforce_journal_lines_immutability()
RETURNS TRIGGER AS $$
DECLARE
    entry_status VARCHAR(20);
BEGIN
    -- Block inserting new lines into an entry that is already POSTED or REVERSED
    IF TG_OP = 'INSERT' THEN
        SELECT status INTO entry_status FROM journal_entries WHERE id = NEW.journal_entry_id;
        IF entry_status IN ('POSTED', 'REVERSED') THEN
            RAISE EXCEPTION 'Database Integrity Violation: Cannot add lines to posted or reversed journal entry %', NEW.journal_entry_id
                USING ERRCODE = '23506';
        END IF;
        RETURN NEW;
    END IF;

    -- Block deleting lines belonging to POSTED or REVERSED entries
    IF TG_OP = 'DELETE' THEN
        SELECT status INTO entry_status FROM journal_entries WHERE id = OLD.journal_entry_id;
        IF entry_status IN ('POSTED', 'REVERSED') THEN
            RAISE EXCEPTION 'Database Integrity Violation: Cannot delete lines of posted or reversed journal entry %', OLD.journal_entry_id
                USING ERRCODE = '23506';
        END IF;
        RETURN OLD;
    END IF;

    -- Block modifying lines belonging to POSTED or REVERSED entries
    IF TG_OP = 'UPDATE' THEN
        SELECT status INTO entry_status FROM journal_entries WHERE id = OLD.journal_entry_id;
        IF entry_status IN ('POSTED', 'REVERSED') THEN
            RAISE EXCEPTION 'Database Integrity Violation: Cannot modify lines of posted or reversed journal entry %', OLD.journal_entry_id
                USING ERRCODE = '23506';
        END IF;
        RETURN NEW;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Replace trigger on journal_entry_lines to intercept INSERT as well as UPDATE and DELETE
DROP TRIGGER IF EXISTS check_journal_lines_immutability ON journal_entry_lines;
CREATE TRIGGER check_journal_lines_immutability
BEFORE INSERT OR UPDATE OR DELETE ON journal_entry_lines
FOR EACH ROW EXECUTE FUNCTION trg_enforce_journal_lines_immutability();

-- ==============================================================================
-- 4. APPEND-ONLY IMMUTABILITY ON ALL AUDIT & STATUS HISTORY TABLES
-- ==============================================================================

DO $$ BEGIN
  CREATE TRIGGER trg_prevent_audit_logs_mutation
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION enforce_append_only_audit();
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TRIGGER trg_prevent_login_security_events_mutation
  BEFORE UPDATE OR DELETE ON "login_security_events"
  FOR EACH ROW EXECUTE FUNCTION enforce_append_only_audit();
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TRIGGER trg_prevent_onboarding_status_history_mutation
  BEFORE UPDATE OR DELETE ON "onboarding_status_history"
  FOR EACH ROW EXECUTE FUNCTION enforce_append_only_audit();
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- ==============================================================================
-- 5. POSITIVE MONETARY AMOUNT CHECK CONSTRAINTS
-- ==============================================================================

DO $$ BEGIN
  ALTER TABLE "journal_entry_lines"
  ADD CONSTRAINT "chk_journal_entry_lines_amount_positive"
  CHECK ("amount" > 0);
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "transactions"
  ADD CONSTRAINT "chk_transactions_amount_positive"
  CHECK ("amount" > 0);
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "transfers"
  ADD CONSTRAINT "chk_transfers_source_amount_positive"
  CHECK ("source_amount" > 0);
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "transfers"
  ADD CONSTRAINT "chk_transfers_dest_amount_positive"
  CHECK ("dest_amount" > 0);
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
