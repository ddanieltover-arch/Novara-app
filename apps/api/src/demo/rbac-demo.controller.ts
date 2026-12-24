import type { Request, Response } from 'express';
import { authStore } from '../auth/auth-store.service.ts';
import { ApiResponse } from '@novara/shared';

export class RbacDemoController {
  /**
   * Customer Profile endpoint with strict ownership isolation
   */
  public getUserProfile = (req: Request, res: Response): void => {
    const targetUserId = req.params.userId;
    const user = authStore.findUserById(targetUserId);

    if (!user) {
      res.status(404).json({
        success: false,
        statusCode: 404,
        message: 'Customer record not found',
        error: 'NotFound',
      });
      return;
    }

    const response: ApiResponse<any> = {
      success: true,
      data: {
        userId: user.id,
        email: user.email,
        role: user.role,
        status: user.status,
        market: user.market,
        isEmailVerified: user.isEmailVerified,
        accessedBy: req.user?.userId,
        callerRole: req.user?.role,
      },
      meta: { timestamp: new Date().toISOString() },
    };

    res.status(200).json(response);
  };

  /**
   * Auditor/Admin Read-Only Overview
   */
  public getAuditOverview = (req: Request, res: Response): void => {
    const events = authStore.getSecurityEvents(20);
    const response: ApiResponse<any> = {
      success: true,
      data: {
        totalEventsRecorded: events.length,
        systemAuditState: 'NOMINAL',
        authorizedAuditor: req.user?.email,
        recentEvents: events,
      },
      meta: { timestamp: new Date().toISOString() },
    };
    res.status(200).json(response);
  };

  /**
   * Mutative administrative action — blocked for READ_ONLY_AUDITOR
   */
  public performAdminMutation = (req: Request, res: Response): void => {
    const response: ApiResponse<any> = {
      success: true,
      data: {
        action: req.body?.action || 'COMPLIANCE_FLAG_REVIEW',
        executedBy: req.user?.email,
        role: req.user?.role,
        status: 'COMPLETED',
      },
      meta: { timestamp: new Date().toISOString() },
    };
    res.status(200).json(response);
  };

  /**
   * Arbitrary balance edit attempt — blocked by preventDirectBalanceEdit
   */
  public attemptDirectBalanceEdit = (_req: Request, res: Response): void => {
    res.status(200).json({
      success: true,
      data: { message: 'Unexpected success' },
    });
  };
}
