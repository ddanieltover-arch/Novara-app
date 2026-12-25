/**
 * Novara Financial — Enterprise Administration Controller
 * Stage 2, Prompt 10
 */

import type { Request, Response, NextFunction } from 'express';
import { adminService, AdminService, AdminCustomerError } from './admin.service.ts';
import { accountsService } from '../accounts/accounts.service.ts';
import { ReviewApplicationInputSchema } from '@novara/validation';

export class AdminController {
  constructor(private readonly service: AdminService = adminService) {}

  public getOverview = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const metrics = await this.service.getExecutiveMetrics();
      res.status(200).json({
        success: true,
        data: metrics,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public listCustomers = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { search, role, status, market } = req.query;
      const customers = await this.service.listCustomers({
        search: search as string,
        role: role as string,
        status: status as string,
        market: market as string,
      });

      res.status(200).json({
        success: true,
        data: customers,
        total: customers.length,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public getCustomerById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const customer = await this.service.getCustomerById(id!);

      res.status(200).json({
        success: true,
        data: customer,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      if (err instanceof AdminCustomerError) {
        res.status(err.statusCode).json({
          success: false,
          statusCode: err.statusCode,
          message: err.message,
          error: err.code,
        });
        return;
      }
      next(err);
    }
  };

  public updateCustomer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const updated = await this.service.updateCustomer(
        id!,
        {
          email: body.email,
          role: body.role,
          market: body.market,
          status: body.status,
          isEmailVerified: body.isEmailVerified,
        },
        req.user!.userId,
      );

      res.status(200).json({
        success: true,
        data: updated,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      if (err instanceof AdminCustomerError) {
        res.status(err.statusCode).json({
          success: false,
          statusCode: err.statusCode,
          message: err.message,
          error: err.code,
        });
        return;
      }
      next(err);
    }
  };

  public deleteCustomer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const result = await this.service.deleteCustomer(id!, req.user!.userId);

      res.status(200).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      if (err instanceof AdminCustomerError) {
        res.status(err.statusCode).json({
          success: false,
          statusCode: err.statusCode,
          message: err.message,
          error: err.code,
        });
        return;
      }
      next(err);
    }
  };

  public listStaff = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const staff = await this.service.listStaff();
      res.status(200).json({
        success: true,
        data: staff,
        total: staff.length,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public listAuditLogs = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { actor, action, source, limit } = req.query;
      const logs = await this.service.listAuditLogs({
        actor: actor as string,
        action: action as string,
        source: source as string,
        limit: limit ? parseInt(limit as string, 10) : undefined,
      });

      res.status(200).json({
        success: true,
        data: logs,
        total: logs.length,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public listComplianceApplications = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const apps = await this.service.listComplianceApplications();
      res.status(200).json({
        success: true,
        data: apps,
        total: apps.length,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public reviewComplianceApplication = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { id } = req.params;
      const parsed = ReviewApplicationInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          statusCode: 400,
          message: parsed.error.issues.map((i) => i.message).join(', '),
          error: 'ValidationError',
        });
        return;
      }

      const result = await this.service.reviewApplication(
        id!,
        req.user!.userId,
        req.user!.role,
        parsed.data.decision,
        parsed.data.reviewNotes,
        parsed.data.rejectionReason,
        parsed.data.approvedTier,
      );

      res.status(200).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public adjustAccountBalance = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { id } = req.params;
      const { direction, amount, reason, idempotencyKey } = req.body || {};

      if (!direction || !amount || !reason) {
        res.status(400).json({
          success: false,
          statusCode: 400,
          message: 'direction (CREDIT or DEBIT), amount, and reason are required.',
          error: 'ValidationError',
        });
        return;
      }

      const result = await accountsService.adjustAccountBalance(
        id!,
        {
          direction,
          amount: String(amount),
          reason: String(reason),
          idempotencyKey: idempotencyKey ? String(idempotencyKey) : undefined,
        },
        req.user!.userId,
        req.user!.role,
      );

      res.status(200).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };
}

export const adminController = new AdminController();

