/**
 * Novara Financial — Persistent Beneficiary Management Service
 * Stage 2, Prompt 11
 */

import crypto from 'node:crypto';
import { databaseService, ledgerStore } from '@novara/database';
import { BeneficiaryRecord, BeneficiaryStatus, BeneficiaryType } from '@novara/shared';
import { CreateBeneficiaryInput, UpdateBeneficiaryInput } from '@novara/validation';
import { StructuredLogger } from '../common/logger/structured-logger.service.ts';

export class DuplicateBeneficiaryError extends Error {
  constructor(message = 'An active beneficiary with this account identifier and currency already exists.') {
    super(message);
    this.name = 'DuplicateBeneficiaryError';
  }
}

export class BeneficiaryNotFoundError extends Error {
  constructor(message = 'Beneficiary not found or access denied.') {
    super(message);
    this.name = 'BeneficiaryNotFoundError';
  }
}

export class BeneficiariesService {
  private readonly logger = new StructuredLogger('BeneficiariesService');
  private readonly inMemoryStore = new Map<string, BeneficiaryRecord>();

  /**
   * Helper to mask destination account numbers for privacy and security
   */
  public maskAccountIdentifier(accountIdentifier: string): string {
    if (!accountIdentifier || accountIdentifier.length <= 8) {
      return '•••• ' + accountIdentifier.slice(-4);
    }
    const parts = accountIdentifier.split('-');
    if (parts.length >= 4) {
      // e.g. SIM-NOVARA-1010-USD-112233 -> SIM-NOVARA-••••-112233
      return `${parts[0]}-${parts[1]}-••••-${parts[parts.length - 1]}`;
    }
    return `${accountIdentifier.slice(0, 4)}••••${accountIdentifier.slice(-4)}`;
  }

  /**
   * Helper to convert Prisma record to shared BeneficiaryRecord
   */
  private toRecord(item: any): BeneficiaryRecord {
    return {
      id: item.id,
      userId: item.userId,
      beneficiaryName: item.beneficiaryName,
      beneficiaryType: item.beneficiaryType as BeneficiaryType,
      accountIdentifier: item.accountIdentifier,
      maskedAccountIdentifier: this.maskAccountIdentifier(item.accountIdentifier),
      bankCode: item.bankCode || null,
      countryCode: item.countryCode,
      currency: item.currency as 'USD' | 'BRL' | 'XAF',
      routingType: item.routingType,
      description: item.description || null,
      status: item.status as BeneficiaryStatus,
      isVerified: Boolean(item.isVerified),
      createdAt: item.createdAt instanceof Date ? item.createdAt.toISOString() : String(item.createdAt),
      updatedAt: item.updatedAt instanceof Date ? item.updatedAt.toISOString() : String(item.updatedAt),
    };
  }

