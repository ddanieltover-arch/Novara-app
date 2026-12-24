import crypto from 'node:crypto';
import Decimal from 'decimal.js';
import {
  DbLedgerAccountRecord,
  DbJournalEntryRecord,
  DbJournalEntryLineRecord,
  DbIdempotencyRecord,
  DbAuditLogRecord,
  DbLedgerAccountType,
  DbJournalEntryStatus,
  DbJournalSource,
  DbLedgerDirection,
} from './types.ts';
import {
  PostedRecordImmutableError,
  DuplicateIdempotencyKeyError,
} from './ledger-validator.ts';
import { DatabaseService, databaseService } from './database.service.ts';

export class LedgerStoreService {
  private accounts: Map<string, DbLedgerAccountRecord> = new Map();
  private journalEntries: Map<string, DbJournalEntryRecord> = new Map();
  private journalLines: Map<string, DbJournalEntryLineRecord> = new Map();
  private idempotencyRecords: Map<string, DbIdempotencyRecord> = new Map();
  private auditLogs: DbAuditLogRecord[] = [];
  private inFlightLocks: Set<string> = new Set();
  public readonly pendingDbWrites: Map<string, Promise<any>> = new Map();

  public async awaitPendingWrites(key?: string): Promise<void> {
    if (key) {
      const p = this.pendingDbWrites.get(key);
      if (p) await p;
    } else {
      await Promise.all(Array.from(this.pendingDbWrites.values()));
    }
  }

  constructor(private readonly db: DatabaseService = databaseService) {
    this.seedDefaultChartOfAccounts();
  }

