/**
 * Novara Financial — Customer Support & Ticketing Service
 * Stage 2, Prompt 11
 */

import crypto from 'node:crypto';
import { databaseService, ledgerStore } from '@novara/database';
import {
  SupportTicketRecord,
  SupportMessageRecord,
  SupportTicketHistoryRecord,
  SupportTicketStatus,
  SupportTicketPriority,
  SupportTicketCategory,
} from '@novara/shared';
import {
  CreateSupportTicketInput,
  CreateSupportMessageInput,
  UpdateSupportTicketStatusInput,
} from '@novara/validation';
import { notificationsService } from '../notifications/notifications.service.ts';
import { StructuredLogger } from '../common/logger/structured-logger.service.ts';

export class SupportTicketNotFoundError extends Error {
  constructor(message = 'Support ticket not found or access denied.') {
    super(message);
    this.name = 'SupportTicketNotFoundError';
  }
}

export class InvalidTicketStatusTransitionError extends Error {
  constructor(fromStatus: string, toStatus: string) {
    super(`Invalid ticket status transition from ${fromStatus} to ${toStatus}.`);
    this.name = 'InvalidTicketStatusTransitionError';
  }
}

export class ClosedTicketModificationError extends Error {
  constructor(message = 'Cannot modify or add messages to a closed support ticket.') {
    super(message);
    this.name = 'ClosedTicketModificationError';
  }
}

export class SupportTicketService {
  private readonly logger = new StructuredLogger('SupportTicketService');

  // In-memory stores for fallback
  private readonly tickets = new Map<string, SupportTicketRecord>();
  private readonly messages = new Map<string, SupportMessageRecord[]>();
  private readonly history = new Map<string, SupportTicketHistoryRecord[]>();

  private generateTicketReference(): string {
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `TKT-${today}-${rand}`;
  }

  private isValidTransition(from: SupportTicketStatus, to: SupportTicketStatus): boolean {
    if (from === to) return true;
    switch (from) {
      case 'OPEN':
        return to === 'IN_PROGRESS' || to === 'CLOSED';
      case 'IN_PROGRESS':
        return to === 'WAITING_FOR_CUSTOMER' || to === 'RESOLVED' || to === 'CLOSED';
      case 'WAITING_FOR_CUSTOMER':
        return to === 'IN_PROGRESS' || to === 'RESOLVED' || to === 'CLOSED';
      case 'RESOLVED':
        return to === 'CLOSED' || to === 'OPEN';
      case 'CLOSED':
        return false; // Terminal state
      default:
        return false;
    }
  }

  /**
   * Customer creates a new support ticket
   */
  public async createTicket(
    customerId: string,
    customerEmail: string,
    input: CreateSupportTicketInput,
  ): Promise<SupportTicketRecord> {
    const id = crypto.randomUUID();
    const reference = this.generateTicketReference();
    const now = new Date();

    const record: SupportTicketRecord = {
      id,
      ticketReference: reference,
      customerId,
      customerEmail,
      subject: input.subject,
      category: input.category as SupportTicketCategory,
      description: input.description,
      priority: (input.priority as SupportTicketPriority) || 'MEDIUM',
      status: 'OPEN',
      assignedStaffId: null,
      assignedStaffEmail: null,
      closedAt: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      messages: [],
      history: [],
    };

    const initialHistory: SupportTicketHistoryRecord = {
      id: crypto.randomUUID(),
      ticketId: id,
      actorId: customerId,
      actorEmail: customerEmail,
      previousStatus: 'NONE',
      newStatus: 'OPEN',
      action: 'TICKET_CREATED',
      reason: 'Initial ticket submission',
      createdAt: now.toISOString(),
    };

    if (databaseService.connectionState) {
      try {
        const created = await databaseService.prisma.supportTicket.create({
          data: {
            id,
            ticketReference: reference,
            customerId,
            subject: input.subject,
            category: input.category,
            description: input.description,
            priority: input.priority || 'MEDIUM',
            status: 'OPEN',
            assignedStaffId: null,
            closedAt: null,
          },
        });

        await databaseService.prisma.supportTicketHistory.create({
          data: {
            id: initialHistory.id,
            ticketId: id,
            actorId: customerId,
            previousStatus: 'NONE',
            newStatus: 'OPEN',
            action: 'TICKET_CREATED',
            reason: 'Initial ticket submission',
          },
        });

        record.id = created.id;
      } catch (err: any) {
        this.logger.warn('Prisma create support ticket failed, saving to memory', { error: err.message });
      }
    }

    record.history = [initialHistory];
    this.tickets.set(id, record);
    this.messages.set(id, []);
    this.history.set(id, [initialHistory]);

    // Send notification to customer
    await notificationsService.create({
      userId: customerId,
      category: 'SUPPORT',
      title: `Support Ticket Received: ${reference}`,
      message: `Your ticket regarding "${input.subject}" has been received. Our team will review it shortly.`,
      referenceId: id,
      referenceType: 'SUPPORT_TICKET',
    });

    // Audit log
    ledgerStore.recordAuditLog({
      actorId: customerId,
      targetId: id,
      action: 'SUPPORT_TICKET_CREATED',
      resource: 'SUPPORT_TICKET',
      metadata: { ticketReference: reference, category: input.category },
    });

    return record;
  }

