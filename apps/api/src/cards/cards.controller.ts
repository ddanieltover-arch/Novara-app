/**
 * Novara Financial — Cards REST Controller
 */

import { Request, Response, NextFunction } from 'express';
import { cardsService } from './cards.service.ts';

function getActor(req: Request): { userId: string; role: string } {
  const user = (req as any).user || {};
  return {
    userId: user.userId || user.id || '',
    role: user.role || '',
  };
}

export class CardsController {
  public listMyCards = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId } = getActor(req);
      const cards = cardsService.listCustomerCards(userId);
      res.status(200).json({
        success: true,
        data: {
          cards,
          merchants: cardsService.getMerchantPresets(),
        },
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public listMyTransactions = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId } = getActor(req);
      const cardId = typeof req.query.cardId === 'string' ? req.query.cardId : undefined;
      const transactions = cardsService.listCustomerTransactions(userId, cardId);
      res.status(200).json({
        success: true,
        data: { transactions },
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public getCardById = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId, role } = getActor(req);
      const reveal = req.query.reveal === 'true';
      const card = cardsService.getCardDetails(String(req.params.id), userId, role, reveal);
      res.status(200).json({
        success: true,
        data: card,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public issueCard = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId } = getActor(req);
      const card = await cardsService.issueCard(req.body || {}, userId);
      res.status(201).json({
        success: true,
        data: card,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public updateControls = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId, role } = getActor(req);
      const card = cardsService.updateControls(String(req.params.id), req.body || {}, userId, role);
      res.status(200).json({
        success: true,
        data: card,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public freezeCard = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId, role } = getActor(req);
      const card = cardsService.setCardStatus(
        String(req.params.id),
        'FROZEN',
        userId,
        role,
        req.body?.reason,
      );
      res.status(200).json({
        success: true,
        data: card,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public unfreezeCard = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId, role } = getActor(req);
      const card = cardsService.setCardStatus(
        String(req.params.id),
        'ACTIVE',
        userId,
        role,
        req.body?.reason,
      );
      res.status(200).json({
        success: true,
        data: card,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public cancelCard = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId, role } = getActor(req);
      const card = cardsService.setCardStatus(
        String(req.params.id),
        'CANCELLED',
        userId,
        role,
        req.body?.reason,
      );
      res.status(200).json({
        success: true,
        data: card,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public simulateSpend = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId } = getActor(req);
      const result = await cardsService.simulateSpend(String(req.params.id), req.body || {}, userId);
      res.status(201).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err: any) {
      if (err?.declinedTransaction) {
        res.status(err.status || 400).json({
          success: false,
          statusCode: err.status || 400,
          message: err.message,
          error: err.error || 'CardSpendDeclined',
          data: { declinedTransaction: err.declinedTransaction },
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }
      next(err);
    }
  };

  public adminOverview = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const overview = cardsService.getAdminOverview();
      res.status(200).json({
        success: true,
        data: overview,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };
}

export const cardsController = new CardsController();
