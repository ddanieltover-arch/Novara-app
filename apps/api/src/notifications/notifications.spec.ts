/**
 * Novara Financial — In-App Notifications Specification
 * Stage 2, Prompt 11
 */

import { describe, it, expect, beforeEach } from 'bun:test';
import {
  notificationsService,
  NotificationNotFoundError,
} from './notifications.service.ts';

describe('Novara Financial — In-App Notifications (Prompt 11)', () => {
  const customerA = 'usr-notif-customer-a';
  const customerB = 'usr-notif-customer-b';

  beforeEach(() => {
    notificationsService.clearForTesting();
  });

  describe('1. Creation & Delivery', () => {
    it('creates notification and delivers to user with unread status', async () => {
      const notif = await notificationsService.create({
        userId: customerA,
        category: 'TRANSFER',
        title: 'Transfer Received',
        message: 'You received 150.00 USD.',
        referenceId: 'trf-123',
        referenceType: 'TRANSFER',
      });

      expect(notif.id).toBeDefined();
      expect(notif.userId).toBe(customerA);
      expect(notif.isRead).toBe(false);
      expect(notif.readAt).toBeNull();
      expect(notif.category).toBe('TRANSFER');

      const count = await notificationsService.getUnreadCount(customerA);
      expect(count).toBe(1);
    });

    it('isolates notification feeds between users', async () => {
      await notificationsService.create({
        userId: customerA,
        category: 'SECURITY',
        title: 'Security Alert',
        message: 'New session started',
      });

      await notificationsService.create({
        userId: customerB,
        category: 'ACCOUNT',
        title: 'Account Approved',
        message: 'Your account is active',
      });

      const listA = await notificationsService.listByUser(customerA);
      const listB = await notificationsService.listByUser(customerB);

      expect(listA.total).toBe(1);
      expect(listA.notifications[0].title).toBe('Security Alert');

      expect(listB.total).toBe(1);
      expect(listB.notifications[0].title).toBe('Account Approved');
    });
  });

  describe('2. Read State Management', () => {
    it('marks a single notification as read', async () => {
      const notif = await notificationsService.create({
        userId: customerA,
        category: 'SYSTEM',
        title: 'System Notice',
        message: 'Scheduled maintenance',
      });

      const readNotif = await notificationsService.markAsRead(customerA, notif.id);
      expect(readNotif.isRead).toBe(true);
      expect(readNotif.readAt).not.toBeNull();

      const count = await notificationsService.getUnreadCount(customerA);
      expect(count).toBe(0);
    });

    it('prevents Customer B from marking Customer A notification as read', async () => {
      const notif = await notificationsService.create({
        userId: customerA,
        category: 'SYSTEM',
        title: 'Confidential Notice',
        message: 'Personal notice',
      });

      expect(notificationsService.markAsRead(customerB, notif.id)).rejects.toThrow(
        NotificationNotFoundError,
      );
    });

    it('marks all notifications as read for a user', async () => {
      await notificationsService.create({
        userId: customerA,
        category: 'TRANSFER',
        title: 'Transfer 1',
        message: 'Done',
      });
      await notificationsService.create({
        userId: customerA,
        category: 'TRANSFER',
        title: 'Transfer 2',
        message: 'Done',
      });
      await notificationsService.create({
        userId: customerB,
        category: 'TRANSFER',
        title: 'Customer B Transfer',
        message: 'Done',
      });

      const result = await notificationsService.markAllAsRead(customerA);
      expect(result.count).toBe(2);

      const countA = await notificationsService.getUnreadCount(customerA);
      expect(countA).toBe(0);

      // Customer B unread count remains 1
      const countB = await notificationsService.getUnreadCount(customerB);
      expect(countB).toBe(1);
    });
  });

  describe('3. Filtering & Pagination', () => {
    it('filters notifications by category and unread status', async () => {
      const n1 = await notificationsService.create({
        userId: customerA,
        category: 'TRANSFER',
        title: 'Transfer Notice',
        message: 'Details',
      });
      await notificationsService.create({
        userId: customerA,
        category: 'SECURITY',
        title: 'Security Notice',
        message: 'Details',
      });

      // Mark n1 as read
      await notificationsService.markAsRead(customerA, n1.id);

      const transferOnly = await notificationsService.listByUser(customerA, { category: 'TRANSFER' });
      expect(transferOnly.total).toBe(1);
      expect(transferOnly.notifications[0].category).toBe('TRANSFER');

      const unreadOnly = await notificationsService.listByUser(customerA, { unreadOnly: true });
      expect(unreadOnly.total).toBe(1);
      expect(unreadOnly.notifications[0].category).toBe('SECURITY');
    });

    it('deletes a notification with ownership validation', async () => {
      const notif = await notificationsService.create({
        userId: customerA,
        category: 'ACCOUNT',
        title: 'Account Update',
        message: 'Update message',
      });

      // Customer B cannot delete
      expect(notificationsService.delete(customerB, notif.id)).rejects.toThrow(
        NotificationNotFoundError,
      );

      // Customer A deletes successfully
      await notificationsService.delete(customerA, notif.id);

      const list = await notificationsService.listByUser(customerA);
      expect(list.total).toBe(0);
    });
  });
});

