/**
 * Novara Financial — Customer Support Controller
 * Stage 2, Prompt 11
 */

import { Router, Request, Response, NextFunction } from 'express';
import {
  supportTicketService,
  SupportTicketNotFoundError,
  ClosedTicketModificationError,
} from './support.service.ts';
import {
  CreateSupportTicketInputSchema,
  CreateSupportMessageInputSchema,
} from '@novara/validation';
import {
  authenticate,
  requireRoles,
  readOnlyAuditorGuard,
} from '../auth/guards.ts';

export class SupportController {
  public readonly router: Router;

  constructor() {
    this.router = Router();
    this.setupRoutes();
  }

  private setupRoutes() {
    this.router.post(
      '/tickets',
      authenticate,
      readOnlyAuditorGuard,
      requireRoles('INDIVIDUAL', 'BUSINESS'),
      this.createTicket,
    );
    this.router.get(
      '/tickets',
      authenticate,
      requireRoles('INDIVIDUAL', 'BUSINESS'),
      this.listTickets,
    );
    this.router.get(
      '/tickets/:id',
      authenticate,
      requireRoles('INDIVIDUAL', 'BUSINESS'),
      this.getTicketById,
    );
    this.router.post(
      '/tickets/:id/messages',
      authenticate,
      readOnlyAuditorGuard,
      requireRoles('INDIVIDUAL', 'BUSINESS'),
      this.addMessage,
    );
  }

  public createTicket = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = req.user!;
      const parsed = CreateSupportTicketInputSchema.parse(req.body);
      const ticket = await supportTicketService.createTicket(user.userId, user.email, parsed);

      res.status(201).json({
        success: true,
        data: ticket,
        meta: {
          timestamp: new Date().toISOString(),
          correlationId: (req.headers['x-correlation-id'] as string) || undefined,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  public listTickets = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = req.user!;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const tickets = await supportTicketService.listCustomerTickets(user.userId, { status });

      res.status(200).json({
        success: true,
        data: tickets,
        meta: {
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
      const ticket = await supportTicketService.getTicketById(user.userId, req.params.id, false);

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

  public addMessage = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = req.user!;
      const parsed = CreateSupportMessageInputSchema.parse(req.body);
      const message = await supportTicketService.addMessage(
        req.params.id,
        user.userId,
        user.email,
        user.role,
        parsed.message,
        false,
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

export const supportController = new SupportController();

