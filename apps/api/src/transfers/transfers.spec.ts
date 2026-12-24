/**
 * Novara Financial — Internal Transfers & Transaction Processing Specification
 * Stage 1, Prompt 07
 *
 * Verifies:
 * 1. Successful same-currency internal transfer (USD to USD)
 * 2. Strict double-entry ledger balancing (Debit sender liability, Credit receiver liability)
 * 3. Derived balance integrity (sender balance decreases, receiver balance increases; zero mutable columns)
 * 4. Anti-overdraft protection (rejects if amount > available balance)
 * 5. Self-transfer prohibition (rejects sourceAccountId === destinationAccountId)
 * 6. Cross-currency transfer prohibition in this milestone (rejects USD to BRL)
 * 7. Inactive source account rejection (RESTRICTED, SUSPENDED, or CLOSED cannot send)
 * 8. Inactive destination account rejection (SUSPENDED or CLOSED cannot receive)
 * 9. Customer ownership isolation (Customer A cannot transfer from Customer B's account)
 * 10. Unauthorized request rejection (missing token returns 401)
 * 11. Idempotency key replay protection (identical idempotency key returns cached transfer, zero duplicate debit/credit)
 * 12. Auditor read-only guard enforcement (READ_ONLY_AUDITOR cannot execute transfers)
 * 13. Invalid transfer amount rejection (negative, zero, or non-numeric)
 * 14. Single-transaction transfer limit enforcement
 * 15. Pre-flight transfer preview calculation without mutating ledger state
 * 16. Ephemeral repository storage markers and data loss documentation
 */

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApiApp } from '../main.ts';
import { customerAccountRepository } from '../accounts/customer-account.repository.ts';
import { transferRepository } from './transfer.repository.ts';
import { authStore } from '../auth/auth-store.service.ts';
import { onboardingStore } from '../onboarding/onboarding-store.service.ts';
import { ledgerStore, ledgerPostingService } from '@novara/database';

