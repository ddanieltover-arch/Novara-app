/**
 * Novara Financial — Statements Controller
 * Stage 2, Prompt 11
 */

import { Router, Request, Response, NextFunction } from 'express';
import {
  statementsService,
  StatementNotFoundError,
  AccountAccessDeniedError,
} from './statements.service.ts';
import { ExportStatementInputSchema } from '@novara/validation';
import {
  authenticate,
  requireRoles,
  readOnlyAuditorGuard,
} from '../auth/guards.ts';

export class StatementsController {
  public readonly router: Router;

  constructor() {
    this.router = Router();
    this.setupRoutes();
  }

  private setupRoutes() {
    this.router.get(
      '/',
      authenticate,
      requireRoles('INDIVIDUAL', 'BUSINESS'),
      this.listStatements,
    );
    this.router.post(
      '/preview',
      authenticate,
      requireRoles('INDIVIDUAL', 'BUSINESS'),
      this.previewStatement,
    );
    this.router.post(
      '/export',
      authenticate,
      readOnlyAuditorGuard,
      requireRoles('INDIVIDUAL', 'BUSINESS'),
      this.exportStatement,
    );
    this.router.get(
      '/download/:token',
      this.downloadByToken,
    );
    this.router.get(
      '/:id',
      authenticate,
      requireRoles('INDIVIDUAL', 'BUSINESS'),
      this.getStatementById,
    );
  }

  public listStatements = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = req.user!;
      const list = await statementsService.listStatements(user.userId);

      res.status(200).json({
        success: true,
        data: list,
        meta: {
          timestamp: new Date().toISOString(),
          correlationId: (req.headers['x-correlation-id'] as string) || undefined,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  public previewStatement = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = req.user!;
      const { accountId, startDate, endDate } = req.body;

      if (!accountId || !startDate || !endDate) {
        res.status(400).json({
          success: false,
          statusCode: 400,
          message: 'accountId, startDate (YYYY-MM-DD), and endDate (YYYY-MM-DD) are required.',
          error: 'BadRequest',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }

      const preview = await statementsService.previewStatement(
        user.userId,
        accountId,
        startDate,
        endDate,
      );

      res.status(200).json({
        success: true,
        data: preview,
        meta: {
          timestamp: new Date().toISOString(),
          correlationId: (req.headers['x-correlation-id'] as string) || undefined,
        },
      });
    } catch (err: any) {
      if (err instanceof AccountAccessDeniedError) {
        res.status(403).json({
          success: false,
          statusCode: 403,
          message: err.message,
          error: 'Forbidden',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }
      next(err);
    }
  };

  public exportStatement = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = req.user!;
      const parsed = ExportStatementInputSchema.parse(req.body);
      const { record } = await statementsService.exportStatement(user.userId, parsed);

      res.status(201).json({
        success: true,
        data: record,
        meta: {
          timestamp: new Date().toISOString(),
          correlationId: (req.headers['x-correlation-id'] as string) || undefined,
        },
      });
    } catch (err: any) {
      if (err instanceof AccountAccessDeniedError) {
        res.status(403).json({
          success: false,
          statusCode: 403,
          message: err.message,
          error: 'Forbidden',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }
      next(err);
    }
  };

  public getStatementById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = req.user!;
      const record = await statementsService.getStatementById(user.userId, req.params.id);

      res.status(200).json({
        success: true,
        data: record,
        meta: {
          timestamp: new Date().toISOString(),
          correlationId: (req.headers['x-correlation-id'] as string) || undefined,
        },
      });
    } catch (err: any) {
      if (err instanceof StatementNotFoundError) {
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

  public downloadByToken = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = req.params.token;
      const { record, content } = await statementsService.getStatementByToken(token);

      const extension = record.format === 'CSV' ? 'csv' : 'pdf';
      const filename = `novara-statement-${record.statementReference}.${extension}`;
      const contentType = record.format === 'CSV' ? 'text/csv; charset=utf-8' : 'application/pdf';

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.status(200).send(content);
    } catch (err: any) {
      if (err instanceof StatementNotFoundError) {
        const statusCode = err.statusCode || 404;
        res.status(statusCode).json({
          success: false,
          statusCode,
          message: err.message,
          error: statusCode === 410 ? 'GoneConsumed' : 'NotFound',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }
      next(err);
    }
  };
}

export const statementsController = new StatementsController();

