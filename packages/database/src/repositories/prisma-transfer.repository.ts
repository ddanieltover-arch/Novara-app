/**
 * Novara Financial — Prisma Transfer Repository
 * Stage 1, Prompt 08
 *
 * Provides durable PostgreSQL-backed persistence for internal transfers,
 * transaction records, status histories, and audit records via PrismaClient.
 */

import Decimal from 'decimal.js';
import {
  TransferRecord,
  TransferStatusHistoryRecord,
  TransferAuditEvent,
  TransferStatus,
} from '@novara/shared';
import { DatabaseService, databaseService } from '../database.service.ts';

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

export class PrismaTransferRepository implements TransferRepository {
  constructor(private readonly db: DatabaseService = databaseService) {}

  public isEphemeral(): boolean {
    return false;
  }

  public clearForTesting(): void {
    // In PostgreSQL tests, tables are cleaned via transactions or test fixtures
  }

  private mapPrismaTransferToRecord(raw: any): TransferRecord {
    const tx = raw.transaction || {};
    return {
      id: raw.id,
      reference: tx.reference || raw.reconciliationRef || raw.id,
      idempotencyKey: tx.idempotencyKey || '',
      sourceAccountId: raw.sourceAccountId,
      sourceAccountNumber: raw.sourceAccount?.accountNumber || '',
      sourceCustomerId: raw.sourceAccount?.userId || '',
      destinationAccountId: raw.destinationAccountId || '',
      destinationAccountNumber: raw.destinationAccount?.accountNumber || '',
      destinationCustomerId: raw.destinationAccount?.userId || '',
      amount: new Decimal(raw.sourceAmount).toFixed(4),
      currency: raw.senderCurrency as 'USD' | 'BRL' | 'XAF',
      feeAmount: tx.feeAmount ? new Decimal(tx.feeAmount).toFixed(4) : '0.0000',
      status: raw.status as TransferStatus,
      journalEntryId: tx.journalEntryId || null,
      description: tx.reference ? `Internal transfer [${tx.reference}]` : 'Internal transfer',
      failureReason: tx.failureReason || null,
      createdAt: new Date(raw.createdAt).toISOString(),
      completedAt: raw.status === 'COMPLETED' ? new Date(raw.updatedAt).toISOString() : null,
      disclaimer: 'Simulated internal transfer for testing and demonstration. No real banking network or fund transfer occurred.',
    };
  }

  public async save(transfer: TransferRecord): Promise<TransferRecord> {
    const decAmount = new Decimal(transfer.amount).toFixed(4);
    const decFee = new Decimal(transfer.feeAmount || 0).toFixed(4);

    // Save within a transaction to maintain consistency between transaction and transfer records
    const result = await this.db.transaction(async (tx) => {
      // 1. Upsert transaction record
      const transactionRecord = await tx.transaction.upsert({
        where: { reference: transfer.reference },
        update: {
          status: transfer.status === 'COMPLETED' ? 'SETTLED' : (transfer.status as any),
          journalEntryId: transfer.journalEntryId,
          failureReason: transfer.failureReason,
        },
        create: {
          reference: transfer.reference,
          idempotencyKey: transfer.idempotencyKey,
          accountId: transfer.sourceAccountId,
          journalEntryId: transfer.journalEntryId,
          type: 'DOMESTIC_TRANSFER',
          amount: decAmount,
          currency: transfer.currency as any,
          feeAmount: decFee,
          status: transfer.status === 'COMPLETED' ? 'SETTLED' : (transfer.status as any),
          failureReason: transfer.failureReason,
        },
      });

      // 2. Upsert transfer record
      const transferRecord = await tx.transfer.upsert({
        where: { id: transfer.id },
        update: {
          status: transfer.status as any,
          reconciliationRef: transfer.reference,
        },
        create: {
          id: transfer.id,
          transactionId: transactionRecord.id,
          sourceAccountId: transfer.sourceAccountId,
          destinationAccountId: transfer.destinationAccountId || null,
          transferType: 'DOMESTIC',
          senderCurrency: transfer.currency as any,
          receiverCurrency: transfer.currency as any,
          sourceAmount: decAmount,
          destAmount: decAmount,
          status: transfer.status as any,
          reconciliationRef: transfer.reference,
        },
        include: {
          transaction: true,
          sourceAccount: true,
          destinationAccount: true,
        },
      });

      return transferRecord;
    });

    return this.mapPrismaTransferToRecord(result);
  }

