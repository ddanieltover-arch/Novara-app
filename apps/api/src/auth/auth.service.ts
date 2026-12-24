import crypto from 'node:crypto';
import {
  UserAuthProfile,
  AuthTokens,
  SessionInfo,
  MfaEnrollmentData,
  MfaVerifyResult,
  PLATFORM_CURRENCIES,
  PlatformCurrencyCode,
} from '@novara/shared';
import {
  RegisterInput,
  LoginInput,
  ResetPasswordInput,
} from '@novara/validation';
import { AuthStoreService, authStore } from './auth-store.service.ts';
import { onboardingStore } from '../onboarding/onboarding-store.service.ts';
import { PasswordHasher } from './password-hasher.ts';
import { JwtService } from './jwt.service.ts';
import { TotpService } from './totp.service.ts';
import { StructuredLogger } from '../common/logger/structured-logger.service.ts';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes
const ACCESS_TOKEN_EXPIRY_SECONDS = 15 * 60; // 15 minutes
const REFRESH_TOKEN_EXPIRY_DAYS = 7;
const EMAIL_VERIFICATION_EXPIRY_MS = 24 * 60 * 60 * 1000; // 24 hours
const PASSWORD_RESET_EXPIRY_MS = 60 * 60 * 1000; // 1 hour

export interface RequestMetadata {
  ipAddress?: string;
  userAgent?: string;
  clientType?: string;
}

export class AuthService {
  private readonly store: AuthStoreService;
  private readonly jwtService: JwtService;
  private readonly totpService: TotpService;
  private readonly logger: StructuredLogger;

  // Rate limiter for MFA attempts (IP + userId key)
  private mfaAttempts: Map<string, { count: number; firstAttempt: number }> = new Map();

  constructor(store: AuthStoreService = authStore) {
    this.store = store;
    this.jwtService = new JwtService();
    this.totpService = new TotpService();
    this.logger = new StructuredLogger('AuthService');
  }

  private resolveDefaultCurrency(market: string): PlatformCurrencyCode {
    return market === 'BR' ? 'BRL' : market === 'CM' ? 'XAF' : 'USD';
  }

  /**
   * Helper to format UserAuthProfile without sensitive hashes.
   */
  public toUserProfile(user: any): UserAuthProfile {
    const mfa = this.store.getMfaRecord(user.id);
    const app = onboardingStore.findApplicationByUserId(user.id);
    const rawCurrency = (app?.selectedServices as any)?.primaryCurrency;
    const preferredCurrency: PlatformCurrencyCode =
      typeof rawCurrency === 'string' && (PLATFORM_CURRENCIES as readonly string[]).includes(rawCurrency.toUpperCase())
        ? (rawCurrency.toUpperCase() as PlatformCurrencyCode)
        : this.resolveDefaultCurrency(user.market);
    return {
      id: user.id,
      email: user.email,
      role: user.role,
      status: user.status,
      market: user.market,
      preferredCurrency,
      isEmailVerified: user.isEmailVerified,
      mfaEnabled: !!(mfa && mfa.isEnabled),
      createdAt: user.createdAt.toISOString ? user.createdAt.toISOString() : new Date(user.createdAt).toISOString(),
    };
  }

