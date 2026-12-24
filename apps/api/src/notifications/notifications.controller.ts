/**
 * Novara Financial — Notifications Controller
 * Stage 2, Prompt 11
 */

import { Router, Request, Response, NextFunction } from 'express';
import {
  notificationsService,
  NotificationNotFoundError,
} from './notifications.service.ts';
import { authenticate } from '../auth/guards.ts';

export class NotificationsController {
  public readonly router: Router;

  constructor() {
    this.router = Router();
    this.setupRoutes();
  }

  private setupRoutes() {
    this.router.get('/', authenticate, this.list);
    this.router.get('/unread-count', authenticate, this.getUnreadCount);
    this.router.patch('/read-all', authenticate, this.markAllAsRead);
    this.router.patch('/:id/read', authenticate, this.markAsRead);
    this.router.delete('/:id', authenticate, this.delete);
  }

  public list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const page = req.query.page ? parseInt(String(req.query.page), 10) : 1;
      const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 20;
      const category = typeof req.query.category === 'string' ? req.query.category : undefined;
      const unreadOnly = req.query.unreadOnly === 'true';

      const result = await notificationsService.listByUser(userId, {
        page,
        limit,
        category,
        unreadOnly,
      });

      res.status(200).json({
        success: true,
        data: result.notifications,
        meta: {
          total: result.total,
          page: result.page,
          limit: result.limit,
          unreadCount: result.unreadCount,
          timestamp: new Date().toISOString(),
          correlationId: (req.headers['x-correlation-id'] as string) || undefined,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  public getUnreadCount = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const count = await notificationsService.getUnreadCount(userId);

      res.status(200).json({
        success: true,
        data: { unreadCount: count },
        meta: {
          timestamp: new Date().toISOString(),
          correlationId: (req.headers['x-correlation-id'] as string) || undefined,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  public markAsRead = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const record = await notificationsService.markAsRead(userId, req.params.id);

      res.status(200).json({
        success: true,
        data: record,
        meta: {
          timestamp: new Date().toISOString(),
          correlationId: (req.headers['x-correlation-id'] as string) || undefined,
        },
      });
    } catch (err: any) {
      if (err instanceof NotificationNotFoundError) {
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

  public markAllAsRead = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const result = await notificationsService.markAllAsRead(userId);

      res.status(200).json({
        success: true,
        data: result,
        meta: {
          timestamp: new Date().toISOString(),
          correlationId: (req.headers['x-correlation-id'] as string) || undefined,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  public delete = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      await notificationsService.delete(userId, req.params.id);

      res.status(200).json({
        success: true,
        data: { message: 'Notification removed successfully.' },
        meta: {
          timestamp: new Date().toISOString(),
          correlationId: (req.headers['x-correlation-id'] as string) || undefined,
        },
      });
    } catch (err: any) {
      if (err instanceof NotificationNotFoundError) {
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

export const notificationsController = new NotificationsController();