  public async findById(id: string): Promise<TransferRecord | null> {
    const transfer = await this.db.prisma.transfer.findUnique({
      where: { id },
      include: {
        transaction: true,
        sourceAccount: true,
        destinationAccount: true,
      },
    });

    return transfer ? this.mapPrismaTransferToRecord(transfer) : null;
  }

  public async findByReference(reference: string): Promise<TransferRecord | null> {
    const tx = await this.db.prisma.transaction.findUnique({
      where: { reference },
      include: {
        transfer: {
          include: {
            transaction: true,
            sourceAccount: true,
            destinationAccount: true,
          },
        },
      },
    });

    if (!tx?.transfer) return null;
    return this.mapPrismaTransferToRecord(tx.transfer);
  }

  public async findByIdempotencyKey(key: string): Promise<TransferRecord | null> {
    const tx = await this.db.prisma.transaction.findUnique({
      where: { idempotencyKey: key },
      include: {
        transfer: {
          include: {
            transaction: true,
            sourceAccount: true,
            destinationAccount: true,
          },
        },
      },
    });

    if (!tx?.transfer) return null;
    return this.mapPrismaTransferToRecord(tx.transfer);
  }

  public async list(filter?: TransferListFilter): Promise<TransferRecord[]> {
    const where: any = {};

    if (filter?.status) {
      where.status = filter.status as any;
    }

    if (filter?.currency) {
      where.senderCurrency = filter.currency as any;
    }

    if (filter?.accountId) {
      where.OR = [
        { sourceAccountId: filter.accountId },
        { destinationAccountId: filter.accountId },
      ];
    }

    if (filter?.customerId) {
      where.OR = [
        { sourceAccount: { userId: filter.customerId } },
        { destinationAccount: { userId: filter.customerId } },
      ];
    }

    const transfers = await this.db.prisma.transfer.findMany({
      where,
      include: {
        transaction: true,
        sourceAccount: true,
        destinationAccount: true,
      },
      orderBy: { createdAt: 'desc' },
      skip: filter?.offset ?? 0,
      take: filter?.limit ?? 50,
    });

    return transfers.map((t: any) => this.mapPrismaTransferToRecord(t));
  }

  public async recordStatusHistory(record: TransferStatusHistoryRecord): Promise<void> {
    await this.db.prisma.transferStatusHistory.create({
      data: {
        id: record.id,
        transferId: record.transferId,
        fromStatus: record.fromStatus,
        toStatus: record.toStatus,
        reason: record.reason,
        changedBy: record.changedBy,
        createdAt: record.changedAt ? new Date(record.changedAt) : undefined,
      },
    });
  }

  public async getStatusHistory(transferId: string): Promise<TransferStatusHistoryRecord[]> {
    const records = await this.db.prisma.transferStatusHistory.findMany({
      where: { transferId },
      orderBy: { createdAt: 'asc' },
    });

    return records.map((r: any) => ({
      id: r.id,
      transferId: r.transferId,
      fromStatus: (r.fromStatus as TransferStatus) || null,
      toStatus: r.toStatus as TransferStatus,
      reason: r.reason || '',
      changedBy: r.changedBy || '',
      changedAt: new Date(r.createdAt).toISOString(),
    }));
  }

  public async recordAuditEvent(event: TransferAuditEvent): Promise<void> {
    await this.db.prisma.transferAuditEvent.create({
      data: {
        id: event.id,
        transferId: event.transferId,
        actorId: event.actorId,
        action: event.action,
        reason: event.reason,
        metadata: (event.metadata as any) ?? undefined,
        timestamp: event.timestamp ? new Date(event.timestamp) : undefined,
      },
    });
  }

  public async getAuditEvents(transferId?: string, limit = 50): Promise<TransferAuditEvent[]> {
    const where: any = {};
    if (transferId) where.transferId = transferId;

    const records = await this.db.prisma.transferAuditEvent.findMany({
      where,
      orderBy: { timestamp: 'desc' },
      take: limit,
    });

    return records.map((r: any) => ({
      id: r.id,
      transferId: r.transferId,
      actorId: r.actorId,
      action: r.action as any,
      reason: r.reason || undefined,
      metadata: (r.metadata as Record<string, unknown>) || null,
      timestamp: new Date(r.timestamp).toISOString(),
    }));
  }
}
