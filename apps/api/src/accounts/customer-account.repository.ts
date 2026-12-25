/**
 * Novara Financial — Customer Account Repository Interface & In-Memory Store
 * Stage 1, Prompt 06
 *
 * STORAGE NOTICE & DEFERRED DATABASE REMEDIATION:
 * Full PostgreSQL / Prisma database remediation is deliberately deferred in this phase.
 * All customer account state, status transitions, and audit events in this repository
 * are maintained in an ephemeral, memory-isolated store for development and testing.
 *
 * DATA LOSS WARNING:
 * All records in this repository are lost upon application process termination or restart.
 * Durable persistence will be implemented in subsequent database remediation milestones
 * via PrismaCustomerAccountRepository.
 */

import {
  CustomerAccount,
  AccountStatusHistoryRecord,
  AccountAuditEvent,
  CustomerAccountStatus,
} from '@novara/shared';
import { repositoryFactory } from '@novara/database';
import { StructuredLogger } from '../common/logger/structured-logger.service.ts';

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

/**
 * @developmentOnly
 * Ephemeral In-Memory implementation of CustomerAccountRepository.
 * Strictly forbidden for production deployment without durable database backing.
 */
export class InMemoryCustomerAccountRepository implements CustomerAccountRepository {
  private readonly accounts: Map<string, CustomerAccount> = new Map();
  private readonly statusHistory: AccountStatusHistoryRecord[] = [];
  private readonly auditEvents: AccountAuditEvent[] = [];
  private readonly logger = new StructuredLogger('CustomerAccountRepository');

  constructor() {
    this.warnEphemeralStorage();
    this.seedDefaultAccounts();
  }

  private warnEphemeralStorage(): void {
    const isProd = process.env.NODE_ENV === 'production' && process.env.ALLOW_IN_MEMORY_REPO !== 'true';
    if (isProd) {
      this.logger.error(
        'CRITICAL SECURITY WARNING: InMemoryCustomerAccountRepository instantiated in PRODUCTION environment. Financial records will not persist across restarts!',
        { nodeEnv: process.env.NODE_ENV },
      );
    } else {
      this.logger.info(
        'CustomerAccountRepository initialized in Development In-Memory mode. Note: Database remediation deferred for Prompt 06.',
        { deferredPrismaRemediation: true, storageType: 'IN_MEMORY_EPHEMERAL' },
      );
    }
  }

  public isEphemeral(): boolean {
    return true;
  }

  /**
   * Seed default customer account for dev persona usr-ind-001
   */
  public seedDefaultAccounts(): void {
    if (this.accounts.size > 0) return;

    const seedAccount: CustomerAccount = {
      id: 'acc-cust-ind-001-usd',
      accountNumber: 'SIM-NOVARA-1010-USD-581920',
      customerId: 'usr-ind-001',
      currency: 'USD',
      accountType: 'WALLET',
      status: 'ACTIVE',
      market: 'US',
      ledgerAccountId: 'liability-cust-usd',
      isRestricted: false,
      restrictionReason: null,
      restrictedAt: null,
      suspendedReason: null,
      suspendedAt: null,
      closedReason: null,
      closedAt: null,
      activatedAt: '2026-01-01T00:00:00.000Z',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      disclaimer: 'Simulated internal digital account for development and demonstration purposes only. Not a live bank deposit account.',
    };

    this.accounts.set(seedAccount.id, seedAccount);

    // Seed recipient account for usr-ind-003 (Sophia Martinez - US Market USD Wallet)
    const seedRecipient: CustomerAccount = {
      id: 'acc-cust-ind-003-usd',
      accountNumber: 'SIM-NOVARA-US-USD-847291',
      customerId: 'usr-ind-003',
      currency: 'USD',
      accountType: 'WALLET',
      status: 'ACTIVE',
      market: 'US',
      ledgerAccountId: 'liability-cust-usd-003',
      isRestricted: false,
      restrictionReason: null,
      restrictedAt: null,
      suspendedReason: null,
      suspendedAt: null,
      closedReason: null,
      closedAt: null,
      activatedAt: '2026-01-01T00:00:00.000Z',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      disclaimer: 'Simulated internal digital account for development and demonstration purposes only. Not a live bank deposit account.',
    };
    this.accounts.set(seedRecipient.id, seedRecipient);

    this.statusHistory.push({
      id: 'sh-init-seed-01',
      accountId: seedAccount.id,
      fromStatus: 'PENDING_ACTIVATION',
      toStatus: 'ACTIVE',
      reason: 'Initial simulated wallet provisioning for approved customer',
      changedBy: 'SYSTEM_BOOTSTRAP',
      changedAt: '2026-01-01T00:00:00.000Z',
    });

    this.auditEvents.push({
      id: 'aud-seed-01',
      accountId: seedAccount.id,
      actorId: 'SYSTEM',
      action: 'ACCOUNT_PROVISIONED',
      reason: 'Seeded development individual wallet',
      timestamp: '2026-01-01T00:00:00.000Z',
    });
  }

  public async save(account: CustomerAccount): Promise<CustomerAccount> {
    this.accounts.set(account.id, { ...account });
    return { ...account };
  }

  public async findById(id: string): Promise<CustomerAccount | null> {
    const acc = this.accounts.get(id);
    return acc ? { ...acc } : null;
  }

  public async findByAccountNumber(accountNumber: string): Promise<CustomerAccount | null> {
    for (const acc of this.accounts.values()) {
      if (acc.accountNumber === accountNumber) {
        return { ...acc };
      }
    }
    return null;
  }

  public async findByCustomerId(customerId: string): Promise<CustomerAccount[]> {
    const list: CustomerAccount[] = [];
    for (const acc of this.accounts.values()) {
      if (acc.customerId === customerId) {
        list.push({ ...acc });
      }
    }
    return list;
  }

