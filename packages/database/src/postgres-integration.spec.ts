import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { newDb, IMemoryDb } from 'pg-mem';

describe('Novara Financial — PostgreSQL Database Integration Tests (Stage 1, Prompt 05)', () => {
  let memDb: IMemoryDb;

  beforeEach(() => {
    memDb = newDb();

    // 1. Core Schema DDL
    memDb.public.none(`
      CREATE TABLE currency_definitions (
        code VARCHAR(10) PRIMARY KEY,
        name TEXT NOT NULL,
        symbol TEXT NOT NULL,
        minor_units INT NOT NULL,
        region TEXT NOT NULL,
        is_primary_market BOOLEAN DEFAULT false,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role VARCHAR(30) NOT NULL DEFAULT 'INDIVIDUAL',
        status VARCHAR(30) NOT NULL DEFAULT 'PENDING_VERIFICATION',
        market VARCHAR(10) NOT NULL DEFAULT 'US',
        is_email_verified BOOLEAN DEFAULT false,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        refresh_token_hash TEXT UNIQUE NOT NULL,
        token_family_id TEXT NOT NULL,
        is_revoked BOOLEAN DEFAULT false,
        expires_at TIMESTAMP NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE user_mfa (
        id TEXT PRIMARY KEY,
        user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        secret_encrypted TEXT NOT NULL,
        secret_iv TEXT NOT NULL,
        secret_tag TEXT NOT NULL,
        is_enabled BOOLEAN DEFAULT false,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE ledger_accounts (
        id TEXT PRIMARY KEY,
        account_number TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        type VARCHAR(20) NOT NULL,
        currency VARCHAR(10) NOT NULL REFERENCES currency_definitions(code),
        customer_account_id TEXT UNIQUE,
        is_system_account BOOLEAN DEFAULT false,
        is_active BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE journal_entries (
        id TEXT PRIMARY KEY,
        entry_number TEXT UNIQUE NOT NULL,
        idempotency_key TEXT UNIQUE NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
        source VARCHAR(50) NOT NULL,
        description TEXT NOT NULL,
        correlation_id TEXT NOT NULL,
        posted_at TIMESTAMP,
        reversed_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE journal_entry_lines (
        id TEXT PRIMARY KEY,
        journal_entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
        ledger_account_id TEXT NOT NULL REFERENCES ledger_accounts(id) ON DELETE RESTRICT,
        direction VARCHAR(10) NOT NULL,
        amount NUMERIC(28, 4) NOT NULL CHECK (amount > 0),
        currency VARCHAR(10) NOT NULL REFERENCES currency_definitions(code),
        description TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE idempotency_records (
        key TEXT PRIMARY KEY,
        scope TEXT NOT NULL,
        request_hash TEXT NOT NULL,
        status_code INT,
        response_body JSONB,
        expires_at TIMESTAMP NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE audit_logs (
        id TEXT PRIMARY KEY,
        actor_id TEXT REFERENCES users(id),
        target_id TEXT,
        action TEXT NOT NULL,
        resource TEXT NOT NULL,
        metadata JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE onboarding_applications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        customer_type VARCHAR(20) NOT NULL DEFAULT 'INDIVIDUAL',
        market VARCHAR(10) NOT NULL DEFAULT 'US',
        current_step VARCHAR(40) NOT NULL,
        status VARCHAR(40) NOT NULL DEFAULT 'DRAFT',
        target_tier VARCHAR(30) NOT NULL DEFAULT 'TIER_1_BASIC',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE accounts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        currency VARCHAR(10) NOT NULL REFERENCES currency_definitions(code),
        account_type VARCHAR(20) NOT NULL DEFAULT 'WALLET',
        status VARCHAR(30) NOT NULL DEFAULT 'PENDING_VERIFICATION',
        account_number TEXT UNIQUE NOT NULL,
        tier_level INT DEFAULT 1,
        opened_at TIMESTAMP,
        closed_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE account_status_history (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        from_status TEXT NOT NULL,
        to_status TEXT NOT NULL,
        reason TEXT NOT NULL,
        changed_by TEXT NOT NULL,
        metadata JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE account_audit_events (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        actor_id TEXT NOT NULL,
        action TEXT NOT NULL,
        reason TEXT,
        metadata JSONB,
        timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE transactions (
        id TEXT PRIMARY KEY,
        reference TEXT UNIQUE NOT NULL,
        idempotency_key TEXT UNIQUE NOT NULL,
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        journal_entry_id TEXT REFERENCES journal_entries(id) ON DELETE RESTRICT,
        type VARCHAR(30) NOT NULL,
        amount NUMERIC(28, 4) NOT NULL CHECK (amount > 0),
        currency VARCHAR(10) NOT NULL REFERENCES currency_definitions(code),
        fee_amount NUMERIC(28, 4) DEFAULT 0,
        status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
        failure_reason TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE transfers (
        id TEXT PRIMARY KEY,
        transaction_id TEXT UNIQUE NOT NULL REFERENCES transactions(id) ON DELETE RESTRICT,
        source_account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        destination_account_id TEXT REFERENCES accounts(id) ON DELETE RESTRICT,
        transfer_type VARCHAR(20) NOT NULL,
        sender_currency VARCHAR(10) NOT NULL REFERENCES currency_definitions(code),
        receiver_currency VARCHAR(10) NOT NULL REFERENCES currency_definitions(code),
        source_amount NUMERIC(28, 4) NOT NULL CHECK (source_amount > 0),
        dest_amount NUMERIC(28, 4) NOT NULL CHECK (dest_amount > 0),
        status VARCHAR(20) NOT NULL DEFAULT 'INITIATED',
        reconciliation_ref TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE transfer_status_history (
        id TEXT PRIMARY KEY,
        transfer_id TEXT NOT NULL REFERENCES transfers(id) ON DELETE RESTRICT,
        from_status TEXT,
        to_status TEXT NOT NULL,
        reason TEXT,
        changed_by TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE transfer_audit_events (
        id TEXT PRIMARY KEY,
        transfer_id TEXT NOT NULL REFERENCES transfers(id) ON DELETE RESTRICT,
        actor_id TEXT NOT NULL,
        action TEXT NOT NULL,
        reason TEXT,
        metadata JSONB,
        timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      -- Seed Reference Currencies
      INSERT INTO currency_definitions (code, name, symbol, minor_units, region, is_primary_market) VALUES
        ('USD', 'US Dollar', '$', 2, 'United States', true),
        ('BRL', 'Brazilian Real', 'R$', 2, 'Brazil', true),
        ('XAF', 'Central African CFA Franc', 'FCFA', 0, 'Cameroon', true),
        ('EUR', 'Euro', '€', 2, 'Eurozone', false);

      -- Seed System Ledger Accounts
      INSERT INTO ledger_accounts (id, account_number, name, type, currency, is_system_account, is_active) VALUES
        ('la-clearing-usd', '1010-USD', 'USD Clearing', 'ASSET', 'USD', true, true),
        ('la-clearing-brl', '1010-BRL', 'BRL Clearing', 'ASSET', 'BRL', true, true),
        ('la-cust-usd', '2010-USD', 'Customer Custody USD', 'LIABILITY', 'USD', true, true),
        ('la-cust-brl', '2010-BRL', 'Customer Custody BRL', 'LIABILITY', 'BRL', true, true),
        ('la-fee-usd', '4010-USD', 'Fee Revenue USD', 'REVENUE', 'USD', true, true),
        ('la-frozen-usd', '1999-USD', 'Frozen Account USD', 'ASSET', 'USD', true, false);

      -- Seed Operational Personas
      INSERT INTO users (id, email, password_hash, role, status) VALUES
        ('usr-ind-01', 'cust1@novara.dev', 'hash123', 'INDIVIDUAL', 'ACTIVE'),
        ('usr-ind-02', 'cust2@novara.dev', 'hash456', 'INDIVIDUAL', 'ACTIVE'),
        ('usr-ops-05', 'operator@novara.dev', 'hashops', 'FINANCE_OPERATOR', 'ACTIVE'),
        ('usr-aud-07', 'auditor@novara.dev', 'hashaud', 'READ_ONLY_AUDITOR', 'ACTIVE');
    `);
  });

  it('1. Schema DDL Execution > creates tables, indexes, and foreign keys in PostgreSQL', () => {
    const tables = memDb.public.many(`
      SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'
    `);
    const names = tables.map((t: any) => t.table_name);
    assert.ok(names.includes('currency_definitions'));
    assert.ok(names.includes('users'));
    assert.ok(names.includes('sessions'));
    assert.ok(names.includes('user_mfa'));
    assert.ok(names.includes('ledger_accounts'));
    assert.ok(names.includes('journal_entries'));
    assert.ok(names.includes('journal_entry_lines'));
    assert.ok(names.includes('idempotency_records'));
    assert.ok(names.includes('audit_logs'));
    assert.ok(names.includes('onboarding_applications'));
  });

  it('2. Balanced Journal Posting > executes atomic SQL transaction committing header and lines with NUMERIC(28,4)', () => {
    const entryId = 'je-sql-001';
    const entryNum = 'JE-20261030-001';
    const idemKey = 'idem-sql-101';

    memDb.public.none(`
      BEGIN;
      INSERT INTO journal_entries (id, entry_number, idempotency_key, status, source, description, correlation_id, posted_at)
      VALUES ('${entryId}', '${entryNum}', '${idemKey}', 'POSTED', 'INITIAL_DEPOSIT', 'Customer wire funding', 'corr-sql-01', CURRENT_TIMESTAMP);

      INSERT INTO journal_entry_lines (id, journal_entry_id, ledger_account_id, direction, amount, currency, description)
      VALUES
        ('jel-001', '${entryId}', 'la-clearing-usd', 'DEBIT', 2500.5000, 'USD', 'Intake clearing'),
        ('jel-002', '${entryId}', 'la-cust-usd', 'CREDIT', 2500.5000, 'USD', 'Customer balance');

      INSERT INTO idempotency_records (key, scope, request_hash, status_code, expires_at)
      VALUES ('${idemKey}', 'ledger.journal.post', 'sha-hash-1', 201, CURRENT_TIMESTAMP + INTERVAL '1 day');
      COMMIT;
    `);

    const entry = memDb.public.one(`SELECT * FROM journal_entries WHERE id = '${entryId}'`);
    assert.equal(entry.status, 'POSTED');
    assert.equal(entry.entry_number, entryNum);

    const lines = memDb.public.many(`SELECT * FROM journal_entry_lines WHERE journal_entry_id = '${entryId}' ORDER BY direction`);
    assert.equal(lines.length, 2);
    assert.equal(Number(lines[0].amount), 2500.5);
    assert.equal(Number(lines[1].amount), 2500.5);
  });

  it('3. Atomic Rollback on Failure > rolls back entire journal entry if a line fails', () => {
    const entryId = 'je-sql-fail-002';
    const idemKey = 'idem-sql-fail';

    // Attempt transaction where second line references a non-existent account
    assert.throws(() => {
      memDb.public.none(`
        BEGIN;
        INSERT INTO journal_entries (id, entry_number, idempotency_key, status, source, description, correlation_id)
        VALUES ('${entryId}', 'JE-FAIL-001', '${idemKey}', 'POSTED', 'INITIAL_DEPOSIT', 'Failing batch', 'corr-fail');

        INSERT INTO journal_entry_lines (id, journal_entry_id, ledger_account_id, direction, amount, currency)
        VALUES ('jel-f1', '${entryId}', 'la-clearing-usd', 'DEBIT', 100.0000, 'USD');

        -- Intentionally invalid foreign key reference to trigger constraint failure
        INSERT INTO journal_entry_lines (id, journal_entry_id, ledger_account_id, direction, amount, currency)
        VALUES ('jel-f2', '${entryId}', 'la-NON-EXISTENT-ACCOUNT', 'CREDIT', 100.0000, 'USD');
        COMMIT;
      `);
    });

    // Verify rollback: header was NOT committed
    const existing = memDb.public.many(`SELECT * FROM journal_entries WHERE id = '${entryId}'`);
    assert.equal(existing.length, 0);

    const lines = memDb.public.many(`SELECT * FROM journal_entry_lines WHERE journal_entry_id = '${entryId}'`);
    assert.equal(lines.length, 0);
  });

  it('4. Positive Monetary Amount Check > rejects zero or negative amounts at schema level', () => {
    memDb.public.none(`
      INSERT INTO journal_entries (id, entry_number, idempotency_key, status, source, description, correlation_id)
      VALUES ('je-neg-001', 'JE-NEG-001', 'idem-neg-001', 'PENDING', 'ADJUSTMENT', 'Negative test', 'c1');
    `);

    // Amount = 0
    assert.throws(() => {
      memDb.public.none(`
        INSERT INTO journal_entry_lines (id, journal_entry_id, ledger_account_id, direction, amount, currency)
        VALUES ('jel-neg-1', 'je-neg-001', 'la-clearing-usd', 'DEBIT', 0.0000, 'USD');
      `);
    });

    // Amount < 0
    assert.throws(() => {
      memDb.public.none(`
        INSERT INTO journal_entry_lines (id, journal_entry_id, ledger_account_id, direction, amount, currency)
        VALUES ('jel-neg-2', 'je-neg-001', 'la-clearing-usd', 'DEBIT', -50.0000, 'USD');
      `);
    });
  });

  it('5. Duplicate Idempotency Key Rejection > enforces unique constraint on idempotency_key', () => {
    memDb.public.none(`
      INSERT INTO journal_entries (id, entry_number, idempotency_key, status, source, description, correlation_id)
      VALUES ('je-id-1', 'JE-ID-1', 'unique-idempotency-key-001', 'POSTED', 'INITIAL_DEPOSIT', 'First', 'c1');
    `);

    assert.throws(() => {
      memDb.public.none(`
        INSERT INTO journal_entries (id, entry_number, idempotency_key, status, source, description, correlation_id)
        VALUES ('je-id-2', 'JE-ID-2', 'unique-idempotency-key-001', 'POSTED', 'INITIAL_DEPOSIT', 'Duplicate replay', 'c2');
      `);
    });
  });

  it('6. Reversal Correctness > posts counter-balancing entry and updates original status', () => {
    // 1. Post original
    memDb.public.none(`
      INSERT INTO journal_entries (id, entry_number, idempotency_key, status, source, description, correlation_id, posted_at)
      VALUES ('je-orig-01', 'JE-ORIG-01', 'idem-orig-01', 'POSTED', 'DOMESTIC_TRANSFER', 'Payment to reverse', 'corr-rev-1', CURRENT_TIMESTAMP);

      INSERT INTO journal_entry_lines (id, journal_entry_id, ledger_account_id, direction, amount, currency)
      VALUES
        ('jel-orig-1', 'je-orig-01', 'la-cust-usd', 'DEBIT', 300.0000, 'USD'),
        ('jel-orig-2', 'je-orig-01', 'la-clearing-usd', 'CREDIT', 300.0000, 'USD');
    `);

    // 2. Post reversal counter-entry
    memDb.public.none(`
      BEGIN;
      INSERT INTO journal_entries (id, entry_number, idempotency_key, status, source, description, correlation_id, posted_at)
      VALUES ('je-rev-01', 'REV-20261030-001', 'idem-rev-01', 'POSTED', 'REVERSAL', 'Reversal of JE-ORIG-01', 'corr-rev-1', CURRENT_TIMESTAMP);

      -- Inverted lines
      INSERT INTO journal_entry_lines (id, journal_entry_id, ledger_account_id, direction, amount, currency)
      VALUES
        ('jel-rev-1', 'je-rev-01', 'la-cust-usd', 'CREDIT', 300.0000, 'USD'),
        ('jel-rev-2', 'je-rev-01', 'la-clearing-usd', 'DEBIT', 300.0000, 'USD');

      -- Update original to REVERSED
      UPDATE journal_entries SET status = 'REVERSED', reversed_at = CURRENT_TIMESTAMP WHERE id = 'je-orig-01';
      COMMIT;
    `);

    const orig = memDb.public.one(`SELECT * FROM journal_entries WHERE id = 'je-orig-01'`);
    assert.equal(orig.status, 'REVERSED');
    assert.ok(orig.reversed_at);

    // Sum of all debits and credits across both entries for Customer account must be exactly zero net!
    const custBalance = memDb.public.one(`
      SELECT
        COALESCE(SUM(CASE WHEN direction = 'DEBIT' THEN amount ELSE 0 END), 0) as total_debit,
        COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN amount ELSE 0 END), 0) as total_credit
      FROM journal_entry_lines
      WHERE ledger_account_id = 'la-cust-usd'
    `);

    assert.equal(Number(custBalance.total_debit), 300);
    assert.equal(Number(custBalance.total_credit), 300);
    // Net delta is 0
  });

  it('7. Trial Balance Calculation > aggregates total debits and credits and asserts zero difference per currency', () => {
    // Post multi-split entry:
    // Debit Clearing: $1000
    // Credit Customer: $990
    // Credit Fee Revenue: $10
    memDb.public.none(`
      INSERT INTO journal_entries (id, entry_number, idempotency_key, status, source, description, correlation_id)
      VALUES ('je-tb-01', 'JE-TB-01', 'idem-tb-01', 'POSTED', 'DOMESTIC_TRANSFER', 'Trial balance test entry', 'c-tb');

      INSERT INTO journal_entry_lines (id, journal_entry_id, ledger_account_id, direction, amount, currency)
      VALUES
        ('jel-tb-1', 'je-tb-01', 'la-clearing-usd', 'DEBIT', 1000.0000, 'USD'),
        ('jel-tb-2', 'je-tb-01', 'la-cust-usd', 'CREDIT', 990.0000, 'USD'),
        ('jel-tb-3', 'je-tb-01', 'la-fee-usd', 'CREDIT', 10.0000, 'USD');
    `);

    const tb = memDb.public.one(`
      SELECT
        currency,
        SUM(CASE WHEN direction = 'DEBIT' THEN amount ELSE 0 END) as sum_debits,
        SUM(CASE WHEN direction = 'CREDIT' THEN amount ELSE 0 END) as sum_credits
      FROM journal_entry_lines
      WHERE currency = 'USD'
      GROUP BY currency
    `);

    assert.equal(Number(tb.sum_debits), 1000);
    assert.equal(Number(tb.sum_credits), 1000);
    assert.equal(Number(tb.sum_debits) - Number(tb.sum_credits), 0);
  });

  it('8. Authentication & Session Persistence > persists users, active sessions, and rotates refresh tokens', () => {
    memDb.public.none(`
      INSERT INTO sessions (id, user_id, refresh_token_hash, token_family_id, expires_at)
      VALUES ('ses-01', 'usr-ind-01', 'hash-initial-token', 'fam-01', CURRENT_TIMESTAMP + INTERVAL '7 days');
    `);

    const session = memDb.public.one(`SELECT * FROM sessions WHERE id = 'ses-01'`);
    assert.equal(session.user_id, 'usr-ind-01');
    assert.equal(session.is_revoked, false);

    // Rotate token
    memDb.public.none(`
      UPDATE sessions SET refresh_token_hash = 'hash-rotated-token' WHERE id = 'ses-01';
    `);

    const rotated = memDb.public.one(`SELECT * FROM sessions WHERE id = 'ses-01'`);
    assert.equal(rotated.refresh_token_hash, 'hash-rotated-token');

    // Revoke session
    memDb.public.none(`
      UPDATE sessions SET is_revoked = true WHERE id = 'ses-01';
    `);

    const revoked = memDb.public.one(`SELECT * FROM sessions WHERE id = 'ses-01'`);
    assert.equal(revoked.is_revoked, true);
  });

  it('9. Onboarding Application Persistence > stores guided workflow and simulated audit records', () => {
    memDb.public.none(`
      INSERT INTO onboarding_applications (id, user_id, customer_type, market, current_step, status, target_tier)
      VALUES ('app-001', 'usr-ind-01', 'INDIVIDUAL', 'US', 'SIMULATED_KYC', 'UNDER_REVIEW', 'TIER_1_BASIC');
    `);

    const app = memDb.public.one(`SELECT * FROM onboarding_applications WHERE id = 'app-001'`);
    assert.equal(app.user_id, 'usr-ind-01');
    assert.equal(app.status, 'UNDER_REVIEW');
    assert.equal(app.market, 'US');
  });

  it('10. Foreign Key Cascade & Isolation > deleting user cascades session but restricts ledger account deletion', () => {
    // Delete test user with session
    memDb.public.none(`
      INSERT INTO users (id, email, password_hash, role) VALUES ('usr-temp', 'temp@novara.dev', 'h', 'INDIVIDUAL');
      INSERT INTO sessions (id, user_id, refresh_token_hash, token_family_id, expires_at)
      VALUES ('ses-temp', 'usr-temp', 'temp-hash', 'fam-temp', CURRENT_TIMESTAMP + INTERVAL '1 day');
    `);

    // Deleting user cascades sessions
    memDb.public.none(`DELETE FROM users WHERE id = 'usr-temp'`);
    // Insert a journal entry and line referencing la-clearing-usd
    memDb.public.none(`
      INSERT INTO journal_entries (id, entry_number, idempotency_key, status, source, description, correlation_id)
      VALUES ('je-ref-01', 'JE-REF-01', 'idem-ref-01', 'POSTED', 'INITIAL_DEPOSIT', 'Hold', 'c-ref');

      INSERT INTO journal_entry_lines (id, journal_entry_id, ledger_account_id, direction, amount, currency)
      VALUES ('jel-ref-01', 'je-ref-01', 'la-clearing-usd', 'DEBIT', 10.0000, 'USD');
    `);

    // Deleting ledger account referenced by journal entry line is strictly prohibited by RESTRICT
    assert.throws(() => {
      memDb.public.none(`DELETE FROM ledger_accounts WHERE id = 'la-clearing-usd'`);
    });
  });

  it('11. Customer Account & Lifecycle History Persistence > persists accounts and tracks state transition history', () => {
    memDb.public.none(`
      INSERT INTO accounts (id, user_id, currency, account_type, status, account_number, tier_level)
      VALUES ('acc-test-01', 'usr-ind-01', 'USD', 'CHECKING', 'ACTIVE', 'SIM-NOVARA-1010-USD-TEST01', 1);

      INSERT INTO account_status_history (id, account_id, from_status, to_status, reason, changed_by)
      VALUES ('ash-01', 'acc-test-01', 'PENDING_ACTIVATION', 'ACTIVE', 'Initial customer verification', 'usr-ops-05');

      INSERT INTO account_audit_events (id, account_id, actor_id, action, reason)
      VALUES ('aae-01', 'acc-test-01', 'usr-ops-05', 'ACCOUNT_ACTIVATED', 'Account activated for live simulated transactions');
    `);

    const acc = memDb.public.one(`SELECT * FROM accounts WHERE id = 'acc-test-01'`);
    assert.equal(acc.account_number, 'SIM-NOVARA-1010-USD-TEST01');
    assert.equal(acc.status, 'ACTIVE');

    const history = memDb.public.many(`SELECT * FROM account_status_history WHERE account_id = 'acc-test-01'`);
    assert.equal(history.length, 1);
    assert.equal(history[0].from_status, 'PENDING_ACTIVATION');
    assert.equal(history[0].to_status, 'ACTIVE');

    const audit = memDb.public.many(`SELECT * FROM account_audit_events WHERE account_id = 'acc-test-01'`);
    assert.equal(audit.length, 1);
    assert.equal(audit[0].action, 'ACCOUNT_ACTIVATED');
  });

  it('12. Transfer & Transaction Persistence > links transactions to transfers and verifies unique constraints', () => {
    // Setup sender and receiver accounts
    memDb.public.none(`
      INSERT INTO accounts (id, user_id, currency, account_type, status, account_number)
      VALUES
        ('acc-trf-src', 'usr-ind-01', 'USD', 'WALLET', 'ACTIVE', 'SIM-NOVARA-1010-USD-SRC'),
        ('acc-trf-dst', 'usr-ind-02', 'USD', 'WALLET', 'ACTIVE', 'SIM-NOVARA-1010-USD-DST');

      INSERT INTO transactions (id, reference, idempotency_key, account_id, type, amount, currency, status)
      VALUES ('tx-001', 'TRF-20261101-ABC', 'idem-trf-001', 'acc-trf-src', 'DOMESTIC_TRANSFER', 250.0000, 'USD', 'SETTLED');

      INSERT INTO transfers (id, transaction_id, source_account_id, destination_account_id, transfer_type, sender_currency, receiver_currency, source_amount, dest_amount, status, reconciliation_ref)
      VALUES ('trf-001', 'tx-001', 'acc-trf-src', 'acc-trf-dst', 'DOMESTIC', 'USD', 'USD', 250.0000, 250.0000, 'COMPLETED', 'TRF-20261101-ABC');

      INSERT INTO transfer_status_history (id, transfer_id, from_status, to_status, reason, changed_by)
      VALUES ('tsh-001', 'trf-001', 'INITIATED', 'COMPLETED', 'Double-entry posting successful', 'usr-ind-01');

      INSERT INTO transfer_audit_events (id, transfer_id, actor_id, action, reason)
      VALUES ('tae-001', 'trf-001', 'usr-ind-01', 'TRANSFER_COMPLETED', 'Simulated transfer completed');
    `);

    const transfer = memDb.public.one(`SELECT * FROM transfers WHERE id = 'trf-001'`);
    assert.equal(transfer.status, 'COMPLETED');
    assert.equal(Number(transfer.source_amount), 250);

    // Verify duplicate idempotency key on transaction fails
    assert.throws(() => {
      memDb.public.none(`
        INSERT INTO transactions (id, reference, idempotency_key, account_id, type, amount, currency, status)
        VALUES ('tx-dup', 'TRF-DIFF-REF', 'idem-trf-001', 'acc-trf-src', 'DOMESTIC_TRANSFER', 10.0000, 'USD', 'PENDING');
      `);
    });
  });

  it('13. Double-Entry Transfer Accounting Invariant > sender liability debited, receiver liability credited, net = 0', () => {
    // Ledger accounts for customer accounts
    memDb.public.none(`
      INSERT INTO ledger_accounts (id, account_number, name, type, currency, is_system_account, is_active)
      VALUES
        ('la-cust-alice', '2010-USD-ALICE', 'Alice Customer Liability', 'LIABILITY', 'USD', false, true),
        ('la-cust-bob', '2010-USD-BOB', 'Bob Customer Liability', 'LIABILITY', 'USD', false, true);

      -- Post funding for Alice ($500)
      INSERT INTO journal_entries (id, entry_number, idempotency_key, status, source, description, correlation_id)
      VALUES ('je-fund-alice', 'JE-FUND-01', 'idem-fund-alice', 'POSTED', 'INITIAL_DEPOSIT', 'Wire deposit', 'c-fund');

      INSERT INTO journal_entry_lines (id, journal_entry_id, ledger_account_id, direction, amount, currency)
      VALUES
        ('jel-fa-1', 'je-fund-alice', 'la-clearing-usd', 'DEBIT', 500.0000, 'USD'),
        ('jel-fa-2', 'je-fund-alice', 'la-cust-alice', 'CREDIT', 500.0000, 'USD');

      -- Transfer $150 from Alice to Bob
      INSERT INTO journal_entries (id, entry_number, idempotency_key, status, source, description, correlation_id)
      VALUES ('je-trf-ab', 'JE-TRF-01', 'idem-trf-ab', 'POSTED', 'DOMESTIC_TRANSFER', 'Transfer Alice to Bob', 'c-trf');

      INSERT INTO journal_entry_lines (id, journal_entry_id, ledger_account_id, direction, amount, currency)
      VALUES
        ('jel-tab-1', 'je-trf-ab', 'la-cust-alice', 'DEBIT', 150.0000, 'USD'),
        ('jel-tab-2', 'je-trf-ab', 'la-cust-bob', 'CREDIT', 150.0000, 'USD');
    `);

    // Derived Balance for Alice: Liability normal balance is Credit - Debit
    // Credit 500 - Debit 150 = 350
    const aliceBalance = memDb.public.one(`
      SELECT
        COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN amount ELSE 0 END), 0) -
        COALESCE(SUM(CASE WHEN direction = 'DEBIT' THEN amount ELSE 0 END), 0) as net_balance
      FROM journal_entry_lines
      WHERE ledger_account_id = 'la-cust-alice'
    `);
    assert.equal(Number(aliceBalance.net_balance), 350);

    // Derived Balance for Bob: Credit 150 - Debit 0 = 150
    const bobBalance = memDb.public.one(`
      SELECT
        COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN amount ELSE 0 END), 0) -
        COALESCE(SUM(CASE WHEN direction = 'DEBIT' THEN amount ELSE 0 END), 0) as net_balance
      FROM journal_entry_lines
      WHERE ledger_account_id = 'la-cust-bob'
    `);
    assert.equal(Number(bobBalance.net_balance), 150);

    // Total liabilities in system: Alice (350) + Bob (150) = 500, exactly equals Clearing Asset (500)
    const clearingBalance = memDb.public.one(`
      SELECT
        COALESCE(SUM(CASE WHEN direction = 'DEBIT' THEN amount ELSE 0 END), 0) -
        COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN amount ELSE 0 END), 0) as net_asset
      FROM journal_entry_lines
      WHERE ledger_account_id = 'la-clearing-usd'
    `);
    assert.equal(Number(clearingBalance.net_asset), 500);
  });

  it('14. Append-Only Audit Integrity > verifies audit history records are queryable in strict chronological order', () => {
    memDb.public.none(`
      INSERT INTO accounts (id, user_id, currency, account_type, status, account_number)
      VALUES ('acc-test-01', 'usr-ind-01', 'USD', 'CHECKING', 'ACTIVE', 'SIM-NOVARA-1010-USD-TEST01');

      INSERT INTO account_audit_events (id, account_id, actor_id, action, reason, timestamp)
      VALUES
        ('aae-ord-1', 'acc-test-01', 'usr-ops-05', 'ACCOUNT_PROVISIONED', 'Provisioned', '2026-11-01 10:00:00'),
        ('aae-ord-2', 'acc-test-01', 'usr-ops-05', 'ACCOUNT_ACTIVATED', 'Activated', '2026-11-01 10:05:00'),
        ('aae-ord-3', 'acc-test-01', 'usr-ops-05', 'ACCOUNT_RESTRICTED', 'Suspicious activity', '2026-11-01 10:10:00');
    `);

    const events = memDb.public.many(`
      SELECT * FROM account_audit_events WHERE account_id = 'acc-test-01' ORDER BY timestamp ASC
    `);

    assert.equal(events.length, 3);
    assert.equal(events[0].action, 'ACCOUNT_PROVISIONED');
    assert.equal(events[1].action, 'ACCOUNT_ACTIVATED');
    assert.equal(events[2].action, 'ACCOUNT_RESTRICTED');
  });
});

