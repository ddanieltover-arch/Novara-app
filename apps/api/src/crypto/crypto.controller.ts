/**
 * Novara Financial — Cryptocurrency Wallet & Trading REST Controller
 */

import { Request, Response, NextFunction } from 'express';
import { cryptoService } from './crypto.service.ts';

function getActorId(req: Request): string {
  const user = (req as any).user || {};
  return user.userId || user.id || '';
}

export class CryptoController {
  public getMarkets = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const markets = await cryptoService.getMarkets();
      res.status(200).json({
        success: true,
        data: markets,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public getAssetChart = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const symbol = String(req.params.symbol || '');
      const range = typeof req.query.range === 'string' ? req.query.range : '7D';
      const chart = await cryptoService.getAssetChart(symbol, range);
      res.status(200).json({
        success: true,
        data: chart,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public getPortfolio = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const actorId = getActorId(req);
      const portfolio = await cryptoService.getPortfolio(actorId);
      res.status(200).json({
        success: true,
        data: portfolio,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public executeTrade = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const actorId = getActorId(req);
      const result = await cryptoService.executeTrade(req.body || {}, actorId);
      res.status(201).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };
}

export const cryptoController = new CryptoController();
