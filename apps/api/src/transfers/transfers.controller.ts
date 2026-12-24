/**
 * Novara Financial — Internal Transfers & Transaction Processing Controller
 * Stage 1, Prompt 07
 *
 * Implements REST endpoints under /api/v1/transfers following Novara API conventions:
 * - JSON responses wrapped in standard format
 * - Authentication and role-based permissions
 * - Customer ownership isolation
 * - Auditor read-only guard enforcement
 */

import type { Request, Response, NextFunction } from 'express';
import { TransfersService, transfersService } from './transfers.service.ts';
import { fxConversionService } from './fx-conversion.service.ts';
import {
  InitiateTransferInputSchema,
  PreviewTransferInputSchema,
} from '@novara/validation';

export class TransfersController {
  constructor(private readonly service: TransfersService = transfersService) {}

  public previewTransfer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = PreviewTransferInputSchema.parse(req.body);
      const result = await this.service.previewTransfer(
        parsed,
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

  public initiateTransfer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = InitiateTransferInputSchema.parse(req.body);
      const result = await this.service.initiateTransfer(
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

  public listTransfers = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { accountId, customerId, currency, status, limit, offset } = req.query;
      const result = await this.service.listTransfers(
        {
          accountId: accountId as string,
          customerId: customerId as string,
          currency: currency as string,
          status: status as any,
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

  public getTransferById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const result = await this.service.getTransferById(id!, req.user!.userId, req.user!.role);

      res.status(200).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public getTransferHistory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const result = await this.service.getTransferHistory(id!, req.user!.userId, req.user!.role);

      res.status(200).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public getFxRates = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = fxConversionService.getRates();
      res.status(200).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public convertCurrency = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { sourceAccountId, destinationAccountId, amount, idempotencyKey } = req.body || {};
      const result = await fxConversionService.convertCurrency(
        {
          sourceAccountId: String(sourceAccountId || ''),
          destinationAccountId: String(destinationAccountId || ''),
          amount: String(amount || ''),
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

export const transfersController = new TransfersController();