  /**
   * Create a new persistent beneficiary with strict ownership and duplicate prevention
   */
  public async create(userId: string, input: CreateBeneficiaryInput): Promise<BeneficiaryRecord> {
    // 1. Check for duplicates in DB if connected
    if (databaseService.connectionState) {
      try {
        const existing = await databaseService.prisma.beneficiary.findFirst({
          where: {
            userId,
            accountIdentifier: input.accountIdentifier,
            currency: input.currency as any,
            status: 'ACTIVE',
          },
        });
        if (existing) {
          throw new DuplicateBeneficiaryError();
        }
      } catch (err: any) {
        if (err instanceof DuplicateBeneficiaryError) throw err;
        this.logger.warn('Prisma check failed, falling back to in-memory check', { error: err.message });
      }
    }

    // In-memory duplicate check
    for (const b of this.inMemoryStore.values()) {
      if (
        b.userId === userId &&
        b.accountIdentifier === input.accountIdentifier &&
        b.currency === input.currency &&
        b.status === 'ACTIVE'
      ) {
        throw new DuplicateBeneficiaryError();
      }
    }

    const id = crypto.randomUUID();
    const now = new Date();

    const record: BeneficiaryRecord = {
      id,
      userId,
      beneficiaryName: input.beneficiaryName,
      beneficiaryType: input.beneficiaryType || 'INDIVIDUAL',
      accountIdentifier: input.accountIdentifier,
      maskedAccountIdentifier: this.maskAccountIdentifier(input.accountIdentifier),
      bankCode: input.bankCode || null,
      countryCode: input.countryCode,
      currency: input.currency as 'USD' | 'BRL' | 'XAF',
      routingType: input.routingType || 'LOCAL',
      description: input.description || null,
      status: 'ACTIVE',
      isVerified: false,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    let savedRecord = record;

    // Save to PostgreSQL if connected
    if (databaseService.connectionState) {
      try {
        const created = await databaseService.prisma.beneficiary.create({
          data: {
            id,
            userId,
            beneficiaryName: input.beneficiaryName,
            beneficiaryType: input.beneficiaryType || 'INDIVIDUAL',
            accountIdentifier: input.accountIdentifier,
            bankCode: input.bankCode || null,
            countryCode: input.countryCode,
            currency: input.currency as any,
            routingType: input.routingType || 'LOCAL',
            description: input.description || null,
            status: 'ACTIVE',
            isVerified: false,
          },
        });
        savedRecord = this.toRecord(created);
        this.inMemoryStore.set(id, savedRecord);
      } catch (err: any) {
        // Intercept unique constraint violation from concurrent requests
        if (err.code === 'P2002' || err.message?.includes('unique constraint') || err.message?.includes('duplicate key')) {
          throw new DuplicateBeneficiaryError();
        }
        this.logger.warn('Prisma create failed, storing in memory', { error: err.message });
        this.inMemoryStore.set(id, record);
      }
    } else {
      this.inMemoryStore.set(id, record);
    }

    // Audit log
    ledgerStore.recordAuditLog({
      actorId: userId,
      targetId: id,
      action: 'BENEFICIARY_CREATED',
      resource: 'BENEFICIARY',
      metadata: {
        beneficiaryName: input.beneficiaryName,
        currency: input.currency,
        accountIdentifier: this.maskAccountIdentifier(input.accountIdentifier),
      },
    });

    return savedRecord;
  }

  /**
   * List all beneficiaries owned by the authenticated customer
   */
  public async listByUser(
    userId: string,
    filter?: { status?: string; currency?: string; search?: string },
  ): Promise<BeneficiaryRecord[]> {
    if (databaseService.connectionState) {
      try {
        const whereClause: any = { userId };
        if (filter?.status && filter.status !== 'ALL') {
          whereClause.status = filter.status;
        }
        if (filter?.currency && filter.currency !== 'ALL') {
          whereClause.currency = filter.currency;
        }
        if (filter?.search) {
          whereClause.OR = [
            { beneficiaryName: { contains: filter.search, mode: 'insensitive' } },
            { accountIdentifier: { contains: filter.search, mode: 'insensitive' } },
          ];
        }

        const items = await databaseService.prisma.beneficiary.findMany({
          where: whereClause,
          orderBy: { createdAt: 'desc' },
        });

        return items.map((i) => this.toRecord(i));
      } catch (err: any) {
        this.logger.warn('Prisma findMany failed, falling back to in-memory', { error: err.message });
      }
    }

    let results = Array.from(this.inMemoryStore.values()).filter((b) => b.userId === userId);
    if (filter?.status && filter.status !== 'ALL') {
      results = results.filter((b) => b.status === filter.status);
    }
    if (filter?.currency && filter.currency !== 'ALL') {
      results = results.filter((b) => b.currency === filter.currency);
    }
    if (filter?.search) {
      const q = filter.search.toLowerCase();
      results = results.filter(
        (b) =>
          b.beneficiaryName.toLowerCase().includes(q) ||
          b.accountIdentifier.toLowerCase().includes(q),
      );
    }

    return results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  /**
   * Get single beneficiary by ID with customer ownership validation
   */
  public async getById(userId: string, id: string): Promise<BeneficiaryRecord | null> {
    if (databaseService.connectionState) {
      try {
        const item = await databaseService.prisma.beneficiary.findFirst({
          where: { id, userId },
        });
        if (item) {
          return this.toRecord(item);
        }
      } catch (err: any) {
        this.logger.warn('Prisma findFirst failed, checking in-memory', { error: err.message });
      }
    }

    const mem = this.inMemoryStore.get(id);
    if (mem && mem.userId === userId) {
      return mem;
    }
    return null;
  }

  /**
   * Update beneficiary details with customer ownership validation
   */
  public async update(
    userId: string,
    id: string,
    input: UpdateBeneficiaryInput,
  ): Promise<BeneficiaryRecord> {
    const existing = await this.getById(userId, id);
    if (!existing) {
      throw new BeneficiaryNotFoundError();
    }

    const now = new Date();
    const updatedRecord: BeneficiaryRecord = {
      ...existing,
      beneficiaryName: input.beneficiaryName ?? existing.beneficiaryName,
      description: input.description !== undefined ? input.description : existing.description,
      bankCode: input.bankCode !== undefined ? input.bankCode : existing.bankCode,
      updatedAt: now.toISOString(),
    };

    if (databaseService.connectionState) {
      try {
        const updated = await databaseService.prisma.beneficiary.update({
          where: { id },
          data: {
            beneficiaryName: updatedRecord.beneficiaryName,
            description: updatedRecord.description,
            bankCode: updatedRecord.bankCode,
            updatedAt: now,
          },
        });
        const mapped = this.toRecord(updated);
        this.inMemoryStore.set(id, mapped);
        this.recordAudit(userId, id, 'BENEFICIARY_UPDATED', input);
        return mapped;
      } catch (err: any) {
        this.logger.warn('Prisma update failed, updating in memory', { error: err.message });
      }
    }

    this.inMemoryStore.set(id, updatedRecord);
    this.recordAudit(userId, id, 'BENEFICIARY_UPDATED', input);
    return updatedRecord;
  }

  /**
   * Soft delete beneficiary by setting status to INACTIVE
   */
  public async delete(userId: string, id: string): Promise<void> {
    const existing = await this.getById(userId, id);
    if (!existing) {
      throw new BeneficiaryNotFoundError();
    }

    const now = new Date();
    if (databaseService.connectionState) {
      try {
        await databaseService.prisma.beneficiary.update({
          where: { id },
          data: {
            status: 'INACTIVE',
            updatedAt: now,
          },
        });
      } catch (err: any) {
        this.logger.warn('Prisma soft delete failed, setting in-memory status', { error: err.message });
      }
    }

    this.inMemoryStore.set(id, {
      ...existing,
      status: 'INACTIVE',
      updatedAt: now.toISOString(),
    });

    this.recordAudit(userId, id, 'BENEFICIARY_DELETED', {
      beneficiaryName: existing.beneficiaryName,
    });
  }

  private recordAudit(actorId: string, targetId: string, action: string, metadata: any) {
    ledgerStore.recordAuditLog({
      actorId,
      targetId,
      action,
      resource: 'BENEFICIARY',
      metadata,
    });
  }

  public clearForTesting() {
    this.inMemoryStore.clear();
  }
}

export const beneficiariesService = new BeneficiariesService();