  public async findByCustomerAndCurrency(
    customerId: string,
    currency: string,
  ): Promise<CustomerAccount | null> {
    const norm = currency.toUpperCase();
    for (const acc of this.accounts.values()) {
      if (acc.customerId === customerId && acc.currency === norm) {
        return { ...acc };
      }
    }
    return null;
  }

  public async list(filter?: AccountListFilter): Promise<CustomerAccount[]> {
    let result = Array.from(this.accounts.values());

    if (filter?.customerId) {
      result = result.filter((a) => a.customerId === filter.customerId);
    }
    if (filter?.currency) {
      const c = filter.currency.toUpperCase();
      result = result.filter((a) => a.currency === c);
    }
    if (filter?.status) {
      result = result.filter((a) => a.status === filter.status);
    }
    if (filter?.market) {
      const m = filter.market.toUpperCase();
      result = result.filter((a) => a.market === m);
    }

    result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    if (filter?.offset) {
      result = result.slice(filter.offset);
    }
    if (filter?.limit) {
      result = result.slice(0, filter.limit);
    }

    return result.map((a) => ({ ...a }));
  }

  public async update(id: string, updates: Partial<CustomerAccount>): Promise<CustomerAccount> {
    const existing = this.accounts.get(id);
    if (!existing) {
      throw new Error(`Customer account '${id}' not found in repository.`);
    }

    const updated: CustomerAccount = {
      ...existing,
      ...updates,
      id: existing.id, // Preserve immutable ID
      customerId: existing.customerId, // Preserve immutable customerId
      currency: existing.currency, // Preserve immutable currency
      ledgerAccountId: existing.ledgerAccountId, // Preserve immutable ledger linkage
      updatedAt: new Date().toISOString(),
    };

    this.accounts.set(id, updated);
    return { ...updated };
  }

  public async recordStatusHistory(record: AccountStatusHistoryRecord): Promise<void> {
    this.statusHistory.push({ ...record });
  }

  public async getStatusHistory(accountId: string): Promise<AccountStatusHistoryRecord[]> {
    return this.statusHistory
      .filter((h) => h.accountId === accountId)
      .sort((a, b) => new Date(b.changedAt).getTime() - new Date(a.changedAt).getTime());
  }

  public async recordAuditEvent(event: AccountAuditEvent): Promise<void> {
    this.auditEvents.push({ ...event });
  }

  public async getAuditEvents(accountId?: string, limit = 50): Promise<AccountAuditEvent[]> {
    let events = this.auditEvents;
    if (accountId) {
      events = events.filter((e) => e.accountId === accountId);
    }
    return events
      .slice(-limit)
      .reverse()
      .map((e) => ({ ...e }));
  }

  public deleteByCustomerId(customerId: string): number {
    const accountIds = new Set<string>();
    for (const [id, acc] of this.accounts.entries()) {
      if (acc.customerId === customerId) {
        accountIds.add(id);
        this.accounts.delete(id);
      }
    }
    if (accountIds.size === 0) return 0;

    for (let i = this.statusHistory.length - 1; i >= 0; i--) {
      if (accountIds.has(this.statusHistory[i].accountId)) {
        this.statusHistory.splice(i, 1);
      }
    }
    for (let i = this.auditEvents.length - 1; i >= 0; i--) {
      if (accountIds.has(this.auditEvents[i].accountId)) {
        this.auditEvents.splice(i, 1);
      }
    }
    return accountIds.size;
  }

  public clearForTesting(): void {
    this.accounts.clear();
    this.statusHistory.length = 0;
    this.auditEvents.length = 0;
    this.seedDefaultAccounts();
  }
}

export class DynamicCustomerAccountRepository implements CustomerAccountRepository {
  private get repo(): CustomerAccountRepository {
    return repositoryFactory.createCustomerAccountRepository(inMemoryCustomerAccountRepository);
  }

  public save(account: CustomerAccount): Promise<CustomerAccount> {
    return this.repo.save(account);
  }

  public findById(id: string): Promise<CustomerAccount | null> {
    return this.repo.findById(id);
  }

  public findByAccountNumber(accountNumber: string): Promise<CustomerAccount | null> {
    return this.repo.findByAccountNumber(accountNumber);
  }

  public findByCustomerId(customerId: string): Promise<CustomerAccount[]> {
    return this.repo.findByCustomerId(customerId);
  }

  public findByCustomerAndCurrency(customerId: string, currency: string): Promise<CustomerAccount | null> {
    return this.repo.findByCustomerAndCurrency(customerId, currency);
  }

  public list(filter?: AccountListFilter): Promise<CustomerAccount[]> {
    return this.repo.list(filter);
  }

  public update(id: string, updates: Partial<CustomerAccount>): Promise<CustomerAccount> {
    return this.repo.update(id, updates);
  }

  public recordStatusHistory(record: AccountStatusHistoryRecord): Promise<void> {
    return this.repo.recordStatusHistory(record);
  }

  public getStatusHistory(accountId: string): Promise<AccountStatusHistoryRecord[]> {
    return this.repo.getStatusHistory(accountId);
  }

  public recordAuditEvent(event: AccountAuditEvent): Promise<void> {
    return this.repo.recordAuditEvent(event);
  }

  public getAuditEvents(accountId?: string, limit?: number): Promise<AccountAuditEvent[]> {
    return this.repo.getAuditEvents(accountId, limit);
  }

  public clearForTesting(): void {
    this.repo.clearForTesting();
  }

  public isEphemeral(): boolean {
    return this.repo.isEphemeral();
  }
}

export const inMemoryCustomerAccountRepository = new InMemoryCustomerAccountRepository();
export const customerAccountRepository: CustomerAccountRepository = new DynamicCustomerAccountRepository();
