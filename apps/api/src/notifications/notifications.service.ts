/**
 * Novara Financial — Persistent Notification Management Service
 * Stage 2, Prompt 11
 */

import crypto from 'node:crypto';
import { databaseService, ledgerStore } from '@novara/database';
import { NotificationCategory, NotificationRecord } from '@novara/shared';
import { StructuredLogger } from '../common/logger/structured-logger.service.ts';

export interface CreateNotificationParams {
  userId: string;
  category: NotificationCategory;
  title: string;
  message: string;
  referenceId?: string | null;
  referenceType?: string | null;
  metadata?: Record<string, unknown> | null;
}

export interface ListNotificationsOptions {
  page?: number;
  limit?: number;
  category?: string;
  unreadOnly?: boolean;
}

export class NotificationNotFoundError extends Error {
  constructor(message = 'Notification not found or access denied.') {
    super(message);
    this.name = 'NotificationNotFoundError';
  }
}

export class NotificationsService {
  private readonly logger = new StructuredLogger('NotificationsService');
  private readonly inMemoryStore = new Map<string, NotificationRecord>();

  private toRecord(item: any): NotificationRecord {
    return {
      id: item.id,
      userId: item.userId,
      category: item.category as NotificationCategory,
      title: item.title,
      message: item.message,
      isRead: Boolean(item.isRead),
      readAt: item.readAt ? (item.readAt instanceof Date ? item.readAt.toISOString() : String(item.readAt)) : null,
      referenceId: item.referenceId || null,
      referenceType: item.referenceType || null,
      metadata: item.metadata || null,
      createdAt: item.createdAt instanceof Date ? item.createdAt.toISOString() : String(item.createdAt),
      updatedAt: item.updatedAt instanceof Date ? item.updatedAt.toISOString() : String(item.updatedAt),
    };
  }

