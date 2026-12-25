import crypto from 'node:crypto';
import { UserRole, SimulatedEmailMessage } from '@novara/shared';
import {
  DbUserRecord,
  DbSessionRecord,
  DbEmailVerificationRecord,
  DbPasswordResetRecord,
  DbUserMfaRecord,
  DbMfaRecoveryCodeRecord,
  DbLoginSecurityEventRecord,
  DbSecurityEventType,
  databaseService,
  DatabaseService,
} from '@novara/database';
import { PasswordHasher } from './password-hasher.ts';

/**
 * Novara Financial — Identity, Session & Security Event Store
 *
 * Implements persistent data operations backed by PostgreSQL & Prisma
 * with memory cache synchronization for fast security invariant checks.
 */
export class AuthStoreService {
  private users: Map<string, DbUserRecord> = new Map();
  private sessions: Map<string, DbSessionRecord> = new Map();
  private emailTokens: Map<string, DbEmailVerificationRecord> = new Map();
  private passwordResetTokens: Map<string, DbPasswordResetRecord> = new Map();
  private userMfas: Map<string, DbUserMfaRecord> = new Map();
  private mfaRecoveryCodes: Map<string, DbMfaRecoveryCodeRecord> = new Map();
  private securityEvents: DbLoginSecurityEventRecord[] = [];
  private devOutbox: SimulatedEmailMessage[] = [];

  constructor(private readonly db: DatabaseService = databaseService) {
    if (process.env.NODE_ENV === 'test') {
      this.seedDevelopmentAccounts();
    }
  }

  /**
   * Safe test accounts seeded with hashed passwords. Strictly prohibited outside automated tests.
   */
  public async seedDevelopmentAccounts(): Promise<void> {
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('Security Violation: Development accounts cannot be seeded outside NODE_ENV=test.');
    }

    this.users.clear();
    this.sessions.clear();
    this.emailTokens.clear();
    this.passwordResetTokens.clear();
    this.userMfas.clear();
    this.mfaRecoveryCodes.clear();
    this.securityEvents = [];
    this.devOutbox = [];

    const defaultDevPasswordHash = PasswordHasher.hashSync('TestPassword123!');

    const devAccounts: Array<{ id: string; email: string; role: UserRole }> = [
      { id: 'usr-ind-001', email: 'individual@novara.dev', role: 'INDIVIDUAL' },
      { id: 'usr-ind-003', email: 'sophia.recipient@novara.dev', role: 'INDIVIDUAL' },
      { id: 'usr-ind-004', email: 'cameroon.applicant@novara.dev', role: 'INDIVIDUAL' },
      { id: 'usr-biz-002', email: 'business@novara.dev', role: 'BUSINESS' },
      { id: 'usr-adm-003', email: 'admin@novara.dev', role: 'SUPER_ADMIN' },
      { id: 'usr-cmp-004', email: 'compliance@novara.dev', role: 'COMPLIANCE_OFFICER' },
      { id: 'usr-ops-005', email: 'operator@novara.dev', role: 'FINANCE_OPERATOR' },
      { id: 'usr-sup-006', email: 'support@novara.dev', role: 'SUPPORT' },
      { id: 'usr-aud-007', email: 'auditor@novara.dev', role: 'READ_ONLY_AUDITOR' },
    ];

    const dbPromises: Promise<any>[] = [];

    for (const acc of devAccounts) {
      const devRecord: DbUserRecord = {
        id: acc.id,
        email: acc.email,
        passwordHash: defaultDevPasswordHash,
        role: acc.role as any,
        status: 'ACTIVE',
        market: 'US',
        isEmailVerified: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      this.users.set(acc.id, devRecord);

      const isRemoteNeon = (process.env.DATABASE_URL || '').includes('neon.tech');
      const allowDbSeed = !isRemoteNeon || process.env.ALLOW_DB_TEST_SEED === 'true';

      if (this.db.connectionState && allowDbSeed) {
        dbPromises.push(
          this.db.prisma.user
            .upsert({
              where: { id: acc.id },
              update: {
                email: acc.email,
                role: acc.role as any,
                status: 'ACTIVE',
              },
              create: {
                id: acc.id,
                email: acc.email,
                passwordHash: defaultDevPasswordHash,
                role: acc.role as any,
                status: 'ACTIVE',
                market: 'US',
                isEmailVerified: true,
              },
            })
            .catch(() => null),
        );
      }
    }

    if (dbPromises.length > 0) {
      await Promise.all(dbPromises);
    }
  }