  /**
   * List customer's own tickets
   */
  public async listCustomerTickets(
    customerId: string,
    filter?: { status?: string },
  ): Promise<SupportTicketRecord[]> {
    if (databaseService.connectionState) {
      try {
        const whereClause: any = { customerId };
        if (filter?.status && filter.status !== 'ALL') {
          whereClause.status = filter.status;
        }

        const items = await databaseService.prisma.supportTicket.findMany({
          where: whereClause,
          include: {
            customer: { select: { email: true } },
            assignedStaff: { select: { email: true } },
          },
          orderBy: { createdAt: 'desc' },
        });

        return items.map((t) => ({
          id: t.id,
          ticketReference: t.ticketReference,
          customerId: t.customerId,
          customerEmail: t.customer?.email,
          subject: t.subject,
          category: t.category as SupportTicketCategory,
          description: t.description,
          priority: t.priority as SupportTicketPriority,
          status: t.status as SupportTicketStatus,
          assignedStaffId: t.assignedStaffId,
          assignedStaffEmail: t.assignedStaff?.email || null,
          closedAt: t.closedAt ? t.closedAt.toISOString() : null,
          createdAt: t.createdAt.toISOString(),
          updatedAt: t.updatedAt.toISOString(),
        }));
      } catch (err: any) {
        this.logger.warn('Prisma listCustomerTickets failed, checking memory', { error: err.message });
      }
    }

    let results = Array.from(this.tickets.values()).filter((t) => t.customerId === customerId);
    if (filter?.status && filter.status !== 'ALL') {
      results = results.filter((t) => t.status === filter.status);
    }
    return results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  /**
   * Get single ticket by ID with messages and history
   */
  public async getTicketById(
    userId: string,
    ticketId: string,
    isStaff = false,
  ): Promise<SupportTicketRecord> {
    if (databaseService.connectionState) {
      try {
        const whereClause: any = { id: ticketId };
        if (!isStaff) {
          whereClause.customerId = userId;
        }

        const ticket = await databaseService.prisma.supportTicket.findFirst({
          where: whereClause,
          include: {
            customer: { select: { email: true } },
            assignedStaff: { select: { email: true } },
            messages: {
              include: { sender: { select: { email: true } } },
              orderBy: { createdAt: 'asc' },
            },
            history: {
              include: { actor: { select: { email: true } } },
              orderBy: { createdAt: 'asc' },
            },
          },
        });

        if (ticket) {
          return {
            id: ticket.id,
            ticketReference: ticket.ticketReference,
            customerId: ticket.customerId,
            customerEmail: ticket.customer?.email,
            subject: ticket.subject,
            category: ticket.category as SupportTicketCategory,
            description: ticket.description,
            priority: ticket.priority as SupportTicketPriority,
            status: ticket.status as SupportTicketStatus,
            assignedStaffId: ticket.assignedStaffId,
            assignedStaffEmail: ticket.assignedStaff?.email || null,
            closedAt: ticket.closedAt ? ticket.closedAt.toISOString() : null,
            createdAt: ticket.createdAt.toISOString(),
            updatedAt: ticket.updatedAt.toISOString(),
            messages: ticket.messages.map((m) => ({
              id: m.id,
              ticketId: m.ticketId,
              senderId: m.senderId,
              senderEmail: m.sender?.email,
              senderRole: m.senderRole,
              message: m.message,
              isStaff: m.isStaff,
              createdAt: m.createdAt.toISOString(),
            })),
            history: ticket.history.map((h) => ({
              id: h.id,
              ticketId: h.ticketId,
              actorId: h.actorId,
              actorEmail: h.actor?.email,
              previousStatus: h.previousStatus,
              newStatus: h.newStatus,
              action: h.action,
              reason: h.reason,
              createdAt: h.createdAt.toISOString(),
            })),
          };
        }
      } catch (err: any) {
        this.logger.warn('Prisma getTicketById failed, checking memory', { error: err.message });
      }
    }

    const mem = this.tickets.get(ticketId);
    if (!mem || (!isStaff && mem.customerId !== userId)) {
      throw new SupportTicketNotFoundError();
    }

    return {
      ...mem,
      messages: this.messages.get(ticketId) || [],
      history: this.history.get(ticketId) || [],
    };
  }

  /**
   * Add message to a ticket
   */
  public async addMessage(
    ticketId: string,
    senderId: string,
    senderEmail: string,
    senderRole: string,
    message: string,
    isStaff: boolean,
  ): Promise<SupportMessageRecord> {
    const ticket = await this.getTicketById(senderId, ticketId, isStaff);
    if (!ticket) {
      throw new SupportTicketNotFoundError();
    }

    if (!isStaff && ticket.customerId !== senderId) {
      throw new SupportTicketNotFoundError();
    }

    if (ticket.status === 'CLOSED') {
      throw new ClosedTicketModificationError('Cannot add messages to a closed support ticket.');
    }

    const messageId = crypto.randomUUID();
    const now = new Date();

    const messageRecord: SupportMessageRecord = {
      id: messageId,
      ticketId,
      senderId,
      senderEmail,
      senderRole,
      message,
      isStaff,
      createdAt: now.toISOString(),
    };

    if (databaseService.connectionState) {
      try {
        await databaseService.prisma.supportMessage.create({
          data: {
            id: messageId,
            ticketId,
            senderId,
            senderRole,
            message,
            isStaff,
          },
        });
      } catch (err: any) {
        this.logger.warn('Prisma create support message failed, saving in memory', { error: err.message });
      }
    }

    const ticketMessages = this.messages.get(ticketId) || [];
    ticketMessages.push(messageRecord);
    this.messages.set(ticketId, ticketMessages);

    // Automatic status transition: If customer responds while ticket is WAITING_FOR_CUSTOMER, move to IN_PROGRESS
    if (!isStaff && ticket.status === 'WAITING_FOR_CUSTOMER') {
      await this.updateStatus(ticketId, 'IN_PROGRESS', senderId, senderEmail, 'Customer responded to ticket');
    }

    // Notifications
    if (isStaff) {
      // Notify customer that staff replied
      await notificationsService.create({
        userId: ticket.customerId,
        category: 'SUPPORT',
        title: `Support Update: ${ticket.ticketReference}`,
        message: `A staff member replied to your ticket: "${ticket.subject}".`,
        referenceId: ticketId,
        referenceType: 'SUPPORT_TICKET',
      });
    }

    return messageRecord;
  }

  /**
   * Staff/Admin lists all tickets with filtering and pagination
   */
  public async listAllTickets(filter?: {
    status?: string;
    category?: string;
    assignedStaffId?: string;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<{ tickets: SupportTicketRecord[]; total: number; page: number; limit: number }> {
    const page = Math.max(1, filter?.page || 1);
    const limit = Math.min(100, Math.max(1, filter?.limit || 20));
    const skip = (page - 1) * limit;

    if (databaseService.connectionState) {
      try {
        const whereClause: any = {};
        if (filter?.status && filter.status !== 'ALL') {
          whereClause.status = filter.status;
        }
        if (filter?.category && filter.category !== 'ALL') {
          whereClause.category = filter.category;
        }
        if (filter?.assignedStaffId && filter.assignedStaffId !== 'ALL') {
          whereClause.assignedStaffId = filter.assignedStaffId;
        }
        if (filter?.search) {
          whereClause.OR = [
            { ticketReference: { contains: filter.search, mode: 'insensitive' } },
            { subject: { contains: filter.search, mode: 'insensitive' } },
          ];
        }

        const [items, total] = await Promise.all([
          databaseService.prisma.supportTicket.findMany({
            where: whereClause,
            include: {
              customer: { select: { email: true } },
              assignedStaff: { select: { email: true } },
            },
            orderBy: { createdAt: 'desc' },
            skip,
            take: limit,
          }),
          databaseService.prisma.supportTicket.count({ where: whereClause }),
        ]);

        return {
          tickets: items.map((t) => ({
            id: t.id,
            ticketReference: t.ticketReference,
            customerId: t.customerId,
            customerEmail: t.customer?.email,
            subject: t.subject,
            category: t.category as SupportTicketCategory,
            description: t.description,
            priority: t.priority as SupportTicketPriority,
            status: t.status as SupportTicketStatus,
            assignedStaffId: t.assignedStaffId,
            assignedStaffEmail: t.assignedStaff?.email || null,
            closedAt: t.closedAt ? t.closedAt.toISOString() : null,
            createdAt: t.createdAt.toISOString(),
            updatedAt: t.updatedAt.toISOString(),
          })),
          total,
          page,
          limit,
        };
      } catch (err: any) {
        this.logger.warn('Prisma listAllTickets failed, checking memory', { error: err.message });
      }
    }

    let results = Array.from(this.tickets.values());
    if (filter?.status && filter.status !== 'ALL') {
      results = results.filter((t) => t.status === filter.status);
    }
    if (filter?.category && filter.category !== 'ALL') {
      results = results.filter((t) => t.category === filter.category);
    }
    if (filter?.assignedStaffId && filter.assignedStaffId !== 'ALL') {
      results = results.filter((t) => t.assignedStaffId === filter.assignedStaffId);
    }
    if (filter?.search) {
      const q = filter.search.toLowerCase();
      results = results.filter(
        (t) =>
          t.ticketReference.toLowerCase().includes(q) ||
          t.subject.toLowerCase().includes(q),
      );
    }

    const total = results.length;
    results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const paginated = results.slice(skip, skip + limit);

    return { tickets: paginated, total, page, limit };
  }

  /**
   * Update ticket status with state machine enforcement
   */
  public async updateStatus(
    ticketId: string,
    newStatus: SupportTicketStatus,
    actorId: string,
    actorEmail: string,
    reason?: string,
  ): Promise<SupportTicketRecord> {
    const ticket = await this.getTicketById(actorId, ticketId, true);
    if (!ticket) {
      throw new SupportTicketNotFoundError();
    }

    if (!this.isValidTransition(ticket.status, newStatus)) {
      throw new InvalidTicketStatusTransitionError(ticket.status, newStatus);
    }

    const now = new Date();
    const isClosed = newStatus === 'CLOSED';
    const closedAt = isClosed ? now.toISOString() : ticket.closedAt;

    const historyRecord: SupportTicketHistoryRecord = {
      id: crypto.randomUUID(),
      ticketId,
      actorId,
      actorEmail,
      previousStatus: ticket.status,
      newStatus,
      action: 'STATUS_CHANGED',
      reason: reason || null,
      createdAt: now.toISOString(),
    };

    if (databaseService.connectionState) {
      try {
        await databaseService.prisma.supportTicket.update({
          where: { id: ticketId },
          data: {
            status: newStatus,
            closedAt: isClosed ? now : (newStatus === 'OPEN' ? null : undefined),
            updatedAt: now,
          },
        });

        await databaseService.prisma.supportTicketHistory.create({
          data: {
            id: historyRecord.id,
            ticketId,
            actorId,
            previousStatus: ticket.status,
            newStatus,
            action: 'STATUS_CHANGED',
            reason: reason || null,
          },
        });
      } catch (err: any) {
        this.logger.warn('Prisma update status failed, updating memory', { error: err.message });
      }
    }

    const updatedTicket: SupportTicketRecord = {
      ...ticket,
      status: newStatus,
      closedAt: isClosed ? now.toISOString() : (newStatus === 'OPEN' ? null : ticket.closedAt),
      updatedAt: now.toISOString(),
    };
    this.tickets.set(ticketId, updatedTicket);

    const ticketHistory = this.history.get(ticketId) || [];
    ticketHistory.push(historyRecord);
    this.history.set(ticketId, ticketHistory);

    // Notify customer on status update
    await notificationsService.create({
      userId: ticket.customerId,
      category: 'SUPPORT',
      title: `Ticket Status Updated: ${ticket.ticketReference}`,
      message: `Your ticket status changed from ${ticket.status} to ${newStatus}.${reason ? ` Note: ${reason}` : ''}`,
      referenceId: ticketId,
      referenceType: 'SUPPORT_TICKET',
    });

    // Audit log
    ledgerStore.recordAuditLog({
      actorId,
      targetId: ticketId,
      action: 'SUPPORT_TICKET_STATUS_UPDATED',
      resource: 'SUPPORT_TICKET',
      metadata: { previousStatus: ticket.status, newStatus, reason },
    });

    return updatedTicket;
  }

  /**
   * Assign staff member to ticket
   */
  public async assignTicket(
    ticketId: string,
    staffId: string,
    staffEmail: string,
    actorId: string,
    actorEmail: string,
  ): Promise<SupportTicketRecord> {
    const ticket = await this.getTicketById(actorId, ticketId, true);
    if (!ticket) {
      throw new SupportTicketNotFoundError();
    }

    if (ticket.status === 'CLOSED') {
      throw new ClosedTicketModificationError('Cannot assign staff to a closed support ticket.');
    }

    const now = new Date();
    const historyRecord: SupportTicketHistoryRecord = {
      id: crypto.randomUUID(),
      ticketId,
      actorId,
      actorEmail,
      previousStatus: ticket.status,
      newStatus: ticket.status,
      action: 'TICKET_ASSIGNED',
      reason: `Assigned to staff ${staffEmail}`,
      createdAt: now.toISOString(),
    };

    if (databaseService.connectionState) {
      try {
        await databaseService.prisma.supportTicket.update({
          where: { id: ticketId },
          data: {
            assignedStaffId: staffId,
            updatedAt: now,
          },
        });

        await databaseService.prisma.supportTicketHistory.create({
          data: {
            id: historyRecord.id,
            ticketId,
            actorId,
            previousStatus: ticket.status,
            newStatus: ticket.status,
            action: 'TICKET_ASSIGNED',
            reason: `Assigned to staff ${staffEmail}`,
          },
        });
      } catch (err: any) {
        this.logger.warn('Prisma assign ticket failed, updating memory', { error: err.message });
      }
    }

    const updatedTicket: SupportTicketRecord = {
      ...ticket,
      assignedStaffId: staffId,
      assignedStaffEmail: staffEmail,
      updatedAt: now.toISOString(),
    };
    this.tickets.set(ticketId, updatedTicket);

    const ticketHistory = this.history.get(ticketId) || [];
    ticketHistory.push(historyRecord);
    this.history.set(ticketId, ticketHistory);

    // Audit log
    ledgerStore.recordAuditLog({
      actorId,
      targetId: ticketId,
      action: 'SUPPORT_TICKET_ASSIGNED',
      resource: 'SUPPORT_TICKET',
      metadata: { assignedStaffId: staffId, assignedStaffEmail: staffEmail },
    });

    return updatedTicket;
  }

  public clearForTesting() {
    this.tickets.clear();
    this.messages.clear();
    this.history.clear();
  }
}

export const supportTicketService = new SupportTicketService();

