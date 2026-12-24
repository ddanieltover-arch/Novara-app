import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { HealthService } from './health.service.ts';

describe('Novara API — Health Service Operational Checks', () => {
  it('returns valid health status without exposing sensitive environment data', () => {
    const healthService = new HealthService();
    const status = healthService.getOperationalStatus();

    assert.equal(status.status, 'ok');
    assert.equal(status.service, 'novara-api');
    assert.equal(typeof status.timestamp, 'string');
    assert.equal(typeof status.uptimeSeconds, 'number');
    assert.ok(status.uptimeSeconds >= 0);

    const serialized = JSON.stringify(status);
    assert.ok(!serialized.includes('password'));
    assert.ok(!serialized.includes('secret'));
    assert.ok(!serialized.includes('DATABASE_URL'));
    assert.ok(!serialized.includes('key'));
  });
});