  /**
   * Create an in-app notification for a user
   */
  public async create(params: CreateNotificationParams): Promise<NotificationRecord> {
    const id = crypto.randomUUID();
    const now = new Date();

    const record: NotificationRecord = {
      id,
      userId: params.userId,
      category: params.category,
      title: params.title,
      message: params.message,
      isRead: false,
      readAt: null,
      referenceId: params.referenceId || null,
      referenceType: params.referenceType || null,
      metadata: params.metadata || null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    if (databaseService.connectionState) {
      try {
        const created = await databaseService.prisma.notification.create({
          data: {
            id,
            userId: params.userId,
            category: params.category,
            title: params.title,
            message: params.message,
            isRead: false,
            readAt: null,
            referenceId: params.referenceId || null,
            referenceType: params.referenceType || null,
            metadata: (params.metadata || undefined) as any,
          },
        });
        const mapped = this.toRecord(created);
        this.inMemoryStore.set(id, mapped);
        return mapped;
      } catch (err: any) {
        this.logger.warn('Prisma create notification failed, falling back to in-memory', { error: err.message });
        this.inMemoryStore.set(id, record);
      }
    } else {
      this.inMemoryStore.set(id, record);
    }

    return record;
  }

  /**
   * List notifications for a user with pagination and category filtering
   */
  public async listByUser(
    userId: string,
    options: ListNotificationsOptions = {},
  ): Promise<{ notifications: NotificationRecord[]; total: number; page: number; limit: number; unreadCount: number }> {
    const page = Math.max(1, options.page || 1);
    const limit = Math.min(100, Math.max(1, options.limit || 20));
    const skip = (page - 1) * limit;

    if (databaseService.connectionState) {
      try {
        const whereClause: any = { userId };
        if (options.category && options.category !== 'ALL') {
          whereClause.category = options.category;
        }
        if (options.unreadOnly) {
          whereClause.isRead = false;
        }

        const [items, total, unreadCount] = await Promise.all([
          databaseService.prisma.notification.findMany({
            where: whereClause,
            orderBy: { createdAt: 'desc' },
            skip,
            take: limit,
          }),
          databaseService.prisma.notification.count({ where: whereClause }),
          databaseService.prisma.notification.count({ where: { userId, isRead: false } }),
        ]);

        return {
          notifications: items.map((i) => this.toRecord(i)),
          total,
          page,
          limit,
          unreadCount,
        };
      } catch (err: any) {
        this.logger.warn('Prisma findMany notifications failed, falling back to in-memory', { error: err.message });
      }
    }

    // In-memory fallback
    let userNotifs = Array.from(this.inMemoryStore.values()).filter((n) => n.userId === userId);
    const unreadCount = userNotifs.filter((n) => !n.isRead).length;

    if (options.category && options.category !== 'ALL') {
      userNotifs = userNotifs.filter((n) => n.category === options.category);
    }
    if (options.unreadOnly) {
      userNotifs = userNotifs.filter((n) => !n.isRead);
    }

    userNotifs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const total = userNotifs.length;
    const paginated = userNotifs.slice(skip, skip + limit);

    return {
      notifications: paginated,
      total,
      page,
      limit,
      unreadCount,
    };
  }

  /**
   * Get unread notification count for a user
   */
  public async getUnreadCount(userId: string): Promise<number> {
    if (databaseService.connectionState) {
      try {
        return await databaseService.prisma.notification.count({
          where: { userId, isRead: false },
        });
      } catch (err: any) {
        this.logger.warn('Prisma count unread failed, checking memory', { error: err.message });
      }
    }

    return Array.from(this.inMemoryStore.values()).filter((n) => n.userId === userId && !n.isRead).length;
  }

  /**
   * Mark single notification as read
   */
  public async markAsRead(userId: string, id: string): Promise<NotificationRecord> {
    const existing = this.inMemoryStore.get(id);
    const now = new Date();

    if (databaseService.connectionState) {
      try {
        const item = await databaseService.prisma.notification.findFirst({
          where: { id, userId },
        });
        if (!item) {
          throw new NotificationNotFoundError();
        }

        const updated = await databaseService.prisma.notification.update({
          where: { id },
          data: {
            isRead: true,
            readAt: now,
          },
        });
        const mapped = this.toRecord(updated);
        this.inMemoryStore.set(id, mapped);
        return mapped;
      } catch (err: any) {
        if (err instanceof NotificationNotFoundError) throw err;
        this.logger.warn('Prisma markAsRead failed, checking memory', { error: err.message });
      }
    }

    if (!existing || existing.userId !== userId) {
      throw new NotificationNotFoundError();
    }

    const updated: NotificationRecord = {
      ...existing,
      isRead: true,
      readAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    this.inMemoryStore.set(id, updated);
    return updated;
  }

  /**
   * Mark all notifications as read for a user
   */
  public async markAllAsRead(userId: string): Promise<{ count: number }> {
    const now = new Date();

    if (databaseService.connectionState) {
      try {
        const result = await databaseService.prisma.notification.updateMany({
          where: { userId, isRead: false },
          data: {
            isRead: true,
            readAt: now,
          },
        });

        // Update in-memory store
        for (const [id, notif] of this.inMemoryStore.entries()) {
          if (notif.userId === userId && !notif.isRead) {
            this.inMemoryStore.set(id, {
              ...notif,
              isRead: true,
              readAt: now.toISOString(),
              updatedAt: now.toISOString(),
            });
          }
        }

        return { count: result.count };
      } catch (err: any) {
        this.logger.warn('Prisma markAllAsRead failed, updating memory', { error: err.message });
      }
    }

    let count = 0;
    for (const [id, notif] of this.inMemoryStore.entries()) {
      if (notif.userId === userId && !notif.isRead) {
        this.inMemoryStore.set(id, {
          ...notif,
          isRead: true,
          readAt: now.toISOString(),
          updatedAt: now.toISOString(),
        });
        count++;
      }
    }

    return { count };
  }

  /**
   * Delete a notification with ownership validation
   */
  public async delete(userId: string, id: string): Promise<void> {
    if (databaseService.connectionState) {
      try {
        const item = await databaseService.prisma.notification.findFirst({
          where: { id, userId },
        });
        if (!item) {
          throw new NotificationNotFoundError();
        }

        await databaseService.prisma.notification.delete({
          where: { id },
        });
        this.inMemoryStore.delete(id);
        return;
      } catch (err: any) {
        if (err instanceof NotificationNotFoundError) throw err;
        this.logger.warn('Prisma delete notification failed, deleting from memory', { error: err.message });
      }
    }

    const existing = this.inMemoryStore.get(id);
    if (!existing || existing.userId !== userId) {
      throw new NotificationNotFoundError();
    }
    this.inMemoryStore.delete(id);
  }

  public clearForTesting() {
    this.inMemoryStore.clear();
  }
}

export const notificationsService = new NotificationsService();

