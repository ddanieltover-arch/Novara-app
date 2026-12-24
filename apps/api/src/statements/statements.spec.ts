/**
 * Novara Financial — Statements & Activity Reports Specification
 * Stage 2, Prompt 11
 */

import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import Decimal from 'decimal.js';
import {
  statementsService,
  SIMULATION_DISCLAIMER,
  AccountAccessDeniedError,
  StatementNotFoundError,
} from './statements.service.ts';
import { customerAccountRepository } from '../accounts/customer-account.repository.ts';
import { authStore } from '../auth/auth-store.service.ts';
import { ledgerStore } from '@novara/database';

describe('Novara Financial — Statements & Activity Reports (Prompt 11)', () => {
  const customerA = 'usr-statement-cust-a';
  const customerB = 'usr-statement-cust-b';

  const accountIdA = 'acc-stmt-usd-01';
  const ledgerAccountIdA = 'leg-stmt-usd-01';

  beforeAll(async () => {
    statementsService.clearForTesting();

    // Set up customer A
    authStore.createUser({
      id: customerA,
      email: 'customer.stmt@novara.dev',
      passwordHash: 'hashed-pwd',
      role: 'INDIVIDUAL',
      status: 'ACTIVE',
      market: 'US',
      isEmailVerified: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: null,
    });

    // Set up account for customer A
    await customerAccountRepository.save({
      id: accountIdA,
      customerId: customerA,
      accountNumber: 'SIM-NOVARA-1010-USD-771122',
      currency: 'USD',
      market: 'US',
      accountType: 'WALLET',
      status: 'ACTIVE',
      isRestricted: false,
      restrictionReason: null,
      restrictedAt: null,
      suspendedReason: null,
      suspendedAt: null,
      closedReason: null,
      closedAt: null,
      activatedAt: new Date('2026-09-01T00:00:00Z').toISOString(),
      disclaimer: 'SIMULATED ACCOUNT — FOR TESTING PURPOSES ONLY',
      ledgerAccountId: ledgerAccountIdA,
      createdAt: new Date('2026-09-01T00:00:00Z').toISOString(),
      updatedAt: new Date('2026-09-01T00:00:00Z').toISOString(),
    });

    // Create ledger account in ledgerStore
    ledgerStore.createAccount({
      id: ledgerAccountIdA,
      accountNumber: '2100-STMT-USD-01',
      name: 'Customer Stmt Liability Account',
      type: 'LIABILITY',
      currency: 'USD',
      customerAccountId: accountIdA,
    });

    // Post prior entry (September 15, 2026) -> Should form Opening Balance of 500.00 USD
    ledgerStore.savePostedJournalEntry(
      {
        entryNumber: 'JE-STMT-001',
        idempotencyKey: 'idem-stmt-001',
        status: 'POSTED',
        source: 'INITIAL_DEPOSIT',
        description: 'Initial Simulated Deposit',
        correlationId: 'corr-001',
        postedAt: new Date('2026-09-15T12:00:00Z'),
      },
      [
        {
          ledgerAccountId: ledgerAccountIdA,
          direction: 'CREDIT',
          amount: '500.0000',
          currency: 'USD',
          description: 'Initial deposit credit',
        },
      ],
    );

    // Post period entry 1 (October 05, 2026): Outward transfer -100.00 USD (DEBIT)
    ledgerStore.savePostedJournalEntry(
      {
        entryNumber: 'JE-STMT-002',
        idempotencyKey: 'idem-stmt-002',
        status: 'POSTED',
        source: 'DOMESTIC_TRANSFER',
        description: 'Payment to Supplier B',
        correlationId: 'corr-002',
        postedAt: new Date('2026-10-05T14:30:00Z'),
      },
      [
        {
          ledgerAccountId: ledgerAccountIdA,
          direction: 'DEBIT',
          amount: '100.0000',
          currency: 'USD',
          description: 'Transfer outward debit',
        },
      ],
    );

    // Post period entry 2 (October 12, 2026): Inward transfer +250.00 USD (CREDIT)
    ledgerStore.savePostedJournalEntry(
      {
        entryNumber: 'JE-STMT-003',
        idempotencyKey: 'idem-stmt-003',
        status: 'POSTED',
        source: 'DOMESTIC_TRANSFER',
        description: 'Received from Client X',
        correlationId: 'corr-003',
        postedAt: new Date('2026-10-12T09:15:00Z'),
      },
      [
        {
          ledgerAccountId: ledgerAccountIdA,
          direction: 'CREDIT',
          amount: '250.0000',
          currency: 'USD',
          description: 'Client payment credit',
        },
      ],
    );
  });

  describe('1. Statement Calculation & Date Filtering', () => {
    it('correctly calculates opening balance from prior entries and running balance across period', async () => {
      const preview = await statementsService.previewStatement(
        customerA,
        accountIdA,
        '2026-10-01',
        '2026-10-31',
      );

      // Prior deposit was 500.00 USD
      expect(preview.summary.openingBalance).toBe('500.00');

      // 2 transactions in October
      expect(preview.transactions.length).toBe(2);
      expect(preview.summary.transactionCount).toBe(2);

      // Total debits = 100.00, total credits = 250.00
      expect(preview.summary.totalDebits).toBe('100.00');
      expect(preview.summary.totalCredits).toBe('250.00');
      expect(preview.summary.netDelta).toBe('150.00');

      // Closing balance = 500.00 + 150.00 = 650.00 USD
      expect(preview.summary.closingBalance).toBe('650.00');

      // First transaction running balance
      expect(preview.transactions[0].debit).toBe('100.00');
      expect(preview.transactions[0].balance).toBe('400.00');

      // Second transaction running balance
      expect(preview.transactions[1].credit).toBe('250.00');
      expect(preview.transactions[1].balance).toBe('650.00');

      // Mandatory simulation disclaimer present
      expect(preview.disclaimer).toBe(SIMULATION_DISCLAIMER);
    });

    it('enforces customer account ownership isolation', async () => {
      // Customer B cannot preview Customer A account
      expect(
        statementsService.previewStatement(customerB, accountIdA, '2026-10-01', '2026-10-31'),
      ).rejects.toThrow(AccountAccessDeniedError);

      // Customer B cannot export Customer A account
      expect(
        statementsService.exportStatement(customerB, {
          accountId: accountIdA,
          startDate: '2026-10-01',
          endDate: '2026-10-31',
          format: 'CSV',
        }),
      ).rejects.toThrow(AccountAccessDeniedError);
    });
  });

  describe('2. Document Generation & Formats', () => {
    it('generates CSV statement with header, entries, and disclaimer', async () => {
      const { record, content } = await statementsService.exportStatement(customerA, {
        accountId: accountIdA,
        startDate: '2026-10-01',
        endDate: '2026-10-31',
        format: 'CSV',
      });

      expect(record.id).toBeDefined();
      expect(record.statementReference).toMatch(/^STM-\d{8}-[0-9A-F]{6}$/);
      expect(record.format).toBe('CSV');
      expect(record.downloadToken).toBeDefined();

      // Check CSV content
      expect(content).toContain('NOVARA FINANCIAL - ACCOUNT ACTIVITY REPORT (SIMULATION)');
      expect(content).toContain(SIMULATION_DISCLAIMER);
      expect(content).toContain('SIM-NOVARA-1010-USD-771122');
      expect(content).toContain('JE-STMT-002');
      expect(content).toContain('JE-STMT-003');
    });

    it('generates formatted document (PDF/text) with accounting borders and disclaimer', async () => {
      const { record, content } = await statementsService.exportStatement(customerA, {
        accountId: accountIdA,
        startDate: '2026-10-01',
        endDate: '2026-10-31',
        format: 'PDF',
      });

      expect(record.format).toBe('PDF');
      const contentStr = content.toString('utf8');
      expect(contentStr.startsWith('%PDF-1.4')).toBe(true);
      expect(contentStr).toContain('NOVARA FINANCIAL SERVICES');
      expect(contentStr).toContain('SIMULATED ACCOUNT ACTIVITY STATEMENT REPORT');
      expect(contentStr).toContain('SIMULATED ACCOUNT ACTIVITY REPORT');
      expect(contentStr).toContain('NOT AN OFFICIAL BANK STATEMENT');
      expect(contentStr).toContain('Opening Balance');
      expect(contentStr).toContain('Closing Balance');
    });

    it('allows download using secure random download token', async () => {
      const { record } = await statementsService.exportStatement(customerA, {
        accountId: accountIdA,
        startDate: '2026-10-01',
        endDate: '2026-10-31',
        format: 'CSV',
      });

      const downloaded = await statementsService.getStatementByToken(record.downloadToken!);
      expect(downloaded.record.statementReference).toBe(record.statementReference);
      expect(downloaded.content).toContain('SIM-NOVARA-1010-USD-771122');

      // Invalid token fails
      expect(statementsService.getStatementByToken('invalid-fake-token')).rejects.toThrow(
        StatementNotFoundError,
      );
    });
  });

  afterAll(async () => {
    await authStore.seedDevelopmentAccounts();
  });
});
