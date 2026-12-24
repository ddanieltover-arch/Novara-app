import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApiApp } from '../main.ts';
import { ledgerStore, ledgerPostingService } from '@novara/database';

describe('Novara Financial — Ledger API & RBAC Controller Tests (Stage 1, Prompt 05)', () => {
  let app: any;

  beforeEach(() => {
    ledgerStore.resetForTesting();
    const appInstance = createApiApp({ isStandalone: true });
    app = appInstance.app;
  });

  async function mockRequest(
    method: string,
    url: string,
    body?: any,
    headers: Record<string, string> = {},
  ): Promise<{ status: number; body: any; headers: Record<string, string> }> {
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
      const resHeaders: Record<string, string> = {};
      let responseBody: any = null;

      const mockRes: any = {
        statusCode: 200,
        status(code: number) {
          statusCode = code;
          this.statusCode = code;
          return this;
        },
        setHeader(name: string, value: string) {
          resHeaders[name.toLowerCase()] = value;
          return this;
        },
        getHeader(name: string) {
          return resHeaders[name.toLowerCase()];
        },
        removeHeader(name: string) {
          delete resHeaders[name.toLowerCase()];
        },
        json(data: any) {
          responseBody = data;
          resolve({ status: statusCode, body: responseBody, headers: resHeaders });
          return this;
        },
        send(data: any) {
          responseBody = data;
          resolve({ status: statusCode, body: responseBody, headers: resHeaders });
          return this;
        },
        end() {
          resolve({ status: statusCode, body: responseBody, headers: resHeaders });
          return this;
        },
        on(_event: string, _callback: Function) {
          return this;
        },
      };

      app.handle(mockReq, mockRes, () => {
        resolve({ status: statusCode, body: responseBody, headers: resHeaders });
      });
    });
  }

  it('1. Ledger Posting Authorization > allows FINANCE_OPERATOR to post balanced journal entry', async () => {
    const res = await mockRequest(
      'POST',
      '/api/v1/ledger/journal-entries',
      {
        idempotencyKey: `api-post-${Date.now()}`,
        source: 'INITIAL_DEPOSIT',
        description: 'Initial customer treasury deposit',
        correlationId: 'corr-api-01',
        lines: [
          {
            ledgerAccountId: 'asset-clearing-usd',
            direction: 'DEBIT',
            amount: '3000.0000',
            currency: 'USD',
          },
          {
            ledgerAccountId: 'liability-cust-usd',
            direction: 'CREDIT',
            amount: '3000.0000',
            currency: 'USD',
          },
        ],
      },
      {
        authorization: 'Bearer sim-token-usr-ops-005', // FINANCE_OPERATOR
      },
    );

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.status, 'POSTED');
    assert.equal(res.body.data.balancesByCurrency.USD.isBalanced, true);
  });

  it('2. Unauthorized Posting Rejection > rejects posting when unauthenticated or lacking role', async () => {
    // Unauthenticated
    const unauthRes = await mockRequest('POST', '/api/v1/ledger/journal-entries', {
      idempotencyKey: 'unauth-key',
      source: 'DOMESTIC_TRANSFER',
      description: 'Attempt',
      correlationId: 'c1',
      lines: [],
    });
    assert.equal(unauthRes.status, 401);

    // INDIVIDUAL role attempt
    const customerRes = await mockRequest(
      'POST',
      '/api/v1/ledger/journal-entries',
      {
        idempotencyKey: 'cust-post-key',
        source: 'DOMESTIC_TRANSFER',
        description: 'Customer trying to post journal',
        correlationId: 'c2',
        lines: [],
      },
      {
        authorization: 'Bearer sim-token-usr-ind-001', // INDIVIDUAL
      },
    );
    assert.equal(customerRes.status, 403);
  });

  it('3. Auditor Read-Only Enforcement > strictly blocks READ_ONLY_AUDITOR from posting or reversing', async () => {
    const auditorPostRes = await mockRequest(
      'POST',
      '/api/v1/ledger/journal-entries',
      {
        idempotencyKey: `auditor-post-${Date.now()}`,
        source: 'ADJUSTMENT',
        description: 'Auditor unauthorized mutation',
        correlationId: 'corr-aud-1',
        lines: [
          { ledgerAccountId: 'asset-clearing-usd', direction: 'DEBIT', amount: '10.0000', currency: 'USD' },
          { ledgerAccountId: 'liability-cust-usd', direction: 'CREDIT', amount: '10.0000', currency: 'USD' },
        ],
      },
      {
        authorization: 'Bearer sim-token-usr-aud-007', // READ_ONLY_AUDITOR
      },
    );

    assert.equal(auditorPostRes.status, 403);
    assert.equal(auditorPostRes.body.error, 'AuditorMutationProhibited');
  });

  it('4. Reversal Workflow > permits FINANCE_OPERATOR to reverse posted entry', async () => {
    // Create an entry first
    const postRes = await mockRequest(
      'POST',
      '/api/v1/ledger/journal-entries',
      {
        idempotencyKey: `api-rev-orig-${Date.now()}`,
        source: 'DOMESTIC_TRANSFER',
        description: 'Transfer to be reversed',
        correlationId: 'corr-rev-01',
        lines: [
          { ledgerAccountId: 'liability-cust-usd', direction: 'DEBIT', amount: '120.0000', currency: 'USD' },
          { ledgerAccountId: 'asset-clearing-usd', direction: 'CREDIT', amount: '120.0000', currency: 'USD' },
        ],
      },
      { authorization: 'Bearer sim-token-usr-ops-005' },
    );
    assert.equal(postRes.status, 201);
    const entryId = postRes.body.data.id;

    // Execute reversal
    const revRes = await mockRequest(
      'POST',
      `/api/v1/ledger/journal-entries/${entryId}/reverse`,
      {
        reason: 'Customer cancelled transaction before settlement',
      },
      { authorization: 'Bearer sim-token-usr-ops-005' },
    );

    assert.equal(revRes.status, 200);
    assert.equal(revRes.body.success, true);
    assert.equal(revRes.body.data.original.status, 'REVERSED');
    assert.equal(revRes.body.data.reversal.status, 'POSTED');
  });

  it('5. Direct Balance Editing Prohibition > strictly blocks mutative requests to balance endpoint', async () => {
    const res = await mockRequest(
      'POST',
      '/api/v1/ledger/accounts/asset-clearing-usd/balance',
      { balance: '9999999.00' },
      { authorization: 'Bearer sim-token-usr-adm-003' }, // Even SUPER_ADMIN cannot edit balance directly!
    );

    assert.equal(res.status, 403);
    assert.equal(res.body.error, 'UnrestrictedBalanceModificationProhibited');
  });

  it('6. Trial Balance Report Endpoint > allows compliance and auditor staff to query trial balance', async () => {
    const res = await mockRequest('GET', '/api/v1/ledger/reports/trial-balance?currency=USD', null, {
      authorization: 'Bearer sim-token-usr-aud-007', // READ_ONLY_AUDITOR can read reports
    });

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.currency, 'USD');
    assert.equal(res.body.data.isBalanced, true);
  });

  it('7. Customer Ownership Isolation > restricts customer access to their own customer-linked accounts', async () => {
    // Create customer account for usr-ind-001
    ledgerStore.createAccount({
      accountNumber: '2010-USD-CUST01',
      name: 'Wallet Cust 1',
      type: 'LIABILITY',
      currency: 'USD',
      customerAccountId: 'acc-cust-usr-ind-001-usd',
    });

    // Customer usr-ind-001 accesses their own account balance -> allowed
    const ownRes = await mockRequest('GET', '/api/v1/ledger/accounts/2010-USD-CUST01/balance', null, {
      authorization: 'Bearer sim-token-usr-ind-001',
    });
    // Note: lookup by account id (the id assigned)
    const acc = ledgerStore.findAccountByNumber('2010-USD-CUST01')!;
    const ownResWithId = await mockRequest('GET', `/api/v1/ledger/accounts/${acc.id}/balance`, null, {
      authorization: 'Bearer sim-token-usr-ind-001',
    });
    assert.equal(ownResWithId.status, 200);

    // Another customer (usr-biz-002) attempts to access usr-ind-001 account balance -> rejected 403
    const foreignRes = await mockRequest('GET', `/api/v1/ledger/accounts/${acc.id}/balance`, null, {
      authorization: 'Bearer sim-token-usr-biz-002',
    });
    assert.equal(foreignRes.status, 403);
  });

  it('8. Reversal & Audit History Endpoints > tracks journal reversals and forensic audit logs', async () => {
    // Post an entry
    const postRes = await mockRequest(
      'POST',
      '/api/v1/ledger/journal-entries',
      {
        idempotencyKey: `api-audit-orig-${Date.now()}`,
        source: 'DOMESTIC_TRANSFER',
        description: 'Audited domestic payment',
        correlationId: 'corr-audit-01',
        lines: [
          { ledgerAccountId: 'liability-cust-usd', direction: 'DEBIT', amount: '50.0000', currency: 'USD' },
          { ledgerAccountId: 'asset-clearing-usd', direction: 'CREDIT', amount: '50.0000', currency: 'USD' },
        ],
      },
      { authorization: 'Bearer sim-token-usr-ops-005' },
    );
    assert.equal(postRes.status, 201);
    const entryId = postRes.body.data.id;

    // Reverse it
    await mockRequest(
      'POST',
      `/api/v1/ledger/journal-entries/${entryId}/reverse`,
      { reason: 'Duplicate charge reversal' },
      { authorization: 'Bearer sim-token-usr-ops-005' },
    );

    // Query reversal history
    const revHistRes = await mockRequest('GET', `/api/v1/ledger/journal-entries/${entryId}/reversals`, null, {
      authorization: 'Bearer sim-token-usr-aud-007',
    });
    assert.equal(revHistRes.status, 200);
    assert.equal(revHistRes.body.data.original.status, 'REVERSED');
    assert.equal(revHistRes.body.data.reversals.length >= 1, true);

    // Query audit history
    const auditRes = await mockRequest('GET', '/api/v1/ledger/reports/audit-history?limit=10', null, {
      authorization: 'Bearer sim-token-usr-aud-007',
    });
    assert.equal(auditRes.status, 200);
    assert.ok(Array.isArray(auditRes.body.data));
    assert.ok(auditRes.body.data.length > 0);
  });

  it('9. Simulated Token Rejection in Production > strictly blocks simulated bearer tokens outside dev', async () => {
    const originalEnv = process.env.NODE_ENV;
    const originalAppEnv = process.env.APP_ENV;
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.APP_ENV;

      const res = await mockRequest(
        'GET',
        '/api/v1/ledger/accounts',
        null,
        { authorization: 'Bearer sim-token-usr-ops-005' },
      );

      assert.equal(res.status, 401);
      assert.equal(res.body.error, 'UnauthorizedSimulatedTokenProhibited');
    } finally {
      process.env.NODE_ENV = originalEnv;
      if (originalAppEnv !== undefined) {
        process.env.APP_ENV = originalAppEnv;
      } else {
        delete process.env.APP_ENV;
      }
    }
  });
});
