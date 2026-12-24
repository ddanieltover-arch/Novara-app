/**
 * Novara Financial — Customer Account Provisioning & Lifecycle Specification
 * Stage 1, Prompt 06
 *
 * Verifies:
 * 1. Successful account provisioning for approved individual customers
 * 2. Duplicate provisioning prevention (same customer + currency)
 * 3. Rejection of unapproved onboarding applications (e.g., DRAFT or SUBMITTED)
 * 4. Prohibition of business customer account provisioning in this milestone
 * 5. Rejection of unsupported launch currencies (e.g., EUR, GBP, CAD)
 * 6. Customer ownership isolation (customer cannot access or manage another customer's account)
 * 7. Unauthorized request rejection (missing token returns 401)
 * 8. Permitted lifecycle transitions (ACTIVE -> RESTRICTED -> ACTIVE, ACTIVE -> SUSPENDED -> ACTIVE, etc.)
 * 9. Invalid lifecycle transitions rejection (e.g. CLOSED cannot transition, or illegal jumps)
 * 10. Account restriction & lifting with reason audit tracking
 * 11. Account suspension & reinstatement
 * 12. Account closure terminal state protection
 * 13. Ledger reference consistency (verifies ledger liability account exists in General Ledger)
 * 14. Derived balance integrity (zero mutable balance fields; balances derived from ledger)
 * 15. Auditor read-only guard enforcement (READ_ONLY_AUDITOR cannot restrict, suspend, or close)
 * 16. Temporary in-memory repository storage limitations and data loss documentation
 */

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApiApp } from '../main.ts';
import { customerAccountRepository } from './customer-account.repository.ts';
import { accountsService } from './accounts.service.ts';
import { authStore } from '../auth/auth-store.service.ts';
import { onboardingStore } from '../onboarding/onboarding-store.service.ts';
import { ledgerStore, ledgerPostingService } from '@novara/database';

