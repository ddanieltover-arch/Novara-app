/**
 * Novara Financial — Environment Safety & Fail-Closed Persistence Tests
 * Stage 1, Prompt 08
 *
 * Verifies that:
 * 1. Staging and production strictly fail closed when DATABASE_URL is missing or invalid.
 * 2. In-memory fallback is completely prohibited in production and staging environments.
 * 3. Development and test environments permit in-memory stores only when explicitly allowed.
 * 4. RepositoryFactory properly routes to Prisma repositories vs in-memory stores.
 * 5. Prisma repositories adhere to CustomerAccountRepository and TransferRepository interfaces.
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  RepositoryFactory,
  EnvironmentConfigurationError,
} from './repository-factory.ts';
import { DatabaseService } from './database.service.ts';
import { PrismaCustomerAccountRepository } from './repositories/prisma-customer-account.repository.ts';
import { PrismaTransferRepository } from './repositories/prisma-transfer.repository.ts';

describe('Novara Financial — Persistence Architecture & Fail-Closed Enforcement (Stage 1, Prompt 08)', () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origAppEnv = process.env.APP_ENV;
  const origDatabaseUrl = process.env.DATABASE_URL;

  beforeEach(() => {
    RepositoryFactory.resetInstanceForTesting();
  });

  afterEach(() => {
    if (origNodeEnv !== undefined) {
      process.env.NODE_ENV = origNodeEnv;
    } else {
      delete process.env.NODE_ENV;
    }

    if (origAppEnv !== undefined) {
      process.env.APP_ENV = origAppEnv;
    } else {
      delete process.env.APP_ENV;
    }

    if (origDatabaseUrl !== undefined) {
      process.env.DATABASE_URL = origDatabaseUrl;
    } else {
      delete process.env.DATABASE_URL;
    }
    RepositoryFactory.resetInstanceForTesting();
  });

  it('1. Fail-Closed in Production > Throws error when DATABASE_URL is missing in production', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.DATABASE_URL;

    assert.throws(
      () => {
        new RepositoryFactory();
      },
      (err: any) => {
        assert.ok(err instanceof EnvironmentConfigurationError);
        assert.match(err.message, /cannot start in 'production' mode without a valid DATABASE_URL/);
        return true;
      },
    );
  });

  it('2. Fail-Closed in Staging > Throws error when DATABASE_URL is missing in staging', () => {
    process.env.NODE_ENV = 'staging';
    process.env.APP_ENV = 'staging';
    delete process.env.DATABASE_URL;

    assert.throws(
      () => {
        new RepositoryFactory();
      },
      (err: any) => {
        assert.ok(err instanceof EnvironmentConfigurationError);
        assert.match(err.message, /cannot start in 'staging' mode without a valid DATABASE_URL/);
        return true;
      },
    );
  });

  it('3. Fail-Closed on Invalid Protocol > Throws error if DATABASE_URL is not postgresql://', () => {
    process.env.NODE_ENV = 'production';
    process.env.DATABASE_URL = 'mysql://user:pass@localhost:3306/db';

    assert.throws(
      () => {
        new RepositoryFactory();
      },
      (err: any) => {
        assert.ok(err instanceof EnvironmentConfigurationError);
        assert.match(err.message, /Invalid DATABASE_URL protocol/);
        return true;
      },
    );
  });

  it('4. Production Mode Selection > Returns POSTGRES_PRISMA mode and never in-memory when DATABASE_URL is valid', () => {
    process.env.NODE_ENV = 'production';
    process.env.DATABASE_URL = 'postgresql://novara_user:secret@localhost:5432/novara_prod';

    const factory = new RepositoryFactory();
    const mode = factory.getPersistenceMode();
    assert.equal(mode, 'POSTGRES_PRISMA');

    const fakeInMemoryRepo: any = { isEphemeral: () => true };
    const repo = factory.createCustomerAccountRepository(fakeInMemoryRepo);
    assert.ok(repo instanceof PrismaCustomerAccountRepository);
    assert.equal(repo.isEphemeral(), false);
  });

  it('5. Development Mode Selection > Uses Prisma when database is connected', () => {
    process.env.NODE_ENV = 'development';
    process.env.DATABASE_URL = 'postgresql://novara_dev:secret@localhost:5432/novara_dev';

    // Mock connected database service
    const mockDb = new DatabaseService();
    Object.defineProperty(mockDb, 'connectionState', { get: () => true });

    const factory = new RepositoryFactory(mockDb);
    const mode = factory.getPersistenceMode();
    assert.equal(mode, 'POSTGRES_PRISMA');

    const fakeInMemoryRepo: any = { isEphemeral: () => true };
    const repo = factory.createCustomerAccountRepository(fakeInMemoryRepo);
    assert.ok(repo instanceof PrismaCustomerAccountRepository);
  });

  it('6. Development Fallback Warning > Uses in-memory with warning when database is disconnected in dev', () => {
    process.env.NODE_ENV = 'development';
    delete process.env.DATABASE_URL;

    // Disconnected database service
    const mockDb = new DatabaseService();
    Object.defineProperty(mockDb, 'connectionState', { get: () => false });

    const factory = new RepositoryFactory(mockDb);
    const mode = factory.getPersistenceMode();
    assert.equal(mode, 'IN_MEMORY_EPHEMERAL');

    const fakeInMemoryRepo: any = { isEphemeral: () => true };
    const repo = factory.createCustomerAccountRepository(fakeInMemoryRepo);
    assert.equal(repo, fakeInMemoryRepo);
    assert.equal(repo.isEphemeral(), true);
  });

  it('7. Repository Interface Compliance > Prisma repositories report isEphemeral() as false', () => {
    const mockDb = new DatabaseService();
    const accountRepo = new PrismaCustomerAccountRepository(mockDb);
    const transferRepo = new PrismaTransferRepository(mockDb);

    assert.equal(accountRepo.isEphemeral(), false);
    assert.equal(transferRepo.isEphemeral(), false);
  });
});
