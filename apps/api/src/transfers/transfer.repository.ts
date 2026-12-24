/**
 * Novara Financial — Transfer Repository Interface & In-Memory Store
 * Stage 1, Prompt 07
 *
 * STORAGE NOTICE & DEFERRED DATABASE REMEDIATION:
 * Full PostgreSQL / Prisma database remediation is deliberately deferred in this phase.
 * All transfer records, status transitions, and audit events in this repository
 * are maintained in an ephemeral, memory-isolated store for development and testing.
 *
 * DATA LOSS WARNING:
 * All records in this repository are lost upon application process termination or restart.
 * Durable persistence will be implemented in subsequent database remediation milestones
 * via PrismaTransferRepository.
 */

import crypto from 'node:crypto';
import {
  TransferRecord,
  TransferStatusHistoryRecord,
  TransferAuditEvent,
  TransferStatus,
} from '@novara/shared';
import { repositoryFactory } from '@novara/database';
import { StructuredLogger } from '../common/logger/structured-logger.service.ts';

export interface TransferListFilter {
  accountId?: string;
  customerId?: string;
  currency?: string;
  status?: TransferStatus;
  limit?: number;
  offset?: number;
}

export interface TransferRepository {
  save(transfer: TransferRecord): Promise<TransferRecord>;
  findById(id: string): Promise<TransferRecord | null>;
  findByReference(reference: string): Promise<TransferRecord | null>;
  findByIdempotencyKey(key: string): Promise<TransferRecord | null>;
  list(filter?: TransferListFilter): Promise<TransferRecord[]>;
  recordStatusHistory(record: TransferStatusHistoryRecord): Promise<void>;
  getStatusHistory(transferId: string): Promise<TransferStatusHistoryRecord[]>;
  recordAuditEvent(event: TransferAuditEvent): Promise<void>;
  getAuditEvents(transferId?: string, limit?: number): Promise<TransferAuditEvent[]>;
  clearForTesting(): void;
  isEphemeral(): boolean;
}

/**
 * @developmentOnly
 * Ephemeral In-Memory implementation of TransferRepository.
 * Strictly forbidden for production deployment without durable database backing.
 */
export class InMemoryTransferRepository implements TransferRepository {
  private readonly transfers: Map<string, TransferRecord> = new Map();
  private readonly idempotencyIndex: Map<string, string> = new Map(); // idempotencyKey -> transferId
  private readonly statusHistory: TransferStatusHistoryRecord[] = [];
  private readonly auditEvents: TransferAuditEvent[] = [];
  private readonly logger = new StructuredLogger('TransferRepository');

  constructor() {
    this.warnEphemeralStorage();
  }

  private warnEphemeralStorage(): void {
    const isProd = process.env.NODE_ENV === 'production' && process.env.ALLOW_IN_MEMORY_REPO !== 'true';
    if (isProd) {
      this.logger.error(
        'CRITICAL SECURITY WARNING: InMemoryTransferRepository instantiated in PRODUCTION environment. Transfer records will not persist across restarts!',
        { nodeEnv: process.env.NODE_ENV },
      );
    } else {
      this.logger.info(
        'TransferRepository initialized in Development In-Memory mode. Note: Database remediation deferred for Prompt 07.',
        { deferredPrismaRemediation: true, storageType: 'IN_MEMORY_EPHEMERAL' },
      );
    }
  }

  public isEphemeral(): boolean {
    return true;
  }

  public clearForTesting(): void {
    this.transfers.clear();
    this.idempotencyIndex.clear();
    this.statusHistory.length = 0;
    this.auditEvents.length = 0;
  }

  public async save(transfer: TransferRecord): Promise<TransferRecord> {
    this.transfers.set(transfer.id, { ...transfer });
    if (transfer.idempotencyKey) {
      this.idempotencyIndex.set(transfer.idempotencyKey, transfer.id);
    }
    return { ...transfer };
  }

