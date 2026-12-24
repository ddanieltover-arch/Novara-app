-- Novara Financial — Stage 2, Prompt 11 Migration
-- Customer Services Backend: Beneficiaries, Notifications, Support & Statements

-- 1. Alter beneficiaries table to support display types, descriptions, and statuses
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "beneficiary_type" text NOT NULL DEFAULT 'INDIVIDUAL';
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "description" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "status" text NOT NULL DEFAULT 'ACTIVE';

-- 2. Create in-app notifications table
CREATE TABLE IF NOT EXISTS "notifications" (
    "id" text NOT NULL,
    "user_id" text NOT NULL,
    "category" text NOT NULL,
    "title" text NOT NULL,
    "message" text NOT NULL,
    "is_read" boolean NOT NULL DEFAULT false,
    "read_at" timestamp(3) without time zone,
    "reference_id" text,
    "reference_type" text,
    "metadata" jsonb,
    "created_at" timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "notifications_user_id_idx" ON "notifications"("user_id");
CREATE INDEX IF NOT EXISTS "notifications_user_id_is_read_idx" ON "notifications"("user_id", "is_read");
CREATE INDEX IF NOT EXISTS "notifications_user_id_created_at_idx" ON "notifications"("user_id", "created_at");

-- 3. Create customer support tickets table
CREATE TABLE IF NOT EXISTS "support_tickets" (
    "id" text NOT NULL,
    "ticket_reference" text NOT NULL,
    "customer_id" text NOT NULL,
    "subject" text NOT NULL,
    "category" text NOT NULL,
    "description" text NOT NULL,
    "priority" text NOT NULL DEFAULT 'MEDIUM',
    "status" text NOT NULL DEFAULT 'OPEN',
    "assigned_staff_id" text,
    "closed_at" timestamp(3) without time zone,
    "created_at" timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "support_tickets_ticket_reference_key" UNIQUE ("ticket_reference"),
    CONSTRAINT "support_tickets_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "support_tickets_assigned_staff_id_fkey" FOREIGN KEY ("assigned_staff_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "support_tickets_customer_id_idx" ON "support_tickets"("customer_id");
CREATE INDEX IF NOT EXISTS "support_tickets_status_idx" ON "support_tickets"("status");
CREATE INDEX IF NOT EXISTS "support_tickets_assigned_staff_id_idx" ON "support_tickets"("assigned_staff_id");

-- 4. Create customer support messages table
CREATE TABLE IF NOT EXISTS "support_messages" (
    "id" text NOT NULL,
    "ticket_id" text NOT NULL,
    "sender_id" text NOT NULL,
    "sender_role" text NOT NULL,
    "message" text NOT NULL,
    "is_staff" boolean NOT NULL DEFAULT false,
    "created_at" timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_messages_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "support_messages_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "support_messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "support_messages_ticket_id_idx" ON "support_messages"("ticket_id");

-- 5. Create customer support ticket history table
CREATE TABLE IF NOT EXISTS "support_ticket_history" (
    "id" text NOT NULL,
    "ticket_id" text NOT NULL,
    "actor_id" text NOT NULL,
    "previous_status" text NOT NULL,
    "new_status" text NOT NULL,
    "action" text NOT NULL,
    "reason" text,
    "created_at" timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_ticket_history_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "support_ticket_history_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "support_ticket_history_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "support_ticket_history_ticket_id_idx" ON "support_ticket_history"("ticket_id");

-- 6. Create statement records table for downloadable activity reports
CREATE TABLE IF NOT EXISTS "statement_records" (
    "id" text NOT NULL,
    "statement_reference" text NOT NULL,
    "customer_id" text NOT NULL,
    "account_id" text NOT NULL,
    "currency" "Currency" NOT NULL,
    "format" text NOT NULL,
    "start_date" timestamp(3) without time zone NOT NULL,
    "end_date" timestamp(3) without time zone NOT NULL,
    "opening_balance" numeric(18, 4) NOT NULL,
    "closing_balance" numeric(18, 4) NOT NULL,
    "transaction_count" integer NOT NULL DEFAULT 0,
    "file_path" text,
    "download_token" text,
    "metadata" jsonb,
    "created_at" timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "statement_records_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "statement_records_statement_reference_key" UNIQUE ("statement_reference"),
    CONSTRAINT "statement_records_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "statement_records_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "statement_records_customer_id_idx" ON "statement_records"("customer_id");
CREATE INDEX IF NOT EXISTS "statement_records_account_id_idx" ON "statement_records"("account_id");

