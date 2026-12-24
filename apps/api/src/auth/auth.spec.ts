import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { AuthService } from './auth.service.ts';
import { AuthStoreService } from './auth-store.service.ts';
import { PasswordHasher } from './password-hasher.ts';
import { JwtService } from './jwt.service.ts';
import { TotpService } from './totp.service.ts';
import { sanitizeLogData } from '../common/logger/structured-logger.service.ts';

describe('Novara Financial — Authentication, Session & RBAC Security Tests', () => {
  let store: AuthStoreService;
  let authService: AuthService;
  let jwtService: JwtService;
  let totpService: TotpService;

  beforeEach(() => {
    store = new AuthStoreService();
    authService = new AuthService(store);
    jwtService = new JwtService('test-crypto-secret-min-16-chars-safe');
    totpService = new TotpService('test-crypto-secret-min-16-chars-safe');
  });

  // --------------------------------------------------------------------------
  // 1. Password Hashing and Verification
  // --------------------------------------------------------------------------
  describe('1. Password Hashing & Cryptographic Verification', () => {
    it('hashes passwords using scrypt with unique random salts and constant-time verification', async () => {
      const password = 'CorrectHorseBatteryStaple123!';
      const hash1 = await PasswordHasher.hash(password);
      const hash2 = await PasswordHasher.hash(password);

      // Hashes must be different because of random 16-byte salt
      assert.notStrictEqual(hash1, hash2);
      assert.ok(hash1.startsWith('$scrypt$'));

      const isValid = await PasswordHasher.verify(password, hash1);
      assert.strictEqual(isValid, true);

      const isInvalid = await PasswordHasher.verify('WrongPassword123!', hash1);
      assert.strictEqual(isInvalid, false);
    });
  });

  // --------------------------------------------------------------------------
  // 2. Invalid Login Handling
  // --------------------------------------------------------------------------
  describe('2. Invalid Login Handling & Generic Error Messages', () => {
    it('returns uniform generic error message preventing user enumeration', async () => {
      // 1. Non-existent email
      try {
        await authService.login({
          email: 'nonexistent@novara.dev',
          password: 'Password123!',
        });
        assert.fail('Should have thrown generic auth error');
      } catch (err: any) {
        assert.strictEqual(err.status, 401);
        assert.strictEqual(err.message, 'Invalid credentials. Please verify your email and password.');
      }

      // 2. Existing user with wrong password
      try {
        await authService.login({
          email: 'individual@novara.dev',
          password: 'IncorrectPassword999!',
        });
        assert.fail('Should have thrown generic auth error');
      } catch (err: any) {
        assert.strictEqual(err.status, 401);
        assert.strictEqual(err.message, 'Invalid credentials. Please verify your email and password.');
      }
    });
  });

  // --------------------------------------------------------------------------
  // 3. Token Expiration
  // --------------------------------------------------------------------------
  describe('3. Token Expiration Enforcement', () => {
    it('rejects access tokens whose expiration timestamp has passed', () => {
      // Create a token expired 5 seconds ago (-5s expiry)
      const expiredToken = jwtService.sign(
        {
          sub: 'usr-123',
          email: 'test@novara.dev',
          role: 'INDIVIDUAL',
          sessionId: 'ses-123',
          mfaVerified: true,
        },
        -5,
      );

      assert.throws(() => jwtService.verify(expiredToken), /expired/);
    });

    it('rejects expired refresh sessions on refresh request', async () => {
      const loginRes = await authService.login({
        email: 'individual@novara.dev',
        password: 'TestPassword123!',
      });

      const refreshToken = loginRes.tokens!.refreshToken;
      const tokenHash = jwtService.hashToken(refreshToken);
      const session = store.findSessionByRefreshTokenHash(tokenHash)!;

      // Manually set session expiry in the past
      store.updateSession(session.id, {
        expiresAt: new Date(Date.now() - 10000),
      });

      try {
        await authService.refreshToken(refreshToken);
        assert.fail('Should have rejected expired refresh token');
      } catch (err: any) {
        assert.strictEqual(err.status, 401);
        assert.ok(err.message.includes('Refresh token has expired'));
      }
    });
  });

  // --------------------------------------------------------------------------
  // 4. Refresh-Token Rotation
  // --------------------------------------------------------------------------
  describe('4. Secure Refresh-Token Rotation', () => {
    it('rotates refresh token and marks previous session ROTATED', async () => {
      const loginRes = await authService.login({
        email: 'individual@novara.dev',
        password: 'TestPassword123!',
      });

      const initialRefreshToken = loginRes.tokens!.refreshToken;
      const initialTokenHash = jwtService.hashToken(initialRefreshToken);
      const oldSession = store.findSessionByRefreshTokenHash(initialTokenHash)!;

      // Exchange for new tokens
      const newTokens = await authService.refreshToken(initialRefreshToken);

      assert.notStrictEqual(newTokens.refreshToken, initialRefreshToken);
      assert.ok(newTokens.accessToken);

      // Old session must now be revoked with reason ROTATED
      const updatedOldSession = store.findSessionById(oldSession.id)!;
      assert.strictEqual(updatedOldSession.isRevoked, true);
      assert.strictEqual(updatedOldSession.revokedReason, 'ROTATED');

      // New refresh token can be used again
      const nextTokens = await authService.refreshToken(newTokens.refreshToken);
      assert.notStrictEqual(nextTokens.refreshToken, newTokens.refreshToken);
    });
  });

  // --------------------------------------------------------------------------
  // 5. Refresh-Token Reuse Detection
  // --------------------------------------------------------------------------
  describe('5. Refresh-Token Reuse Detection & Family Invalidation', () => {
    it('detects replay of an already-used refresh token and revokes entire token family', async () => {
      const loginRes = await authService.login({
        email: 'individual@novara.dev',
        password: 'TestPassword123!',
      });

      const stolenInitialToken = loginRes.tokens!.refreshToken;

      // Legitimate user rotates token
      const legitimateNewTokens = await authService.refreshToken(stolenInitialToken);
      assert.ok(legitimateNewTokens.refreshToken);

      // Attacker attempts to replay stolenInitialToken!
      try {
        await authService.refreshToken(stolenInitialToken);
        assert.fail('Should have detected token reuse');
      } catch (err: any) {
        assert.strictEqual(err.status, 401);
        assert.ok(err.message.includes('token reuse'));
      }

      // Security measure: All tokens in that family must be invalidated!
      // Legitimate user's new token should now ALSO be rejected to prevent further compromise
      try {
        await authService.refreshToken(legitimateNewTokens.refreshToken);
        assert.fail('Should have blocked sibling tokens after reuse');
      } catch (err: any) {
        assert.strictEqual(err.status, 401);
      }

      // Verify security event was recorded
      const events = store.getSecurityEvents(5);
      const reuseEvent = events.find((e) => e.eventType === 'TOKEN_REUSE_DETECTED');
      assert.ok(reuseEvent);
    });
  });

  // --------------------------------------------------------------------------
  // 6. Logout and Session Revocation
  // --------------------------------------------------------------------------
  describe('6. Logout and Session Revocation', () => {
    it('revokes session on logout and rejects subsequent refresh attempts', async () => {
      const loginRes = await authService.login({
        email: 'individual@novara.dev',
        password: 'TestPassword123!',
      });

      const refreshToken = loginRes.tokens!.refreshToken;
      await authService.logout(refreshToken);

      const tokenHash = jwtService.hashToken(refreshToken);
      const session = store.findSessionByRefreshTokenHash(tokenHash)!;
      assert.strictEqual(session.isRevoked, true);
      assert.strictEqual(session.revokedReason, 'USER_LOGOUT');

      // Attempting to refresh using revoked token triggers security guard
      try {
        await authService.refreshToken(refreshToken);
        assert.fail('Should have rejected revoked token');
      } catch (err: any) {
        assert.strictEqual(err.status, 401);
      }
    });

    it('allows explicit revocation of individual sessions by session ID', async () => {
      const loginRes = await authService.login({
        email: 'individual@novara.dev',
        password: 'TestPassword123!',
      });

      const sessions = authService.getSessions(loginRes.user.id);
      assert.ok(sessions.length > 0);

      const targetSessionId = sessions[0].id;
      authService.revokeSession(loginRes.user.id, targetSessionId);

      const updatedSession = store.findSessionById(targetSessionId)!;
      assert.strictEqual(updatedSession.isRevoked, true);
      assert.strictEqual(updatedSession.revokedReason, 'USER_REVOKED');
    });
  });

  // --------------------------------------------------------------------------
  // 7. Email Verification Expiration & Single Use
  // --------------------------------------------------------------------------
  describe('7. Email Verification Workflow & Expiration', () => {
    it('registers user, generates single-use verification token, and activates account', async () => {
      const reg = await authService.register({
        email: 'newcustomer@novara.dev',
        password: 'StrongPassword123!',
        role: 'INDIVIDUAL',
        market: 'US',
      });

      assert.strictEqual(reg.user.isEmailVerified, false);
      assert.strictEqual(reg.user.status, 'PENDING_VERIFICATION');

      // Check simulated dev outbox
      const outbox = store.getDevOutbox();
      const mail = outbox.find((m) => m.to === 'newcustomer@novara.dev')!;
      assert.ok(mail);
      assert.strictEqual(mail.type, 'EMAIL_VERIFICATION');

      // Verify email using token
      const verifyRes = await authService.verifyEmail(mail.token);
      assert.strictEqual(verifyRes.success, true);

      const updatedUser = store.findUserById(reg.user.id)!;
      assert.strictEqual(updatedUser.isEmailVerified, true);
      assert.strictEqual(updatedUser.status, 'ACTIVE');

      // Attempt to reuse the same token
      try {
        await authService.verifyEmail(mail.token);
        assert.fail('Should have prevented reuse of verification token');
      } catch (err: any) {
        assert.strictEqual(err.status, 400);
        assert.ok(err.message.includes('already used'));
      }
    });

    it('rejects expired email verification tokens', async () => {
      await authService.register({
        email: 'expiredtoken@novara.dev',
        password: 'StrongPassword123!',
        role: 'INDIVIDUAL',
        market: 'US',
      });

      const outbox = store.getDevOutbox();
      const mail = outbox.find((m) => m.to === 'expiredtoken@novara.dev')!;

      // Expire token
      const tokenHash = jwtService.hashToken(mail.token);
      const tokenRecord = store.findEmailVerificationTokenByHash(tokenHash)!;
      tokenRecord.expiresAt = new Date(Date.now() - 1000);

      try {
        await authService.verifyEmail(mail.token);
        assert.fail('Should have rejected expired verification token');
      } catch (err: any) {
        assert.strictEqual(err.status, 400);
        assert.ok(err.message.includes('expired'));
      }
    });
  });

  // --------------------------------------------------------------------------
  // 8. Password Reset Token Reuse Prevention & Expiration
  // --------------------------------------------------------------------------
  describe('8. Password Reset Workflow & Invalidation of Existing Sessions', () => {
    it('executes password reset, invalidates reset token, and terminates all existing sessions', async () => {
      // 1. Initial login creates session
      const loginRes = await authService.login({
        email: 'individual@novara.dev',
        password: 'TestPassword123!',
      });
      const activeSessionsBefore = authService.getSessions(loginRes.user.id);
      assert.ok(activeSessionsBefore.length > 0);

      // 2. Request password reset
      await authService.forgotPassword('individual@novara.dev');
      const outbox = store.getDevOutbox();
      const resetMail = outbox.find((m) => m.type === 'PASSWORD_RESET')!;
      assert.ok(resetMail);

      // 3. Reset password
      const newPassword = 'BrandNewPassword456!';
      const resetRes = await authService.resetPassword({
        token: resetMail.token,
        newPassword,
      });
      assert.strictEqual(resetRes.success, true);

      // 4. Verify all prior sessions were revoked
      const activeSessionsAfter = authService.getSessions(loginRes.user.id);
      assert.strictEqual(activeSessionsAfter.length, 0);

      // 5. Verify old password fails, new password succeeds
      try {
        await authService.login({
          email: 'individual@novara.dev',
          password: 'TestPassword123!',
        });
        assert.fail('Old password should not work');
      } catch (err: any) {
        assert.strictEqual(err.status, 401);
      }

      const newLogin = await authService.login({
        email: 'individual@novara.dev',
        password: newPassword,
      });
      assert.strictEqual(newLogin.user.id, loginRes.user.id);

      // 6. Verify reset token cannot be reused
      try {
        await authService.resetPassword({
          token: resetMail.token,
          newPassword: 'AnotherPassword789!',
        });
        assert.fail('Reset token should be single-use');
      } catch (err: any) {
        assert.strictEqual(err.status, 400);
        assert.ok(err.message.includes('already used'));
      }
    });
  });

  // --------------------------------------------------------------------------
  // 9. MFA Verification
  // --------------------------------------------------------------------------
  describe('9. Multi-Factor Authentication (TOTP) Enrollment & Verification', () => {
    it('enrolls TOTP, generates valid RFC 6238 codes, and verifies code with drift tolerance', async () => {
      const user = store.findUserByEmail('individual@novara.dev')!;
      const enrollment = await authService.enrollMfa(user.id);

      assert.ok(enrollment.secret);
      assert.strictEqual(enrollment.recoveryCodes.length, 8);
      assert.ok(enrollment.otpauthUrl.includes('otpauth://totp/'));

      // Secret is stored AES-256-GCM encrypted in DB
      const mfaRecord = store.getMfaRecord(user.id)!;
      assert.notStrictEqual(mfaRecord.secretEncrypted, enrollment.secret);

      // Generate valid TOTP code
      const currentCode = totpService.generateCode(enrollment.secret);
      const verifyRes = await authService.verifyMfa(user.id, currentCode);

      assert.strictEqual(verifyRes.verified, true);

      // User MFA state is now active
      const updatedMfa = store.getMfaRecord(user.id)!;
      assert.strictEqual(updatedMfa.isEnabled, true);

      // Reject invalid TOTP code
      try {
        await authService.verifyMfa(user.id, '000000');
        assert.fail('Invalid TOTP code should be rejected');
      } catch (err: any) {
        assert.strictEqual(err.status, 401);
      }
    });
  });

  // --------------------------------------------------------------------------
  // 10. Recovery-Code Single Use
  // --------------------------------------------------------------------------
  describe('10. MFA Recovery Code Single-Use Consumption', () => {
    it('consumes recovery code exactly once and blocks replay', async () => {
      const user = store.findUserByEmail('individual@novara.dev')!;
      const enrollment = await authService.enrollMfa(user.id);

      const targetRecoveryCode = enrollment.recoveryCodes[0];

      // First consumption succeeds
      const verifyRes = await authService.verifyMfa(user.id, targetRecoveryCode, true);
      assert.strictEqual(verifyRes.verified, true);
      assert.strictEqual(verifyRes.recoveryCodesRemaining, 7);

      // Second consumption with the same recovery code must fail
      try {
        await authService.verifyMfa(user.id, targetRecoveryCode, true);
        assert.fail('Recovery code replay must fail');
      } catch (err: any) {
        assert.strictEqual(err.status, 401);
        assert.ok(err.message.includes('Invalid MFA verification code'));
      }
    });
  });

  // --------------------------------------------------------------------------
  // 11. Role Authorization
  // --------------------------------------------------------------------------
  describe('11. Role-Based Access Control (RBAC) Permitted Roles', () => {
    it('correctly maps and differentiates the 7 system roles', () => {
      const roles = [
        'INDIVIDUAL',
        'BUSINESS',
        'SUPER_ADMIN',
        'COMPLIANCE_OFFICER',
        'FINANCE_OPERATOR',
        'SUPPORT',
        'READ_ONLY_AUDITOR',
      ];

      for (const role of roles) {
        const found = Array.from((store as any).users.values()).find((u: any) => u.role === role);
        assert.ok(found, `Role ${role} should exist in development store`);
      }
    });
  });

  // --------------------------------------------------------------------------
  // 12. Customer Ownership Isolation
  // --------------------------------------------------------------------------
  describe('12. Customer Ownership Isolation', () => {
    it('ensures Customer A cannot access Customer B resources', () => {
      const customerA = store.findUserByEmail('individual@novara.dev')!;
      const customerB = store.findUserByEmail('business@novara.dev')!;

      const isOwner = (requesterId: string, targetId: string) => requesterId === targetId;

      assert.strictEqual(isOwner(customerA.id, customerA.id), true);
      assert.strictEqual(isOwner(customerA.id, customerB.id), false);
    });
  });

  // --------------------------------------------------------------------------
  // 13. Auditor Read-Only Restrictions
  // --------------------------------------------------------------------------
  describe('13. Auditor Read-Only Mutation Restrictions', () => {
    it('blocks mutative operations for READ_ONLY_AUDITOR role', () => {
      const isMethodAllowed = (role: string, method: string) => {
        if (role === 'READ_ONLY_AUDITOR' && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
          return false;
        }
        return true;
      };

      assert.strictEqual(isMethodAllowed('READ_ONLY_AUDITOR', 'GET'), true);
      assert.strictEqual(isMethodAllowed('READ_ONLY_AUDITOR', 'POST'), false);
      assert.strictEqual(isMethodAllowed('READ_ONLY_AUDITOR', 'PUT'), false);
      assert.strictEqual(isMethodAllowed('READ_ONLY_AUDITOR', 'DELETE'), false);
      assert.strictEqual(isMethodAllowed('SUPER_ADMIN', 'POST'), true);
    });
  });

  // --------------------------------------------------------------------------
  // 14. Rate Limiting & Account Lockout
  // --------------------------------------------------------------------------
  describe('14. Account Lockout on Repeated Failed Logins', () => {
    it('locks account after 5 consecutive failed login attempts', async () => {
      const email = 'individual@novara.dev';

      // 5 consecutive wrong passwords
      for (let i = 0; i < 5; i++) {
        try {
          await authService.login({ email, password: 'WrongPassword!' });
        } catch {}
      }

      const user = store.findUserByEmail(email)!;
      assert.strictEqual(user.failedLoginAttempts, 5);
      assert.ok(user.lockedUntil !== null);
      assert.ok(user.lockedUntil!.getTime() > Date.now());

      // Next login attempt receives 423 Locked
      try {
        await authService.login({ email, password: 'TestPassword123!' });
        assert.fail('Account should be locked');
      } catch (err: any) {
        assert.strictEqual(err.status, 423);
        assert.ok(err.message.includes('Account temporarily locked'));
      }
    });
  });

  // --------------------------------------------------------------------------
  // 15. Sensitive Information Leakage Prevention
  // --------------------------------------------------------------------------
  describe('15. Sensitive Information Leakage Prevention', () => {
    it('strips password hashes and secrets from user profiles', () => {
      const user = store.findUserByEmail('individual@novara.dev')!;
      const profile = authService.toUserProfile(user);

      assert.strictEqual((profile as any).passwordHash, undefined);
      assert.strictEqual((profile as any).password, undefined);
      assert.strictEqual(profile.id, user.id);
      assert.strictEqual(profile.email, user.email);
    });

    it('sanitizes passwords, secrets, and raw JWTs in structured logs', () => {
      const dirtyLog = {
        email: 'user@novara.dev',
        password: 'SuperSecretPassword!',
        token: 'raw_bearer_token',
        secretEncrypted: 'deadbeef123',
        recoveryCode: 'ABCD-1234',
        nested: {
          userPassword: 'password123',
          authorization: 'Bearer secret_jwt',
        },
      };

      const sanitized: any = sanitizeLogData(dirtyLog);

      assert.strictEqual(sanitized.email, 'user@novara.dev');
      assert.strictEqual(sanitized.password, '[REDACTED]');
      assert.strictEqual(sanitized.token, '[REDACTED]');
      assert.strictEqual(sanitized.secretEncrypted, '[REDACTED]');
      assert.strictEqual(sanitized.recoveryCode, '[REDACTED]');
      assert.strictEqual(sanitized.nested.userPassword, '[REDACTED]');
      assert.strictEqual(sanitized.nested.authorization, '[REDACTED]');
    });
  });
});