  /**
   * Hydrates memory cache directly from PostgreSQL
   */
  public async syncUsersFromDatabase(): Promise<void> {
    if (!this.db.connectionState) return;
    try {
      const dbUsers = await this.db.prisma.user.findMany();
      for (const u of dbUsers) {
        this.users.set(u.id, {
          id: u.id,
          email: u.email,
          passwordHash: u.passwordHash,
          role: u.role as any,
          status: u.status as any,
          market: u.market,
          isEmailVerified: u.isEmailVerified,
          failedLoginAttempts: u.failedLoginAttempts || 0,
          lockedUntil: u.lockedUntil,
          lastLoginAt: u.lastLoginAt,
          createdAt: u.createdAt,
          updatedAt: u.updatedAt,
        });
      }
    } catch {
      // Non-fatal if database is temporarily busy
    }
  }

  // --- Users ---
  public static readonly DEFAULT_ADMIN_EMAILS: readonly string[] = ['support@novarafinance.org'];

  public static isConfiguredAdminEmail(email: string): boolean {
    const normalized = email.trim().toLowerCase();
    const envAdmins = (process.env.ADMIN_ORDER_EMAILS ?? '')
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean);
    const allowlist = new Set<string>([
      ...AuthStoreService.DEFAULT_ADMIN_EMAILS,
      ...envAdmins,
    ]);
    return allowlist.has(normalized);
  }

  public ensureAdminRoleForConfiguredEmails(): number {
    let promoted = 0;
    for (const user of this.users.values()) {
      if (AuthStoreService.isConfiguredAdminEmail(user.email) && user.role !== 'SUPER_ADMIN') {
        this.updateUser(user.id, { role: 'SUPER_ADMIN', status: 'ACTIVE' });
        promoted += 1;
      }
    }
    return promoted;
  }

  public findUserById(id: string): DbUserRecord | null {
    return this.users.get(id) || null;
  }

  public async getAllUsers(): Promise<DbUserRecord[]> {
    if (this.db.connectionState) {
      await this.syncUsersFromDatabase();
    }
    return Array.from(this.users.values());
  }

  public findUserByEmail(email: string): DbUserRecord | null {
    const normalized = email.toLowerCase().trim();
    for (const user of this.users.values()) {
      if (user.email.toLowerCase() === normalized) {
        return user;
      }
    }
    return null;
  }

  public async findUserByEmailAsync(email: string): Promise<DbUserRecord | null> {
    const cached = this.findUserByEmail(email);
    if (cached) return cached;
    if (!this.db.connectionState) return null;

    const normalized = email.toLowerCase().trim();
    try {
      const dbUser = await this.db.prisma.user.findFirst({
        where: {
          email: {
            equals: normalized,
            mode: 'insensitive',
          },
        },
      });
      if (!dbUser) return null;
      const record: DbUserRecord = {
        id: dbUser.id,
        email: dbUser.email,
        passwordHash: dbUser.passwordHash,
        role: dbUser.role as any,
        status: dbUser.status as any,
        market: dbUser.market,
        isEmailVerified: dbUser.isEmailVerified,
        failedLoginAttempts: dbUser.failedLoginAttempts || 0,
        lockedUntil: dbUser.lockedUntil,
        lastLoginAt: dbUser.lastLoginAt,
        createdAt: dbUser.createdAt,
        updatedAt: dbUser.updatedAt,
      };
      this.users.set(record.id, record);
      return record;
    } catch {
      return null;
    }
  }

  public createUser(user: Omit<DbUserRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): DbUserRecord {
    const id = user.id || `usr-${crypto.randomUUID()}`;
    const record: DbUserRecord = {
      ...user,
      id,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.users.set(id, record);

    if (this.db.connectionState) {
      this.db.prisma.user
        .create({
          data: {
            id: record.id,
            email: record.email,
            passwordHash: record.passwordHash,
            role: record.role as any,
            status: record.status as any,
            market: record.market,
            isEmailVerified: record.isEmailVerified,
          },
        })
        .catch(() => {});
    }

    return record;
  }

  public updateUser(id: string, updates: Partial<DbUserRecord>): DbUserRecord {
    const existing = this.users.get(id);
    if (!existing) {
      throw new Error(`User with ID ${id} not found`);
    }
    const updated = {
      ...existing,
      ...updates,
      updatedAt: new Date(),
    };
    this.users.set(id, updated);

    if (this.db.connectionState) {
      this.db.prisma.user
        .update({
          where: { id },
          data: {
            email: updated.email,
            market: updated.market,
            passwordHash: updated.passwordHash,
            status: updated.status as any,
            role: updated.role as any,
            failedLoginAttempts: updated.failedLoginAttempts,
            lockedUntil: updated.lockedUntil,
            lastLoginAt: updated.lastLoginAt,
            isEmailVerified: updated.isEmailVerified,
          },
        })
        .catch(() => {});
    }

    return updated;
  }

  public async updateUserAsync(id: string, updates: Partial<DbUserRecord>): Promise<DbUserRecord> {
    const existing = this.users.get(id);
    if (!existing) {
      throw new Error(`User with ID ${id} not found`);
    }
    const updated: DbUserRecord = {
      ...existing,
      ...updates,
      updatedAt: new Date(),
    };

    if (this.db.connectionState) {
      const dbUser = await this.db.prisma.user.update({
        where: { id },
        data: {
          email: updated.email,
          market: updated.market,
          passwordHash: updated.passwordHash,
          status: updated.status as any,
          role: updated.role as any,
          failedLoginAttempts: updated.failedLoginAttempts,
          lockedUntil: updated.lockedUntil,
          lastLoginAt: updated.lastLoginAt,
          isEmailVerified: updated.isEmailVerified,
        },
      });
      updated.updatedAt = dbUser.updatedAt;
    }

    this.users.set(id, updated);
    return updated;
  }

  public deleteUserFromCache(id: string): void {
    this.users.delete(id);

    for (const [sid, session] of this.sessions.entries()) {
      if (session.userId === id) {
        this.sessions.delete(sid);
      }
    }
    for (const [tid, token] of this.emailTokens.entries()) {
      if (token.userId === id) {
        this.emailTokens.delete(tid);
      }
    }
    for (const [tid, token] of this.passwordResetTokens.entries()) {
      if (token.userId === id) {
        this.passwordResetTokens.delete(tid);
      }
    }
    for (const [mid, mfa] of this.userMfas.entries()) {
      if (mfa.userId === id) {
        this.userMfas.delete(mid);
        for (const [rcId, rc] of this.mfaRecoveryCodes.entries()) {
          if (rc.userMfaId === mid) {
            this.mfaRecoveryCodes.delete(rcId);
          }
        }
      }
    }
  }

  // --- Sessions & Token Lifecycle ---
  public createSession(session: Omit<DbSessionRecord, 'id' | 'createdAt'>): DbSessionRecord {
    const id = `ses-${crypto.randomUUID()}`;
    const record: DbSessionRecord = {
      ...session,
      id,
      createdAt: new Date(),
    };
    this.sessions.set(id, record);

    if (this.db.connectionState) {
      this.db.prisma.session
        .create({
          data: {
            id: record.id,
            userId: record.userId,
            refreshTokenHash: record.refreshTokenHash,
            tokenFamilyId: record.tokenFamilyId,
            ipAddress: record.ipAddress,
            userAgent: record.userAgent,
            deviceInfo: record.deviceInfo,
            isRevoked: record.isRevoked,
            revokedReason: record.revokedReason,
            expiresAt: record.expiresAt,
          },
        })
        .catch(() => {});
    }

    return record;
  }

  public findSessionById(id: string): DbSessionRecord | null {
    return this.sessions.get(id) || null;
  }

  public findSessionByRefreshTokenHash(tokenHash: string): DbSessionRecord | null {
    for (const session of this.sessions.values()) {
      if (session.refreshTokenHash === tokenHash) {
        return session;
      }
    }
    return null;
  }

  public getActiveSessionsForUser(userId: string): DbSessionRecord[] {
    const now = new Date();
    return Array.from(this.sessions.values()).filter(
      (s) => s.userId === userId && !s.isRevoked && s.expiresAt > now,
    );
  }

  public getTotalActiveSessions(): number {
    const now = new Date();
    return Array.from(this.sessions.values()).filter(
      (s) => !s.isRevoked && s.expiresAt > now,
    ).length;
  }

  public updateSession(id: string, updates: Partial<DbSessionRecord>): DbSessionRecord {
    const existing = this.sessions.get(id);
    if (!existing) {
      throw new Error(`Session with ID ${id} not found`);
    }
    const updated = { ...existing, ...updates };
    this.sessions.set(id, updated);

    if (this.db.connectionState) {
      this.db.prisma.session
        .update({
          where: { id },
          data: {
            isRevoked: updated.isRevoked,
            revokedReason: updated.revokedReason,
            lastActiveAt: updated.lastActiveAt,
          },
        })
        .catch(() => {});
    }

    return updated;
  }

  public revokeSession(id: string, reason = 'USER_LOGOUT'): void {
    const session = this.sessions.get(id);
    if (session) {
      session.isRevoked = true;
      session.revokedReason = reason;
      this.sessions.set(id, session);

      if (this.db.connectionState) {
        this.db.prisma.session
          .update({
            where: { id },
            data: { isRevoked: true, revokedReason: reason },
          })
          .catch(() => {});
      }
    }
  }

  public revokeSessionFamily(tokenFamilyId: string, reason = 'TOKEN_REUSE_DETECTED'): void {
    for (const session of this.sessions.values()) {
      if (session.tokenFamilyId === tokenFamilyId) {
        session.isRevoked = true;
        session.revokedReason = reason;
      }
    }

    if (this.db.connectionState) {
      this.db.prisma.session
        .updateMany({
          where: { tokenFamilyId },
          data: { isRevoked: true, revokedReason: reason },
        })
        .catch(() => {});
    }
  }

  public revokeAllUserSessions(userId: string, reason = 'PASSWORD_RESET'): void {
    for (const session of this.sessions.values()) {
      if (session.userId === userId) {
        session.isRevoked = true;
        session.revokedReason = reason;
      }
    }

    if (this.db.connectionState) {
      this.db.prisma.session
        .updateMany({
          where: { userId },
          data: { isRevoked: true, revokedReason: reason },
        })
        .catch(() => {});
    }
  }

  // --- Email Verification Tokens ---
  public createEmailVerificationToken(userId: string, tokenHash: string, expiresAt: Date): DbEmailVerificationRecord {
    const id = `evt-${crypto.randomUUID()}`;
    const record: DbEmailVerificationRecord = {
      id,
      userId,
      tokenHash,
      expiresAt,
      usedAt: null,
      createdAt: new Date(),
    };
    this.emailTokens.set(id, record);

    if (this.db.connectionState) {
      this.db.prisma.emailVerificationToken
        .create({
          data: {
            id: record.id,
            userId: record.userId,
            tokenHash: record.tokenHash,
            expiresAt: record.expiresAt,
          },
        })
        .catch(() => {});
    }

    return record;
  }

  public findEmailVerificationTokenByHash(tokenHash: string): DbEmailVerificationRecord | null {
    for (const token of this.emailTokens.values()) {
      if (token.tokenHash === tokenHash) {
        return token;
      }
    }
    return null;
  }

  public markEmailVerificationTokenUsed(id: string): void {
    const token = this.emailTokens.get(id);
    if (token) {
      token.usedAt = new Date();
      this.emailTokens.set(id, token);

      if (this.db.connectionState) {
        this.db.prisma.emailVerificationToken
          .update({
            where: { id },
            data: { usedAt: token.usedAt },
          })
          .catch(() => {});
      }
    }
  }

  // --- Password Reset Tokens ---
  public createPasswordResetToken(userId: string, tokenHash: string, expiresAt: Date): DbPasswordResetRecord {
    const id = `prt-${crypto.randomUUID()}`;
    const record: DbPasswordResetRecord = {
      id,
      userId,
      tokenHash,
      expiresAt,
      usedAt: null,
      createdAt: new Date(),
    };
    this.passwordResetTokens.set(id, record);

    if (this.db.connectionState) {
      this.db.prisma.passwordResetToken
        .create({
          data: {
            id: record.id,
            userId: record.userId,
            tokenHash: record.tokenHash,
            expiresAt: record.expiresAt,
          },
        })
        .catch(() => {});
    }

    return record;
  }

  public findPasswordResetTokenByHash(tokenHash: string): DbPasswordResetRecord | null {
    for (const token of this.passwordResetTokens.values()) {
      if (token.tokenHash === tokenHash) {
        return token;
      }
    }
    return null;
  }

  public markPasswordResetTokenUsed(id: string): void {
    const token = this.passwordResetTokens.get(id);
    if (token) {
      token.usedAt = new Date();
      this.passwordResetTokens.set(id, token);

      if (this.db.connectionState) {
        this.db.prisma.passwordResetToken
          .update({
            where: { id },
            data: { usedAt: token.usedAt },
          })
          .catch(() => {});
      }
    }
  }

  // --- MFA Records ---
  public getMfaRecord(userId: string): DbUserMfaRecord | null {
    for (const mfa of this.userMfas.values()) {
      if (mfa.userId === userId) {
        return mfa;
      }
    }
    return null;
  }

  public upsertMfaRecord(userId: string, secretEncrypted: string, secretIv: string, secretTag: string): DbUserMfaRecord {
    const existing = this.getMfaRecord(userId);
    if (existing) {
      existing.secretEncrypted = secretEncrypted;
      existing.secretIv = secretIv;
      existing.secretTag = secretTag;
      existing.isEnabled = false;
      existing.verifiedAt = null;
      existing.updatedAt = new Date();
      this.userMfas.set(existing.id, existing);

      if (this.db.connectionState) {
        this.db.prisma.userMfa
          .update({
            where: { id: existing.id },
            data: {
              secretEncrypted,
              secretIv,
              secretTag,
              isEnabled: false,
              verifiedAt: null,
            },
          })
          .catch(() => {});
      }

      return existing;
    }

    const id = `mfa-${crypto.randomUUID()}`;
    const record: DbUserMfaRecord = {
      id,
      userId,
      secretEncrypted,
      secretIv,
      secretTag,
      isEnabled: false,
      verifiedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.userMfas.set(id, record);

    if (this.db.connectionState) {
      this.db.prisma.userMfa
        .create({
          data: {
            id: record.id,
            userId: record.userId,
            secretEncrypted: record.secretEncrypted,
            secretIv: record.secretIv,
            secretTag: record.secretTag,
            isEnabled: false,
          },
        })
        .catch(() => {});
    }

    return record;
  }

  public activateMfa(userId: string): void {
    const mfa = this.getMfaRecord(userId);
    if (mfa) {
      mfa.isEnabled = true;
      mfa.verifiedAt = new Date();
      mfa.updatedAt = new Date();
      this.userMfas.set(mfa.id, mfa);

      if (this.db.connectionState) {
        this.db.prisma.userMfa
          .update({
            where: { id: mfa.id },
            data: { isEnabled: true, verifiedAt: mfa.verifiedAt },
          })
          .catch(() => {});
      }
    }
  }

  public saveRecoveryCodes(userMfaId: string, codeHashes: string[]): void {
    // Remove existing recovery codes for this userMfaId
    for (const [id, rec] of this.mfaRecoveryCodes.entries()) {
      if (rec.userMfaId === userMfaId) {
        this.mfaRecoveryCodes.delete(id);
      }
    }

    for (const codeHash of codeHashes) {
      const id = `rc-${crypto.randomUUID()}`;
      this.mfaRecoveryCodes.set(id, {
        id,
        userMfaId,
        codeHash,
        usedAt: null,
        createdAt: new Date(),
      });
    }

    if (this.db.connectionState) {
      this.db.prisma.mfaRecoveryCode
        .deleteMany({ where: { userMfaId } })
        .then(() => {
          return this.db.prisma.mfaRecoveryCode.createMany({
            data: codeHashes.map((codeHash) => ({
              id: `rc-${crypto.randomUUID()}`,
              userMfaId,
              codeHash,
            })),
          });
        })
        .catch(() => {});
    }
  }

  public getUnusedRecoveryCodesCount(userMfaId: string): number {
    return Array.from(this.mfaRecoveryCodes.values()).filter(
      (rc) => rc.userMfaId === userMfaId && !rc.usedAt,
    ).length;
  }

  public consumeRecoveryCode(userMfaId: string, candidateCodeHash: string): boolean {
    for (const [id, rec] of this.mfaRecoveryCodes.entries()) {
      if (rec.userMfaId === userMfaId && rec.codeHash === candidateCodeHash && !rec.usedAt) {
        rec.usedAt = new Date();
        this.mfaRecoveryCodes.set(id, rec);

        if (this.db.connectionState) {
          this.db.prisma.mfaRecoveryCode
            .update({
              where: { id },
              data: { usedAt: rec.usedAt },
            })
            .catch(() => {});
        }

        return true;
      }
    }
    return false;
  }

  // --- Security Events & Audit Trail ---
  public recordSecurityEvent(
    eventType: DbSecurityEventType,
    options: {
      userId?: string | null;
      email?: string | null;
      ipAddress?: string | null;
      userAgent?: string | null;
      details?: Record<string, unknown> | null;
    } = {},
  ): DbLoginSecurityEventRecord {
    const event: DbLoginSecurityEventRecord = {
      id: `evt-sec-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      userId: options.userId || null,
      email: options.email || null,
      eventType,
      ipAddress: options.ipAddress || null,
      userAgent: options.userAgent || null,
      details: options.details || null,
      createdAt: new Date(),
    };
    this.securityEvents.unshift(event);
    if (this.securityEvents.length > 500) {
      this.securityEvents.pop();
    }

    if (this.db.connectionState) {
      this.db.prisma.loginSecurityEvent
        .create({
          data: {
            id: event.id,
            userId: event.userId,
            email: event.email,
            eventType: event.eventType as any,
            ipAddress: event.ipAddress,
            userAgent: event.userAgent,
            details: event.details as any,
          },
        })
        .catch(() => {});
    }

    return event;
  }

  public getSecurityEvents(limit = 50, userId?: string): DbLoginSecurityEventRecord[] {
    let filtered = this.securityEvents;
    if (userId) {
      filtered = filtered.filter((e) => e.userId === userId);
    }
    return filtered.slice(0, limit);
  }

  // --- Simulated Outbox (Development Only) ---
  public queueSimulatedEmail(message: Omit<SimulatedEmailMessage, 'id' | 'sentAt'>): SimulatedEmailMessage {
    const msg: SimulatedEmailMessage = {
      ...message,
      id: `mail-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      sentAt: new Date().toISOString(),
    };
    this.devOutbox.unshift(msg);
    if (this.devOutbox.length > 100) {
      this.devOutbox.pop();
    }
    return msg;
  }

  public getDevOutbox(): SimulatedEmailMessage[] {
    const isDevOrTest =
      process.env.NODE_ENV === 'development' ||
      process.env.NODE_ENV === 'test' ||
      process.env.APP_ENV === 'local';

    if (!isDevOrTest) {
      return [];
    }
    return [...this.devOutbox];
  }

  public clearDevOutbox(): void {
    this.devOutbox = [];
  }
}

export const authStore = new AuthStoreService();
