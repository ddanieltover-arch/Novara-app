/**
 * Novara Financial — Support Ticketing Specification
 * Stage 2, Prompt 11
 */

import { describe, it, expect, beforeEach } from 'bun:test';
import {
  supportTicketService,
  SupportTicketNotFoundError,
  InvalidTicketStatusTransitionError,
} from './support.service.ts';
import { notificationsService } from '../notifications/notifications.service.ts';

describe('Novara Financial — Support Ticketing Service (Prompt 11)', () => {
  const customerA = 'usr-support-cust-a';
  const customerEmailA = 'customer.a@novara.dev';
  const customerB = 'usr-support-cust-b';
  const customerEmailB = 'customer.b@novara.dev';
  const staffAgent = 'usr-staff-support-1';
  const staffEmail = 'agent1@novara.support';

  beforeEach(() => {
    supportTicketService.clearForTesting();
    notificationsService.clearForTesting();
  });

  describe('1. Ticket Lifecycle & Customer Ownership', () => {
    it('creates a new support ticket in OPEN status and dispatches notification', async () => {
      const ticket = await supportTicketService.createTicket(customerA, customerEmailA, {
        subject: 'Transfer Settlement Question',
        category: 'TRANSFERS_PAYMENTS',
        priority: 'MEDIUM',
        description: 'Why did my internal USD transfer take 15ms to post?',
      });

      expect(ticket.id).toBeDefined();
      expect(ticket.ticketReference).toMatch(/^TKT-\d{8}-[0-9A-F]{6}$/);
      expect(ticket.status).toBe('OPEN');
      expect(ticket.customerId).toBe(customerA);
      expect(ticket.customerEmail).toBe(customerEmailA);

      // Verify customer received an in-app confirmation notification
      const notifs = await notificationsService.listByUser(customerA);
      expect(notifs.total).toBe(1);
      expect(notifs.notifications[0].category).toBe('SUPPORT');
      expect(notifs.notifications[0].title).toContain(ticket.ticketReference);
    });

    it('enforces ownership isolation — Customer B cannot view Customer A ticket', async () => {
      const ticketA = await supportTicketService.createTicket(customerA, customerEmailA, {
        subject: 'Confidential Inquiry',
        category: 'ACCOUNT_ACCESS',
        priority: 'MEDIUM',
        description: 'Account details discussion',
      });

      // Customer A can view
      const detailA = await supportTicketService.getTicketById(customerA, ticketA.id, false);
      expect(detailA.id).toBe(ticketA.id);

      // Customer B cannot view
      expect(
        supportTicketService.getTicketById(customerB, ticketA.id, false),
      ).rejects.toThrow(SupportTicketNotFoundError);
    });

    it('allows staff to view any customer ticket', async () => {
      const ticketA = await supportTicketService.createTicket(customerA, customerEmailA, {
        subject: 'Staff Visibility Test',
        category: 'GENERAL_INQUIRY',
        priority: 'MEDIUM',
        description: 'Testing staff visibility',
      });

      // Staff with isStaff=true can view ticket
      const detailStaff = await supportTicketService.getTicketById(staffAgent, ticketA.id, true);
      expect(detailStaff.id).toBe(ticketA.id);
    });
  });

  describe('2. State Machine Transitions', () => {
    it('executes valid transitions: OPEN -> IN_PROGRESS -> WAITING_FOR_CUSTOMER -> RESOLVED -> CLOSED', async () => {
      const ticket = await supportTicketService.createTicket(customerA, customerEmailA, {
        subject: 'Workflow Test',
        category: 'TECHNICAL_SUPPORT',
        priority: 'MEDIUM',
        description: 'Valid transitions path',
      });

      // Staff assigns and moves to IN_PROGRESS
      const step1 = await supportTicketService.updateStatus(
        ticket.id,
        'IN_PROGRESS',
        staffAgent,
        staffEmail,
        'Investigating transfer trace',
      );
      expect(step1.status).toBe('IN_PROGRESS');

      // Staff requests info from customer
      const step2 = await supportTicketService.updateStatus(
        ticket.id,
        'WAITING_FOR_CUSTOMER',
        staffAgent,
        staffEmail,
        'Awaiting transaction reference',
      );
      expect(step2.status).toBe('WAITING_FOR_CUSTOMER');

      // Staff marks resolved
      const step3 = await supportTicketService.updateStatus(
        ticket.id,
        'RESOLVED',
        staffAgent,
        staffEmail,
        'Issue clarified with customer',
      );
      expect(step3.status).toBe('RESOLVED');

      // Closes permanently
      const step4 = await supportTicketService.updateStatus(
        ticket.id,
        'CLOSED',
        staffAgent,
        staffEmail,
        'Archiving resolved case',
      );
      expect(step4.status).toBe('CLOSED');
      expect(step4.closedAt).not.toBeNull();
    });

    it('rejects invalid status transitions', async () => {
      const ticket = await supportTicketService.createTicket(customerA, customerEmailA, {
        subject: 'Invalid Jump Test',
        category: 'ACCOUNT_ACCESS',
        priority: 'MEDIUM',
        description: 'Testing illegal jump',
      });

      // OPEN cannot directly jump to WAITING_FOR_CUSTOMER or RESOLVED
      expect(
        supportTicketService.updateStatus(ticket.id, 'WAITING_FOR_CUSTOMER', staffAgent, staffEmail),
      ).rejects.toThrow(InvalidTicketStatusTransitionError);

      expect(
        supportTicketService.updateStatus(ticket.id, 'RESOLVED', staffAgent, staffEmail),
      ).rejects.toThrow(InvalidTicketStatusTransitionError);

      // Once closed, cannot transition to anything
      await supportTicketService.updateStatus(ticket.id, 'CLOSED', staffAgent, staffEmail);

      expect(
        supportTicketService.updateStatus(ticket.id, 'IN_PROGRESS', staffAgent, staffEmail),
      ).rejects.toThrow(InvalidTicketStatusTransitionError);
    });

    it('automatically transitions from WAITING_FOR_CUSTOMER to IN_PROGRESS when customer responds', async () => {
      const ticket = await supportTicketService.createTicket(customerA, customerEmailA, {
        subject: 'Auto-Transition Test',
        category: 'TRANSFERS_PAYMENTS',
        priority: 'MEDIUM',
        description: 'Testing auto-resume',
      });

      await supportTicketService.updateStatus(ticket.id, 'IN_PROGRESS', staffAgent, staffEmail);
      await supportTicketService.updateStatus(ticket.id, 'WAITING_FOR_CUSTOMER', staffAgent, staffEmail);

      // Customer posts reply message
      await supportTicketService.addMessage(
        ticket.id,
        customerA,
        customerEmailA,
        'INDIVIDUAL',
        'Here is the requested transfer ref TRF-102030.',
        false,
      );

      // Verify ticket auto-resumed to IN_PROGRESS
      const updated = await supportTicketService.getTicketById(customerA, ticket.id, false);
      expect(updated.status).toBe('IN_PROGRESS');
    });
  });

  describe('3. Staff Assignment & Communication', () => {
    it('assigns staff agent and records audit history', async () => {
      const ticket = await supportTicketService.createTicket(customerA, customerEmailA, {
        subject: 'Assignment Test',
        category: 'COMPLIANCE_KYC',
        priority: 'HIGH',
        description: 'Needs tier review',
      });

      const assigned = await supportTicketService.assignTicket(
        ticket.id,
        staffAgent,
        staffEmail,
        staffAgent,
        staffEmail,
      );

      expect(assigned.assignedStaffId).toBe(staffAgent);
      expect(assigned.assignedStaffEmail).toBe(staffEmail);

      const detail = await supportTicketService.getTicketById(staffAgent, ticket.id, true);
      const assignHistory = detail.history?.find((h) => h.action === 'TICKET_ASSIGNED');
      expect(assignHistory).toBeDefined();
    });

    it('allows staff response and alerts customer via in-app notification', async () => {
      const ticket = await supportTicketService.createTicket(customerA, customerEmailA, {
        subject: 'Response Notice Test',
        category: 'GENERAL_INQUIRY',
        priority: 'LOW',
        description: 'Question about currency fees',
      });

      await supportTicketService.addMessage(
        ticket.id,
        staffAgent,
        staffEmail,
        'SUPPORT',
        'Novara Financial does not charge fees for simulated internal transfers.',
        true,
      );

      const notifs = await notificationsService.listByUser(customerA);
      const staffReplyNotif = notifs.notifications.find((n) => n.title.includes('Support Update'));
      expect(staffReplyNotif).toBeDefined();
      expect(staffReplyNotif?.message).toContain('staff member replied');
    });
  });
});

