/**
 * Novara Financial — Prisma Customer Account Repository
 * Stage 1, Prompt 08
 *
 * Provides durable PostgreSQL-backed persistence for customer accounts,
 * lifecycle transitions, status histories, and audit records via PrismaClient.
 */

import {
  CustomerAccount,
  AccountStatusHistoryRecord,
  AccountAuditEvent,
  CustomerAccountStatus,
} from '@novara/shared';
import { DatabaseService, databaseService } from '../database.service.ts';

export interface AccountListFilter {
  customerId?: string;
  currency?: string;
  status?: CustomerAccountStatus;
  market?: string;
  limit?: number;
  offset?: number;
}

export interface CustomerAccountRepository {
  save(account: CustomerAccount): Promise<CustomerAccount>;
  findById(id: string): Promise<CustomerAccount | null>;
  findByAccountNumber(accountNumber: string): Promise<CustomerAccount | null>;
  findByCustomerId(customerId: string): Promise<CustomerAccount[]>;
  findByCustomerAndCurrency(customerId: string, currency: string): Promise<CustomerAccount | null>;
  list(filter?: AccountListFilter): Promise<CustomerAccount[]>;
  update(id: string, updates: Partial<CustomerAccount>): Promise<CustomerAccount>;
  recordStatusHistory(record: AccountStatusHistoryRecord): Promise<void>;
  getStatusHistory(accountId: string): Promise<AccountStatusHistoryRecord[]>;
  recordAuditEvent(event: AccountAuditEvent): Promise<void>;
  getAuditEvents(accountId?: string, limit?: number): Promise<AccountAuditEvent[]>;
  clearForTesting(): void;
  isEphemeral(): boolean;
}

export class PrismaCustomerAccountRepository implements CustomerAccountRepository {
  constructor(private readonly db: DatabaseService = databaseService) {}

  public isEphemeral(): boolean {
    return false;
  }

  public clearForTesting(): void {
    // In PostgreSQL tests, tables are cleaned via transactions or test fixtures
  }

  private mapPrismaAccountToCustomerAccount(raw: any): CustomerAccount {
    return {
      id: raw.id,
      accountNumber: raw.accountNumber,
      customerId: raw.userId,
      currency: raw.currency as 'USD' | 'BRL' | 'XAF',
      accountType: raw.accountType || 'WALLET',
      status: raw.status as CustomerAccountStatus,
      market: raw.user?.market || 'US',
      ledgerAccountId: raw.ledgerAccount?.id || '',
      isRestricted: raw.status === 'RESTRICTED',
      restrictionReason: raw.restrictions?.[0]?.reason || null,
      restrictedAt: raw.restrictions?.[0]?.createdAt ? new Date(raw.restrictions[0].createdAt).toISOString() : null,
      suspendedReason: null,
      suspendedAt: null,
      closedReason: raw.closureRecord?.reason || null,
      closedAt: raw.closedAt ? new Date(raw.closedAt).toISOString() : null,
      activatedAt: raw.openedAt ? new Date(raw.openedAt).toISOString() : null,
      createdAt: new Date(raw.createdAt).toISOString(),
      updatedAt: new Date(raw.updatedAt).toISOString(),
      disclaimer: 'Simulated internal account for testing and demonstration. Not a real bank deposit account.',
    };
  }

  public async save(account: CustomerAccount): Promise<CustomerAccount> {
    const created = await this.db.prisma.account.upsert({
      where: { id: account.id },
      update: {
        status: account.status as any,
        accountType: account.accountType as any,
        openedAt: account.activatedAt ? new Date(account.activatedAt) : undefined,
        closedAt: account.closedAt ? new Date(account.closedAt) : undefined,
      },
      create: {
        id: account.id,
        accountNumber: account.accountNumber,
        userId: account.customerId,
        currency: account.currency as any,
        accountType: account.accountType as any,
        status: account.status as any,
        openedAt: account.activatedAt ? new Date(account.activatedAt) : undefined,
        closedAt: account.closedAt ? new Date(account.closedAt) : undefined,
      },
      include: {
        user: true,
        ledgerAccount: true,
        restrictions: { where: { isActive: true }, take: 1 },
        closureRecord: true,
      },
    });

    return this.mapPrismaAccountToCustomerAccount(created);
  }

  public async findById(id: string): Promise<CustomerAccount | null> {
    const account = await this.db.prisma.account.findUnique({
      where: { id },
      include: {
        user: true,
        ledgerAccount: true,
        restrictions: { where: { isActive: true }, take: 1 },
        closureRecord: true,
      },
    });

    return account ? this.mapPrismaAccountToCustomerAccount(account) : null;
  }