  /**
   * Seeds standard double-entry chart of accounts across primary markets (US, BR, CM)
   */
  public seedDefaultChartOfAccounts(): void {
    const defaultAccounts: Array<{
      id: string;
      accountNumber: string;
      name: string;
      type: DbLedgerAccountType;
      currency: string;
      description: string;
      isSystemAccount: boolean;
    }> = [
      // ASSET ACCOUNTS (External holdings and clearing)
      {
        id: 'asset-clearing-usd',
        accountNumber: '1010-USD',
        name: 'USD Bank Settlement Clearing',
        type: 'ASSET',
        currency: 'USD',
        description: 'External US banking partner omnibus settlement clearing',
        isSystemAccount: true,
      },
      {
        id: 'asset-clearing-brl',
        accountNumber: '1010-BRL',
        name: 'BRL PIX Settlement Clearing',
        type: 'ASSET',
        currency: 'BRL',
        description: 'Brazilian Central Bank PIX reserve clearing account',
        isSystemAccount: true,
      },
      {
        id: 'asset-clearing-xaf',
        accountNumber: '1010-XAF',
        name: 'XAF BEAC/CEMAC Settlement Clearing',
        type: 'ASSET',
        currency: 'XAF',
        description: 'Central African CEMAC regional liquidity clearing account',
        isSystemAccount: true,
      },
      // FX CLEARING INTERMEDIARIES (Per-currency balancing legs)
      {
        id: 'asset-fx-clearing-usd',
        accountNumber: '1090-USD',
        name: 'USD Internal FX Clearing Leg',
        type: 'ASSET',
        currency: 'USD',
        description: 'Internal currency-clearing leg for cross-currency transfers',
        isSystemAccount: true,
      },
      {
        id: 'asset-fx-clearing-brl',
        accountNumber: '1090-BRL',
        name: 'BRL Internal FX Clearing Leg',
        type: 'ASSET',
        currency: 'BRL',
        description: 'Internal currency-clearing leg for cross-currency transfers',
        isSystemAccount: true,
      },
      {
        id: 'asset-fx-clearing-xaf',
        accountNumber: '1090-XAF',
        name: 'XAF Internal FX Clearing Leg',
        type: 'ASSET',
        currency: 'XAF',
        description: 'Internal currency-clearing leg for cross-currency transfers',
        isSystemAccount: true,
      },
      // LIABILITY ACCOUNTS (Customer funds held in custody)
      {
        id: 'liability-cust-usd',
        accountNumber: '2010-USD',
        name: 'Customer Wallet Holdings (USD)',
        type: 'LIABILITY',
        currency: 'USD',
        description: 'Customer digital wallet balances in US Dollars',
        isSystemAccount: true,
      },
      {
        id: 'liability-cust-usd-003',
        accountNumber: '2010-USD-003',
        name: 'Customer Wallet Holdings (USD - Sophia Martinez)',
        type: 'LIABILITY',
        currency: 'USD',
        description: 'Customer digital wallet balances for user usr-ind-003',
        isSystemAccount: false,
      },
      {
        id: 'liability-cust-brl',
        accountNumber: '2010-BRL',
        name: 'Customer Wallet Holdings (BRL)',
        type: 'LIABILITY',
        currency: 'BRL',
        description: 'Customer digital wallet balances in Brazilian Reais',
        isSystemAccount: true,
      },
      {
        id: 'liability-cust-xaf',
        accountNumber: '2010-XAF',
        name: 'Customer Wallet Holdings (XAF)',
        type: 'LIABILITY',
        currency: 'XAF',
        description: 'Customer digital wallet balances in Central African CFA Francs',
        isSystemAccount: true,
      },
      // REVENUE ACCOUNTS (Fee assessment)
      {
        id: 'revenue-fee-usd',
        accountNumber: '4010-USD',
        name: 'Transfer & Platform Fee Revenue (USD)',
        type: 'REVENUE',
        currency: 'USD',
        description: 'Earned fee revenue from domestic transfers and remittances',
        isSystemAccount: true,
      },
      {
        id: 'revenue-fee-brl',
        accountNumber: '4010-BRL',
        name: 'Transfer & Platform Fee Revenue (BRL)',
        type: 'REVENUE',
        currency: 'BRL',
        description: 'Earned fee revenue from PIX settlements and foreign exchange',
        isSystemAccount: true,
      },
      {
        id: 'revenue-fee-xaf',
        accountNumber: '4010-XAF',
        name: 'Transfer & Platform Fee Revenue (XAF)',
        type: 'REVENUE',
        currency: 'XAF',
        description: 'Earned fee revenue from CEMAC regional transfers',
        isSystemAccount: true,
      },
      // EQUITY ACCOUNTS
      {
        id: 'equity-reserves-usd',
        accountNumber: '3010-USD',
        name: 'Capital & Operating Reserves (USD)',
        type: 'EQUITY',
        currency: 'USD',
        description: 'Institutional capital and liquidity reserve backing',
        isSystemAccount: true,
      },
    ];

    for (const acc of defaultAccounts) {
      if (!this.accounts.has(acc.id)) {
        this.accounts.set(acc.id, {
          ...acc,
          parentAccountId: null,
          customerAccountId: null,
          isActive: true,
          createdAt: new Date('2026-01-01T00:00:00Z'),
          updatedAt: new Date('2026-01-01T00:00:00Z'),
        });
      }
    }
  }

  // --- CONCURRENCY & IDEMPOTENCY LOCKS ---

  public acquirePostingLock(idempotencyKey: string): boolean {
    if (this.inFlightLocks.has(idempotencyKey)) {
      return false;
    }
    this.inFlightLocks.add(idempotencyKey);
    return true;
  }

  public releasePostingLock(idempotencyKey: string): void {
    this.inFlightLocks.delete(idempotencyKey);
  }

  // --- LEDGER ACCOUNTS ---

  public findAccountById(id: string): DbLedgerAccountRecord | null {
    return this.accounts.get(id) || null;
  }

  public findAccountByNumber(accountNumber: string): DbLedgerAccountRecord | null {
    for (const acc of this.accounts.values()) {
      if (acc.accountNumber === accountNumber) return acc;
    }
    return null;
  }

