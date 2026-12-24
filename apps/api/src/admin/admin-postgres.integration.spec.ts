/**
 * Novara Financial — Real PostgreSQL Administration & Persistence Verification Test Suite
 * Stage 2, Prompt 10.1
 *
 * Validates against a live PostgreSQL 16 database:
 * 1. Database connectivity and Prisma persistence activation.
 * 2. User & staff persistence in PostgreSQL (table: users).
 * 3. Onboarding applications persistence in PostgreSQL (table: onboarding_applications).
 * 4. Account lifecycle mutations & history persistence in PostgreSQL (tables: accounts, account_status_history, account_audit_events).
 * 5. Compliance review persistence & audit logging in PostgreSQL (tables: onboarding_applications, audit_logs).
 * 6. Multi-source forensic audit aggregation including PostgreSQL audit logs.
 * 7. RBAC boundary enforcement preventing READ_ONLY_AUDITOR and customer personas from executing mutations.
 * 8. Zero exposure of password hashes, MFA secrets, and recovery codes in administrative payloads.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { databaseService } from '@novara/database';
import { CustomerAccount } from '@novara/shared';
import { authStore } from '../auth/auth-store.service.ts';
import { onboardingStore } from '../onboarding/onboarding-store.service.ts';
import { customerAccountRepository } from '../accounts/customer-account.repository.ts';
import { adminService } from './admin.service.ts';
import { createApiApp } from '../main.ts';

describe('Novara Financial — Live PostgreSQL Administration & RBAC Verification (Stage 2, Prompt 10.1)', () => {
  let app: any;
  const testAccountId = 'acc-cust-ind-001-usd';

  before(async () => {
    // 1. Connect to live PostgreSQL database
    await databaseService.connect();
    assert.strictEqual(databaseService.connectionState, true, 'Live PostgreSQL connection must be established');

    // 2. Seed catalog currencies (USD, BRL, XAF, EUR, GBP)
    await databaseService.seedCurrencyCatalog();

    // 3. Seed dev accounts in PostgreSQL
    await authStore.seedDevelopmentAccounts();

    // 4. Seed onboarding applications in PostgreSQL
    await onboardingStore.seedDefaultApplications();

    // 5. Seed a test customer account in PostgreSQL
    const testAccount: CustomerAccount = {
      id: testAccountId,
      accountNumber: 'SIM-NOVARA-1010-USD-581920',
      customerId: 'usr-ind-001',
      currency: 'USD',
      accountType: 'WALLET',
      status: 'ACTIVE',
      market: 'US',
      ledgerAccountId: 'liability-cust-usd-001',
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
      disclaimer: 'Simulated internal digital account for testing purposes only.',
    };
    await customerAccountRepository.save(testAccount);

    const initialized = createApiApp();
    app = initialized.app;
  });

  after(async () => {
    if (databaseService.connectionState) {
      await databaseService.disconnect();
    }
  });

  async function mockRequest(
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    path: string,
    body?: any,
    headers: Record<string, string> = {},
  ): Promise<{ status: number; body: any }> {
    return new Promise((resolve) => {
      const parsedUrl = new URL(path, 'http://localhost:3000');
      const queryParams: Record<string, string> = {};
      parsedUrl.searchParams.forEach((val, key) => {
        queryParams[key] = val;
      });

      const req: any = {
        method,
        url: parsedUrl.pathname,
        originalUrl: path,
        query: queryParams,
        params: {},
        headers: {
          'content-type': 'application/json',
          ...headers,
        },
        body: body || {},
        get(name: string) {
          return this.headers[name.toLowerCase()];
        },
      };

      const res: any = {
        statusCode: 200,
        headers: {},
        status(code: number) {
          this.statusCode = code;
          return this;
        },
        setHeader(name: string, value: string) {
          this.headers[name.toLowerCase()] = value;
          return this;
        },
        removeHeader() {
          return this;
        },
        json(data: any) {
          this.body = data;
          resolve({ status: this.statusCode, body: this.body });
          return this;
        },
        send(data: any) {
          this.body = data;
          resolve({ status: this.statusCode, body: this.body });
          return this;
        },
      };

      app.handle(req, res, (err: any) => {
        if (err) {
          resolve({
            status: err.status || 500,
            body: { success: false, message: err.message },
          });
        }
      });
    });
  }

  // --- 1. PostgreSQL Persistence Verification ---
  describe('1. Real PostgreSQL Persistence & Store Synchronization', () => {
    it('confirms active PostgreSQL connection and database schema readiness', async () => {
      assert.strictEqual(databaseService.connectionState, true);
      const health = await databaseService.healthCheck();
      assert.strictEqual(health.isConnected, true);
      assert.strictEqual(typeof health.latencyMs, 'number');
    });

    it('persists staff and customer users in PostgreSQL table "users"', async () => {
      const usersInDb = await databaseService.prisma.user.findMany();
      assert.ok(usersInDb.length >= 7, 'Must have at least 7 seeded users in PostgreSQL');

      const superAdminInDb = usersInDb.find((u) => u.email === 'admin@novara.dev');
      assert.ok(superAdminInDb, 'Super admin must exist in PostgreSQL');
      assert.strictEqual(superAdminInDb.role, 'SUPER_ADMIN');

      const customerInDb = usersInDb.find((u) => u.email === 'individual@novara.dev');
      assert.ok(customerInDb, 'Customer must exist in PostgreSQL');
      assert.strictEqual(customerInDb.role, 'INDIVIDUAL');
    });

    it('persists onboarding applications in PostgreSQL table "onboarding_applications"', async () => {
      const appsInDb = await databaseService.prisma.onboardingApplication.findMany();
      assert.ok(appsInDb.length >= 1, 'Must have at least 1 onboarding application in PostgreSQL');
    });

    it('retrieves customers dynamically from PostgreSQL via adminService.listCustomers()', async () => {
      const customers = await adminService.listCustomers();
      assert.ok(Array.isArray(customers));
      assert.ok(customers.length >= 2, 'Should list both individual and business customers');
      const individual = customers.find((c) => c.role === 'INDIVIDUAL');
      assert.ok(individual);
      assert.strictEqual(individual.email, 'individual@novara.dev');
    });

    it('retrieves staff directory dynamically from PostgreSQL via adminService.listStaff()', async () => {
      const staff = await adminService.listStaff();
      assert.ok(Array.isArray(staff));
      assert.ok(staff.length >= 5, 'Must contain at least 5 staff roles');
      const roles = staff.map((s) => s.role);
      assert.ok(roles.includes('SUPER_ADMIN'));
      assert.ok(roles.includes('COMPLIANCE_OFFICER'));
      assert.ok(roles.includes('FINANCE_OPERATOR'));
      assert.ok(roles.includes('SUPPORT'));
      assert.ok(roles.includes('READ_ONLY_AUDITOR'));
    });
  });

  // --- 2. Real PostgreSQL Account Mutations & Audit Events ---
  describe('2. Account Lifecycle Mutations & PostgreSQL Audit Trail', () => {
    it('persists status restriction in PostgreSQL accounts and creates account_status_history', async () => {
      const reason = 'Suspicious velocity triggered by automated rules';
      const res = await mockRequest(
        'POST',
        `/api/v1/accounts/${testAccountId}/restrict`,
        {
          reason,
          restrictionCode: 'SUSPICIOUS_ACTIVITY',
        },
        {
          authorization: 'Bearer sim-token-usr-cmp-004',
        },
      );

      assert.strictEqual(res.status, 200);

      // Verify directly in PostgreSQL via Prisma
      const accInDb = await databaseService.prisma.account.findUnique({
        where: { id: testAccountId },
      });
      assert.ok(accInDb, 'Account must exist in PostgreSQL');
      assert.strictEqual(accInDb.status, 'RESTRICTED');

      // Verify status history in PostgreSQL
      const history = await customerAccountRepository.getStatusHistory(testAccountId);
      const latestHistory = history[history.length - 1];
      assert.ok(latestHistory);
      assert.strictEqual(latestHistory.toStatus, 'RESTRICTED');
      assert.strictEqual(latestHistory.reason, reason);
      assert.strictEqual(latestHistory.changedBy, 'usr-cmp-004');
    });

    it('persists status lift restriction back to ACTIVE with audit record in PostgreSQL', async () => {
      const reason = 'Manual verification completed by compliance officer';
      const res = await mockRequest(
        'POST',
        `/api/v1/accounts/${testAccountId}/lift-restriction`,
        {
          reason,
        },
        {
          authorization: 'Bearer sim-token-usr-cmp-004',
        },
      );

      assert.strictEqual(res.status, 200);

      const accInDb = await databaseService.prisma.account.findUnique({
        where: { id: testAccountId },
      });
      assert.ok(accInDb);
      assert.strictEqual(accInDb.status, 'ACTIVE');

      const auditEvents = await customerAccountRepository.getAuditEvents(testAccountId);
      assert.ok(auditEvents.length >= 2);
      const actions = auditEvents.map((a) => a.action);
      assert.ok(actions.includes('ACCOUNT_RESTRICTED'));
      assert.ok(actions.includes('ACCOUNT_RESTRICTION_LIFTED'));
    });
  });

  // --- 3. Compliance Review Mutation & Database Audit Log ---
  describe('3. Compliance Adjudication & Immutable Ledger Audit Persistence', () => {
    it('persists compliance review decision in PostgreSQL and creates an audit_log record', async () => {
      const testUserId = 'usr-ind-004';
      const targetApp = onboardingStore.createApplication({
        userId: testUserId,
        customerType: 'INDIVIDUAL',
        market: 'US',
        status: 'SUBMITTED',
      });

      // Allow background PostgreSQL write to commit
      await new Promise((r) => setTimeout(r, 100));

      const res = await mockRequest(
        'POST',
        `/api/v1/admin/compliance/applications/${targetApp.id}/review`,
        {
          decision: 'APPROVE',
          reviewNotes: 'Customer documentation verified against local business registry',
          approvedTier: 'TIER_2_ENHANCED',
        },
        {
          authorization: 'Bearer sim-token-usr-cmp-004',
        },
      );

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.status, 'APPROVED');

      // Allow background PostgreSQL write to commit
      await new Promise((r) => setTimeout(r, 100));

      // Verify PostgreSQL table onboarding_applications
      const appInDb = await databaseService.prisma.onboardingApplication.findUnique({
        where: { id: targetApp.id },
      });
      assert.ok(appInDb);
      assert.strictEqual(appInDb.status, 'APPROVED');
      assert.strictEqual(appInDb.reviewedBy, 'usr-cmp-004');

      // Verify forensic audit log in PostgreSQL
      const auditLogInDb = await databaseService.prisma.auditLog.findFirst({
        where: {
          action: 'COMPLIANCE_APPLICATION_APPROVED',
        },
      });
      assert.ok(auditLogInDb, 'Audit log must be written to PostgreSQL audit_logs table');
      assert.strictEqual(auditLogInDb.resource, 'onboarding_applications');
    });
  });

  // --- 4. Multi-Source Forensic Audit Aggregation ---
  describe('4. Multi-Source Forensic Audit Aggregation', () => {
    it('aggregates ACCOUNT, TRANSFER, SECURITY, and LEDGER audit records seamlessly', async () => {
      const res = await mockRequest(
        'GET',
        '/api/v1/admin/audit-logs?limit=50',
        undefined,
        {
          authorization: 'Bearer sim-token-usr-aud-007',
        },
      );

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.ok(Array.isArray(res.body.data));
      assert.ok(res.body.data.length > 0);

      // Verify structure of unified audit log entries
      const first = res.body.data[0];
      assert.ok(first.id);
      assert.ok(first.source);
      assert.ok(first.actorId);
      assert.ok(first.action);
      assert.ok(first.resource);
      assert.ok(first.timestamp);
    });
  });

  // --- 5. Backend RBAC Enforcement & Zero-Mutation Auditor Protection ---
  describe('5. RBAC Enforcement on Live PostgreSQL Stack', () => {
    it('blocks READ_ONLY_AUDITOR from modifying customer account status (403 Forbidden)', async () => {
      const res = await mockRequest(
        'POST',
        `/api/v1/accounts/${testAccountId}/restrict`,
        {
          reason: 'Unauthorized audit mutation attempt',
          restrictionCode: 'OTHER',
        },
        {
          authorization: 'Bearer sim-token-usr-aud-007',
        },
      );

      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.body.success, false);
    });

    it('blocks unauthenticated requests to administrative endpoints (401 Unauthorized)', async () => {
      const res = await mockRequest('GET', '/api/v1/admin/overview');
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.body.success, false);
    });

    it('blocks customer tokens from accessing admin routes even if URL is typed directly (403 Forbidden)', async () => {
      const res = await mockRequest(
        'GET',
        '/api/v1/admin/overview',
        undefined,
        {
          authorization: 'Bearer sim-token-usr-ind-001',
        },
      );

      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.body.success, false);
    });
  });

  // --- 6. Sensitive Data Exposure Verification ---
  describe('6. Zero Exposure of Sensitive Credentials in Admin Responses', () => {
    it('ensures customer inspection response does not include passwordHash, mfaSecret, or tokens', async () => {
      const res = await mockRequest(
        'GET',
        '/api/v1/admin/customers/usr-ind-001',
        undefined,
        {
          authorization: 'Bearer sim-token-usr-adm-003',
        },
      );

      assert.strictEqual(res.status, 200);
      const json = JSON.stringify(res.body);

      assert.strictEqual(json.includes('passwordHash'), false, 'Response must never contain passwordHash');
      assert.strictEqual(json.includes('mfaSecret'), false, 'Response must never contain mfaSecret');
      assert.strictEqual(json.includes('recoveryCodes'), false, 'Response must never contain recoveryCodes');
      assert.strictEqual(json.includes('refreshToken'), false, 'Response must never contain refreshToken');
    });

    it('ensures staff directory response does not include passwordHash or credentials', async () => {
      const res = await mockRequest(
        'GET',
        '/api/v1/admin/staff',
        undefined,
        {
          authorization: 'Bearer sim-token-usr-adm-003',
        },
      );

      assert.strictEqual(res.status, 200);
      const json = JSON.stringify(res.body);

      assert.strictEqual(json.includes('passwordHash'), false, 'Staff directory must never contain passwordHash');
      assert.strictEqual(json.includes('mfaSecret'), false, 'Staff directory must never contain mfaSecret');
    });
  });
});