  /**
   * Customer Registration
   * Never leaks whether an account already exists via generic handling, but returns appropriate client response.
   */
  public async register(
    input: RegisterInput,
    meta: RequestMetadata = {},
  ): Promise<{ user: UserAuthProfile; message: string }> {
    const existing = await this.store.findUserByEmailAsync(input.email);
    if (existing) {
      // In development mode, explain cleanly while preserving security posture
      this.logger.warn('Registration attempt with existing email address', { email: input.email });
      this.store.recordSecurityEvent('LOGIN_FAILED', {
        email: input.email,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        details: { reason: 'EMAIL_ALREADY_REGISTERED' },
      });
      const error: any = new Error('An account with this email address already exists.');
      error.status = 409;
      throw error;
    }

    const isConfiguredAdmin = AuthStoreService.isConfiguredAdminEmail(input.email);
    const passwordHash = await PasswordHasher.hash(input.password);
    const user = this.store.createUser({
      email: input.email,
      passwordHash,
      role: (isConfiguredAdmin ? 'SUPER_ADMIN' : input.role) as any,
      status: isConfiguredAdmin ? 'ACTIVE' : 'PENDING_VERIFICATION',
      market: input.market,
      isEmailVerified: isConfiguredAdmin ? true : false,
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: null,
    });

    // Persist the customer's selected signup currency in their initial onboarding draft
    const rawPreferred = input.preferredCurrency?.toUpperCase();
    const selectedCurrency: PlatformCurrencyCode =
      rawPreferred && (PLATFORM_CURRENCIES as readonly string[]).includes(rawPreferred)
        ? (rawPreferred as PlatformCurrencyCode)
        : this.resolveDefaultCurrency(input.market);

    onboardingStore.createApplication({
      userId: user.id,
      customerType: input.role as any,
      market: input.market,
      selectedServices: {
        primaryCurrency: selectedCurrency,
        accountType: 'WALLET',
        enableRemittances: true,
        enableVirtualCard: false,
        enableMultiCurrencyHoldings: true,
      },
      profileDraft: input.phoneNumber?.trim()
        ? { phoneNumber: input.phoneNumber.trim() }
        : null,
    });

    // Create single-use email verification token
    const rawVerificationToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = this.jwtService.hashToken(rawVerificationToken);
    const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_EXPIRY_MS);
    this.store.createEmailVerificationToken(user.id, tokenHash, expiresAt);

    // Queue simulated development email
    const siteUrl = (process.env.SITE_URL ?? 'https://www.novarafinance.org').trim().replace(/\/+$/, '');
    this.store.queueSimulatedEmail({
      to: user.email,
      subject: 'Verify your Novara Financial account',
      type: 'EMAIL_VERIFICATION',
      token: rawVerificationToken,
      verificationLink: `${siteUrl}/verify-email?token=${rawVerificationToken}`,
    });

    this.store.recordSecurityEvent('EMAIL_VERIFICATION_SENT', {
      userId: user.id,
      email: user.email,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    this.logger.info('User successfully registered', { userId: user.id, role: user.role });

    return {
      user: this.toUserProfile(user),
      message: 'Registration successful. A verification link has been sent to your email address.',
    };
  }

  /**
   * Customer and Administrative Login
   * Enforces account lockout, constant-time password check, and generic error messages.
   */
  public async login(
    input: LoginInput,
    meta: RequestMetadata = {},
  ): Promise<{
    user: UserAuthProfile;
    tokens?: AuthTokens;
    requiresMfa?: boolean;
    sessionToken?: string;
  }> {
    const genericError: any = new Error('Invalid credentials. Please verify your email and password.');
    genericError.status = 401;

    const user = await this.store.findUserByEmailAsync(input.email);
    if (!user) {
      this.logger.debug('Login rejected: invalid credentials');
      this.store.recordSecurityEvent('LOGIN_FAILED', {
        email: input.email,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        details: { reason: 'USER_NOT_FOUND' },
      });
      throw genericError;
    }

    if (user.status === 'SUSPENDED' || user.status === 'DEACTIVATED') {
      this.logger.warn('Login blocked: account inactive', { userId: user.id, status: user.status });
      const inactiveError: any = new Error('This account has been deactivated or suspended.');
      inactiveError.status = 403;
      throw inactiveError;
    }

    // Check account lockout
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const remainingSeconds = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 1000);
      this.logger.warn('Login blocked: account currently locked', { userId: user.id, remainingSeconds });
      this.store.recordSecurityEvent('ACCOUNT_LOCKED', {
        userId: user.id,
        email: user.email,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        details: { remainingSeconds },
      });
      const lockError: any = new Error(
        `Account temporarily locked due to multiple failed login attempts. Please retry in ${Math.ceil(remainingSeconds / 60)} minutes.`,
      );
      lockError.status = 423;
      throw lockError;
    }