  public async findById(id: string): Promise<TransferRecord | null> {
    const item = this.transfers.get(id);
    return item ? { ...item } : null;
  }

  public async findByReference(reference: string): Promise<TransferRecord | null> {
    for (const item of this.transfers.values()) {
      if (item.reference === reference) {
        return { ...item };
      }
    }
    return null;
  }

  public async findByIdempotencyKey(key: string): Promise<TransferRecord | null> {
    const id = this.idempotencyIndex.get(key);
    if (!id) return null;
    return this.findById(id);
  }

  public async list(filter?: TransferListFilter): Promise<TransferRecord[]> {
    let result = Array.from(this.transfers.values());

    if (filter?.customerId) {
      result = result.filter(
        (t) => t.sourceCustomerId === filter.customerId || t.destinationCustomerId === filter.customerId,
      );
    }

    if (filter?.accountId) {
      result = result.filter(
        (t) => t.sourceAccountId === filter.accountId || t.destinationAccountId === filter.accountId,
      );
    }

    if (filter?.currency) {
      result = result.filter((t) => t.currency === filter.currency);
    }

    if (filter?.status) {
      result = result.filter((t) => t.status === filter.status);
    }

    // Sort newest first
    result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const offset = filter?.offset ?? 0;
    const limit = filter?.limit ?? 50;
    return result.slice(offset, offset + limit);
  }

  public async recordStatusHistory(record: TransferStatusHistoryRecord): Promise<void> {
    this.statusHistory.push({ ...record });
  }

  public async getStatusHistory(transferId: string): Promise<TransferStatusHistoryRecord[]> {
    return this.statusHistory
      .filter((h) => h.transferId === transferId)
      .sort((a, b) => new Date(a.changedAt).getTime() - new Date(b.changedAt).getTime());
  }

  public async recordAuditEvent(event: TransferAuditEvent): Promise<void> {
    this.auditEvents.push({ ...event });
  }

  public async getAuditEvents(transferId?: string, limit = 50): Promise<TransferAuditEvent[]> {
    let list = this.auditEvents;
    if (transferId) {
      list = list.filter((e) => e.transferId === transferId);
    }
    return list.slice(-limit).reverse();
  }
}

export class DynamicTransferRepository implements TransferRepository {
  private get repo(): TransferRepository {
    return repositoryFactory.createTransferRepository(inMemoryTransferRepository);
  }

  public save(transfer: TransferRecord): Promise<TransferRecord> {
    return this.repo.save(transfer);
  }

  public findById(id: string): Promise<TransferRecord | null> {
    return this.repo.findById(id);
  }

  public findByReference(reference: string): Promise<TransferRecord | null> {
    return this.repo.findByReference(reference);
  }

  public findByIdempotencyKey(key: string): Promise<TransferRecord | null> {
    return this.repo.findByIdempotencyKey(key);
  }

  public list(filter?: TransferListFilter): Promise<TransferRecord[]> {
    return this.repo.list(filter);
  }

  public recordStatusHistory(record: TransferStatusHistoryRecord): Promise<void> {
    return this.repo.recordStatusHistory(record);
  }

  public getStatusHistory(transferId: string): Promise<TransferStatusHistoryRecord[]> {
    return this.repo.getStatusHistory(transferId);
  }

  public recordAuditEvent(event: TransferAuditEvent): Promise<void> {
    return this.repo.recordAuditEvent(event);
  }

  public getAuditEvents(transferId?: string, limit?: number): Promise<TransferAuditEvent[]> {
    return this.repo.getAuditEvents(transferId, limit);
  }

  public clearForTesting(): void {
    this.repo.clearForTesting();
  }

  public isEphemeral(): boolean {
    return this.repo.isEphemeral();
  }
}

export const inMemoryTransferRepository = new InMemoryTransferRepository();
export const transferRepository: TransferRepository = new DynamicTransferRepository();
