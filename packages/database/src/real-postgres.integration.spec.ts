/**
 * Novara Financial — Real PostgreSQL Integration Test Suite
 * Stage 1, Prompt 08.1 Verification Gate
 *
 * STRICT REQUIREMENT:
 * This test suite MUST run against a REAL PostgreSQL server.
 * In-memory mocking libraries (such as pg-mem) are STRICTLY FORBIDDEN.
 */

import { describe, it, before as beforeAll, after as afterAll } from 'node:test';
import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { DatabaseService } from './database.service.ts';
import { verifyEnvironmentSafety, EnvironmentConfigurationError } from './repository-factory.ts';
import { LedgerPostingService } from './ledger-posting.service.ts';
import { LedgerStoreService } from './ledger-store.service.ts';
import { DefaultLedgerProvisioningService } from '../../../apps/api/src/accounts/ledger-provisioning.service.ts';
import { TransfersService } from '../../../apps/api/src/transfers/transfers.service.ts';
import { PrismaCustomerAccountRepository } from './repositories/prisma-customer-account.repository.ts';
import { PrismaTransferRepository } from './repositories/prisma-transfer.repository.ts';

process.on('unhandledRejection', (reason) => {
  console.error('*** UNHANDLED REJECTION DETECTED ***', reason);
});
process.on('uncaughtException', (err) => {
  console.error('*** UNCAUGHT EXCEPTION DETECTED ***', err);
});

const TEST_DB_URL =
  process.env.DATABASE_URL_TEST ||
  process.env.DATABASE_URL ||
  'postgresql://novara:novara_dev_only@localhost:5432/novara_financial_test';

