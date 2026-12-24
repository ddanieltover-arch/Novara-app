/**
 * Novara Financial — Beneficiaries Controller
 * Stage 2, Prompt 11
 */

import { Router, Request, Response, NextFunction } from 'express';
import {
  beneficiariesService,
  DuplicateBeneficiaryError,
  BeneficiaryNotFoundError,
} from './beneficiaries.service.ts';
import {
  CreateBeneficiaryInputSchema,
  UpdateBeneficiaryInputSchema,
} from '@novara/validation';
import {
  authenticate,
  requireRoles,
  readOnlyAuditorGuard,
} from '../auth/guards.ts';

export class BeneficiariesController {
  public readonly router: Router;

  constructor() {
    this.router = Router();
    this.setupRoutes();
  }

  private setupRoutes() {
    this.router.post(
      '/',
      authenticate,
      readOnlyAuditorGuard,
      requireRoles('INDIVIDUAL', 'BUSINESS'),
      this.create,
    );
    this.router.get(
      '/',
      authenticate,
      requireRoles('INDIVIDUAL', 'BUSINESS'),
      this.list,
    );
    this.router.get(
      '/:id',
      authenticate,
      requireRoles('INDIVIDUAL', 'BUSINESS'),
      this.getById,
    );
    this.router.patch(
      '/:id',
      authenticate,
      readOnlyAuditorGuard,
      requireRoles('INDIVIDUAL', 'BUSINESS'),
      this.update,
    );
    this.router.delete(
      '/:id',
      authenticate,
      readOnlyAuditorGuard,
      requireRoles('INDIVIDUAL', 'BUSINESS'),
      this.delete,
    );
  }

  public create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const parsed = CreateBeneficiaryInputSchema.parse(req.body);
      const record = await beneficiariesService.create(userId, parsed);

      res.status(201).json({
        success: true,
        data: record,
        meta: {
          timestamp: new Date().toISOString(),
          correlationId: (req.headers['x-correlation-id'] as string) || undefined,
        },
      });
    } catch (err: any) {
      if (err instanceof DuplicateBeneficiaryError) {
        res.status(409).json({
          success: false,
          statusCode: 409,
          message: err.message,
          error: 'DuplicateBeneficiary',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }
      next(err);
    }
  };

  public list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const currency = typeof req.query.currency === 'string' ? req.query.currency : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;

      const records = await beneficiariesService.listByUser(userId, { status, currency, search });

      res.status(200).json({
        success: true,
        data: records,
        meta: {
          timestamp: new Date().toISOString(),
          correlationId: (req.headers['x-correlation-id'] as string) || undefined,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  public getById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const record = await beneficiariesService.getById(userId, req.params.id);

      if (!record) {
        res.status(404).json({
          success: false,
          statusCode: 404,
          message: 'Beneficiary not found or access denied.',
          error: 'NotFound',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }

      res.status(200).json({
        success: true,
        data: record,
        meta: {
          timestamp: new Date().toISOString(),
          correlationId: (req.headers['x-correlation-id'] as string) || undefined,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  public update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const parsed = UpdateBeneficiaryInputSchema.parse(req.body);
      const record = await beneficiariesService.update(userId, req.params.id, parsed);

      res.status(200).json({
        success: true,
        data: record,
        meta: {
          timestamp: new Date().toISOString(),
          correlationId: (req.headers['x-correlation-id'] as string) || undefined,
        },
      });
    } catch (err: any) {
      if (err instanceof BeneficiaryNotFoundError) {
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

  public delete = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      await beneficiariesService.delete(userId, req.params.id);

      res.status(200).json({
        success: true,
        data: { message: 'Beneficiary deactivated successfully.' },
        meta: {
          timestamp: new Date().toISOString(),
          correlationId: (req.headers['x-correlation-id'] as string) || undefined,
        },
      });
    } catch (err: any) {
      if (err instanceof BeneficiaryNotFoundError) {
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

export const beneficiariesController = new BeneficiariesController();

