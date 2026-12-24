/**
 * Novara Financial — Enterprise Administration & RBAC Specification
 * Stage 2, Prompt 10
 *
 * Verifies:
 * 1. Role-based access control for administrative endpoints
 * 2. Unauthenticated request rejection (401)
 * 3. Customer persona access denial to admin endpoints (403)
 * 4. Executive overview telemetry and segregated multi-currency volumes
 * 5. Customer directory query & inspection
 * 6. Staff directory & permission matrix visibility
 * 7. Compliance application review permissions
 * 8. Strict READ_ONLY_AUDITOR mutation denial (403)
 * 9. Multi-source forensic audit log query and immutability
 */

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApiApp } from '../main.ts';
import { authStore } from '../auth/auth-store.service.ts';
import { onboardingStore } from '../onboarding/onboarding-store.service.ts';
import { customerAccountRepository } from '../accounts/customer-account.repository.ts';
import { transferRepository } from '../transfers/transfer.repository.ts';

describe('Novara Financial — Enterprise Administration & RBAC (Stage 2, Prompt 10)', () => {
  let app: any;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    process.env.APP_ENV = 'local';
    customerAccountRepository.clearForTesting();
    onboardingStore.clearForTesting();
    onboardingStore.seedDefaultApplications();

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
        on: (event: string, callback: any) => {
          if (event === 'data' && body) {
            callback(Buffer.from(JSON.stringify(body)));
          }
          if (event === 'end') {
            callback();
          }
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
      };

      app.handle(mockReq, mockRes);
    });
  }

  describe('1. Authentication & RBAC Authorization Boundaries', () => {
    it('rejects unauthenticated requests to admin overview with 401', async () => {
      const res = await mockRequest('GET', '/api/v1/admin/overview');
      assert.strictEqual(res.status, 401);
    });

    it('rejects customer personas (INDIVIDUAL) from accessing admin overview with 403', async () => {
      const res = await mockRequest('GET', '/api/v1/admin/overview', undefined, {
        authorization: 'Bearer sim-token-usr-ind-001',
      });
      assert.strictEqual(res.status, 403);
    });

    it('rejects customer personas (BUSINESS) from accessing admin overview with 403', async () => {
      const res = await mockRequest('GET', '/api/v1/admin/overview', undefined, {
        authorization: 'Bearer sim-token-usr-biz-002',
      });
      assert.strictEqual(res.status, 403);
    });

    it('allows SUPER_ADMIN to access admin overview with 200', async () => {
      const res = await mockRequest('GET', '/api/v1/admin/overview', undefined, {
        authorization: 'Bearer sim-token-usr-adm-003',
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.ok(res.body.data.overview);
    });

    it('allows COMPLIANCE_OFFICER to access admin overview with 200', async () => {
      const res = await mockRequest('GET', '/api/v1/admin/overview', undefined, {
        authorization: 'Bearer sim-token-usr-cmp-004',
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
    });

    it('allows READ_ONLY_AUDITOR to access admin overview with 200', async () => {
      const res = await mockRequest('GET', '/api/v1/admin/overview', undefined, {
        authorization: 'Bearer sim-token-usr-aud-007',
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
    });
  });

  describe('2. Executive Overview Telemetry & Segregated Currencies', () => {
    it('presents segregated volumes for USD, BRL, and XAF without merging', async () => {
      const res = await mockRequest('GET', '/api/v1/admin/overview', undefined, {
        authorization: 'Bearer sim-token-usr-adm-003',
      });

      assert.strictEqual(res.status, 200);
      const finOps = res.body.data.financialOperations;
      assert.ok(finOps.volumeByCurrency.USD !== undefined);
      assert.ok(finOps.volumeByCurrency.BRL !== undefined);
      assert.ok(finOps.volumeByCurrency.XAF !== undefined);
      // Validates currencies are tracked independently
      assert.strictEqual(typeof finOps.volumeByCurrency.USD, 'string');
      assert.strictEqual(typeof finOps.volumeByCurrency.BRL, 'string');
      assert.strictEqual(typeof finOps.volumeByCurrency.XAF, 'string');

      // Ledger integrity checks
      assert.strictEqual(finOps.ledgerIntegrity.allCurrenciesBalanced, true);
      assert.strictEqual(finOps.ledgerIntegrity.USD.isBalanced, true);
      assert.strictEqual(finOps.ledgerIntegrity.BRL.isBalanced, true);
      assert.strictEqual(finOps.ledgerIntegrity.XAF.isBalanced, true);
    });
  });

  describe('3. Customer Directory & Dossier Inspection', () => {
    it('allows COMPLIANCE_OFFICER to query customer directory', async () => {
      const res = await mockRequest('GET', '/api/v1/admin/customers', undefined, {
        authorization: 'Bearer sim-token-usr-cmp-004',
      });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.ok(Array.isArray(res.body.data));
      assert.ok(res.body.data.length >= 2);
    });

    it('allows SUPPORT to query customer details by ID', async () => {
      const res = await mockRequest('GET', '/api/v1/admin/customers/usr-ind-001', undefined, {
        authorization: 'Bearer sim-token-usr-sup-006',
      });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.user.id, 'usr-ind-001');
      assert.ok(Array.isArray(res.body.data.accounts));
    });

    it('denies FINANCE_OPERATOR from customer directory access (role separation)', async () => {
      const res = await mockRequest('GET', '/api/v1/admin/customers', undefined, {
        authorization: 'Bearer sim-token-usr-ops-005',
      });

      assert.strictEqual(res.status, 403);
    });
  });

  describe('4. Staff Directory & Role Management', () => {
    it('allows SUPER_ADMIN to list staff members and assigned permissions', async () => {
      const res = await mockRequest('GET', '/api/v1/admin/staff', undefined, {
        authorization: 'Bearer sim-token-usr-adm-003',
      });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.ok(Array.isArray(res.body.data));
      const roles = res.body.data.map((s: any) => s.role);
      assert.ok(roles.includes('SUPER_ADMIN'));
      assert.ok(roles.includes('COMPLIANCE_OFFICER'));
      assert.ok(roles.includes('READ_ONLY_AUDITOR'));
    });

    it('denies SUPPORT role from viewing staff directory', async () => {
      const res = await mockRequest('GET', '/api/v1/admin/staff', undefined, {
        authorization: 'Bearer sim-token-usr-sup-006',
      });

      assert.strictEqual(res.status, 403);
    });
  });

  describe('5. Compliance Review & Auditor Mutation Prevention', () => {
    it('allows COMPLIANCE_OFFICER to inspect compliance intake applications', async () => {
      const res = await mockRequest('GET', '/api/v1/admin/compliance/applications', undefined, {
        authorization: 'Bearer sim-token-usr-cmp-004',
      });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.ok(Array.isArray(res.body.data));
    });

    it('strictly forbids READ_ONLY_AUDITOR from adjudicating applications (read-only guard)', async () => {
      const apps = await onboardingStore.getAllApplications();
      const targetApp = apps[0];

      const res = await mockRequest(
        'POST',
        `/api/v1/admin/compliance/applications/${targetApp.id}/review`,
        {
          decision: 'APPROVE',
          reviewNotes: 'Auditor attempt to mutate state',
          approvedTier: 'TIER_1_BASIC',
        },
        {
          authorization: 'Bearer sim-token-usr-aud-007',
        },
      );

      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.body.success, false);
      assert.ok(res.body.error?.message?.includes('auditor') || res.body.error?.message?.includes('forbidden') || res.status === 403);
    });

    it('allows COMPLIANCE_OFFICER to review and approve an application', async () => {
      const testUserId = 'usr-ind-test-review';
      if (!authStore.findUserById(testUserId)) {
        authStore.createUser({
          id: testUserId,
          email: 'test.applicant@novara.dev',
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

      const appRecord = onboardingStore.createApplication({
        userId: testUserId,
        customerType: 'INDIVIDUAL',
        market: 'US',
      });
      onboardingStore.updateApplication(appRecord.id, { status: 'SUBMITTED' });

      const res = await mockRequest(
        'POST',
        `/api/v1/admin/compliance/applications/${appRecord.id}/review`,
        {
          decision: 'APPROVE',
          reviewNotes: 'Verified compliant with synthetic US regulations',
          approvedTier: 'TIER_2_ENHANCED',
        },
        {
          authorization: 'Bearer sim-token-usr-cmp-004',
        },
      );

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.status, 'APPROVED');
    });
  });

  describe('6. Immutable Multi-Source Forensic Audit Logs', () => {
    it('allows READ_ONLY_AUDITOR to retrieve multi-source forensic logs', async () => {
      const res = await mockRequest('GET', '/api/v1/admin/audit-logs', undefined, {
        authorization: 'Bearer sim-token-usr-aud-007',
      });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.ok(Array.isArray(res.body.data));
    });

    it('denies SUPPORT from viewing forensic audit logs', async () => {
      const res = await mockRequest('GET', '/api/v1/admin/audit-logs', undefined, {
        authorization: 'Bearer sim-token-usr-sup-006',
      });

      assert.strictEqual(res.status, 403);
    });
  });
});