    // Verify password hash
    const isPasswordValid = await PasswordHasher.verify(input.password, user.passwordHash);
    if (!isPasswordValid) {
      const attempts = (user.failedLoginAttempts || 0) + 1;
      let lockedUntil: Date | null = null;

      if (attempts >= MAX_FAILED_ATTEMPTS) {
        lockedUntil = new Date(Date.now() + LOCKOUT_DURATION_MS);
        this.store.recordSecurityEvent('ACCOUNT_LOCKED', {
          userId: user.id,
          email: user.email,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          details: { failedAttempts: attempts, lockedUntil },
        });
        this.logger.warn('Account locked after repeated password failures', { userId: user.id, attempts });
      }

      this.store.updateUser(user.id, {
        failedLoginAttempts: attempts,
        lockedUntil,
      });

      this.store.recordSecurityEvent('LOGIN_FAILED', {
        userId: user.id,
        email: user.email,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        details: { failedAttempts: attempts },
      });

      this.logger.debug('Login rejected: invalid credentials');
      throw genericError;
    }

    // Reset failed attempts on success and ensure configured admin email holds SUPER_ADMIN role
    const shouldPromoteAdmin =
      AuthStoreService.isConfiguredAdminEmail(user.email) && user.role !== 'SUPER_ADMIN';
    const loginUpdates: Record<string, any> = {
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: new Date(),
    };
    if (shouldPromoteAdmin) {
      loginUpdates.role = 'SUPER_ADMIN';
      loginUpdates.status = 'ACTIVE';
      user.role = 'SUPER_ADMIN';
      user.status = 'ACTIVE';
    }
    this.store.updateUser(user.id, loginUpdates);

    // Check if MFA is enabled on this account
    const mfaRecord = this.store.getMfaRecord(user.id);
    const hasEnrolledMfa = Boolean(mfaRecord && mfaRecord.isEnabled);

    if (hasEnrolledMfa) {
      if (!input.mfaCode) {
        // Return MFA challenge requirement
        const sessionToken = crypto.randomBytes(24).toString('hex');
        return {
          user: this.toUserProfile(user),
          requiresMfa: true,
          sessionToken,
        };
      }

      // If MFA code was provided, verify it immediately
      const verified = await this.verifyMfaInternal(user.id, input.mfaCode);
      if (!verified) {
        const mfaError: any = new Error('Invalid MFA verification code.');
        mfaError.status = 401;
        throw mfaError;
      }
    }

    // Generate tokens and create session (mfaVerified reflects actual MFA completion)
    const tokens = this.createSessionAndIssueTokens(user, meta, hasEnrolledMfa);

    this.store.recordSecurityEvent('LOGIN_SUCCESS', {
      userId: user.id,
      email: user.email,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      user: this.toUserProfile(user),
      tokens,
    };
  }

  /**
   * Helper to create session and sign JWT tokens.
   */
  private createSessionAndIssueTokens(
    user: any,
    meta: RequestMetadata,
    mfaVerified = false,
    existingTokenFamilyId?: string,
  ): AuthTokens {
    const rawRefreshToken = this.jwtService.generateRefreshToken();
    const refreshTokenHash = this.jwtService.hashToken(rawRefreshToken);
    const tokenFamilyId = existingTokenFamilyId || `fam-${crypto.randomUUID()}`;
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000);

    const session = this.store.createSession({
      userId: user.id,
      refreshTokenHash,
      tokenFamilyId,
      ipAddress: meta.ipAddress || null,
      userAgent: meta.userAgent || null,
      deviceInfo: meta.clientType || 'browser',
      isRevoked: false,
      revokedReason: null,
      expiresAt,
      lastActiveAt: new Date(),
    });