  public async findByAccountNumber(accountNumber: string): Promise<CustomerAccount | null> {
    const account = await this.db.prisma.account.findUnique({
      where: { accountNumber },
      include: {
        user: true,
        ledgerAccount: true,
        restrictions: { where: { isActive: true }, take: 1 },
        closureRecord: true,
      },
    });

    return account ? this.mapPrismaAccountToCustomerAccount(account) : null;
  }

  public async findByCustomerId(customerId: string): Promise<CustomerAccount[]> {
    const accounts = await this.db.prisma.account.findMany({
      where: { userId: customerId },
      include: {
        user: true,
        ledgerAccount: true,
        restrictions: { where: { isActive: true }, take: 1 },
        closureRecord: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return accounts.map((a: any) => this.mapPrismaAccountToCustomerAccount(a));
  }

  public async findByCustomerAndCurrency(customerId: string, currency: string): Promise<CustomerAccount | null> {
    const account = await this.db.prisma.account.findFirst({
      where: {
        userId: customerId,
        currency: currency as any,
      },
      include: {
        user: true,
        ledgerAccount: true,
        restrictions: { where: { isActive: true }, take: 1 },
        closureRecord: true,
      },
    });

    return account ? this.mapPrismaAccountToCustomerAccount(account) : null;
  }

  public async list(filter?: AccountListFilter): Promise<CustomerAccount[]> {
    const where: any = {};
    if (filter?.customerId) where.userId = filter.customerId;
    if (filter?.currency) where.currency = filter.currency as any;
    if (filter?.status) where.status = filter.status as any;
    if (filter?.market) where.user = { market: filter.market };

    const accounts = await this.db.prisma.account.findMany({
      where,
      include: {
        user: true,
        ledgerAccount: true,
        restrictions: { where: { isActive: true }, take: 1 },
        closureRecord: true,
      },
      orderBy: { createdAt: 'desc' },
      skip: filter?.offset ?? 0,
      take: filter?.limit ?? 50,
    });

    return accounts.map((a: any) => this.mapPrismaAccountToCustomerAccount(a));
  }

  public async update(id: string, updates: Partial<CustomerAccount>): Promise<CustomerAccount> {
    const data: any = {};
    if (updates.status) data.status = updates.status as any;
    if (updates.accountType) data.accountType = updates.accountType as any;
    if (updates.activatedAt) data.openedAt = new Date(updates.activatedAt);
    if (updates.closedAt) data.closedAt = new Date(updates.closedAt);

    const updated = await this.db.prisma.account.update({
      where: { id },
      data,
      include: {
        user: true,
        ledgerAccount: true,
        restrictions: { where: { isActive: true }, take: 1 },
        closureRecord: true,
      },
    });

    return this.mapPrismaAccountToCustomerAccount(updated);
  }

  public async recordStatusHistory(record: AccountStatusHistoryRecord): Promise<void> {
    await this.db.prisma.accountStatusHistory.create({
      data: {
        id: record.id,
        accountId: record.accountId,
        fromStatus: record.fromStatus,
        toStatus: record.toStatus,
        reason: record.reason,
        changedBy: record.changedBy,
        metadata: (record.metadata as any) ?? undefined,
        createdAt: record.changedAt ? new Date(record.changedAt) : undefined,
      },
    });
  }

  public async getStatusHistory(accountId: string): Promise<AccountStatusHistoryRecord[]> {
    const records = await this.db.prisma.accountStatusHistory.findMany({
      where: { accountId },
      orderBy: { createdAt: 'asc' },
    });

    return records.map((r: any) => ({
      id: r.id,
      accountId: r.accountId,
      fromStatus: r.fromStatus as CustomerAccountStatus,
      toStatus: r.toStatus as CustomerAccountStatus,
      reason: r.reason,
      changedBy: r.changedBy,
      changedAt: new Date(r.createdAt).toISOString(),
      metadata: (r.metadata as Record<string, unknown>) || null,
    }));
  }

  public async recordAuditEvent(event: AccountAuditEvent): Promise<void> {
    await this.db.prisma.accountAuditEvent.create({
      data: {
        id: event.id,
        accountId: event.accountId,
        actorId: event.actorId,
        action: event.action,
        reason: event.reason ?? undefined,
        metadata: (event.metadata as any) ?? undefined,
        timestamp: event.timestamp ? new Date(event.timestamp) : undefined,
      },
    });
  }

  public async getAuditEvents(accountId?: string, limit = 50): Promise<AccountAuditEvent[]> {
    const where: any = {};
    if (accountId) where.accountId = accountId;

    const records = await this.db.prisma.accountAuditEvent.findMany({
      where,
      orderBy: { timestamp: 'desc' },
      take: limit,
    });

    return records.map((r: any) => ({
      id: r.id,
      accountId: r.accountId,
      actorId: r.actorId,
      action: r.action as any,
      reason: r.reason,
      metadata: (r.metadata as Record<string, unknown>) || null,
      timestamp: new Date(r.timestamp).toISOString(),
    }));
  }
}
