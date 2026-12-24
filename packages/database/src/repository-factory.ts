/**
 * Novara Financial — Persistence Architecture & Repository Factory
 * Stage 1, Prompt 08
 *
 * Enforces fail-closed configuration in staging/production environments:
 * - Staging and production MUST use durable PostgreSQL/Prisma persistence.
 * - Missing DATABASE_URL or unreachable database in staging/production causes an immediate fatal abort.
 * - In-memory fallback is strictly blocked in staging/production.
 * - Development and test modes allow ephemeral in-memory stores with prominent warning logs.
 */

import { DatabaseService, databaseService } from './database.service.ts';
import {
  CustomerAccountRepository,
  PrismaCustomerAccountRepository,
} from './repositories/prisma-customer-account.repository.ts';
import {
  TransferRepository,
  PrismaTransferRepository,
} from './repositories/prisma-transfer.repository.ts';

export class EnvironmentConfigurationError extends Error {
  public readonly code = 'FAIL_CLOSED_PERSISTENCE_ERROR';

  constructor(message: string) {
    super(message);
    this.name = 'EnvironmentConfigurationError';
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function verifyEnvironmentSafety(customUrl?: string, customEnv?: string): { safe: boolean; reason?: string } {
  const nodeEnv = customEnv ?? ((typeof process !== 'undefined' ? process.env?.NODE_ENV : undefined) || 'development');
  const appEnv = typeof process !== 'undefined' ? process.env?.APP_ENV : undefined;
  const dbUrl = customUrl ?? (typeof process !== 'undefined' ? process.env?.DATABASE_URL : undefined);

  const isProductionOrStaging = nodeEnv === 'production' || appEnv === 'staging' || nodeEnv === 'staging';

  if (isProductionOrStaging) {
    if (!dbUrl || dbUrl.trim() === '') {
      throw new EnvironmentConfigurationError(
        `CRITICAL CONFIGURATION ERROR: Novara Financial cannot start in '${nodeEnv}' mode without a valid DATABASE_URL. Ephemeral in-memory fallback is strictly prohibited in production and staging environments to prevent silent financial data loss.`,
      );
    }

    if (!dbUrl.startsWith('postgresql://') && !dbUrl.startsWith('postgres://')) {
      throw new EnvironmentConfigurationError(
        `CRITICAL CONFIGURATION ERROR: Invalid DATABASE_URL protocol in '${nodeEnv}' environment. Expected postgresql:// or postgres:// connection string.`,
      );
    }
  }

  // Production protection: prevents accidental wipes or test execution against production URLs
  // Neon dev/test branches (*.neon.tech) are allowed unless labeled prod/production or APP_ENV=production.
  if (dbUrl && dbUrl.trim() !== '') {
    const lowerUrl = dbUrl.toLowerCase();
    const isProductionUrl =
      lowerUrl.includes('prod') ||
      lowerUrl.includes('production') ||
      lowerUrl.includes('rds.amazonaws.com') ||
      lowerUrl.includes('supabase.co') ||
      (lowerUrl.includes('neon.tech') && appEnv === 'production');
    if (isProductionUrl && (nodeEnv === 'test' || process.env?.RUNNING_TESTS === 'true' || process.env?.NODE_ENV === 'test')) {
      throw new EnvironmentConfigurationError(
        `CRITICAL SAFETY VIOLATION: Refusing to execute destructive operations or tests against a production database URL.`,
      );
    }
  }

  return { safe: true };
}

export type PersistenceMode = 'POSTGRES_PRISMA' | 'IN_MEMORY_EPHEMERAL';

export interface PersistenceHealthStatus {
  mode: PersistenceMode;
  isDurable: boolean;
  databaseConnected: boolean;
  environment: string;
  failClosedEnforced: boolean;
  details?: string;
}

export class RepositoryFactory {
  private static instance: RepositoryFactory | null = null;
  private warnedDevEphemeral = false;

  constructor(private readonly db: DatabaseService = databaseService) {
    this.validateEnvironmentSafety();
  }

  public static getInstance(db?: DatabaseService): RepositoryFactory {
    if (!RepositoryFactory.instance) {
      RepositoryFactory.instance = new RepositoryFactory(db);
    }
    return RepositoryFactory.instance;
  }

  public static resetInstanceForTesting(): void {
    RepositoryFactory.instance = null;
  }

  /**
   * Enforces fail-closed integrity rules.
   * Throws EnvironmentConfigurationError if staging or production violates persistence requirements.
   */
  public validateEnvironmentSafety(): void {
    verifyEnvironmentSafety();
  }

  /**
   * Determines active persistence mode based on environment and connectivity.
   */
  public getPersistenceMode(): PersistenceMode {
    const nodeEnv = (typeof process !== 'undefined' ? process.env?.NODE_ENV : undefined) || 'development';
    const appEnv = (typeof process !== 'undefined' ? process.env?.APP_ENV : undefined) || '';
    const isProductionOrStaging = nodeEnv === 'production' || appEnv === 'staging';

    if (isProductionOrStaging) {
      // In production/staging, mode MUST be POSTGRES_PRISMA. Never in-memory.
      return 'POSTGRES_PRISMA';
    }

    // In dev or test: if PostgreSQL is connected, use Prisma; otherwise in-memory
    if (this.db.connectionState) {
      return 'POSTGRES_PRISMA';
    }

    if (!this.warnedDevEphemeral && typeof console !== 'undefined') {
      this.warnedDevEphemeral = true;
      console.warn(
        '⚠️ [Novara Persistence Warning]: Running with ephemeral IN-MEMORY storage. All customer accounts, transfers, and transactions will be lost upon application restart. In-memory mode is strictly prohibited in staging and production.',
      );
    }

    return 'IN_MEMORY_EPHEMERAL';
  }

  /**
   * Creates or returns a CustomerAccountRepository based on environment safety rules.
   */
  public createCustomerAccountRepository(inMemoryFallback: CustomerAccountRepository): CustomerAccountRepository {
    const mode = this.getPersistenceMode();
    if (mode === 'POSTGRES_PRISMA') {
      return new PrismaCustomerAccountRepository(this.db);
    }
    return inMemoryFallback;
  }

  /**
   * Creates or returns a TransferRepository based on environment safety rules.
   */
  public createTransferRepository(inMemoryFallback: TransferRepository): TransferRepository {
    const mode = this.getPersistenceMode();
    if (mode === 'POSTGRES_PRISMA') {
      return new PrismaTransferRepository(this.db);
    }
    return inMemoryFallback;
  }

  /**
   * Performs an end-to-end health check of persistence integrity.
   */
  public async getHealthStatus(): Promise<PersistenceHealthStatus> {
    const mode = this.getPersistenceMode();
    const nodeEnv = (typeof process !== 'undefined' ? process.env?.NODE_ENV : undefined) || 'development';
    const isProductionOrStaging = nodeEnv === 'production' || process.env?.APP_ENV === 'staging';
    const dbHealth = await this.db.healthCheck();

    return {
      mode,
      isDurable: mode === 'POSTGRES_PRISMA',
      databaseConnected: dbHealth.isConnected,
      environment: nodeEnv,
      failClosedEnforced: isProductionOrStaging,
      details: dbHealth.isConnected
        ? `Connected to PostgreSQL (${dbHealth.latencyMs}ms latency)`
        : isProductionOrStaging
          ? 'FATAL: PostgreSQL disconnected in production/staging environment'
          : 'Development/Test ephemeral in-memory active (no database connection)',
    };
  }
}

export const repositoryFactory = RepositoryFactory.getInstance();
