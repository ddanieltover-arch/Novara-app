import type { Request, Response, NextFunction } from 'express';
import { ledgerService, LedgerService } from './ledger.service.ts';

export class LedgerController {
  constructor(private readonly service: LedgerService = ledgerService) {}

  public postJournalEntry = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { entryNumber, idempotencyKey, source, description, correlationId, lines } = req.body;

      if (!idempotencyKey || !source || !description || !correlationId || !lines) {
        res.status(400).json({
          success: false,
          statusCode: 400,
          message: 'Missing required journal entry fields: idempotencyKey, source, description, correlationId, lines.',
          error: 'BadRequest',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }

      const result = await this.service.postJournalEntry(
        {
          entryNumber,
          idempotencyKey,
          source,
          description,
          correlationId,
          lines,
        },
        req.user?.userId,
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

  public reverseJournalEntry = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const { reason, idempotencyKey } = req.body;

      if (!reason) {
        res.status(400).json({
          success: false,
          statusCode: 400,
          message: 'A clear reason is required to execute a journal entry reversal.',
          error: 'BadRequest',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }

      const result = await this.service.reverseJournalEntry(id!, reason, req.user?.userId, idempotencyKey);

      res.status(200).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public getJournalEntryById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const result = this.service.getJournalEntryById(id!);

      res.status(200).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public getReversalHistory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const result = this.service.getReversalHistory(id!);

      res.status(200).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public listJournalEntries = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { status, source, correlationId, limit, offset } = req.query;
      const result = this.service.listJournalEntries({
        status: status as any,
        source: source as any,
        correlationId: correlationId as string,
        limit: limit ? parseInt(limit as string, 10) : undefined,
        offset: offset ? parseInt(offset as string, 10) : undefined,
      });

      res.status(200).json({
        success: true,
        data: result.items,
        total: result.total,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public listAccounts = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { currency, type } = req.query;
      const result = this.service.listAccounts({
        currency: currency as string,
        type: type as any,
      });

      res.status(200).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public getAccountEntries = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const result = this.service.getAccountEntries(id!, req.user?.userId, req.user?.role);

      res.status(200).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public getAccountBalance = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const result = this.service.getAccountBalance(id!, req.user?.userId, req.user?.role);

      res.status(200).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public getTrialBalance = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const currency = (req.query.currency as string) || 'USD';
      const result = this.service.getTrialBalance(currency);

      res.status(200).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public getAuditHistory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { resource, targetId, limit } = req.query;
      const result = this.service.getAuditHistory({
        resource: resource as string,
        targetId: targetId as string,
        limit: limit ? parseInt(limit as string, 10) : undefined,
      });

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

export const ledgerController = new LedgerController();