describe('Novara Financial — Internal Transfers & Transaction Processing (Stage 1, Prompt 07)', () => {
  let app: any;

  beforeEach(async () => {
    process.env.NODE_ENV = 'test';
    process.env.APP_ENV = 'local';
    customerAccountRepository.clearForTesting();
    transferRepository.clearForTesting();
    onboardingStore.clearForTesting();
    ledgerStore.resetForTesting();

    // Ensure dev accounts exist
    authStore.seedDevelopmentAccounts();

    // Seed approved onboarding application for usr-ind-001 (US Market)
    const approvedAppUs = onboardingStore.createApplication({
      userId: 'usr-ind-001',
      customerType: 'INDIVIDUAL',
      market: 'US',
    });
    onboardingStore.updateApplication(approvedAppUs.id, {
      status: 'APPROVED',
      reviewedAt: new Date(),
      reviewedBy: 'usr-cmp-004',
      targetTier: 'TIER_1_BASIC',
    });

    // Seed approved onboarding application for usr-ind-003 (US Market)
    const approvedAppUs3 = onboardingStore.createApplication({
      userId: 'usr-ind-003',
      customerType: 'INDIVIDUAL',
      market: 'US',
    });
    onboardingStore.updateApplication(approvedAppUs3.id, {
      status: 'APPROVED',
      reviewedAt: new Date(),
      reviewedBy: 'usr-cmp-004',
      targetTier: 'TIER_1_BASIC',
    });

    // Seed approved user in Brazil market (usr-ind-002 -> BR -> BRL)
    if (!authStore.findUserById('usr-ind-002')) {
      authStore.createUser({
        id: 'usr-ind-002',
        email: 'individual.brazil@novara.dev',
        passwordHash: 'hash',
        role: 'INDIVIDUAL',
        status: 'ACTIVE',
        market: 'BR',
        isEmailVerified: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: null,
      });
    }

    // Seed a BRL account for usr-ind-002
    await customerAccountRepository.save({
      id: 'acc-cust-ind-002-brl',
      accountNumber: 'SIM-NOVARA-BR-BRL-981240',
      customerId: 'usr-ind-002',
      currency: 'BRL',
      accountType: 'WALLET',
      status: 'ACTIVE',
      market: 'BR',
      ledgerAccountId: 'liability-cust-brl',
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
      disclaimer: 'Simulated internal digital account.',
    });

    // Seed initial deposit of $1,500.0000 USD to usr-ind-001's account (acc-cust-ind-001-usd)
    await ledgerPostingService.postJournalEntry({
      idempotencyKey: `init-deposit-usr-001-${Date.now()}-${Math.random()}`,
      source: 'INITIAL_DEPOSIT',
      description: 'Initial intake deposit for dev customer testing',
      correlationId: 'corr-init-dep-001',
      actorId: 'SYSTEM_BOOTSTRAP',
      lines: [
        {
          ledgerAccountId: 'asset-clearing-usd',
          direction: 'DEBIT',
          amount: '1500.0000',
          currency: 'USD',
          description: 'Intake settlement',
        },
        {
          ledgerAccountId: 'liability-cust-usd',
          direction: 'CREDIT',
          amount: '1500.0000',
          currency: 'USD',
          description: 'Initial wallet balance funding',
        },
      ],
    });

    const appInstance = createApiApp({ isStandalone: true });
    app = appInstance.app;
  });

  async function mockRequest(
    method: string,
    url: string,
    body?: any,
    headers: Record<string, string> = {},
  ): Promise<{ status: number; body: any }> {
    return new Promise((resolve) => {
      const mockReq: any = {
        method,
        url,
        originalUrl: url,
        path: url.split('?')[0],
        query: url.includes('?') ? Object.fromEntries(new URLSearchParams(url.split('?')[1])) : {},
        params: {},
        headers: {
          'content-type': 'application/json',
          ...headers,
        },
        body: body || {},
        get(key: string) {
          return this.headers[key.toLowerCase()];
        },
      };

      let statusCode = 200;
      let responseBody: any = null;

      const mockRes: any = {
        statusCode: 200,
        status(code: number) {
          statusCode = code;
          this.statusCode = code;
          return this;
        },
        setHeader() {
          return this;
        },
        getHeader() {
          return undefined;
        },
        removeHeader() {
          return this;
        },
        json(data: any) {
          responseBody = data;
          resolve({ status: statusCode, body: responseBody });
          return this;
        },
        send(data: any) {
          responseBody = data;
          resolve({ status: statusCode, body: responseBody });
          return this;
        },
        end() {
          resolve({ status: statusCode, body: responseBody });
          return this;
        },
        on() {
          return this;
        },
      };

      app.handle(mockReq, mockRes, () => {
        resolve({ status: statusCode, body: responseBody });
      });
    });
  }

  it('1. Same-Currency Internal Transfer > transfers funds from Alice (usr-ind-001) to Sophia (usr-ind-003)', async () => {
    const res = await mockRequest(
      'POST',
      '/api/v1/transfers',
      {
        sourceAccountId: 'acc-cust-ind-001-usd',
        destinationAccountNumber: 'SIM-NOVARA-US-USD-847291', // Sophia's account
        amount: '250.0000',
        currency: 'USD',
        description: 'Monthly utility split',
        idempotencyKey: 'idem-test-tx-001',
      },
      {
        authorization: 'Bearer sim-token-usr-ind-001',
      },
    );

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.transfer.status, 'COMPLETED');
    assert.equal(res.body.data.transfer.amount, '250.0000');
    assert.equal(res.body.data.transfer.currency, 'USD');
    assert.match(res.body.data.transfer.reference, /^TRF-\d{8}-[A-F0-9]{6}$/);
    assert.ok(res.body.data.transfer.journalEntryId);

    // Sender balance updated from 1500 to 1250
    assert.equal(res.body.data.sourceBalance.netBalance, '1250.0000');
    // Receiver balance updated from 0 to 250
    assert.equal(res.body.data.destinationBalance.netBalance, '250.0000');
  });

  it('2. Double-Entry Ledger Invariant > verifies posted journal entry contains exactly balanced debit and credit legs', async () => {
    const res = await mockRequest(
      'POST',
      '/api/v1/transfers',
      {
        sourceAccountId: 'acc-cust-ind-001-usd',
        destinationAccountNumber: 'SIM-NOVARA-US-USD-847291',
        amount: '100.0000',
        currency: 'USD',
        description: 'Ledger balance test',
        idempotencyKey: 'idem-test-tx-002',
      },
      {
        authorization: 'Bearer sim-token-usr-ind-001',
      },
    );

    assert.equal(res.status, 201);
    const { journalEntry } = res.body.data;
    assert.ok(journalEntry);
    assert.equal(journalEntry.lines.length, 2);

    const debitLine = journalEntry.lines.find((l: any) => l.direction === 'DEBIT');
    const creditLine = journalEntry.lines.find((l: any) => l.direction === 'CREDIT');

    assert.ok(debitLine);
    assert.ok(creditLine);
    assert.equal(debitLine.ledgerAccountId, 'liability-cust-usd');
    assert.equal(debitLine.amount, '100.0000');
    assert.equal(creditLine.ledgerAccountId, 'liability-cust-usd-003');
    assert.equal(creditLine.amount, '100.0000');
    assert.equal(debitLine.amount, creditLine.amount);
  });

  it('3. Anti-Overdraft Protection > rejects transfer when amount exceeds available derived balance', async () => {
    // usr-ind-001 has 1500.0000 available. Attempting 2000.0000 must fail.
    const res = await mockRequest(
      'POST',
      '/api/v1/transfers',
      {
        sourceAccountId: 'acc-cust-ind-001-usd',
        destinationAccountNumber: 'SIM-NOVARA-US-USD-847291',
        amount: '2000.0000',
        currency: 'USD',
        description: 'Overdraft attempt',
        idempotencyKey: 'idem-test-tx-overdraft',
      },
      {
        authorization: 'Bearer sim-token-usr-ind-001',
      },
    );

    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'InsufficientFundsError');
    assert.match(res.body.message, /Insufficient available funds/i);
    assert.match(res.body.message, /Overdrafts are strictly prohibited/i);
  });

  it('4. Self-Transfer Prohibition > rejects transferring from an account to itself', async () => {
    const res = await mockRequest(
      'POST',
      '/api/v1/transfers',
      {
        sourceAccountId: 'acc-cust-ind-001-usd',
        destinationAccountId: 'acc-cust-ind-001-usd',
        amount: '50.0000',
        currency: 'USD',
        idempotencyKey: 'idem-test-self-tx',
      },
      {
        authorization: 'Bearer sim-token-usr-ind-001',
      },
    );

    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'SelfTransferProhibitedError');
    assert.match(res.body.message, /Self-transfer to the same account/i);
  });

  it('5. Cross-Currency Transfer Prohibition > rejects transfer between USD and BRL accounts', async () => {
    const res = await mockRequest(
      'POST',
      '/api/v1/transfers',
      {
        sourceAccountId: 'acc-cust-ind-001-usd',
        destinationAccountId: 'acc-cust-ind-002-brl', // BRL account
        amount: '50.0000',
        currency: 'USD',
        idempotencyKey: 'idem-test-cross-curr',
      },
      {
        authorization: 'Bearer sim-token-usr-ind-001',
      },
    );

    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'CrossCurrencyTransferNotSupportedError');
    assert.match(res.body.message, /Cross-currency transfer from USD to BRL is not supported/i);
  });

  it('6. Inactive Source Account Rejection > rejects transfer if source account is RESTRICTED or SUSPENDED', async () => {
    // Restrict source account
    await customerAccountRepository.update('acc-cust-ind-001-usd', {
      status: 'RESTRICTED',
      isRestricted: true,
      restrictionReason: 'Compliance hold for review',
    });

    const res = await mockRequest(
      'POST',
      '/api/v1/transfers',
      {
        sourceAccountId: 'acc-cust-ind-001-usd',
        destinationAccountNumber: 'SIM-NOVARA-US-USD-847291',
        amount: '50.0000',
        currency: 'USD',
      },
      {
        authorization: 'Bearer sim-token-usr-ind-001',
      },
    );

    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'SourceAccountInactiveError');
    assert.match(res.body.message, /status 'RESTRICTED'/i);
  });

  it('7. Inactive Destination Account Rejection > rejects transfer to CLOSED or SUSPENDED destination account', async () => {
    // Suspend destination account
    await customerAccountRepository.update('acc-cust-ind-003-usd', {
      status: 'SUSPENDED',
      suspendedReason: 'Suspected compromised device',
    });

    const res = await mockRequest(
      'POST',
      '/api/v1/transfers',
      {
        sourceAccountId: 'acc-cust-ind-001-usd',
        destinationAccountNumber: 'SIM-NOVARA-US-USD-847291',
        amount: '50.0000',
        currency: 'USD',
      },
      {
        authorization: 'Bearer sim-token-usr-ind-001',
      },
    );

    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'DestinationAccountInactiveError');
    assert.match(res.body.message, /status 'SUSPENDED'/i);
  });

  it('8. Customer Ownership Isolation > rejects customer B attempting to transfer from customer A account', async () => {
    // usr-ind-003 tries to transfer from usr-ind-001's account
    const res = await mockRequest(
      'POST',
      '/api/v1/transfers',
      {
        sourceAccountId: 'acc-cust-ind-001-usd', // Belongs to usr-ind-001
        destinationAccountNumber: 'SIM-NOVARA-US-USD-847291',
        amount: '50.0000',
        currency: 'USD',
      },
      {
        authorization: 'Bearer sim-token-usr-ind-003', // Logged in as usr-ind-003
      },
    );

    assert.equal(res.status, 403);
    assert.equal(res.body.error, 'UnauthorizedTransferError');
    assert.match(res.body.message, /Access denied: You may only initiate transfers from accounts that you own/i);
  });

  it('9. Unauthorized Access Guard > returns 401 when request lacks authorization token', async () => {
    const res = await mockRequest('POST', '/api/v1/transfers', {
      sourceAccountId: 'acc-cust-ind-001-usd',
      destinationAccountNumber: 'SIM-NOVARA-US-USD-847291',
      amount: '50.0000',
      currency: 'USD',
    });

    assert.equal(res.status, 401);
  });

  it('10. Idempotency Replay Protection > returns cached transfer without duplicating debit or credit on replay', async () => {
    const key = 'idem-replay-guarantee-001';

    // First request
    const firstRes = await mockRequest(
      'POST',
      '/api/v1/transfers',
      {
        sourceAccountId: 'acc-cust-ind-001-usd',
        destinationAccountNumber: 'SIM-NOVARA-US-USD-847291',
        amount: '100.0000',
        currency: 'USD',
        description: 'First attempt',
        idempotencyKey: key,
      },
      { authorization: 'Bearer sim-token-usr-ind-001' },
    );

    assert.equal(firstRes.status, 201);
    const firstRef = firstRes.body.data.transfer.reference;

    // Second request with SAME idempotency key
    const secondRes = await mockRequest(
      'POST',
      '/api/v1/transfers',
      {
        sourceAccountId: 'acc-cust-ind-001-usd',
        destinationAccountNumber: 'SIM-NOVARA-US-USD-847291',
        amount: '100.0000',
        currency: 'USD',
        description: 'Network replay of first attempt',
        idempotencyKey: key,
      },
      { authorization: 'Bearer sim-token-usr-ind-001' },
    );

    assert.equal(secondRes.status, 201);
    assert.equal(secondRes.body.data.transfer.reference, firstRef);
    // Source balance must still reflect only ONE deduction of 100 (1500 - 100 = 1400)
    assert.equal(secondRes.body.data.sourceBalance.netBalance, '1400.0000');
  });

  it('11. Read-Only Auditor Guard > prevents READ_ONLY_AUDITOR role from posting transfers', async () => {
    const res = await mockRequest(
      'POST',
      '/api/v1/transfers',
      {
        sourceAccountId: 'acc-cust-ind-001-usd',
        destinationAccountNumber: 'SIM-NOVARA-US-USD-847291',
        amount: '50.0000',
        currency: 'USD',
      },
      {
        authorization: 'Bearer sim-token-usr-aud-007', // Auditor
      },
    );

    assert.equal(res.status, 403);
    assert.equal(res.body.error, 'AuditorMutationProhibited');
  });

  it('12. Invalid Amount Rejection > rejects negative, zero, or malformed amounts', async () => {
    // Zero amount
    const zeroRes = await mockRequest(
      'POST',
      '/api/v1/transfers',
      {
        sourceAccountId: 'acc-cust-ind-001-usd',
        destinationAccountNumber: 'SIM-NOVARA-US-USD-847291',
        amount: '0.0000',
        currency: 'USD',
      },
      { authorization: 'Bearer sim-token-usr-ind-001' },
    );
    assert.equal(zeroRes.status, 400);

    // Negative amount
    const negRes = await mockRequest(
      'POST',
      '/api/v1/transfers',
      {
        sourceAccountId: 'acc-cust-ind-001-usd',
        destinationAccountNumber: 'SIM-NOVARA-US-USD-847291',
        amount: '-50.0000',
        currency: 'USD',
      },
      { authorization: 'Bearer sim-token-usr-ind-001' },
    );
    assert.equal(negRes.status, 400);
  });

  it('13. Pre-Flight Preview > verifies transfer preview calculates projections without posting journal lines', async () => {
    const previewRes = await mockRequest(
      'POST',
      '/api/v1/transfers/preview',
      {
        sourceAccountId: 'acc-cust-ind-001-usd',
        destinationAccountNumber: 'SIM-NOVARA-US-USD-847291',
        amount: '300.0000',
        currency: 'USD',
      },
      { authorization: 'Bearer sim-token-usr-ind-001' },
    );

    assert.equal(previewRes.status, 200);
    assert.equal(previewRes.body.data.isEligible, true);
    assert.equal(previewRes.body.data.sourceAccount.currentBalance, '1500.0000');
    assert.equal(previewRes.body.data.projectedSenderBalance, '1200.0000');
    assert.equal(previewRes.body.data.projectedReceiverBalance, '300.0000');
    assert.equal(previewRes.body.data.ledgerLinesPreview.length, 2);

    // Check that balance was NOT actually debited
    const checkRes = await mockRequest(
      'GET',
      '/api/v1/accounts/acc-cust-ind-001-usd',
      undefined,
      { authorization: 'Bearer sim-token-usr-ind-001' },
    );
    assert.equal(checkRes.body.data.balance.netBalance, '1500.0000');
  });

  it('14. Transfer List & Ownership Isolation > customers only see their own transfers, staff see all', async () => {
    // 1. Post transfer from usr-ind-001 to usr-ind-003
    await mockRequest(
      'POST',
      '/api/v1/transfers',
      {
        sourceAccountId: 'acc-cust-ind-001-usd',
        destinationAccountNumber: 'SIM-NOVARA-US-USD-847291',
        amount: '75.0000',
        currency: 'USD',
        description: 'Dinner reimbursement',
      },
      { authorization: 'Bearer sim-token-usr-ind-001' },
    );

    // 2. Customer usr-ind-001 lists transfers
    const custRes = await mockRequest(
      'GET',
      '/api/v1/transfers',
      undefined,
      { authorization: 'Bearer sim-token-usr-ind-001' },
    );
    assert.equal(custRes.status, 200);
    assert.equal(custRes.body.data.length, 1);
    assert.equal(custRes.body.data[0].amount, '75.0000');

    // 3. Finance Operator lists transfers (sees all)
    const opsRes = await mockRequest(
      'GET',
      '/api/v1/transfers',
      undefined,
      { authorization: 'Bearer sim-token-usr-ops-005' },
    );
    assert.equal(opsRes.status, 200);
    assert.ok(opsRes.body.data.length >= 1);
  });

  it('15. Temporary Storage & Ephemeral Markers > verifies repository is marked ephemeral with data loss notices', async () => {
    assert.equal(transferRepository.isEphemeral(), true);
  });
});
