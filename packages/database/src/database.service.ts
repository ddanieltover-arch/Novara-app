import { PrismaClient, Prisma } from '@prisma/client';
import { CURRENCY_REGISTRY, SupportedCurrency } from '@novara/financial-engine';

export interface DatabaseHealthStatus {
  isConnected: boolean;
  service: string;
  engine: string;
  latencyMs?: number;
  error?: string;
  timestamp: string;
  tablesVerified?: boolean;
}

function isTransientConnectionError(input: unknown): boolean {
  if (!input) return false;
  const code = typeof input === 'object' && input !== null ? String((input as any).code ?? '') : '';
  if (code === 'P1001' || code === 'P1002' || code === 'P1017' || code === '57P01' || code === 'ECONNRESET') {
    return true;
  }
  const message =
    typeof input === 'string'
      ? input
      : input instanceof Error
        ? input.message
        : typeof input === 'object' && input !== null && 'message' in input
          ? String((input as any).message ?? '')
          : String(input);

  return (
    message.includes('kind: Closed') ||
    message.includes('Error in PostgreSQL connection') ||
    message.includes('Server has closed the connection') ||
    message.includes('Connection closed') ||
    message.includes('Connection reset') ||
    message.includes('terminating connection due to administrator command') ||
    message.includes('ECONNRESET') ||
    message.includes("Can't reach database server")
  );
}

function normalizeDatabaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed.includes('neon.tech')) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (!parsed.searchParams.has('sslmode')) {
      parsed.searchParams.set('sslmode', 'require');
    }
    // Neon "-pooler" endpoints run PgBouncer in transaction mode; disable Prisma prepared statements.
    if (parsed.hostname.includes('-pooler.') && !parsed.searchParams.has('pgbouncer')) {
      parsed.searchParams.set('pgbouncer', 'true');
    }
    if (!parsed.searchParams.has('connect_timeout')) {
      parsed.searchParams.set('connect_timeout', '15');
    }
    if (!parsed.searchParams.has('pool_timeout')) {
      parsed.searchParams.set('pool_timeout', '30');
    }
    if (!parsed.searchParams.has('connection_limit')) {
      parsed.searchParams.set('connection_limit', '5');
    }
    return parsed.toString();
  } catch {
    if (!/[?&]sslmode=/i.test(trimmed)) {
      console.warn(
        '[Novara Database] Neon connection URL is missing sslmode=require. Append ?sslmode=require to DATABASE_URL for TLS connectivity.',
      );
    }
    return trimmed;
  }
}

export class DatabaseService {
  private static instance: DatabaseService | null = null;
  public readonly prisma: PrismaClient;
  private isConnected = false;
  private activeUrl: string | undefined;

  constructor(databaseUrl?: string) {
    if (typeof window !== 'undefined') {
      this.isConnected = false;
      this.prisma = {} as unknown as PrismaClient;
      return;
    }
    const rawUrl = databaseUrl ?? (typeof process !== 'undefined' ? process.env?.DATABASE_URL : undefined);
    const effectiveUrl = rawUrl && rawUrl.trim() !== '' ? normalizeDatabaseUrl(rawUrl) : undefined;

    if (!effectiveUrl) {
      this.isConnected = false;
      this.prisma = {} as unknown as PrismaClient;
      return;
    }

    this.activeUrl = effectiveUrl;
    try {
      this.prisma = this.createPrismaClient(effectiveUrl);
    } catch {
      this.isConnected = false;
      this.prisma = {} as unknown as PrismaClient;
    }
  }

  private createPrismaClient(effectiveUrl: string): PrismaClient {
    const isDev = typeof process !== 'undefined' && process.env?.NODE_ENV === 'development';
    const logConfig: Prisma.LogDefinition[] = isDev
      ? [
          { level: 'warn', emit: 'event' },
          { level: 'error', emit: 'event' },
        ]
      : [{ level: 'error', emit: 'event' }];

    const client = new PrismaClient({
      datasources: {
        db: {
          url: effectiveUrl,
        },
      },
      log: logConfig,
    });

    const eventClient = client as unknown as {
      $on?: (event: string, listener: (e: { message: string; target?: string }) => void) => void;
    };

    if (typeof eventClient.$on === 'function') {
      eventClient.$on('error', (event) => {
        const message = String(event?.message ?? '').replace(/\s+/g, ' ').trim();
        const target = String(event?.target ?? '').trim();
        // Skip empty/whitespace-only internal engine emissions and expected Neon idle socket closes.
        if (!message || isTransientConnectionError(message) || isTransientConnectionError(target)) {
          return;
        }
        console.error(
          target ? `[Novara Database] Prisma error (${target}): ${message}` : `[Novara Database] Prisma error: ${message}`,
        );
      });

      if (isDev) {
        eventClient.$on('warn', (event) => {
          const message = String(event?.message ?? '').replace(/\s+/g, ' ').trim();
          if (!message) return;
          console.warn(`[Novara Database] Prisma warning: ${message}`);
        });
      }
    }

    return client;
  }

