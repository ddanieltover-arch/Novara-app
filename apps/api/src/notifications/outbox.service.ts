/**
 * Novara Financial — Transactional Notification Outbox Service
 * Stage 2, Prompt 11.1
 *
 * Implements a reliable, durable outbox pattern for in-app notifications.
 * Guarantees that notifications are only dispatched when operations succeed,
 * provides retry capability, and prevents duplicate notification creation
 * through strict eventId deduplication.
 */

import crypto from 'node:crypto';
import { databaseService } from '@novara/database';
import { NotificationCategory } from '@novara/shared';
import { notificationsService } from './notifications.service.ts';
import { StructuredLogger } from '../common/logger/structured-logger.service.ts';

export interface OutboxEventParams {
  eventId: string; // Strict unique deduplication key
  eventType: string;
  userId: string;
  category: NotificationCategory;
  title: string;
  message: string;
  referenceId?: string | null;
  referenceType?: string | null;
  metadata?: Record<string, unknown> | null;
}

export interface OutboxRecord {
  id: string;
  eventId: string;
  eventType: string;
  userId: string;
  category: string;
  title: string;
  message: string;
  referenceId?: string | null;
  referenceType?: string | null;
  metadata?: Record<string, unknown> | null;
  status: 'PENDING' | 'PROCESSED' | 'FAILED';
  retryCount: number;
  lastError?: string | null;
  createdAt: string;
  processedAt?: string | null;
}

export class NotificationOutboxService {
  private readonly logger = new StructuredLogger('NotificationOutboxService');
  private readonly memoryOutbox = new Map<string, OutboxRecord>();
  private readonly maxRetries = 3;

  /**
   * Enqueue an event into the transactional outbox.
   * If a transaction client (Prisma Tx) is passed, writes atomically within that transaction.
   * Duplicate eventIds are ignored gracefully (Idempotency).
   */
  public async queueEvent(params: OutboxEventParams, txClient?: any): Promise<OutboxRecord | null> {
    const client = txClient || (databaseService.connectionState ? databaseService.prisma : null);
    const now = new Date();
    const id = crypto.randomUUID();

    const record: OutboxRecord = {
      id,
      eventId: params.eventId,
      eventType: params.eventType,
      userId: params.userId,
      category: params.category,
      title: params.title,
      message: params.message,
      referenceId: params.referenceId || null,
      referenceType: params.referenceType || null,
      metadata: params.metadata || null,
      status: 'PENDING',
      retryCount: 0,
      lastError: null,
      createdAt: now.toISOString(),
      processedAt: null,
    };

    if (client) {
      try {
        const created = await client.notificationOutbox.create({
          data: {
            id,
            eventId: params.eventId,
            eventType: params.eventType,
            userId: params.userId,
            category: params.category,
            title: params.title,
            message: params.message,
            referenceId: params.referenceId || null,
            referenceType: params.referenceType || null,
            metadata: (params.metadata || undefined) as any,
            status: 'PENDING',
            retryCount: 0,
          },
        });

        const mapped: OutboxRecord = {
          id: created.id,
          eventId: created.eventId,
          eventType: created.eventType,
          userId: created.userId,
          category: created.category,
          title: created.title,
          message: created.message,
          referenceId: created.referenceId,
          referenceType: created.referenceType,
          metadata: created.metadata as any,
          status: created.status as any,
          retryCount: created.retryCount,
          lastError: created.lastError,
          createdAt: created.createdAt.toISOString(),
          processedAt: created.processedAt ? created.processedAt.toISOString() : null,
        };

        this.memoryOutbox.set(params.eventId, mapped);
        return mapped;
      } catch (err: any) {
        // Idempotency: if eventId already exists (P2002), return existing record without error
        if (err.code === 'P2002' || err.message?.includes('event_id')) {
          this.logger.info(`Duplicate outbox event suppressed: ${params.eventId}`);
          return this.memoryOutbox.get(params.eventId) || null;
        }
        this.logger.warn(`Failed to persist outbox event in database, saving to memory: ${err.message}`);
      }
    }

    // In-memory idempotency check
    if (this.memoryOutbox.has(params.eventId)) {
      this.logger.info(`Duplicate outbox event suppressed in memory: ${params.eventId}`);
      return this.memoryOutbox.get(params.eventId)!;
    }

    this.memoryOutbox.set(params.eventId, record);
    return record;
  }

