import crypto from 'node:crypto';
import { UserRole } from '@novara/shared';

export interface JwtPayload {
  sub: string; // userId
  email: string;
  role: UserRole;
  sessionId: string;
  mfaVerified: boolean;
  iat?: number;
  exp?: number;
  iss?: string;
}

export class JwtService {
  private readonly secret: string;
  private readonly issuer: string = 'novara-financial-api';

  constructor(secret = process.env.JWT_SECRET || 'novara-dev-insecure-mock-secret-for-local-testing-only-replace-in-vault') {
    this.secret = secret;
  }

  /**
   * Helper to encode base64url without padding
   */
  private base64UrlEncode(str: string): string {
    return Buffer.from(str)
      .toString('base64')
      .replace(/=/g, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');
  }

  private base64UrlDecode(str: string): string {
    str = str.replace(/-/g, '+').replace(/_/g, '/');
    while (str.length % 4) {
      str += '=';
    }
    return Buffer.from(str, 'base64').toString('utf8');
  }

  /**
   * Generates a signed HMAC-SHA256 JSON Web Token.
   */
  public sign(payload: Omit<JwtPayload, 'iat' | 'exp' | 'iss'>, expiresInSeconds = 900): string {
    const now = Math.floor(Date.now() / 1000);
    const fullPayload: JwtPayload = {
      ...payload,
      iss: this.issuer,
      iat: now,
      exp: now + expiresInSeconds,
    };

    const header = { alg: 'HS256', typ: 'JWT' };
    const encodedHeader = this.base64UrlEncode(JSON.stringify(header));
    const encodedPayload = this.base64UrlEncode(JSON.stringify(fullPayload));

    const signature = crypto
      .createHmac('sha256', this.secret)
      .update(`${encodedHeader}.${encodedPayload}`)
      .digest('base64')
      .replace(/=/g, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');

    return `${encodedHeader}.${encodedPayload}.${signature}`;
  }

  /**
   * Verifies and decodes a signed JWT. Throws or returns null if expired or invalid.
   */
  public verify(token: string): JwtPayload {
    if (!token || typeof token !== 'string') {
      throw new Error('Malformed token provided');
    }

    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new Error('Invalid JWT segment structure');
    }

    const [encodedHeader, encodedPayload, signature] = parts;

    // Verify signature with constant-time equality
    const expectedSignature = crypto
      .createHmac('sha256', this.secret)
      .update(`${encodedHeader}.${encodedPayload}`)
      .digest('base64')
      .replace(/=/g, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');

    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expectedSignature);

    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      throw new Error('Invalid JWT signature');
    }

    const payload: JwtPayload = JSON.parse(this.base64UrlDecode(encodedPayload));
    const now = Math.floor(Date.now() / 1000);

    if (payload.exp && payload.exp < now) {
      throw new Error(`Token expired at ${new Date(payload.exp * 1000).toISOString()}`);
    }

    return payload;
  }

  /**
   * Generates a cryptographically strong 256-bit random refresh token.
   */
  public generateRefreshToken(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  /**
   * Computes SHA-256 hash of a token for secure database persistence.
   */
  public hashToken(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken).digest('hex');
  }
}
