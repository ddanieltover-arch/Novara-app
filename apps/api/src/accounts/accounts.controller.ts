/**
 * Novara Financial — Customer Account Provisioning & Management Controller
 * Stage 1, Prompt 06
 *
 * Implements REST endpoints under /api/v1/accounts following Novara API conventions:
 * - JSON responses wrapped in ApiResponse<T>
 * - Authentication and role-based permissions
 * - Customer ownership isolation
 * - Auditor read-only guard enforcement
 */

import type { Request, Response, NextFunction } from 'express';
import { AccountsService, accountsService } from './accounts.service.ts';
import {
  ProvisionAccountInputSchema,
  RestrictAccountInputSchema,
  SuspendAccountInputSchema,
  CloseAccountInputSchema,
} from '@novara/validation';

export class AccountsController {
  constructor(private readonly service: AccountsService = accountsService) {}

  public provisionAccount = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = ProvisionAccountInputSchema.parse(req.body);
      const result = await this.service.provisionAccount(
        parsed,
        req.user!.userId,
        req.user!.role,
      );

      res.status(201).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public listAccounts = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { customerId, currency, status, market, limit, offset } = req.query;
      const result = await this.service.listAccounts(
        {
          customerId: customerId as string,
          currency: currency as string,
          status: status as any,
          market: market as string,
          limit: limit ? parseInt(limit as string, 10) : undefined,
          offset: offset ? parseInt(offset as string, 10) : undefined,
        },
        req.user!.userId,
        req.user!.role,
      );

      res.status(200).json({
        success: true,
        data: result,
        total: result.length,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public getAccountById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const result = await this.service.getAccountById(id!, req.user!.userId, req.user!.role);

      res.status(200).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public getAccountHistory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const result = await this.service.getAccountHistory(id!, req.user!.userId, req.user!.role);

      res.status(200).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public activateAccount = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const result = await this.service.activateAccount(id!, req.user!.userId, req.user!.role);

      res.status(200).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public restrictAccount = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const parsed = RestrictAccountInputSchema.parse(req.body);
      const result = await this.service.restrictAccount(
        id!,
        parsed.reason,
        parsed.restrictionCode,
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

  public liftRestriction = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const reason = req.body.reason || 'Restriction lifted by authorized compliance officer';
      const result = await this.service.liftRestriction(id!, reason, req.user!.userId, req.user!.role);

      res.status(200).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public suspendAccount = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const parsed = SuspendAccountInputSchema.parse(req.body);
      const result = await this.service.suspendAccount(
        id!,
        parsed.reason,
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

  public unsuspendAccount = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const reason = req.body.reason || 'Suspension lifted by authorized staff';
      const result = await this.service.unsuspendAccount(id!, reason, req.user!.userId, req.user!.role);

      res.status(200).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public closeAccount = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const parsed = CloseAccountInputSchema.parse(req.body);
      const result = await this.service.closeAccount(
        id!,
        parsed.reason,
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

export const accountsController = new AccountsController();