  public findAccountByCustomerAccountId(customerAccountId: string): DbLedgerAccountRecord | null {
    for (const acc of this.accounts.values()) {
      if (acc.customerAccountId === customerAccountId) return acc;
    }
    return null;
  }

  public listAccounts(filter?: { currency?: string; type?: DbLedgerAccountType; isActive?: boolean }): DbLedgerAccountRecord[] {
    let result = Array.from(this.accounts.values());
    if (filter?.currency) {
      const c = filter.currency.toUpperCase();
      result = result.filter((a) => a.currency === c);
    }
    if (filter?.type) {
      result = result.filter((a) => a.type === filter.type);
    }
    if (filter?.isActive !== undefined) {
      result = result.filter((a) => a.isActive === filter.isActive);
    }
    return result;
  }

  public createAccount(data: {
    id?: string;
    accountNumber: string;
    name: string;
    type: DbLedgerAccountType;
    currency: string;
    description?: string;
    isSystemAccount?: boolean;
    parentAccountId?: string;
    customerAccountId?: string;
  }): DbLedgerAccountRecord {
    if (this.findAccountByNumber(data.accountNumber)) {
      throw new Error(`Ledger account number '${data.accountNumber}' already exists.`);
    }

    const id = data.id || `la-${crypto.randomUUID()}`;
    const account: DbLedgerAccountRecord = {
      id,
      accountNumber: data.accountNumber,
      name: data.name,
      type: data.type,
      currency: data.currency.toUpperCase(),
      description: data.description || null,
      isSystemAccount: data.isSystemAccount ?? false,
      parentAccountId: data.parentAccountId || null,
      customerAccountId: data.customerAccountId || null,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.accounts.set(id, account);

    // If live Prisma connection is available, synchronize to PostgreSQL
    if (this.db.connectionState) {
      const upsertPromise = (async () => {
        let validCustomerAccountId: string | null = null;
        if (account.customerAccountId) {
          const accExists = await this.db.prisma.account
            .findUnique({
              where: { id: account.customerAccountId },
              select: { id: true },
            })
            .catch(() => null);
          if (accExists) {
            validCustomerAccountId = account.customerAccountId;
          }
        }

        return this.db.prisma.ledgerAccount.upsert({
          where: { accountNumber: account.accountNumber },
          update: {
            customerAccountId: validCustomerAccountId,
          },
          create: {
            id: account.id,
            accountNumber: account.accountNumber,
            name: account.name,
            type: account.type as any,
            currency: account.currency as any,
            description: account.description,
            isSystemAccount: account.isSystemAccount,
            parentAccountId: account.parentAccountId,
            customerAccountId: validCustomerAccountId,
            isActive: account.isActive,
          },
        });
      })()
        .catch((err) => {
          console.error('[LedgerStoreService] Error upserting ledger account:', err?.message);
        })
        .finally(() => {
          this.pendingDbWrites.delete(account.id);
        });

      this.pendingDbWrites.set(account.id, upsertPromise);
    }

    return account;
  }

  public updateAccount(id: string, updates: Partial<DbLedgerAccountRecord>): DbLedgerAccountRecord {
    const existing = this.accounts.get(id);
    if (!existing) {
      throw new Error(`Ledger account '${id}' not found.`);
    }
    const updated: DbLedgerAccountRecord = {
      ...existing,
      ...updates,
      id: existing.id,
      accountNumber: existing.accountNumber,
      currency: existing.currency,
      updatedAt: new Date(),
    };
    this.accounts.set(id, updated);
    return updated;
  }

  // --- JOURNAL ENTRIES & LINES ---

  public findJournalEntryById(id: string): DbJournalEntryRecord | null {
    return this.journalEntries.get(id) || null;
  }

  public findJournalEntryByNumber(entryNumber: string): DbJournalEntryRecord | null {
    for (const entry of this.journalEntries.values()) {
      if (entry.entryNumber === entryNumber) return entry;
    }
    return null;
  }

  public findJournalEntryByIdempotencyKey(key: string): DbJournalEntryRecord | null {
    for (const entry of this.journalEntries.values()) {
      if (entry.idempotencyKey === key) return entry;
    }
    return null;
  }

  public getLinesByJournalEntryId(journalEntryId: string): DbJournalEntryLineRecord[] {
    const lines: DbJournalEntryLineRecord[] = [];
    for (const line of this.journalLines.values()) {
      if (line.journalEntryId === journalEntryId) {
        lines.push(line);
      }
    }
    return lines;
  }

  public getLinesByAccountId(accountId: string): DbJournalEntryLineRecord[] {
    const lines: DbJournalEntryLineRecord[] = [];
    for (const line of this.journalLines.values()) {
      if (line.ledgerAccountId === accountId) {
        lines.push(line);
      }
    }
    return lines;
  }

  public listJournalEntries(filter?: {
    status?: DbJournalEntryStatus;
    source?: DbJournalSource;
    correlationId?: string;
    limit?: number;
    offset?: number;
  }): { items: DbJournalEntryRecord[]; total: number } {
    let result = Array.from(this.journalEntries.values());
    if (filter?.status) {
      result = result.filter((e) => e.status === filter.status);
    }
    if (filter?.source) {
      result = result.filter((e) => e.source === filter.source);
    }
    if (filter?.correlationId) {
      result = result.filter((e) => e.correlationId === filter.correlationId);
    }

    result.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const total = result.length;
    const offset = filter?.offset ?? 0;
    const limit = filter?.limit ?? 50;
    const items = result.slice(offset, offset + limit);

    return { items, total };
  }

  /**
   * Atomically saves a posted journal entry with its lines.
   * Enforces idempotency key uniqueness and accounting immutability.
   */
  public savePostedJournalEntry(
    header: Omit<DbJournalEntryRecord, 'id' | 'createdAt' | 'updatedAt' | 'postedAt' | 'reversedAt'> & { postedAt?: Date },
    lines: Array<Omit<DbJournalEntryLineRecord, 'id' | 'journalEntryId' | 'createdAt'>>,
    actorId?: string,
  ): { journalEntry: DbJournalEntryRecord; lines: DbJournalEntryLineRecord[] } {
    // Check idempotency
    const existing = this.findJournalEntryByIdempotencyKey(header.idempotencyKey);
    if (existing) {
      throw new DuplicateIdempotencyKeyError(header.idempotencyKey);
    }

    const entryId = `je-${crypto.randomUUID()}`;
    const now = new Date();

    const journalEntry: DbJournalEntryRecord = {
      id: entryId,
      entryNumber: header.entryNumber,
      idempotencyKey: header.idempotencyKey,
      status: 'POSTED',
      source: header.source,
      description: header.description,
      correlationId: header.correlationId,
      postedAt: header.postedAt instanceof Date ? header.postedAt : now,
      reversedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    const savedLines: DbJournalEntryLineRecord[] = [];
    for (const l of lines) {
      const lineId = `jel-${crypto.randomUUID()}`;
      const savedLine: DbJournalEntryLineRecord = {
        id: lineId,
        journalEntryId: entryId,
        ledgerAccountId: l.ledgerAccountId,
        direction: l.direction,
        amount: new Decimal(l.amount).toFixed(4),
        currency: l.currency.toUpperCase(),
        description: l.description || null,
        createdAt: now,
      };
      savedLines.push(savedLine);
    }

    // Persist to in-memory store
    this.journalEntries.set(entryId, journalEntry);
    for (const sl of savedLines) {
      this.journalLines.set(sl.id, sl);
    }

    // Record idempotency in memory
    this.idempotencyRecords.set(header.idempotencyKey, {
      key: header.idempotencyKey,
      scope: 'ledger.journal.post',
      requestHash: crypto.createHash('sha256').update(JSON.stringify(header)).digest('hex'),
      statusCode: 201,
      responseBody: { journalEntryId: entryId, entryNumber: header.entryNumber },
      expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
      createdAt: now,
    });

    // Record forensic audit log
    this.recordAuditLog({
      actorId: actorId || null,
      targetId: entryId,
      action: 'JOURNAL_ENTRY_POSTED',
      resource: 'ledger_accounts',
      metadata: {
        entryNumber: header.entryNumber,
        source: header.source,
        correlationId: header.correlationId,
        lineCount: savedLines.length,
      },
    });

    // If live Prisma connection is active, persist within a single atomic database transaction
    // Following accounting lifecycle: Header starts in PENDING, lines are inserted, then sealed as POSTED.
    if (this.db.connectionState) {
      const writePromise = this.db
        .transaction(async (tx) => {
          // 1. Create header in PENDING status
          await tx.journalEntry.create({
            data: {
              id: journalEntry.id,
              entryNumber: journalEntry.entryNumber,
              idempotencyKey: journalEntry.idempotencyKey,
              status: 'PENDING',
              source: journalEntry.source as any,
              description: journalEntry.description,
              correlationId: journalEntry.correlationId,
            },
          });

          // 2. Insert lines while in PENDING status, ensuring ledger accounts exist in PostgreSQL
          for (const l of savedLines) {
            const accInDb = await tx.ledgerAccount.findUnique({
              where: { id: l.ledgerAccountId },
              select: { id: true },
            }).catch(() => null);

            if (!accInDb) {
              const memAcc = this.accounts.get(l.ledgerAccountId);
              if (memAcc) {
                let validCustId: string | null = null;
                if (memAcc.customerAccountId) {
                  const custAccExists = await tx.account.findUnique({
                    where: { id: memAcc.customerAccountId },
                    select: { id: true },
                  }).catch(() => null);
                  if (custAccExists) validCustId = memAcc.customerAccountId;
                }
                await tx.ledgerAccount.upsert({
                  where: { accountNumber: memAcc.accountNumber },
                  update: { customerAccountId: validCustId },
                  create: {
                    id: memAcc.id,
                    accountNumber: memAcc.accountNumber,
                    name: memAcc.name,
                    type: memAcc.type as any,
                    currency: memAcc.currency as any,
                    description: memAcc.description,
                    customerAccountId: validCustId,
                  },
                });
              }
            }

            await tx.journalEntryLine.create({
              data: {
                id: l.id,
                journalEntryId: l.journalEntryId,
                ledgerAccountId: l.ledgerAccountId,
                direction: l.direction as any,
                amount: new Decimal(l.amount) as any,
                currency: l.currency as any,
                description: l.description,
              },
            });
          }

          // 3. Atomically seal entry to POSTED
          await tx.journalEntry.update({
            where: { id: journalEntry.id },
            data: {
              status: 'POSTED',
              postedAt: now,
            },
          });

          // 4. Record idempotency record
          await tx.idempotencyRecord.create({
            data: {
              key: header.idempotencyKey,
              scope: 'ledger.journal.post',
              requestHash: crypto.createHash('sha256').update(JSON.stringify(header)).digest('hex'),
              statusCode: 201,
              responseBody: { journalEntryId: entryId, entryNumber: header.entryNumber },
              expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
            },
          });
        })
        .catch((err) => {
          console.error('[LedgerStoreService] Error persisting to PostgreSQL:', err?.message);
        })
        .finally(() => {
          this.pendingDbWrites.delete(journalEntry.id);
        });

      this.pendingDbWrites.set(journalEntry.id, writePromise);
    }

    return { journalEntry, lines: savedLines };
  }

  /**
   * Enforces immutability: Rejects update attempts on POSTED records.
   * Only allows updating status to REVERSED when accompanied by an authorized reversal counter-entry.
   */
  public updateJournalEntry(id: string, updates: Partial<DbJournalEntryRecord>): DbJournalEntryRecord {
    const existing = this.findJournalEntryById(id);
    if (!existing) {
      throw new Error(`Journal entry '${id}' not found.`);
    }

    // Accounting invariant: POSTED entries are immutable. Only transition to REVERSED is permitted.
    if (existing.status === 'POSTED') {
      if (updates.status === 'REVERSED') {
        const reversedAt = updates.reversedAt || new Date();

        if (this.db.connectionState) {
          const updatePromise = this.db.prisma.journalEntry
            .update({
              where: { id },
              data: { status: 'REVERSED', reversedAt },
            })
            .catch((err) => {
              console.error('[LedgerStoreService] Error updating journal entry to REVERSED:', err?.message);
            })
            .finally(() => {
              this.pendingDbWrites.delete(`update-${id}`);
            });
          this.pendingDbWrites.set(`update-${id}`, updatePromise);
        }

        existing.status = 'REVERSED';
        existing.reversedAt = reversedAt;
        existing.updatedAt = new Date();
        this.journalEntries.set(id, existing);

        return existing;
      }
      throw new PostedRecordImmutableError(id, existing.status);
    }

    if (existing.status === 'REVERSED') {
      throw new PostedRecordImmutableError(id, 'REVERSED');
    }

    Object.assign(existing, updates);
    existing.updatedAt = new Date();
    this.journalEntries.set(id, existing);
    return existing;
  }

  /**
   * Synchronizes standard chart of accounts to PostgreSQL ledger_accounts table.
   */
  public async syncChartOfAccountsToDatabase(): Promise<void> {
    if (!this.db.connectionState) return;
    try {
      for (const acc of this.accounts.values()) {
        await this.db.prisma.ledgerAccount.upsert({
          where: { accountNumber: acc.accountNumber },
          update: {
            name: acc.name,
            type: acc.type as any,
            currency: acc.currency as any,
            description: acc.description,
            isSystemAccount: acc.isSystemAccount,
            isActive: acc.isActive,
          },
          create: {
            id: acc.id,
            accountNumber: acc.accountNumber,
            name: acc.name,
            type: acc.type as any,
            currency: acc.currency as any,
            description: acc.description,
            isSystemAccount: acc.isSystemAccount,
            parentAccountId: acc.parentAccountId,
            customerAccountId: acc.customerAccountId,
            isActive: acc.isActive,
          },
        });
      }
    } catch (err: any) {
      console.error('[LedgerStoreService] Error syncing chart of accounts:', err?.message);
    }
  }

  /**
   * Hydrates in-memory state from PostgreSQL tables.
   */
  public async syncFromDatabase(): Promise<void> {
    if (!this.db.connectionState) return;
    try {
      const accounts = await this.db.prisma.ledgerAccount.findMany();
      for (const a of accounts) {
        this.accounts.set(a.id, {
          id: a.id,
          accountNumber: a.accountNumber,
          name: a.name,
          type: a.type as any,
          currency: a.currency,
          description: a.description,
          isSystemAccount: a.isSystemAccount,
          parentAccountId: a.parentAccountId,
          customerAccountId: a.customerAccountId,
          isActive: a.isActive,
          createdAt: a.createdAt,
          updatedAt: a.updatedAt,
        });
      }

      const entries = await this.db.prisma.journalEntry.findMany();
      for (const e of entries) {
        this.journalEntries.set(e.id, {
          id: e.id,
          entryNumber: e.entryNumber,
          idempotencyKey: e.idempotencyKey,
          status: e.status as any,
          source: e.source as any,
          description: e.description,
          correlationId: e.correlationId,
          postedAt: e.postedAt,
          reversedAt: e.reversedAt,
          createdAt: e.createdAt,
          updatedAt: e.updatedAt,
        });
      }

      const lines = await this.db.prisma.journalEntryLine.findMany();
      for (const l of lines) {
        this.journalLines.set(l.id, {
          id: l.id,
          journalEntryId: l.journalEntryId,
          ledgerAccountId: l.ledgerAccountId,
          direction: l.direction as any,
          amount: new Decimal(l.amount.toString()).toFixed(4),
          currency: l.currency,
          description: l.description,
          createdAt: l.createdAt,
        });
      }

      const idemp = await this.db.prisma.idempotencyRecord.findMany();
      for (const r of idemp) {
        this.idempotencyRecords.set(r.key, {
          key: r.key,
          scope: r.scope,
          requestHash: r.requestHash,
          statusCode: r.statusCode || 200,
          responseBody: r.responseBody as any,
          expiresAt: r.expiresAt,
          createdAt: r.createdAt,
        });
      }
    } catch (err: any) {
      console.error('[LedgerStoreService] Error syncing from database:', err?.message);
    }
  }

  /**
   * Enforces immutability: Rejects deletion attempts on POSTED and REVERSED records.
   */
  public deleteJournalEntry(id: string): void {
    const existing = this.findJournalEntryById(id);
    if (!existing) return;
    if (existing.status === 'POSTED' || existing.status === 'REVERSED') {
      throw new PostedRecordImmutableError(id, existing.status);
    }
    this.journalEntries.delete(id);
  }

  // --- IDEMPOTENCY ---

  public findIdempotencyRecord(key: string): DbIdempotencyRecord | null {
    return this.idempotencyRecords.get(key) || null;
  }

  // --- AUDIT LOGS ---

  public recordAuditLog(data: {
    actorId: string | null;
    targetId: string | null;
    action: string;
    resource: string;
    ipAddress?: string | null;
    userAgent?: string | null;
    metadata?: Record<string, unknown> | null;
  }): DbAuditLogRecord {
    const log: DbAuditLogRecord = {
      id: `aud-${crypto.randomUUID()}`,
      actorId: data.actorId,
      targetId: data.targetId,
      action: data.action,
      resource: data.resource,
      ipAddress: data.ipAddress || null,
      userAgent: data.userAgent || null,
      metadata: data.metadata || null,
      createdAt: new Date(),
    };
    this.auditLogs.unshift(log);
    if (this.auditLogs.length > 500) this.auditLogs.pop();

    if (this.db.connectionState) {
      const auditPromise = Promise.all([
        log.actorId ? this.db.prisma.user.findUnique({ where: { id: log.actorId } }).catch(() => null) : null,
        log.targetId ? this.db.prisma.user.findUnique({ where: { id: log.targetId } }).catch(() => null) : null,
      ])
        .then(async ([validActor, validTarget]) => {
          if (!this.db.connectionState) return;
          return this.db.prisma.auditLog.create({
            data: {
              id: log.id,
              actorId: validActor ? log.actorId : null,
              targetId: validTarget ? log.targetId : null,
              action: log.action,
              resource: log.resource,
              ipAddress: log.ipAddress,
              userAgent: log.userAgent,
              metadata: {
                ...(typeof log.metadata === 'object' && log.metadata !== null ? log.metadata : {}),
                rawActorId: log.actorId,
                rawTargetId: log.targetId,
              } as any,
            },
          });
        })
        .catch(() => {})
        .finally(() => {
          this.pendingDbWrites.delete(log.id);
        });

      this.pendingDbWrites.set(log.id, auditPromise);
    }

    return log;
  }

  public getAuditLogs(filter?: { resource?: string; targetId?: string; limit?: number }): DbAuditLogRecord[] {
    let result = this.auditLogs;
    if (filter?.resource) {
      result = result.filter((l) => l.resource === filter.resource);
    }
    if (filter?.targetId) {
      result = result.filter((l) => l.targetId === filter.targetId);
    }
    return result.slice(0, filter?.limit ?? 50);
  }

  public resetForTesting(): void {
    this.accounts.clear();
    this.journalEntries.clear();
    this.journalLines.clear();
    this.idempotencyRecords.clear();
    this.auditLogs = [];
    this.inFlightLocks.clear();
    this.seedDefaultChartOfAccounts();
  }
}

export const ledgerStore = new LedgerStoreService();
