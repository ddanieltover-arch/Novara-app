/**
 * Novara Financial — Admin Support Operations Controller
 * Stage 2, Prompt 11
 */

import { Router, Request, Response, NextFunction } from 'express';
import {
  supportTicketService,
  SupportTicketNotFoundError,
  InvalidTicketStatusTransitionError,
  ClosedTicketModificationError,
} from './support.service.ts';
import {
  CreateSupportMessageInputSchema,
  UpdateSupportTicketStatusInputSchema,
  AssignSupportTicketInputSchema,
} from '@novara/validation';
import {
  authenticate,
  requireRoles,
  readOnlyAuditorGuard,
} from '../auth/guards.ts';
import { authStore } from '../auth/auth-store.service.ts';

export class SupportAdminController {
  public readonly router: Router;

  constructor() {
    this.router = Router();
    this.setupRoutes();
  }

  private setupRoutes() {
    this.router.get(
      '/tickets',
      authenticate,
      requireRoles('SUPER_ADMIN', 'SUPPORT', 'READ_ONLY_AUDITOR'),
      this.listAllTickets,
    );
    this.router.get(
      '/tickets/:id',
      authenticate,
      requireRoles('SUPER_ADMIN', 'SUPPORT', 'READ_ONLY_AUDITOR'),
      this.getTicketById,
    );
    this.router.patch(
      '/tickets/:id/assign',
      authenticate,
      readOnlyAuditorGuard,
      requireRoles('SUPER_ADMIN', 'SUPPORT'),
      this.assignTicket,
    );
    this.router.patch(
      '/tickets/:id/status',
      authenticate,
      readOnlyAuditorGuard,
      requireRoles('SUPER_ADMIN', 'SUPPORT'),
      this.updateStatus,
    );
    this.router.post(
      '/tickets/:id/messages',
      authenticate,
      readOnlyAuditorGuard,
      requireRoles('SUPER_ADMIN', 'SUPPORT'),
      this.addStaffMessage,
    );
  }

  public listAllTickets = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = req.query.page ? parseInt(String(req.query.page), 10) : 1;
      const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 20;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const category = typeof req.query.category === 'string' ? req.query.category : undefined;
      const assignedStaffId = typeof req.query.assignedStaffId === 'string' ? req.query.assignedStaffId : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;

      const result = await supportTicketService.listAllTickets({
        page,
        limit,
        status,
        category,
        assignedStaffId,
        search,
      });

      res.status(200).json({
        success: true,
        data: result.tickets,
        meta: {
          total: result.total,
          page: result.page,
          limit: result.limit,
          timestamp: new Date().toISOString(),
          correlationId: (req.headers['x-correlation-id'] as string) || undefined,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  public getTicketById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = req.user!;
      const ticket = await supportTicketService.getTicketById(user.userId, req.params.id, true);

      res.status(200).json({
        success: true,
        data: ticket,
        meta: {
          timestamp: new Date().toISOString(),
          correlationId: (req.headers['x-correlation-id'] as string) || undefined,
        },
      });
    } catch (err: any) {
      if (err instanceof ClosedTicketModificationError) {
        res.status(400).json({
          success: false,
          statusCode: 400,
          message: err.message,
          error: 'ClosedTicketModification',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }
      if (err instanceof SupportTicketNotFoundError) {
        res.status(404).json({
          success: false,
          statusCode: 404,
          message: err.message,
          error: 'NotFound',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }
      next(err);
    }
  };

  public assignTicket = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = req.user!;
      const parsed = AssignSupportTicketInputSchema.parse(req.body);

      // Verify assigned staff exists
      const staffUser = await authStore.findUserById(parsed.staffId);
      const staffEmail = staffUser ? staffUser.email : 'support@novarafinance.org';

      const updated = await supportTicketService.assignTicket(
        req.params.id,
        parsed.staffId,
        staffEmail,
        actor.userId,
        actor.email,
      );

      res.status(200).json({
        success: true,
        data: updated,
        meta: {
          timestamp: new Date().toISOString(),
          correlationId: (req.headers['x-correlation-id'] as string) || undefined,
        },
      });
    } catch (err: any) {
      if (err instanceof ClosedTicketModificationError) {
        res.status(400).json({
          success: false,
          statusCode: 400,
          message: err.message,
          error: 'ClosedTicketModification',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }
      if (err instanceof SupportTicketNotFoundError) {
        res.status(404).json({
          success: false,
          statusCode: 404,
          message: err.message,
          error: 'NotFound',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }
      next(err);
    }
  };

  public updateStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = req.user!;
      const parsed = UpdateSupportTicketStatusInputSchema.parse(req.body);

      const updated = await supportTicketService.updateStatus(
        req.params.id,
        parsed.status as any,
        actor.userId,
        actor.email,
        parsed.reason,
      );

      res.status(200).json({
        success: true,
        data: updated,
        meta: {
          timestamp: new Date().toISOString(),
          correlationId: (req.headers['x-correlation-id'] as string) || undefined,
        },
      });
    } catch (err: any) {
      if (err instanceof ClosedTicketModificationError) {
        res.status(400).json({
          success: false,
          statusCode: 400,
          message: err.message,
          error: 'ClosedTicketModification',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }
      if (err instanceof SupportTicketNotFoundError) {
        res.status(404).json({
          success: false,
          statusCode: 404,
          message: err.message,
          error: 'NotFound',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }
      if (err instanceof InvalidTicketStatusTransitionError) {
        res.status(409).json({
          success: false,
          statusCode: 409,
          message: err.message,
          error: 'ConflictInvalidTransition',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }
      next(err);
    }
  };

  public addStaffMessage = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = req.user!;
      const parsed = CreateSupportMessageInputSchema.parse(req.body);

      const message = await supportTicketService.addMessage(
        req.params.id,
        actor.userId,
        actor.email,
        actor.role,
        parsed.message,
        true,
      );

      res.status(201).json({
        success: true,
        data: message,
        meta: {
          timestamp: new Date().toISOString(),
          correlationId: (req.headers['x-correlation-id'] as string) || undefined,
        },
      });
    } catch (err: any) {
      if (err instanceof ClosedTicketModificationError) {
        res.status(400).json({
          success: false,
          statusCode: 400,
          message: err.message,
          error: 'ClosedTicketModification',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }
      if (err instanceof SupportTicketNotFoundError) {
        res.status(404).json({
          success: false,
          statusCode: 404,
          message: err.message,
          error: 'NotFound',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }
      next(err);
    }
  };
}

export const supportAdminController = new SupportAdminController();