  /**
   * Process pending outbox events and convert them to persistent in-app notifications
   */
  public async processPending(limit = 20): Promise<{ processed: number; failed: number }> {
    let pendingEvents: OutboxRecord[] = [];

    if (databaseService.connectionState) {
      try {
        const items = await databaseService.prisma.notificationOutbox.findMany({
          where: { status: 'PENDING' },
          take: limit,
          orderBy: { createdAt: 'asc' },
        });

        pendingEvents = items.map((i) => ({
          id: i.id,
          eventId: i.eventId,
          eventType: i.eventType,
          userId: i.userId,
          category: i.category,
          title: i.title,
          message: i.message,
          referenceId: i.referenceId,
          referenceType: i.referenceType,
          metadata: i.metadata as any,
          status: i.status as any,
          retryCount: i.retryCount,
          lastError: i.lastError,
          createdAt: i.createdAt.toISOString(),
          processedAt: i.processedAt ? i.processedAt.toISOString() : null,
        }));
      } catch (err: any) {
        this.logger.warn(`Failed to read pending outbox items from database: ${err.message}`);
      }
    }

    if (pendingEvents.length === 0) {
      pendingEvents = Array.from(this.memoryOutbox.values())
        .filter((e) => e.status === 'PENDING')
        .slice(0, limit);
    }

    let processed = 0;
    let failed = 0;

    for (const event of pendingEvents) {
      try {
        // Dispatch in-app notification
        await notificationsService.create({
          userId: event.userId,
          category: event.category as NotificationCategory,
          title: event.title,
          message: event.message,
          referenceId: event.referenceId,
          referenceType: event.referenceType,
          metadata: event.metadata,
        });

        // Mark as PROCESSED
        const now = new Date();
        event.status = 'PROCESSED';
        event.processedAt = now.toISOString();

        if (databaseService.connectionState) {
          try {
            await databaseService.prisma.notificationOutbox.update({
              where: { id: event.id },
              data: {
                status: 'PROCESSED',
                processedAt: now,
              },
            });
          } catch (dbErr: any) {
            this.logger.warn(`Failed to update outbox event to PROCESSED in DB: ${dbErr.message}`);
          }
        }

        this.memoryOutbox.set(event.eventId, event);
        processed++;
      } catch (err: any) {
        failed++;
        event.retryCount += 1;
        event.lastError = err.message || 'Unknown processing error';

        if (event.retryCount >= this.maxRetries) {
          event.status = 'FAILED';
        }

        if (databaseService.connectionState) {
          try {
            await databaseService.prisma.notificationOutbox.update({
              where: { id: event.id },
              data: {
                status: event.status,
                retryCount: event.retryCount,
                lastError: event.lastError,
              },
            });
          } catch (dbErr: any) {
            this.logger.warn(`Failed to update outbox error in DB: ${dbErr.message}`);
          }
        }

        this.memoryOutbox.set(event.eventId, event);
      }
    }

    return { processed, failed };
  }

  /**
   * Reset failed events to PENDING so they can be retried
   */
  public async retryFailed(): Promise<number> {
    let retried = 0;

    if (databaseService.connectionState) {
      try {
        const updateResult = await databaseService.prisma.notificationOutbox.updateMany({
          where: { status: 'FAILED' },
          data: {
            status: 'PENDING',
            retryCount: 0,
            lastError: null,
          },
        });
        retried = updateResult.count;
      } catch (err: any) {
        this.logger.warn(`Failed to retry outbox events in DB: ${err.message}`);
      }
    }

    for (const event of this.memoryOutbox.values()) {
      if (event.status === 'FAILED') {
        event.status = 'PENDING';
        event.retryCount = 0;
        event.lastError = null;
        retried++;
      }
    }

    return retried;
  }

  /**
   * Check status of an event by eventId
   */
  public async getEventByEventId(eventId: string): Promise<OutboxRecord | null> {
    if (databaseService.connectionState) {
      try {
        const item = await databaseService.prisma.notificationOutbox.findUnique({
          where: { eventId },
        });
        if (item) {
          return {
            id: item.id,
            eventId: item.eventId,
            eventType: item.eventType,
            userId: item.userId,
            category: item.category,
            title: item.title,
            message: item.message,
            referenceId: item.referenceId,
            referenceType: item.referenceType,
            metadata: item.metadata as any,
            status: item.status as any,
            retryCount: item.retryCount,
            lastError: item.lastError,
            createdAt: item.createdAt.toISOString(),
            processedAt: item.processedAt ? item.processedAt.toISOString() : null,
          };
        }
      } catch (err: any) {
        this.logger.warn(`Failed to fetch outbox event from DB: ${err.message}`);
      }
    }

    return this.memoryOutbox.get(eventId) || null;
  }

  public clearForTesting() {
    this.memoryOutbox.clear();
  }
}

export const notificationOutboxService = new NotificationOutboxService();

