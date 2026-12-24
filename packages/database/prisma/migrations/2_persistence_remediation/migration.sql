-- Novara Financial — Database Persistence & Financial Integrity Remediation
-- Migration: 2_persistence_remediation
-- Description: Creates account_status_history, account_audit_events, transfer_status_history,
-- transfer_audit_events, and establishes append-only immutability triggers for audit events.

-- 1. Create account_status_history Table
CREATE TABLE IF NOT EXISTS "account_status_history" (
  "id" TEXT NOT NULL,
  "account_id" TEXT NOT NULL,
  "from_status" TEXT NOT NULL,
  "to_status" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "changed_by" TEXT NOT NULL,
  "metadata" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "account_status_history_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "account_status_history_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "account_status_history_account_id_idx" ON "account_status_history"("account_id");
CREATE INDEX IF NOT EXISTS "account_status_history_created_at_idx" ON "account_status_history"("created_at");

-- 2. Create account_audit_events Table
CREATE TABLE IF NOT EXISTS "account_audit_events" (
  "id" TEXT NOT NULL,
  "account_id" TEXT NOT NULL,
  "actor_id" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "reason" TEXT,
  "metadata" JSONB,
  "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "account_audit_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "account_audit_events_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "account_audit_events_account_id_idx" ON "account_audit_events"("account_id");
CREATE INDEX IF NOT EXISTS "account_audit_events_timestamp_idx" ON "account_audit_events"("timestamp");

-- 3. Create transfer_status_history Table
CREATE TABLE IF NOT EXISTS "transfer_status_history" (
  "id" TEXT NOT NULL,
  "transfer_id" TEXT NOT NULL,
  "from_status" TEXT,
  "to_status" TEXT NOT NULL,
  "reason" TEXT,
  "changed_by" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "transfer_status_history_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "transfer_status_history_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "transfers"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "transfer_status_history_transfer_id_idx" ON "transfer_status_history"("transfer_id");
CREATE INDEX IF NOT EXISTS "transfer_status_history_created_at_idx" ON "transfer_status_history"("created_at");

-- 4. Create transfer_audit_events Table
CREATE TABLE IF NOT EXISTS "transfer_audit_events" (
  "id" TEXT NOT NULL,
  "transfer_id" TEXT NOT NULL,
  "actor_id" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "reason" TEXT,
  "metadata" JSONB,
  "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "transfer_audit_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "transfer_audit_events_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "transfers"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "transfer_audit_events_transfer_id_idx" ON "transfer_audit_events"("transfer_id");
CREATE INDEX IF NOT EXISTS "transfer_audit_events_timestamp_idx" ON "transfer_audit_events"("timestamp");

-- 5. Append-Only Immutability Triggers for Audit Records
CREATE OR REPLACE FUNCTION enforce_append_only_audit()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Audit records and financial history are immutable and cannot be updated or deleted. Table: %, Action: %', TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql;

DO $$ BEGIN
  CREATE TRIGGER trg_prevent_account_audit_events_mutation
  BEFORE UPDATE OR DELETE ON "account_audit_events"
  FOR EACH ROW EXECUTE FUNCTION enforce_append_only_audit();
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TRIGGER trg_prevent_account_status_history_mutation
  BEFORE UPDATE OR DELETE ON "account_status_history"
  FOR EACH ROW EXECUTE FUNCTION enforce_append_only_audit();
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TRIGGER trg_prevent_transfer_audit_events_mutation
  BEFORE UPDATE OR DELETE ON "transfer_audit_events"
  FOR EACH ROW EXECUTE FUNCTION enforce_append_only_audit();
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TRIGGER trg_prevent_transfer_status_history_mutation
  BEFORE UPDATE OR DELETE ON "transfer_status_history"
  FOR EACH ROW EXECUTE FUNCTION enforce_append_only_audit();
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
