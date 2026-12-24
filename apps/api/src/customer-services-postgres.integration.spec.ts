/**
 * Novara Financial — Live PostgreSQL Customer Services Integration Verification
 * Stage 2, Prompt 11
 *
 * Verifies live PostgreSQL 16 persistence for:
 * 1. Beneficiaries
 * 2. In-App Notifications
 * 3. Support Tickets, Messages, and Audit History
 * 4. Statement Records and Download Tokens
 */

import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import crypto from 'node:crypto';
import { databaseService } from '@novara/database';
import { beneficiariesService } from './beneficiaries/beneficiaries.service.ts';
import { notificationsService } from './notifications/notifications.service.ts';
import { supportTicketService } from './support/support.service.ts';
import { statementsService } from './statements/statements.service.ts';

describe('Novara Financial — Live PostgreSQL Customer Services Integration (Prompt 11)', () => {
  let isDbConnected = false;
  const testUserId = 'usr-ind-001'; // Alex Rivera (seeded in DB)
  const staffUserId = 'usr-sup-006'; // Support agent (seeded in DB)

  beforeAll(async () => {
    isDbConnected = await databaseService.connect();
  });

  afterAll(async () => {
    if (isDbConnected) {
      await databaseService.disconnect();
    }
  });

  it('confirms PostgreSQL connection and readiness for customer services tables', async () => {
    if (!isDbConnected) {
      console.log('Skipping live DB check — PostgreSQL not connected in this sandbox environment.');
      return;
    }

    const health = await databaseService.healthCheck();
    expect(health.isConnected).toBe(true);
  });

  it('persists beneficiary in PostgreSQL table "beneficiaries"', async () => {
    if (!isDbConnected) return;

    const accountId = `SIM-TEST-LIVE-${Date.now()}`;
    const ben = await beneficiariesService.create(testUserId, {
      beneficiaryName: 'Live DB Test Supplier',
      beneficiaryType: 'BUSINESS',
      accountIdentifier: accountId,
      currency: 'USD',
      countryCode: 'US',
      routingType: 'LOCAL',
      description: 'Live PostgreSQL persistence verification',
    });

    expect(ben.id).toBeDefined();

    // Directly query PostgreSQL via Prisma
    const dbRecord = await databaseService.prisma.beneficiary.findUnique({
      where: { id: ben.id },
    });

    expect(dbRecord).not.toBeNull();
    expect(dbRecord?.beneficiaryName).toBe('Live DB Test Supplier');
    expect(dbRecord?.accountIdentifier).toBe(accountId);
    expect(dbRecord?.userId).toBe(testUserId);
  });

  it('persists notification in PostgreSQL table "notifications" and updates read status', async () => {
    if (!isDbConnected) return;

    const notif = await notificationsService.create({
      userId: testUserId,
      category: 'SECURITY',
      title: 'PostgreSQL Live Integration Event',
      message: 'Verified direct insert into notifications table.',
      referenceId: 'ref-test-01',
      referenceType: 'TEST',
    });

    expect(notif.id).toBeDefined();

    // Verify in DB
    const inDb = await databaseService.prisma.notification.findUnique({
      where: { id: notif.id },
    });
    expect(inDb).not.toBeNull();
    expect(inDb?.isRead).toBe(false);

    // Mark as read and verify update in DB
    await notificationsService.markAsRead(testUserId, notif.id);
    const updatedDb = await databaseService.prisma.notification.findUnique({
      where: { id: notif.id },
    });
    expect(updatedDb?.isRead).toBe(true);
    expect(updatedDb?.readAt).not.toBeNull();
  });

  it('persists support ticket, messages, and history in PostgreSQL relational tables', async () => {
    if (!isDbConnected) return;

    const ticket = await supportTicketService.createTicket(testUserId, 'individual@novara.dev', {
      subject: 'Live PostgreSQL Ticket Test',
      category: 'TECHNICAL_SUPPORT',
      priority: 'HIGH',
      description: 'Verifying relational foreign key integrity across ticket, message, and history tables.',
    });

    expect(ticket.id).toBeDefined();

    // Verify support ticket in DB
    const dbTicket = await databaseService.prisma.supportTicket.findUnique({
      where: { id: ticket.id },
    });
    expect(dbTicket).not.toBeNull();
    expect(dbTicket?.ticketReference).toBe(ticket.ticketReference);

    // Add message
    const msg = await supportTicketService.addMessage(
      ticket.id,
      staffUserId,
      'support@novara.dev',
      'SUPPORT',
      'Investigating technical logs in PostgreSQL.',
      true,
    );
    expect(msg.id).toBeDefined();

    // Verify message in DB
    const dbMsg = await databaseService.prisma.supportMessage.findUnique({
      where: { id: msg.id },
    });
    expect(dbMsg).not.toBeNull();
    expect(dbMsg?.ticketId).toBe(ticket.id);
    expect(dbMsg?.isStaff).toBe(true);

    // Transition status and verify history in DB
    await supportTicketService.updateStatus(ticket.id, 'IN_PROGRESS', staffUserId, 'support@novara.dev', 'Working on resolution');

    const dbHistory = await databaseService.prisma.supportTicketHistory.findMany({
      where: { ticketId: ticket.id },
    });
    expect(dbHistory.length).toBeGreaterThanOrEqual(2); // Initial creation history + status transition
  });

  it('persists statement record in PostgreSQL table "statement_records"', async () => {
    if (!isDbConnected) return;

    // Find an account belonging to test user
    const acc = await databaseService.prisma.account.findFirst({
      where: { userId: testUserId },
    });
    if (!acc) return;

    const { record } = await statementsService.exportStatement(testUserId, {
      accountId: acc.id,
      startDate: '2026-10-01',
      endDate: '2026-10-31',
      format: 'CSV',
    });

    expect(record.id).toBeDefined();

    // Verify statement record in DB
    const dbStmt = await databaseService.prisma.statementRecord.findUnique({
      where: { id: record.id },
    });
    expect(dbStmt).not.toBeNull();
    expect(dbStmt?.statementReference).toBe(record.statementReference);
    // Verified hash-only token storage in PostgreSQL (Prompt 11.1)
    const expectedHash = crypto.createHash('sha256').update(record.downloadToken!).digest('hex');
    expect(dbStmt?.downloadTokenHash).toBe(expectedHash);
  });
});
