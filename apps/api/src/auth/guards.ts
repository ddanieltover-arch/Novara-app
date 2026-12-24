import type { Request, Response, NextFunction } from 'express';
import { UserRole } from '@novara/shared';
import { JwtService, JwtPayload } from './jwt.service.ts';
import { authStore } from './auth-store.service.ts';

declare global {
  namespace Express {
    interface Request {
      user?: {
        userId: string;
        email: string;
        role: UserRole;
        sessionId: string;
        mfaVerified: boolean;
      };
    }
  }
}

const jwtService = new JwtService();

/**
 * Extract bearer token from Authorization header or cookie
 */
function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7).trim();
  }
  if (req.headers.cookie) {
    const cookies = Object.fromEntries(
      req.headers.cookie.split(';').map((c) => {
        const [k, ...v] = c.trim().split('=');
        return [k, v.join('=')];
      }),
    );
    if (cookies.novara_access_token) {
      return cookies.novara_access_token;
    }
  }
  return null;
}

/**
 * Authentication Guard: Verifies JWT and confirms session is still active and unrevoked.
 */
export function authenticate(req: Request, res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({
      success: false,
      statusCode: 401,
      message: 'Authentication token is missing. Please provide a valid Bearer token.',
      error: 'Unauthorized',
      timestamp: new Date().toISOString(),
      path: req.originalUrl,
    });
    return;
  }

  // Automated test convenience: Support simulated tokens ONLY in NODE_ENV=test
  if (token.startsWith('sim-token-')) {
    if (process.env.NODE_ENV !== 'test') {
      res.status(401).json({
        success: false,
        statusCode: 401,
        message: 'Simulated tokens are disabled. Please sign in with a valid account.',
        error: 'UnauthorizedSimulatedTokenProhibited',
        timestamp: new Date().toISOString(),
        path: req.originalUrl,
      });
      return;
    }

    const userId = token.replace('sim-token-', '');
    const user = authStore.findUserById(userId);
    if (user) {
      req.user = {
        userId: user.id,
        email: user.email,
        role: user.role,
        sessionId: `ses-sim-${user.id}`,
        mfaVerified: true,
      };
      next();
      return;
    }
  }

  try {
    const payload: JwtPayload = jwtService.verify(token);

    // Verify session in store
    const session = authStore.findSessionById(payload.sessionId);
    if (!session || session.isRevoked || session.expiresAt < new Date()) {
      res.status(401).json({
        success: false,
        statusCode: 401,
        message: 'Session has been revoked or expired. Please re-authenticate.',
        error: 'SessionRevoked',
        timestamp: new Date().toISOString(),
        path: req.originalUrl,
      });
      return;
    }

    req.user = {
      userId: payload.sub,
      email: payload.email,
      role: payload.role,
      sessionId: payload.sessionId,
      mfaVerified: payload.mfaVerified,
    };

    next();
  } catch (err: any) {
    res.status(401).json({
      success: false,
      statusCode: 401,
      message: err?.message || 'Invalid or expired authentication token.',
      error: 'Unauthorized',
      timestamp: new Date().toISOString(),
      path: req.originalUrl,
    });
  }
}

/**
 * Role-Based Access Control Guard
 */
export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        statusCode: 401,
        message: 'Authentication required before role verification.',
        error: 'Unauthorized',
        timestamp: new Date().toISOString(),
        path: req.originalUrl,
      });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        success: false,
        statusCode: 403,
        message: `Forbidden: role '${req.user.role}' lacks permission for this resource. Required: [${allowedRoles.join(', ')}]`,
        error: 'Forbidden',
        timestamp: new Date().toISOString(),
        path: req.originalUrl,
      });
      return;
    }

    next();
  };
}

/**
 * Customer Ownership Guard: Enforces that customer accounts are only accessible
 * to their authorized owner, with limited support/super-admin audit capabilities.
 */
export function requireOwnershipOrAdmin(paramKey = 'userId') {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        statusCode: 401,
        message: 'Authentication required.',
        error: 'Unauthorized',
        timestamp: new Date().toISOString(),
        path: req.originalUrl,
      });
      return;
    }

    const targetUserId = req.params[paramKey] || req.body?.[paramKey];
    const isOwner = targetUserId && req.user.userId === targetUserId;
    const isPrivilegedStaff = ['SUPER_ADMIN', 'SUPPORT'].includes(req.user.role);

    if (!isOwner && !isPrivilegedStaff) {
      res.status(403).json({
        success: false,
        statusCode: 403,
        message: 'Access denied: Customer resources may only be accessed by the authorized owner.',
        error: 'ForbiddenCustomerIsolation',
        timestamp: new Date().toISOString(),
        path: req.originalUrl,
      });
      return;
    }

    next();
  };
}

/**
 * Read-Only Auditor Guard: Strictly prohibits mutative HTTP actions (POST, PUT, PATCH, DELETE)
 * for the READ_ONLY_AUDITOR role across all financial and management operations.
 */
export function readOnlyAuditorGuard(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) return next();

  if (req.user.role === 'READ_ONLY_AUDITOR' || req.user.role === ('AUDITOR' as any)) {
    const mutativeMethods = ['POST', 'PUT', 'PATCH', 'DELETE'];
    if (mutativeMethods.includes(req.method.toUpperCase())) {
      res.status(403).json({
        success: false,
        statusCode: 403,
        message: 'Forbidden: READ_ONLY_AUDITOR is strictly prohibited from mutating records.',
        error: 'AuditorMutationProhibited',
        timestamp: new Date().toISOString(),
        path: req.originalUrl,
      });
      return;
    }
  }

  next();
}

/**
 * Prohibits arbitrary balance edits outside balanced journal entries.
 */
export function preventDirectBalanceEdit(req: Request, res: Response, next: NextFunction): void {
  if (req.path.includes('/balance') && ['POST', 'PUT', 'PATCH'].includes(req.method.toUpperCase())) {
    res.status(403).json({
      success: false,
      statusCode: 403,
      message: 'Prohibited: Direct balance modifications are forbidden. All financial movements must execute via balanced double-entry journal entries.',
      error: 'UnrestrictedBalanceModificationProhibited',
      timestamp: new Date().toISOString(),
      path: req.originalUrl,
    });
    return;
  }
  next();
}
