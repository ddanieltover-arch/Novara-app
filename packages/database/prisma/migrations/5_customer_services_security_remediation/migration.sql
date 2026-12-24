-- Novara Financial — Stage 2, Prompt 11.1 Security Remediation Migration
-- Beneficiary Uniqueness, Single-Use Secure Download Tokens, Notification Outbox & Support Immutability

-- 1. Create unique index on active beneficiaries to prevent concurrent duplicate creation
CREATE UNIQUE INDEX IF NOT EXISTS "beneficiaries_user_id_account_identifier_currency_status_key"
    ON "beneficiaries"("user_id", "account_identifier", "currency", "status");

-- 2. Add secure single-use hash and expiration columns to statement_records
ALTER TABLE "statement_records" ADD COLUMN IF NOT EXISTS "download_token_hash" text;
ALTER TABLE "statement_records" ADD COLUMN IF NOT EXISTS "download_expires_at" timestamp(3) without time zone;
ALTER TABLE "statement_records" ADD COLUMN IF NOT EXISTS "is_consumed" boolean NOT NULL DEFAULT false;
ALTER TABLE "statement_records" ADD COLUMN IF NOT EXISTS "consumed_at" timestamp(3) without time zone;

CREATE UNIQUE INDEX IF NOT EXISTS "statement_records_download_token_hash_key"
    ON "statement_records"("download_token_hash");

-- 3. Create durable Notification Outbox table for transactionally consistent event dispatch
CREATE TABLE IF NOT EXISTS "notification_outbox" (
    "id" text NOT NULL,
    "event_id" text NOT NULL,
    "event_type" text NOT NULL,
    "user_id" text NOT NULL,
    "category" text NOT NULL,
    "title" text NOT NULL,
    "message" text NOT NULL,
    "reference_id" text,
    "reference_type" text,
    "metadata" jsonb,
    "status" text NOT NULL DEFAULT 'PENDING',
    "retry_count" integer NOT NULL DEFAULT 0,
    "last_error" text,
    "created_at" timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" timestamp(3) without time zone,

    CONSTRAINT "notification_outbox_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "notification_outbox_event_id_key" UNIQUE ("event_id"),
    CONSTRAINT "notification_outbox_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "notification_outbox_status_idx" ON "notification_outbox"("status");
CREATE INDEX IF NOT EXISTS "notification_outbox_user_id_idx" ON "notification_outbox"("user_id");

-- 4. Create immutability trigger on support_ticket_history to prevent tampering
CREATE OR REPLACE FUNCTION prevent_support_ticket_history_mutation()
RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'Immutability violation: support_ticket_history records cannot be updated or deleted.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_support_ticket_history_immutable ON support_ticket_history;
CREATE TRIGGER trg_support_ticket_history_immutable
    BEFORE UPDATE OR DELETE ON support_ticket_history
    FOR EACH ROW EXECUTE FUNCTION prevent_support_ticket_history_mutation();