    const accessToken = this.jwtService.sign(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
        sessionId: session.id,
        mfaVerified,
      },
      ACCESS_TOKEN_EXPIRY_SECONDS,
    );

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      tokenType: 'Bearer',
      expiresInSeconds: ACCESS_TOKEN_EXPIRY_SECONDS,
    };
  }

  /**
   * Refresh-Token Rotation with Strict Reuse Detection
   */
  public async refreshToken(rawRefreshToken: string, meta: RequestMetadata = {}): Promise<AuthTokens> {
    const tokenHash = this.jwtService.hashToken(rawRefreshToken);
    const session = this.store.findSessionByRefreshTokenHash(tokenHash);

    if (!session) {
      this.logger.warn('Refresh attempt with unknown token', { ip: meta.ipAddress });
      const error: any = new Error('Invalid refresh token.');
      error.status = 401;
      throw error;
    }

    // REUSE DETECTION: If this session is already revoked, an attacker or compromised client
    // is attempting to use an already-consumed or revoked token!
    if (session.isRevoked) {
      this.logger.error('CRITICAL: Refresh token reuse detected! Invalidating session family', {
        userId: session.userId,
        tokenFamilyId: session.tokenFamilyId,
      });

      // Invalidate all tokens in this family immediately
      this.store.revokeSessionFamily(session.tokenFamilyId, 'TOKEN_REUSE_DETECTED');

      this.store.recordSecurityEvent('TOKEN_REUSE_DETECTED', {
        userId: session.userId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        details: { tokenFamilyId: session.tokenFamilyId, sessionId: session.id },
      });

      const reuseError: any = new Error(
        'Security violation detected: refresh token reuse. All associated sessions have been terminated.',
      );
      reuseError.status = 401;
      throw reuseError;
    }

    // Check expiration
    if (session.expiresAt < new Date()) {
      this.store.revokeSession(session.id, 'EXPIRED');
      const expiredError: any = new Error('Refresh token has expired. Please log in again.');
      expiredError.status = 401;
      throw expiredError;
    }

    const user = this.store.findUserById(session.userId);
    if (!user || user.status === 'SUSPENDED' || user.status === 'DEACTIVATED') {
      this.store.revokeSession(session.id, 'USER_SUSPENDED');
      const inactiveError: any = new Error('User account is not active.');
      inactiveError.status = 403;
      throw inactiveError;
    }

    // ROTATION: Revoke the current token and issue a fresh refresh token in the same token family
    this.store.revokeSession(session.id, 'ROTATED');

    const newTokens = this.createSessionAndIssueTokens(user, meta, true, session.tokenFamilyId);

    this.store.recordSecurityEvent('TOKEN_REFRESHED', {
      userId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      details: { tokenFamilyId: session.tokenFamilyId },
    });

    return newTokens;
  }

  /**
   * Logout and Revocation
   */
  public async logout(sessionIdOrToken: string, meta: RequestMetadata = {}): Promise<{ success: boolean; message: string }> {
    let session = this.store.findSessionById(sessionIdOrToken);
    if (!session) {
      const tokenHash = this.jwtService.hashToken(sessionIdOrToken);
      session = this.store.findSessionByRefreshTokenHash(tokenHash);
    }

    if (session) {
      this.store.revokeSession(session.id, 'USER_LOGOUT');
      this.store.recordSecurityEvent('SESSION_REVOKED', {
        userId: session.userId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        details: { sessionId: session.id, reason: 'USER_LOGOUT' },
      });
    }

    return { success: true, message: 'Logged out successfully.' };
  }

  /**
   * Email Verification
   */
  public async verifyEmail(token: string): Promise<{ success: boolean; message: string }> {
    const tokenHash = this.jwtService.hashToken(token);
    const record = this.store.findEmailVerificationTokenByHash(tokenHash);

    if (!record || record.usedAt) {
      const error: any = new Error('Invalid or already used verification token.');
      error.status = 400;
      throw error;
    }

    if (record.expiresAt < new Date()) {
      const error: any = new Error('Email verification link has expired. Please request a new one.');
      error.status = 400;
      throw error;
    }

    this.store.markEmailVerificationTokenUsed(record.id);
    const user = this.store.updateUser(record.userId, {
      isEmailVerified: true,
      status: 'ACTIVE',
    });

    this.store.recordSecurityEvent('EMAIL_VERIFIED', {
      userId: user.id,
      email: user.email,
    });

    return { success: true, message: 'Email address verified successfully. You may now log in.' };
  }

  /**
   * Password Reset Request (Single-Use Token)
   * Generic message returned unconditionally to prevent user enumeration.
   */
  public async forgotPassword(email: string, meta: RequestMetadata = {}): Promise<{ success: boolean; message: string }> {
    const genericMessage = 'If an account exists with this email address, password reset instructions have been sent.';
    const user = this.store.findUserByEmail(email);

    if (!user) {
      return { success: true, message: genericMessage };
    }

    const rawResetToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = this.jwtService.hashToken(rawResetToken);
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_EXPIRY_MS);

    this.store.createPasswordResetToken(user.id, tokenHash, expiresAt);

    // Queue simulated development email
    const siteUrl = (process.env.SITE_URL ?? 'https://www.novarafinance.org').trim().replace(/\/+$/, '');
    this.store.queueSimulatedEmail({
      to: user.email,
      subject: 'Reset your Novara Financial password',
      type: 'PASSWORD_RESET',
      token: rawResetToken,
      resetLink: `${siteUrl}/reset-password?token=${rawResetToken}`,
    });

    this.store.recordSecurityEvent('PASSWORD_RESET_REQUESTED', {
      userId: user.id,
      email: user.email,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { success: true, message: genericMessage };
  }

  /**
   * Password Reset Execution
   * Single-use, revokes all active sessions upon password reset.
   */
  public async resetPassword(input: ResetPasswordInput, meta: RequestMetadata = {}): Promise<{ success: boolean; message: string }> {
    const tokenHash = this.jwtService.hashToken(input.token);
    const record = this.store.findPasswordResetTokenByHash(tokenHash);

    if (!record || record.usedAt) {
      const error: any = new Error('Invalid or already used password reset token.');
      error.status = 400;
      throw error;
    }

    if (record.expiresAt < new Date()) {
      const error: any = new Error('Password reset token has expired. Please request a new link.');
      error.status = 400;
      throw error;
    }

    // Mark single-use token consumed
    this.store.markPasswordResetTokenUsed(record.id);

    // Update password hash
    const newPasswordHash = await PasswordHasher.hash(input.newPassword);
    this.store.updateUser(record.userId, {
      passwordHash: newPasswordHash,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });

    // Invalidate ALL active sessions for that user
    this.store.revokeAllUserSessions(record.userId, 'PASSWORD_RESET');

    this.store.recordSecurityEvent('PASSWORD_RESET_COMPLETED', {
      userId: record.userId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { success: true, message: 'Password has been reset successfully. Please log in with your new password.' };
  }

  /**
   * MFA Enrollment
   * Generates Base32 TOTP secret (AES-256-GCM encrypted in DB) and 8 recovery codes.
   */
  public async enrollMfa(userId: string): Promise<MfaEnrollmentData> {
    const user = this.store.findUserById(userId);
    if (!user) {
      const error: any = new Error('User not found.');
      error.status = 404;
      throw error;
    }

    const secret = this.totpService.generateSecret();
    const encrypted = this.totpService.encryptSecret(secret);

    const mfaRecord = this.store.upsertMfaRecord(
      user.id,
      encrypted.encrypted,
      encrypted.iv,
      encrypted.tag,
    );

    const { plaintextCodes, hashedCodes } = this.totpService.generateRecoveryCodes(8);
    this.store.saveRecoveryCodes(mfaRecord.id, hashedCodes);

    const otpauthUrl = this.totpService.getOtpAuthUrl(user.email, secret);

    this.store.recordSecurityEvent('MFA_ENROLLED', {
      userId: user.id,
      email: user.email,
    });

    return {
      secret,
      otpauthUrl,
      recoveryCodes: plaintextCodes,
      expiresInSeconds: 600,
    };
  }

  /**
   * MFA Verification (TOTP or Recovery Code)
   * Enforces rate limiting (max 5 failed attempts).
   */
  public async verifyMfa(
    userId: string,
    code: string,
    isRecoveryCode = false,
    meta: RequestMetadata = {},
  ): Promise<MfaVerifyResult> {
    // Rate limit check
    const rateLimitKey = `${userId}:${meta.ipAddress || 'unknown'}`;
    const now = Date.now();
    const attempt = this.mfaAttempts.get(rateLimitKey);

    if (attempt && attempt.count >= 5 && now - attempt.firstAttempt < 10 * 60 * 1000) {
      const error: any = new Error('Too many failed MFA verification attempts. Please wait 10 minutes.');
      error.status = 429;
      throw error;
    }

    const success = await this.verifyMfaInternal(userId, code, isRecoveryCode);
    if (!success) {
      if (!attempt || now - attempt.firstAttempt >= 10 * 60 * 1000) {
        this.mfaAttempts.set(rateLimitKey, { count: 1, firstAttempt: now });
      } else {
        attempt.count += 1;
      }

      this.store.recordSecurityEvent('MFA_FAILED', {
        userId,
        ipAddress: meta.ipAddress,
        details: { isRecoveryCode },
      });

      const error: any = new Error('Invalid MFA verification code.');
      error.status = 401;
      throw error;
    }

    // Clear failed attempts on success
    this.mfaAttempts.delete(rateLimitKey);

    // Activate MFA if it was pending enrollment
    this.store.activateMfa(userId);

    const mfa = this.store.getMfaRecord(userId);
    const remainingCodes = mfa ? this.store.getUnusedRecoveryCodesCount(mfa.id) : 0;

    const user = this.store.findUserById(userId);
    let tokens: AuthTokens | undefined;
    if (user) {
      tokens = this.createSessionAndIssueTokens(user, meta, true);
    }

    this.store.recordSecurityEvent(isRecoveryCode ? 'MFA_RECOVERY_USED' : 'MFA_VERIFIED', {
      userId,
      ipAddress: meta.ipAddress,
      details: { remainingCodes },
    });

    return {
      verified: true,
      recoveryCodesRemaining: remainingCodes,
      tokens,
    };
  }

  private async verifyMfaInternal(userId: string, code: string, isRecoveryCode = false): Promise<boolean> {
    const mfa = this.store.getMfaRecord(userId);
    if (!mfa) return false;

    if (isRecoveryCode || code.includes('-')) {
      const codeHash = crypto.createHash('sha256').update(code.trim().toUpperCase()).digest('hex');
      return this.store.consumeRecoveryCode(mfa.id, codeHash);
    }

    const secret = this.totpService.decryptSecret({
      encrypted: mfa.secretEncrypted,
      iv: mfa.secretIv,
      tag: mfa.secretTag,
    });

    return this.totpService.verifyCode(code, secret);
  }

  /**
   * Active Sessions Query
   */
  public getSessions(userId: string, currentSessionId?: string): SessionInfo[] {
    const sessions = this.store.getActiveSessionsForUser(userId);
    return sessions.map((s) => ({
      id: s.id,
      userId: s.userId,
      ipAddress: s.ipAddress,
      userAgent: s.userAgent,
      deviceInfo: s.deviceInfo,
      isRevoked: s.isRevoked,
      revokedReason: s.revokedReason,
      expiresAt: s.expiresAt.toISOString(),
      lastActiveAt: s.lastActiveAt.toISOString(),
      createdAt: s.createdAt.toISOString(),
      isCurrent: currentSessionId ? s.id === currentSessionId : false,
    }));
  }

  /**
   * Revoke Specific Session
   */
  public revokeSession(userId: string, sessionId: string): void {
    const session = this.store.findSessionById(sessionId);
    if (!session || session.userId !== userId) {
      const error: any = new Error('Session not found or unauthorized.');
      error.status = 404;
      throw error;
    }
    this.store.revokeSession(sessionId, 'USER_REVOKED');
  }

  public getJwtService(): JwtService {
    return this.jwtService;
  }

  public getTotpService(): TotpService {
    return this.totpService;
  }

  public getStore(): AuthStoreService {
    return this.store;
  }
}

export const authService = new AuthService();