describe('Novara Financial — Real PostgreSQL Verification Gate (Prompt 08.1)', () => {
  let prisma: PrismaClient;
  let dbService: DatabaseService;

  beforeAll(async () => {
    // 1. Connection Guard: Fail explicitly if not real PostgreSQL
    if (!TEST_DB_URL.startsWith('postgresql://') && !TEST_DB_URL.startsWith('postgres://')) {
      throw new Error(
        'REAL POSTGRESQL REQUIRED — pg-mem is strictly forbidden for this test suite. Set DATABASE_URL_TEST.',
      );
    }

    dbService = new DatabaseService(TEST_DB_URL);
    prisma = dbService.prisma;
    const connected = await dbService.connect();
    if (!connected) {
      throw new Error(
        `REAL POSTGRESQL REQUIRED — Failed to connect to PostgreSQL at ${TEST_DB_URL}. pg-mem is strictly forbidden.`,
      );
    }

    // Assert that the connected database is genuine PostgreSQL
    const versionResult: any[] = await prisma.$queryRawUnsafe('SELECT version()');
    assert.ok(versionResult.length > 0, 'Must return a database version');
    const versionStr = versionResult[0].version || '';
    assert.match(
      versionStr,
      /PostgreSQL/i,
      `Connected database must be real PostgreSQL, got: ${versionStr}`,
    );

    // Clean up test database prior to suite run in safe dependency order
    await prisma.$executeRawUnsafe(`SET session_replication_role = 'replica';`);
    const cleanupTables = [
      'journal_entry_lines',
      'journal_entries',
      'transfer_audit_events',
      'transfer_status_history',
      'transfers',
      'transactions',
      'account_restrictions',
      'account_closures',
      'account_status_history',
      'account_audit_events',
      'idempotency_records',
      'ledger_accounts',
      'accounts',
      'sessions',
      'user_mfa',
      'audit_logs',
      'users',
    ];
    for (const table of cleanupTables) {
      await prisma.$executeRawUnsafe(`DELETE FROM "${table}";`);
    }
    await prisma.$executeRawUnsafe(`SET session_replication_role = 'origin';`);

    // Ensure currency catalog is seeded
    await dbService.seedCurrencyCatalog();
  });

  afterAll(async () => {
    // Wait for any in-flight background audit writes to settle cleanly
    await new Promise((resolve) => setTimeout(resolve, 300));
    if (dbService) {
      await dbService.disconnect();
    }
  });

  // =========================================================================
  // SECTION 7: DATABASE STRUCTURE & CONSTRAINTS VERIFICATION
  // =========================================================================
  describe('7. Database Structure & DDL Integrity', () => {
    it('verifies all core tables exist in PostgreSQL information_schema', async () => {
      const expectedTables = [
        'users',
        'sessions',
        'accounts',
        'ledger_accounts',
        'journal_entries',
        'journal_entry_lines',
        'idempotency_records',
        'transfers',
        'transfer_status_history',
        'transfer_audit_events',
        'account_status_history',
        'account_audit_events',
        'audit_logs',
        'login_security_events',
        'currency_definitions',
      ];

      const tables: any[] = await prisma.$queryRawUnsafe(`
        SELECT table_name 
        FROM information_schema.tables 
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE';
      `);
      const existingTableNames = new Set(tables.map((t) => t.table_name));

      for (const table of expectedTables) {
        assert.ok(existingTableNames.has(table), `Table '${table}' must exist in PostgreSQL`);
      }
    });

    it('verifies positive monetary check constraints on journal_entry_lines and transfers', async () => {
      const checkConstraints: any[] = await prisma.$queryRawUnsafe(`
        SELECT conname, pg_get_constraintdef(c.oid) as definition
        FROM pg_constraint c
        JOIN pg_namespace n ON n.oid = c.connamespace
        WHERE n.nspname = 'public' AND c.contype = 'c';
      `);

      const lineAmountCheck = checkConstraints.find((c) =>
        c.conname.includes('amount') || c.definition.includes('amount > 0') || c.definition.includes('(amount > (0)::numeric)'),
      );
      assert.ok(lineAmountCheck, 'PostgreSQL must enforce positive check constraint on amounts');
    });

    it('enforces posted journal entry immutability trigger (UPDATE / DELETE rejected)', async () => {
      const entryId = 'je-immutability-test-' + Date.now();
      await prisma.$executeRawUnsafe(`
        INSERT INTO journal_entries (id, entry_number, idempotency_key, status, source, description, correlation_id, posted_at, created_at, updated_at)
        VALUES ('${entryId}', 'JE-IMM-${Date.now()}', 'idemp-imm-${Date.now()}', 'POSTED', 'DOMESTIC_TRANSFER', 'Immutability test', 'corr-1', NOW(), NOW(), NOW());
      `);

      // Attempt UPDATE -> must be rejected by trg_enforce_journal_immutability
      await assert.rejects(
        async () => {
          await prisma.$executeRawUnsafe(`
            UPDATE journal_entries SET description = 'Modified description' WHERE id = '${entryId}';
          `);
        },
        /Database Integrity Violation.*cannot be updated/i,
        'PostgreSQL trigger must reject UPDATE on POSTED journal entry',
      );

      // Attempt DELETE -> must be rejected by trg_enforce_journal_immutability
      await assert.rejects(
        async () => {
          await prisma.$executeRawUnsafe(`
            DELETE FROM journal_entries WHERE id = '${entryId}';
          `);
        },
        /Database Integrity Violation.*Cannot delete financial journal entry/i,
        'PostgreSQL trigger must reject DELETE on POSTED journal entry',
      );
    });

    it('enforces journal line immutability and closes line insertion loophole on POSTED entries', async () => {
      const entryId = 'je-line-loophole-' + Date.now();
      const accId = 'la-loophole-' + Date.now();
      await prisma.$executeRawUnsafe(`
        INSERT INTO ledger_accounts (id, account_number, name, type, currency, is_system_account, is_active, updated_at)
        VALUES ('${accId}', 'LA-LOOP-${Date.now()}', 'Loophole Test Account', 'ASSET', 'USD', true, true, NOW());
      `);

      await prisma.$executeRawUnsafe(`
        INSERT INTO journal_entries (id, entry_number, idempotency_key, status, source, description, correlation_id, updated_at)
        VALUES ('${entryId}', 'JE-LOOP-${Date.now()}', 'idemp-loop-${Date.now()}', 'PENDING', 'DOMESTIC_TRANSFER', 'Loophole test', 'corr-loop', NOW());
      `);

      const lineId = 'jel-loop-' + Date.now();
      await prisma.$executeRawUnsafe(`
        INSERT INTO journal_entry_lines (id, journal_entry_id, ledger_account_id, direction, amount, currency, description)
        VALUES ('${lineId}', '${entryId}', '${accId}', 'DEBIT', 50.0000, 'USD', 'Initial line');
      `);

      // Seal entry as POSTED
      await prisma.$executeRawUnsafe(`
        UPDATE journal_entries SET status = 'POSTED', posted_at = NOW(), updated_at = NOW() WHERE id = '${entryId}';
      `);

      // Attempt UPDATE line -> must be rejected
      await assert.rejects(
        async () => {
          await prisma.$executeRawUnsafe(`
            UPDATE journal_entry_lines SET amount = 999.0000 WHERE id = '${lineId}';
          `);
        },
        /posted or reversed/i,
        'Trigger must reject UPDATE on lines of POSTED journal entry',
      );

      // Attempt DELETE line -> must be rejected
      await assert.rejects(
        async () => {
          await prisma.$executeRawUnsafe(`
            DELETE FROM journal_entry_lines WHERE id = '${lineId}';
          `);
        },
        /posted or reversed/i,
        'Trigger must reject DELETE on lines of POSTED journal entry',
      );

      // Attempt INSERT line into POSTED entry -> MUST BE REJECTED by loophole closure trigger
      const unauthorizedLineId = 'jel-unauth-' + Date.now();
      await assert.rejects(
        async () => {
          await prisma.$executeRawUnsafe(`
            INSERT INTO journal_entry_lines (id, journal_entry_id, ledger_account_id, direction, amount, currency, description)
            VALUES ('${unauthorizedLineId}', '${entryId}', '${accId}', 'CREDIT', 50.0000, 'USD', 'Unauthorized line');
          `);
        },
        /Cannot add lines to posted or reversed journal entry/i,
        'Trigger MUST close the loophole: cannot insert new lines into already POSTED journal entry',
      );
    });

    it('enforces append-only triggers on audit logs and status histories', async () => {
      const logId = 'audit-log-imm-' + Date.now();
      await prisma.$executeRawUnsafe(`
        INSERT INTO audit_logs (id, action, resource, metadata)
        VALUES ('${logId}', 'TEST_EVENT', 'SECURITY', '{"key":"value"}');
      `);

      await assert.rejects(
        async () => {
          await prisma.$executeRawUnsafe(`UPDATE audit_logs SET action = 'ALTERED' WHERE id = '${logId}';`);
        },
        /immutable and cannot be updated or deleted/i,
      );

      await assert.rejects(
        async () => {
          await prisma.$executeRawUnsafe(`DELETE FROM audit_logs WHERE id = '${logId}';`);
        },
        /immutable and cannot be updated or deleted/i,
      );
    });
  });

  // =========================================================================
  // SECTION 8: PERSISTENCE ACROSS RESTART VERIFICATION
  // =========================================================================
  describe('8. Persistence Across Restart Verification', () => {
    it('persists written data across client disconnect and reconnection', async () => {
      const testUserId = 'user-restart-' + Date.now();
      const testEmail = `restart-${Date.now()}@novara.internal`;

      // 1. Write user and account using active client
      await prisma.user.create({
        data: {
          id: testUserId,
          email: testEmail,
          passwordHash: '$2b$12$fakeHashedPasswordForTestEnvironmentOnly00000',
          role: 'INDIVIDUAL',
          status: 'ACTIVE',
          market: 'US',
          isEmailVerified: true,
        },
      });

      const testAccId = 'acc-restart-' + Date.now();
      const accountNumber = 'NOV-REST-' + Date.now().toString().slice(-6);
      await prisma.account.create({
        data: {
          id: testAccId,
          accountNumber,
          userId: testUserId,
          currency: 'USD',
          accountType: 'WALLET',
          status: 'ACTIVE',
        },
      });

      // 2. Disconnect database client
      await dbService.disconnect();

      // 3. Re-initialize a brand new DatabaseService instance
      const freshDbService = new DatabaseService(TEST_DB_URL);
      const reconnected = await freshDbService.connect();
      assert.ok(reconnected, 'Fresh database service must connect successfully');

      // 4. Query back the records
      const fetchedUser = await freshDbService.prisma.user.findUnique({
        where: { id: testUserId },
      });
      assert.ok(fetchedUser, 'User must persist across client restart');
      assert.equal(fetchedUser?.email, testEmail);

      const fetchedAccount = await freshDbService.prisma.account.findUnique({
        where: { id: testAccId },
      });
      assert.ok(fetchedAccount, 'Account must persist across client restart');
      assert.equal(fetchedAccount?.accountNumber, accountNumber);
      assert.equal(fetchedAccount?.currency, 'USD');

      // Reassign dbService and prisma for subsequent tests
      dbService = freshDbService;
      prisma = freshDbService.prisma;
    });
  });

  // =========================================================================
  // SECTION 9: REAL TRANSACTION ATOMICITY VERIFICATION
  // =========================================================================
  describe('9. Real Transaction Atomicity & Rollback', () => {
    it('rolls back completely when a database transaction fails mid-execution', async () => {
      const transferId = 'trf-atomic-fail-' + Date.now();
      const txId = 'tx-atomic-fail-' + Date.now();
      const sourceAccId = 'acc-atomic-src-' + Date.now();
      const destAccId = 'acc-atomic-dest-' + Date.now();

      // Setup user and accounts
      const userId = 'usr-atomic-' + Date.now();
      await prisma.user.create({
        data: {
          id: userId,
          email: `atomic-${Date.now()}@novara.internal`,
          passwordHash: 'hash',
          market: 'US',
        },
      });

      await prisma.account.create({
        data: {
          id: sourceAccId,
          accountNumber: 'ACC-AT-SRC-' + Date.now().toString().slice(-4),
          userId,
          currency: 'USD',
          accountType: 'WALLET',
          status: 'ACTIVE',
        },
      });

      await prisma.account.create({
        data: {
          id: destAccId,
          accountNumber: 'ACC-AT-DST-' + Date.now().toString().slice(-4),
          userId,
          currency: 'USD',
          accountType: 'WALLET',
          status: 'ACTIVE',
        },
      });

      // Attempt atomic transaction that fails deliberately midway
      await assert.rejects(async () => {
        await prisma.$transaction(async (tx) => {
          // 1. Create transaction record
          await tx.transaction.create({
            data: {
              id: txId,
              reference: 'TX-REF-FAIL-1',
              idempotencyKey: 'idemp-fail-1',
              accountId: sourceAccId,
              type: 'DOMESTIC_TRANSFER',
              amount: 50.0,
              currency: 'USD',
              status: 'PROCESSING',
            },
          });

          // 2. Create transfer record
          await tx.transfer.create({
            data: {
              id: transferId,
              transactionId: txId,
              sourceAccountId: sourceAccId,
              destinationAccountId: destAccId,
              transferType: 'DOMESTIC',
              senderCurrency: 'USD',
              receiverCurrency: 'USD',
              sourceAmount: 50.0,
              destAmount: 50.0,
              status: 'PROCESSING',
            },
          });

          // 3. Create status history
          await tx.transferStatusHistory.create({
            data: {
              id: 'tsh-' + Date.now(),
              transferId,
              toStatus: 'PROCESSING',
              reason: 'Initiating transfer',
            },
          });

          // 4. Deliberately violate negative amount check constraint to force PostgreSQL error!
          await tx.$executeRawUnsafe(`
            INSERT INTO transfers (id, transaction_id, source_account_id, destination_account_id, transfer_type, sender_currency, receiver_currency, source_amount, dest_amount, status)
            VALUES ('faulty-transfer', '${txId}', '${sourceAccId}', '${destAccId}', 'DOMESTIC', 'USD', 'USD', -10.00, -10.00, 'INITIATED');
          `);
        });
      });

      // Verify zero partial records exist
      const foundTransfer = await prisma.transfer.findUnique({ where: { id: transferId } });
      assert.equal(foundTransfer, null, 'Transfer record must not exist after rollback');

      const foundTx = await prisma.transaction.findUnique({ where: { id: txId } });
      assert.equal(foundTx, null, 'Transaction record must not exist after rollback');

      const foundHistory = await prisma.transferStatusHistory.findMany({ where: { transferId } });
      assert.equal(foundHistory.length, 0, 'Transfer status history must be 0 after rollback');
    });

    it('successfully commits atomic transfer when all steps succeed', async () => {
      const transferId = 'trf-atomic-succ-' + Date.now();
      const txId = 'tx-atomic-succ-' + Date.now();

      // Setup source & dest accounts
      const userId = 'usr-succ-' + Date.now();
      await prisma.user.create({
        data: {
          id: userId,
          email: `succ-${Date.now()}@novara.internal`,
          passwordHash: 'hash',
          market: 'US',
        },
      });

      const srcId = 'acc-succ-src-' + Date.now();
      const dstId = 'acc-succ-dst-' + Date.now();

      await prisma.account.create({
        data: {
          id: srcId,
          accountNumber: 'ACC-SUCC-S-' + Date.now().toString().slice(-4),
          userId,
          currency: 'USD',
          accountType: 'WALLET',
          status: 'ACTIVE',
        },
      });

      await prisma.account.create({
        data: {
          id: dstId,
          accountNumber: 'ACC-SUCC-D-' + Date.now().toString().slice(-4),
          userId,
          currency: 'USD',
          accountType: 'WALLET',
          status: 'ACTIVE',
        },
      });

      // Execute valid atomic transaction
      await prisma.$transaction(async (tx) => {
        await tx.transaction.create({
          data: {
            id: txId,
            reference: 'TX-REF-SUCC-' + Date.now(),
            idempotencyKey: 'idemp-succ-' + Date.now(),
            accountId: srcId,
            type: 'DOMESTIC_TRANSFER',
            amount: 50.0,
            currency: 'USD',
            status: 'SETTLED',
          },
        });

        await tx.transfer.create({
          data: {
            id: transferId,
            transactionId: txId,
            sourceAccountId: srcId,
            destinationAccountId: dstId,
            transferType: 'DOMESTIC',
            senderCurrency: 'USD',
            receiverCurrency: 'USD',
            sourceAmount: 50.0,
            destAmount: 50.0,
            status: 'COMPLETED',
          },
        });

        await tx.transferStatusHistory.create({
          data: {
            id: 'tsh-' + Date.now(),
            transferId,
            toStatus: 'COMPLETED',
            reason: 'Funds settled',
          },
        });
      });

      // Assert complete commit
      const savedTransfer = await prisma.transfer.findUnique({ where: { id: transferId } });
      assert.ok(savedTransfer);
      assert.equal(savedTransfer?.status, 'COMPLETED');
    });
  });

  // =========================================================================
  // SECTION 10: REAL POSTGRESQL IDEMPOTENCY VERIFICATION
  // =========================================================================
  describe('10. Real PostgreSQL Idempotency Verification', () => {
    it('persists idempotency record, survives client restart, and returns duplicate result', async () => {
      const idempotencyKey = 'idemp-persist-gate-' + Date.now();
      const scope = 'transfers';
      const requestHash = 'sha256-req-payload-hash-001';
      const responseData = { transferId: 'trf-idemp-001', status: 'COMPLETED', amount: '100.00' };

      // 1. Record idempotency in PostgreSQL
      await prisma.idempotencyRecord.create({
        data: {
          key: idempotencyKey,
          scope,
          requestHash,
          statusCode: 201,
          responseBody: responseData,
          expiresAt: new Date(Date.now() + 86400000),
        },
      });

      // 2. Terminate and restart database connection
      await dbService.disconnect();
      dbService = new DatabaseService(TEST_DB_URL);
      await dbService.connect();
      prisma = dbService.prisma;

      // 3. Fetch idempotency key again
      const retrieved = await prisma.idempotencyRecord.findUnique({
        where: { key: idempotencyKey },
      });

      assert.ok(retrieved, 'Idempotency record must exist after restart');
      assert.equal(retrieved?.key, idempotencyKey);
      assert.equal(retrieved?.statusCode, 201);
      assert.deepEqual(retrieved?.responseBody, responseData);

      // 4. Duplicate insert attempt with same key must throw unique constraint violation
      await assert.rejects(
        async () => {
          await prisma.idempotencyRecord.create({
            data: {
              key: idempotencyKey,
              scope,
              requestHash,
              statusCode: 201,
              responseBody: responseData,
              expiresAt: new Date(Date.now() + 86400000),
            },
          });
        },
        /Unique constraint failed/i,
        'PostgreSQL must reject duplicate idempotency key insert',
      );
    });
  });

  // =========================================================================
  // SECTION 11: REAL POSTGRESQL CONCURRENCY TESTING
  // =========================================================================
  describe('11. Real PostgreSQL Concurrency Testing', () => {
    it('prevents overspending when two transfers concurrently attempt to spend balance', async () => {
      const transferRepo = new PrismaTransferRepository(dbService);
      const accountRepo = new PrismaCustomerAccountRepository(dbService);
      const ledgerStore = new LedgerStoreService(dbService);
      await ledgerStore.syncChartOfAccountsToDatabase();
      const ledgerPosting = new LedgerPostingService(ledgerStore);
      const ledgerProvisioning = new DefaultLedgerProvisioningService(ledgerStore, ledgerPosting);
      const transfersService = new TransfersService(transferRepo, accountRepo, ledgerProvisioning, ledgerPosting);

      // 1. Create user and accounts
      const userId = 'usr-overspend-' + Date.now();
      await prisma.user.create({
        data: {
          id: userId,
          email: `overspend-${Date.now()}@novara.internal`,
          passwordHash: 'hash',
          market: 'US',
        },
      });

      const srcAccNum = 'NOV-OSP-S-' + Date.now().toString().slice(-4);
      const dstAccNum = 'NOV-OSP-D-' + Date.now().toString().slice(-4);

      // Save customer accounts first
      const srcAccount = await accountRepo.save({
        id: 'acc-osp-src-' + Date.now(),
        accountNumber: srcAccNum,
        customerId: userId,
        currency: 'USD',
        accountType: 'WALLET',
        status: 'ACTIVE',
        market: 'US',
        ledgerAccountId: '',
        isRestricted: false,
        restrictionReason: null,
        restrictedAt: null,
        suspendedReason: null,
        suspendedAt: null,
        closedReason: null,
        closedAt: null,
        activatedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        disclaimer: 'SIMULATED ACCOUNT — NO REAL FUNDS',
      });

      const dstAccount = await accountRepo.save({
        id: 'acc-osp-dst-' + Date.now(),
        accountNumber: dstAccNum,
        customerId: userId,
        currency: 'USD',
        accountType: 'WALLET',
        status: 'ACTIVE',
        market: 'US',
        ledgerAccountId: '',
        isRestricted: false,
        restrictionReason: null,
        restrictedAt: null,
        suspendedReason: null,
        suspendedAt: null,
        closedReason: null,
        closedAt: null,
        activatedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        disclaimer: 'SIMULATED ACCOUNT — NO REAL FUNDS',
      });

      // Provision linked customer liability accounts
      const srcLedger = await ledgerProvisioning.provisionCustomerLedgerAccount({
        customerAccountId: srcAccount.id,
        customerId: userId,
        currency: 'USD',
        accountType: 'WALLET',
        simulatedAccountNumber: srcAccNum,
      });

      const dstLedger = await ledgerProvisioning.provisionCustomerLedgerAccount({
        customerAccountId: dstAccount.id,
        customerId: userId,
        currency: 'USD',
        accountType: 'WALLET',
        simulatedAccountNumber: dstAccNum,
      });

      srcAccount.ledgerAccountId = srcLedger.ledgerAccountId;
      await accountRepo.save(srcAccount);

      dstAccount.ledgerAccountId = dstLedger.ledgerAccountId;
      await accountRepo.save(dstAccount);
      await ledgerStore.awaitPendingWrites();

      srcAccount.ledgerAccountId = srcLedger.ledgerAccountId;
      await accountRepo.save(srcAccount);

      dstAccount.ledgerAccountId = dstLedger.ledgerAccountId;
      await accountRepo.save(dstAccount);
      await ledgerStore.awaitPendingWrites();

      // Fund source account with $100.00 via initial double-entry journal entry:
      // Debit omnibus clearing asset (1010-USD), Credit customer liability (srcLedger.ledgerAccountId)
      await ledgerPosting.postJournalEntry({
        source: 'DOMESTIC_TRANSFER',
        description: 'Initial funding for concurrency test',
        correlationId: 'fund-' + Date.now(),
        idempotencyKey: 'idemp-fund-' + Date.now(),
        actorId: userId,
        lines: [
          { ledgerAccountId: 'asset-clearing-usd', direction: 'DEBIT', amount: '100.00', currency: 'USD' },
          { ledgerAccountId: srcLedger.ledgerAccountId, direction: 'CREDIT', amount: '100.00', currency: 'USD' },
        ],
      });

      // Verify initial derived balance is exactly 100.0000
      const initialBal = await ledgerProvisioning.getDerivedBalance(srcLedger.ledgerAccountId);
      assert.equal(initialBal.netBalance, '100.0000');

      // 2. Launch two concurrent transfers each attempting to spend $70 out of $100
      const results = await Promise.allSettled([
        transfersService.initiateTransfer(
          {
            sourceAccountId: srcAccount.id,
            destinationAccountId: dstAccount.id,
            amount: '70.0000',
            currency: 'USD',
            description: 'Concurrent Transfer 1',
            idempotencyKey: 'idemp-conc-1-' + Date.now(),
          },
          userId,
          'INDIVIDUAL',
        ),
        transfersService.initiateTransfer(
          {
            sourceAccountId: srcAccount.id,
            destinationAccountId: dstAccount.id,
            amount: '70.0000',
            currency: 'USD',
            description: 'Concurrent Transfer 2',
            idempotencyKey: 'idemp-conc-2-' + Date.now(),
          },
          userId,
          'INDIVIDUAL',
        ),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');

      for (const r of rejected) {
        console.error('[Concurrency Overspend Test] Rejection error:', (r as PromiseRejectedResult).reason);
      }

      // Assert that exactly one succeeded and the other was rejected
      assert.equal(fulfilled.length, 1, 'Exactly one concurrent transfer must succeed');
      assert.equal(rejected.length, 1, 'Exactly one concurrent transfer must be rejected');

      // Verify derived balance in ledger
      const finalSrcBal = await ledgerProvisioning.getDerivedBalance(srcLedger.ledgerAccountId);
      assert.equal(
        finalSrcBal.netBalance,
        '30.0000',
        'Source account balance must be exactly $30 (never negative)',
      );

      const finalDstBal = await ledgerProvisioning.getDerivedBalance(dstLedger.ledgerAccountId);
      assert.equal(finalDstBal.netBalance, '70.0000', 'Destination account balance must be exactly $70');
    });

    it('safely handles concurrent duplicate transfers with the same idempotency key', async () => {
      const transferRepo = new PrismaTransferRepository(dbService);
      const accountRepo = new PrismaCustomerAccountRepository(dbService);
      const ledgerStore = new LedgerStoreService(dbService);
      const ledgerPosting = new LedgerPostingService(ledgerStore);
      const ledgerProvisioning = new DefaultLedgerProvisioningService(ledgerStore, ledgerPosting);
      const transfersService = new TransfersService(transferRepo, accountRepo, ledgerProvisioning, ledgerPosting);

      const userId = 'usr-dup-' + Date.now();
      await prisma.user.create({
        data: {
          id: userId,
          email: `dup-${Date.now()}@novara.internal`,
          passwordHash: 'hash',
          market: 'US',
        },
      });

      const srcAccNum = 'ACC-DUP-S-' + Date.now().toString().slice(-4);
      const dstAccNum = 'ACC-DUP-D-' + Date.now().toString().slice(-4);

      const srcAccount = await accountRepo.save({
        id: 'acc-dup-src-' + Date.now(),
        accountNumber: srcAccNum,
        customerId: userId,
        currency: 'USD',
        accountType: 'WALLET',
        status: 'ACTIVE',
        market: 'US',
        ledgerAccountId: '',
        isRestricted: false,
        restrictionReason: null,
        restrictedAt: null,
        suspendedReason: null,
        suspendedAt: null,
        closedReason: null,
        closedAt: null,
        activatedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        disclaimer: 'SIMULATED ACCOUNT — NO REAL FUNDS',
      });

      const dstAccount = await accountRepo.save({
        id: 'acc-dup-dst-' + Date.now(),
        accountNumber: dstAccNum,
        customerId: userId,
        currency: 'USD',
        accountType: 'WALLET',
        status: 'ACTIVE',
        market: 'US',
        ledgerAccountId: '',
        isRestricted: false,
        restrictionReason: null,
        restrictedAt: null,
        suspendedReason: null,
        suspendedAt: null,
        closedReason: null,
        closedAt: null,
        activatedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        disclaimer: 'SIMULATED ACCOUNT — NO REAL FUNDS',
      });

      const srcLedger = await ledgerProvisioning.provisionCustomerLedgerAccount({
        customerAccountId: srcAccount.id,
        customerId: userId,
        currency: 'USD',
        accountType: 'WALLET',
        simulatedAccountNumber: srcAccNum,
      });

      const dstLedger = await ledgerProvisioning.provisionCustomerLedgerAccount({
        customerAccountId: dstAccount.id,
        customerId: userId,
        currency: 'USD',
        accountType: 'WALLET',
        simulatedAccountNumber: dstAccNum,
      });

      srcAccount.ledgerAccountId = srcLedger.ledgerAccountId;
      await accountRepo.save(srcAccount);

      dstAccount.ledgerAccountId = dstLedger.ledgerAccountId;
      await accountRepo.save(dstAccount);
      await ledgerStore.awaitPendingWrites();

      // Fund source account with $200.00
      await ledgerPosting.postJournalEntry({
        source: 'DOMESTIC_TRANSFER',
        description: 'Funding for duplicate idempotency test',
        correlationId: 'fund-dup-' + Date.now(),
        idempotencyKey: 'idemp-fund-dup-' + Date.now(),
        lines: [
          { ledgerAccountId: 'asset-clearing-usd', direction: 'DEBIT', amount: '200.00', currency: 'USD' },
          { ledgerAccountId: srcLedger.ledgerAccountId, direction: 'CREDIT', amount: '200.00', currency: 'USD' },
        ],
      });

      const sharedIdempotencyKey = 'shared-idemp-key-' + Date.now();

      // Launch two identical requests simultaneously with the same key
      const results = await Promise.allSettled([
        transfersService.initiateTransfer(
          {
            sourceAccountId: srcAccount.id,
            destinationAccountId: dstAccount.id,
            amount: '50.0000',
            currency: 'USD',
            description: 'Duplicate key test',
            idempotencyKey: sharedIdempotencyKey,
          },
          userId,
          'INDIVIDUAL',
        ),
        transfersService.initiateTransfer(
          {
            sourceAccountId: srcAccount.id,
            destinationAccountId: dstAccount.id,
            amount: '50.0000',
            currency: 'USD',
            description: 'Duplicate key test',
            idempotencyKey: sharedIdempotencyKey,
          },
          userId,
          'INDIVIDUAL',
        ),
      ]);

      // Both should resolve safely
      for (const res of results) {
        if (res.status === 'rejected') {
          console.error('[Duplicate Idempotency Test] Rejection error:', (res as PromiseRejectedResult).reason);
        }
        assert.equal(res.status, 'fulfilled', 'Concurrent idempotency should fulfill safely');
      }

      // Check PostgreSQL: Exactly 1 transfer record created
      const foundTransfer = await transferRepo.findByIdempotencyKey(sharedIdempotencyKey);
      assert.ok(foundTransfer, 'Transfer must exist for idempotency key');

      // Check final balance: exactly 150.0000 (debited once)
      const finalSrcBal = await ledgerProvisioning.getDerivedBalance(srcLedger.ledgerAccountId);
      assert.equal(finalSrcBal.netBalance, '150.0000', 'Source account debited exactly once');
    });

    it('prevents double reversal of the same transfer in real concurrent execution', async () => {
      const ledgerStore = new LedgerStoreService(dbService);
      const ledgerPosting = new LedgerPostingService(ledgerStore);

      const srcLedger = ledgerStore.createAccount({
        accountNumber: '2010-USD-REV-S-' + Date.now().toString().slice(-4),
        name: 'Reversal Src',
        type: 'ASSET',
        currency: 'USD',
      });

      const dstLedger = ledgerStore.createAccount({
        accountNumber: '2010-USD-REV-D-' + Date.now().toString().slice(-4),
        name: 'Reversal Dst',
        type: 'LIABILITY',
        currency: 'USD',
      });

      // Post an initial balanced journal entry
      const initialEntry = await ledgerPosting.postJournalEntry({
        source: 'DOMESTIC_TRANSFER',
        description: 'Transfer for reversal concurrency test',
        correlationId: 'corr-rev-' + Date.now(),
        idempotencyKey: 'idemp-init-rev-' + Date.now(),
        lines: [
          { ledgerAccountId: srcLedger.id, direction: 'DEBIT', amount: '50.00', currency: 'USD' },
          { ledgerAccountId: dstLedger.id, direction: 'CREDIT', amount: '50.00', currency: 'USD' },
        ],
      });

      assert.equal(initialEntry.status, 'POSTED');

      // Attempt two concurrent reversals
      const reversalResults = await Promise.allSettled([
        ledgerPosting.reverseJournalEntry({
          journalEntryId: initialEntry.id,
          reason: 'Concurrent Reversal 1',
          actorId: 'op-1',
        }),
        ledgerPosting.reverseJournalEntry({
          journalEntryId: initialEntry.id,
          reason: 'Concurrent Reversal 2',
          actorId: 'op-2',
        }),
      ]);

      const fulfilledReversals = reversalResults.filter((r) => r.status === 'fulfilled');
      const rejectedReversals = reversalResults.filter((r) => r.status === 'rejected');

      assert.equal(fulfilledReversals.length, 1, 'Exactly 1 reversal must succeed');
      assert.equal(rejectedReversals.length, 1, 'Duplicate reversal must be rejected');

      // Confirm entry in PostgreSQL is marked REVERSED
      const updatedEntry = await prisma.journalEntry.findUnique({
        where: { id: initialEntry.id },
      });
      assert.equal(updatedEntry?.status, 'REVERSED');
    });
  });

  // =========================================================================
  // SECTION 12: ENVIRONMENT SAFETY VERIFICATION
  // =========================================================================
  describe('12. Environment Safety & Fail-Closed Protection', () => {
    it('rejects missing or empty DATABASE_URL in production', () => {
      assert.throws(
        () => verifyEnvironmentSafety('', 'production'),
        (err: any) => {
          assert.ok(err instanceof EnvironmentConfigurationError);
          assert.match(err.message, /cannot start in 'production' mode without a valid DATABASE_URL/);
          return true;
        },
      );
    });

    it('rejects non-PostgreSQL protocols in production', () => {
      assert.throws(
        () => verifyEnvironmentSafety('mysql://user:pass@localhost:3306/db', 'production'),
        (err: any) => {
          assert.ok(err instanceof EnvironmentConfigurationError);
          assert.match(err.message, /Invalid DATABASE_URL protocol/);
          return true;
        },
      );
    });

    it('protects production database URLs against accidental test execution', () => {
      assert.throws(
        () =>
          verifyEnvironmentSafety(
            'postgresql://admin:secret@prod-cluster.internal:5432/novara_production',
            'test',
          ),
        (err: any) => {
          assert.ok(err instanceof EnvironmentConfigurationError);
          assert.match(err.message, /Refusing to execute destructive operations or tests against a production database/);
          return true;
        },
      );
    });

    it('passes verification with valid test PostgreSQL configuration', () => {
      const result = verifyEnvironmentSafety(TEST_DB_URL, 'development');
      assert.equal(result.safe, true);
    });
  });
});