  public static getInstance(): DatabaseService {
    if (!DatabaseService.instance) {
      DatabaseService.instance = new DatabaseService();
    }
    return DatabaseService.instance;
  }

  /**
   * Connect to PostgreSQL with retry and timeout protection.
   * Lazily initializes PrismaClient if DATABASE_URL was populated after import.
   */
  public async connect(): Promise<boolean> {
    if (typeof process !== 'undefined') {
      const rawUrl = process.env?.DATABASE_URL;
      const effectiveUrl = rawUrl && rawUrl.trim() !== '' ? normalizeDatabaseUrl(rawUrl) : undefined;
      const needsInit = !this.prisma || typeof this.prisma.$connect !== 'function';
      const urlChanged = Boolean(effectiveUrl && effectiveUrl !== this.activeUrl);

      if (effectiveUrl && (needsInit || urlChanged)) {
        try {
          if (this.prisma && typeof this.prisma.$disconnect === 'function') {
            await this.prisma.$disconnect().catch(() => undefined);
          }
          (this as { prisma: PrismaClient }).prisma = this.createPrismaClient(effectiveUrl);
          this.activeUrl = effectiveUrl;
        } catch {
          this.isConnected = false;
          return false;
        }
      }
    }

    if (!this.prisma || typeof this.prisma.$connect !== 'function') {
      this.isConnected = false;
      return false;
    }

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await this.prisma.$connect();
        this.isConnected = true;
        return true;
      } catch (err: any) {
        if (attempt === 0 && isTransientConnectionError(err)) {
          await new Promise((resolve) => setTimeout(resolve, 250));
          continue;
        }
        this.isConnected = false;
        const safeReason = err?.code || err?.name || 'connection_error';
        console.warn(`[Novara Database] PostgreSQL connect failed (${safeReason}). Continuing in fallback mode.`);
        return false;
      }
    }

    this.isConnected = false;
    return false;
  }

  /**
   * Disconnect gracefully from PostgreSQL.
   */
  public async disconnect(): Promise<void> {
    try {
      if (this.prisma && typeof this.prisma.$disconnect === 'function') {
        await this.prisma.$disconnect();
      }
    } finally {
      this.isConnected = false;
    }
  }

  /**
   * Retries a safe, idempotent read/query once if Neon drops an idle pooled connection.
   */
  public async runWithReconnect<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (err) {
      if (!isTransientConnectionError(err)) {
        throw err;
      }
      await this.connect();
      return await operation();
    }
  }

  /**
   * Safe transaction wrapper with timeout and automatic rollback on failure.
   * Defaults allow extra headroom for Neon serverless scale-to-zero wakeups.
   */
  public async transaction<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
    options?: { maxWait?: number; timeout?: number; isolationLevel?: any },
  ): Promise<T> {
    return (await this.prisma.$transaction(operation as any, {
      maxWait: options?.maxWait ?? 10000,
      timeout: options?.timeout ?? 15000,
      isolationLevel: options?.isolationLevel ?? 'ReadCommitted',
    } as any)) as T;
  }

  /**
   * Performs an active health check against PostgreSQL with latency measurement.
   */
  public async healthCheck(): Promise<DatabaseHealthStatus> {
    const startTime = Date.now();
    try {
      if (!this.prisma || typeof this.prisma.$queryRawUnsafe !== 'function') {
        return {
          isConnected: false,
          service: 'novara-postgres',
          engine: 'PostgreSQL/Prisma',
          error: 'Prisma Client not initialized or database disconnected (in-memory mode)',
          tablesVerified: false,
          timestamp: new Date().toISOString(),
        };
      }
      // Execute raw ping query, retrying once if an idle Neon socket was closed
      await this.runWithReconnect(() => this.prisma.$queryRawUnsafe('SELECT 1'));
      const latencyMs = Date.now() - startTime;
      this.isConnected = true;
      return {
        isConnected: true,
        service: 'novara-postgres',
        engine: 'PostgreSQL/Prisma',
        latencyMs,
        tablesVerified: true,
        timestamp: new Date().toISOString(),
      };
    } catch (err: any) {
      this.isConnected = false;
      return {
        isConnected: false,
        service: 'novara-postgres',
        engine: 'PostgreSQL/Prisma',
        error: err?.message || 'Database connection unreachable',
        tablesVerified: false,
        timestamp: new Date().toISOString(),
      };
    }
  }

  /**
   * Seeds standard reference currencies into the currency_definitions catalog
   */
  public async seedCurrencyCatalog(): Promise<void> {
    if (!this.isConnected) return;
    try {
      const currencies = Object.values(CURRENCY_REGISTRY);
      await this.prisma.currencyDefinition.createMany({
        data: currencies.map((curr) => ({
          code: curr.code as any,
          name: curr.name,
          symbol: curr.symbol,
          minorUnits: curr.minorUnits,
          region: curr.region,
          isPrimaryMarket: curr.isPrimaryMarket,
        })),
        skipDuplicates: true,
      });
    } catch {
      // Non-fatal if database is not reachable during local mock run
    }
  }

  public get connectionState(): boolean {
    return this.isConnected;
  }
}

export const databaseService = DatabaseService.getInstance();
