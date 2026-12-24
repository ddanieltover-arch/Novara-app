import type { Request, Response, NextFunction } from 'express';
import {
  RegisterInputSchema,
  LoginInputSchema,
  RefreshTokenInputSchema,
  VerifyEmailInputSchema,
  ForgotPasswordInputSchema,
  ResetPasswordInputSchema,
  MfaVerifyInputSchema,
} from '@novara/validation';
import { AuthService, authService } from './auth.service.ts';
import { ApiResponse } from '@novara/shared';

export class AuthController {
  constructor(private readonly service: AuthService = authService) {}

  private getRequestMeta(req: Request) {
    const ipAddress = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1';
    const userAgent = req.headers['user-agent'] || 'unknown';
    const clientType = (req.headers['x-client-platform'] as string) || 'web';
    return { ipAddress, userAgent, clientType };
  }

  public register = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = RegisterInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          statusCode: 400,
          message: parsed.error.issues.map((i) => i.message).join(', '),
          error: 'ValidationError',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }

      const result = await this.service.register(parsed.data, this.getRequestMeta(req));
      const response: ApiResponse<typeof result> = {
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      };
      res.status(201).json(response);
    } catch (err) {
      next(err);
    }
  };

  public login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = LoginInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          statusCode: 400,
          message: parsed.error.issues.map((i) => i.message).join(', '),
          error: 'ValidationError',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }

      const result = await this.service.login(parsed.data, this.getRequestMeta(req));

      if (result.tokens) {
        const isProd = process.env.NODE_ENV === 'production';
        res.cookie('novara_refresh_token', result.tokens.refreshToken, {
          httpOnly: true,
          secure: isProd,
          sameSite: 'strict',
          maxAge: 7 * 24 * 60 * 60 * 1000,
        });
      }

      const response: ApiResponse<typeof result> = {
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  };

  public logout = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const refreshToken = req.body?.refreshToken || (req as any).cookies?.novara_refresh_token;
      const sessionId = req.user?.sessionId || (refreshToken ? undefined : 'current');

      await this.service.logout(refreshToken || sessionId || '', this.getRequestMeta(req));

      res.clearCookie('novara_refresh_token');
      res.clearCookie('novara_access_token');

      const response: ApiResponse<{ message: string }> = {
        success: true,
        data: { message: 'Successfully logged out.' },
        meta: { timestamp: new Date().toISOString() },
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  };

  public refresh = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      let rawToken = req.body?.refreshToken;
      if (!rawToken && req.headers.cookie) {
        const cookies = Object.fromEntries(
          req.headers.cookie.split(';').map((c) => {
            const [k, ...v] = c.trim().split('=');
            return [k, v.join('=')];
          }),
        );
        rawToken = cookies.novara_refresh_token;
      }

      const parsed = RefreshTokenInputSchema.safeParse({ refreshToken: rawToken });
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          statusCode: 400,
          message: 'Valid refresh token required.',
          error: 'ValidationError',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }

      const tokens = await this.service.refreshToken(parsed.data.refreshToken, this.getRequestMeta(req));

      const isProd = process.env.NODE_ENV === 'production';
      res.cookie('novara_refresh_token', tokens.refreshToken, {
        httpOnly: true,
        secure: isProd,
        sameSite: 'strict',
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      const response: ApiResponse<{ tokens: typeof tokens }> = {
        success: true,
        data: { tokens },
        meta: { timestamp: new Date().toISOString() },
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  };

  public verifyEmail = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = VerifyEmailInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          statusCode: 400,
          message: 'Verification token is required.',
          error: 'ValidationError',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }

      const result = await this.service.verifyEmail(parsed.data.token);
      res.status(200).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public forgotPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = ForgotPasswordInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          statusCode: 400,
          message: 'Valid email address is required.',
          error: 'ValidationError',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }

      const result = await this.service.forgotPassword(parsed.data.email, this.getRequestMeta(req));
      res.status(200).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public resetPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = ResetPasswordInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          statusCode: 400,
          message: parsed.error.issues.map((i) => i.message).join(', '),
          error: 'ValidationError',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }

      const result = await this.service.resetPassword(parsed.data, this.getRequestMeta(req));
      res.status(200).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public enrollMfa = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, statusCode: 401, message: 'Unauthorized' });
        return;
      }

      const data = await this.service.enrollMfa(req.user.userId);
      res.status(200).json({
        success: true,
        data,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public verifyMfa = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user?.userId || req.body?.userId;
      if (!userId) {
        res.status(401).json({ success: false, statusCode: 401, message: 'User context required for MFA verification' });
        return;
      }

      const parsed = MfaVerifyInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          statusCode: 400,
          message: parsed.error.issues.map((i) => i.message).join(', '),
          error: 'ValidationError',
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        });
        return;
      }

      const result = await this.service.verifyMfa(
        userId,
        parsed.data.code,
        parsed.data.isRecoveryCode,
        this.getRequestMeta(req),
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

  public getSessions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, statusCode: 401, message: 'Unauthorized' });
        return;
      }

      const sessions = this.service.getSessions(req.user.userId, req.user.sessionId);
      res.status(200).json({
        success: true,
        data: { sessions },
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public revokeSession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, statusCode: 401, message: 'Unauthorized' });
        return;
      }

      const sessionId = req.params.id;
      this.service.revokeSession(req.user.userId, sessionId);

      res.status(200).json({
        success: true,
        data: { message: `Session ${sessionId} has been successfully revoked.` },
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public getMe = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, statusCode: 401, message: 'Unauthorized' });
        return;
      }

      const user = this.service.getStore().findUserById(req.user.userId);
      if (!user) {
        res.status(404).json({ success: false, statusCode: 404, message: 'User record not found.' });
        return;
      }

      res.status(200).json({
        success: true,
        data: { user: this.service.toUserProfile(user) },
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      next(err);
    }
  };

  public getDevOutbox = async (_req: Request, res: Response): Promise<void> => {
    const messages = this.service.getStore().getDevOutbox();
    res.status(200).json({
      success: true,
      data: { messages },
      meta: { timestamp: new Date().toISOString() },
    });
  };

  public getSecurityEvents = async (req: Request, res: Response): Promise<void> => {
    const limit = parseInt((req.query.limit as string) || '50', 10);
    const userId = req.user?.role === 'SUPER_ADMIN' ? (req.query.userId as string) : req.user?.userId;
    const events = this.service.getStore().getSecurityEvents(limit, userId);
    res.status(200).json({
      success: true,
      data: { events },
      meta: { timestamp: new Date().toISOString() },
    });
  };
}
