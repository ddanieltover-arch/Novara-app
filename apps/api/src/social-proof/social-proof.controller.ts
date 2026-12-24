/**
 * Novara Financial — Social Proof HTTP Controller
 *
 * Public route: GET /api/v1/social-proof (rate-limited, cached, origin-restricted, no cookies)
 * Admin route:  GET /api/v1/admin/social-proof/preview (RBAC protected)
 */

import { Request, Response } from 'express';
import { socialProofService } from './social-proof.service.ts';

interface RateBucket {
  count: number;
  resetAt: number;
}

const RATE_LIMIT_MAX = 60;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const rateBuckets = new Map<string, RateBucket>();

function isRateLimited(clientKey: string): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(clientKey);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(clientKey, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return false;
  }
  bucket.count += 1;
  return bucket.count > RATE_LIMIT_MAX;
}

export const socialProofController = {
  getPublicFeed: async (req: Request, res: Response): Promise<void> => {
    const clientIp = (req.ip || req.socket?.remoteAddress || 'unknown').toString();
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        success: false,
        statusCode: 429,
        message: 'Too many requests. Please wait before retrying.',
      });
      return;
    }

    // Never emit cookies or allow wildcard CORS on the endpoint
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const payload = await socialProofService.getPublicFeed();
    res.status(200).json({
      success: true,
      data: payload,
      meta: { timestamp: new Date().toISOString() },
    });
  },

  getAdminPreview: async (_req: Request, res: Response): Promise<void> => {
    const preview = await socialProofService.getAdminPreview();
    res.status(200).json({
      success: true,
      data: preview,
      meta: { timestamp: new Date().toISOString() },
    });
  },
};