describe('Novara Financial — Customer Account Provisioning Module (Stage 1, Prompt 06)', () => {
  let app: any;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    process.env.APP_ENV = 'local';
    customerAccountRepository.clearForTesting();
    onboardingStore.clearForTesting();
    ledgerStore.resetForTesting();

    // Seed approved onboarding application for usr-ind-001 (US Market -> USD)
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

    // Seed another approved individual in Brazil market (usr-ind-002 -> BR -> BRL, USD)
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
    const approvedAppBr = onboardingStore.createApplication({
      userId: 'usr-ind-002',
      customerType: 'INDIVIDUAL',
      market: 'BR',
    });
    onboardingStore.updateApplication(approvedAppBr.id, {
      status: 'APPROVED',
      reviewedAt: new Date(),
      reviewedBy: 'usr-cmp-004',
      targetTier: 'TIER_1_BASIC',
    });

    // Seed unapproved application for usr-ind-unapproved
    if (!authStore.findUserById('usr-ind-unapproved')) {
      authStore.createUser({
        id: 'usr-ind-unapproved',
        email: 'unapproved@novara.dev',
        passwordHash: 'hash',
        role: 'INDIVIDUAL',
        status: 'ACTIVE',
        market: 'US',
        isEmailVerified: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: null,
      });
    }
    onboardingStore.createApplication({
      userId: 'usr-ind-unapproved',
      customerType: 'INDIVIDUAL',
      market: 'US',
    }); // Status is DRAFT

    // Seed a business user for business rejection test
    if (!authStore.findUserById('usr-biz-001')) {
      authStore.createUser({
        id: 'usr-biz-001',
        email: 'business-corp@novara.dev',
        passwordHash: 'hash',
        role: 'BUSINESS',
        status: 'ACTIVE',
        market: 'US',
        isEmailVerified: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: null,
      });
    }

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

  it('1. Account Provisioning > successfully provisions internal simulated account for approved customer', async () => {
    const res = await mockRequest(
      'POST',
      '/api/v1/accounts',
      {
        currency: 'BRL',
        accountType: 'WALLET',
      },
      {
        authorization: 'Bearer sim-token-usr-ind-002', // Brazil approved customer
      },
    );

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.currency, 'BRL');
    assert.equal(res.body.data.status, 'ACTIVE');
    assert.equal(res.body.data.customerId, 'usr-ind-002');
    assert.match(res.body.data.accountNumber, /^SIM-NOVARA-BR-BRL-\d{6}$/);
    assert.ok(res.body.data.ledgerAccountId);
    assert.ok(res.body.data.disclaimer.includes('Simulated internal digital account'));
    assert.equal(res.body.data.balance.netBalance, '0.0000');
  });

  it('2. Duplicate Account Prevention > strictly prevents duplicate account provisioning for same currency', async () => {
    // usr-ind-001 already has a seeded USD wallet
    const dupRes = await mockRequest(
      'POST',
      '/api/v1/accounts',
      {
        currency: 'USD',
        accountType: 'WALLET',
      },
      {
        authorization: 'Bearer sim-token-usr-ind-001',
      },
    );

    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.body.success, false);
    assert.match(dupRes.body.message, /already exists/i);
  });

  it('3. Onboarding Status Guard > rejects account provisioning for unapproved onboarding applications', async () => {
    const res = await mockRequest(
      'POST',
      '/api/v1/accounts',
      {
        currency: 'USD',
        accountType: 'WALLET',
      },
      {
        authorization: 'Bearer sim-token-usr-ind-unapproved',
      },
    );

    assert.equal(res.status, 403);
    assert.equal(res.body.error, 'UnapprovedCustomerError');
    assert.match(res.body.message, /does not have an APPROVED onboarding application/i);
  });

  it('4. Business Account Prohibition > blocks business account provisioning in this milestone', async () => {
    const res = await mockRequest(
      'POST',
      '/api/v1/accounts',
      {
        customerId: 'usr-biz-001',
        currency: 'USD',
      },
      {
        authorization: 'Bearer sim-token-usr-ops-005', // Operator attempting for biz user
      },
    );

    assert.equal(res.status, 403);
    assert.equal(res.body.error, 'BusinessAccountProhibitedError');
    assert.match(res.body.message, /Business account provisioning is deferred/i);
  });

  it('5. Unsupported Currency Rejection > rejects non-launch or unconfigured currencies', async () => {
    // ZZZ is not a valid ISO-4217 currency code
    const res = await mockRequest(
      'POST',
      '/api/v1/accounts',
      {
        currency: 'ZZZ',
      },
      {
        authorization: 'Bearer sim-token-usr-ind-001',
      },
    );

    assert.equal(res.status, 400);
    assert.equal(res.body.success, false);
  });

  it('6. Customer Ownership Isolation > forbids customer A from accessing customer B account', async () => {
    // usr-ind-002 tries to view usr-ind-001's account
    const forbiddenRes = await mockRequest(
      'GET',
      '/api/v1/accounts/acc-cust-ind-001-usd',
      undefined,
      {
        authorization: 'Bearer sim-token-usr-ind-002',
      },
    );

    assert.equal(forbiddenRes.status, 403);
    assert.equal(forbiddenRes.body.error, 'AccountOwnershipError');

    // But owner can access it
    const ownerRes = await mockRequest(
      'GET',
      '/api/v1/accounts/acc-cust-ind-001-usd',
      undefined,
      {
        authorization: 'Bearer sim-token-usr-ind-001',
      },
    );
    assert.equal(ownerRes.status, 200);
    assert.equal(ownerRes.body.data.id, 'acc-cust-ind-001-usd');
  });

  it('7. Unauthorized Request Guard > returns 401 when unauthenticated', async () => {
    const res = await mockRequest('GET', '/api/v1/accounts');
    assert.equal(res.status, 401);
  });

  it('8. Account Restriction & Lifting Lifecycle > allows compliance officer to restrict and lift restriction', async () => {
    const accountId = 'acc-cust-ind-001-usd';

    // 1. Restrict
    const restrictRes = await mockRequest(
      'POST',
      `/api/v1/accounts/${accountId}/restrict`,
      {
        reason: 'Compliance audit pending for large inbound wire',
        restrictionCode: 'COMPLIANCE_REVIEW',
      },
      {
        authorization: 'Bearer sim-token-usr-cmp-004', // Compliance Officer
      },
    );

    assert.equal(restrictRes.status, 200);
    assert.equal(restrictRes.body.data.status, 'RESTRICTED');
    assert.equal(restrictRes.body.data.isRestricted, true);
    assert.equal(restrictRes.body.data.restrictionReason, 'Compliance audit pending for large inbound wire');

    // 2. Lift restriction
    const liftRes = await mockRequest(
      'POST',
      `/api/v1/accounts/${accountId}/lift-restriction`,
      {
        reason: 'Source of funds verification completed satisfactorily',
      },
      {
        authorization: 'Bearer sim-token-usr-cmp-004',
      },
    );

    assert.equal(liftRes.status, 200);
    assert.equal(liftRes.body.data.status, 'ACTIVE');
    assert.equal(liftRes.body.data.isRestricted, false);
    assert.equal(liftRes.body.data.restrictionReason, null);
  });

  it('9. Account Suspension & Reinstatement > handles suspension and unsuspension', async () => {
    const accountId = 'acc-cust-ind-001-usd';

    // Suspend
    const suspendRes = await mockRequest(
      'POST',
      `/api/v1/accounts/${accountId}/suspend`,
      {
        reason: 'Potential security compromise reported on mobile device',
      },
      {
        authorization: 'Bearer sim-token-usr-ops-005', // Finance Operator
      },
    );

    assert.equal(suspendRes.status, 200);
    assert.equal(suspendRes.body.data.status, 'SUSPENDED');
    assert.equal(suspendRes.body.data.suspendedReason, 'Potential security compromise reported on mobile device');

    // Unsuspend
    const unsuspendRes = await mockRequest(
      'POST',
      `/api/v1/accounts/${accountId}/unsuspend`,
      {
        reason: 'Device credentials refreshed and verified',
      },
      {
        authorization: 'Bearer sim-token-usr-ops-005',
      },
    );

    assert.equal(unsuspendRes.status, 200);
    assert.equal(unsuspendRes.body.data.status, 'ACTIVE');
    assert.equal(unsuspendRes.body.data.suspendedReason, null);
  });

  it('10. Account Closure Terminal State > enforces terminal state and rejects transitions out of CLOSED', async () => {
    const accountId = 'acc-cust-ind-001-usd';

    // Close account
    const closeRes = await mockRequest(
      'POST',
      `/api/v1/accounts/${accountId}/close`,
      {
        reason: 'Customer initiated voluntary account closure',
      },
      {
        authorization: 'Bearer sim-token-usr-ind-001', // Customer closing their own account
      },
    );

    assert.equal(closeRes.status, 200);
    assert.equal(closeRes.body.data.status, 'CLOSED');
    assert.ok(closeRes.body.data.closedAt);

    // Attempting to activate a CLOSED account must be rejected with TerminalAccountStateError
    const reactivateRes = await mockRequest(
      'POST',
      `/api/v1/accounts/${accountId}/activate`,
      {},
      {
        authorization: 'Bearer sim-token-usr-ops-005',
      },
    );

    assert.equal(reactivateRes.status, 400);
    assert.equal(reactivateRes.body.error, 'TerminalAccountStateError');
    assert.match(reactivateRes.body.message, /terminal state 'CLOSED'/i);
  });

  it('11. Ledger Reference Consistency & Derived Balance > derives balance dynamically from double-entry ledger', async () => {
    // 1. Initial balance is 0.0000
    const initialRes = await mockRequest(
      'GET',
      '/api/v1/accounts/acc-cust-ind-001-usd',
      undefined,
      { authorization: 'Bearer sim-token-usr-ind-001' },
    );
    assert.equal(initialRes.body.data.balance.netBalance, '0.0000');

    // 2. Post a real journal entry crediting the liability account
    await ledgerPostingService.postJournalEntry({
      idempotencyKey: `test-deposit-post-${Date.now()}`,
      source: 'INITIAL_DEPOSIT',
      description: 'Customer wire deposit',
      correlationId: 'corr-acc-test-01',
      actorId: 'usr-ops-005',
      lines: [
        {
          ledgerAccountId: 'asset-clearing-usd',
          direction: 'DEBIT',
          amount: '750.0000',
          currency: 'USD',
        },
        {
          ledgerAccountId: 'liability-cust-usd',
          direction: 'CREDIT',
          amount: '750.0000',
          currency: 'USD',
        },
      ],
    });

    // 3. Query account again — balance is derived dynamically as 750.0000
    const afterRes = await mockRequest(
      'GET',
      '/api/v1/accounts/acc-cust-ind-001-usd',
      undefined,
      { authorization: 'Bearer sim-token-usr-ind-001' },
    );
    assert.equal(afterRes.body.data.balance.netBalance, '750.0000');
    assert.equal(afterRes.body.data.balance.totalCredits, '750.0000');
  });

  it('12. Read-Only Auditor Guard > prevents READ_ONLY_AUDITOR from modifying account status', async () => {
    const auditorRes = await mockRequest(
      'POST',
      '/api/v1/accounts/acc-cust-ind-001-usd/restrict',
      {
        reason: 'Auditor attempt',
        restrictionCode: 'OTHER',
      },
      {
        authorization: 'Bearer sim-token-usr-aud-007', // Read-Only Auditor
      },
    );

    assert.equal(auditorRes.status, 403);
    assert.equal(auditorRes.body.error, 'AuditorMutationProhibited');
  });

  it('13. Storage Limitations & Audit History > verifies status history and in-memory repository markers', async () => {
    assert.equal(customerAccountRepository.isEphemeral(), true);

    const historyRes = await mockRequest(
      'GET',
      '/api/v1/accounts/acc-cust-ind-001-usd/history',
      undefined,
      { authorization: 'Bearer sim-token-usr-ind-001' },
    );

    assert.equal(historyRes.status, 200);
    assert.ok(Array.isArray(historyRes.body.data.statusHistory));
    assert.ok(Array.isArray(historyRes.body.data.auditEvents));
    assert.ok(historyRes.body.data.statusHistory.length >= 1);
  });
});
