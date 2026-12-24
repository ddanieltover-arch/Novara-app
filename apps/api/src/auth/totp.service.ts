import crypto from 'node:crypto';

/**
 * Novara Financial — Multi-Factor Authentication (MFA) Foundation
 *
 * Implements RFC 6238 Time-Based One-Time Password (TOTP) with HMAC-SHA1,
 * 30-second steps, 6-digit codes, AES-256-GCM at-rest secret encryption,
 * and single-use SHA-256 hashed recovery codes.
 */

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;

    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

function base32Decode(input: string): Buffer {
  const cleanInput = input.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (let i = 0; i < cleanInput.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleanInput[i]);
    if (idx === -1) continue;

    value = (value << 5) | idx;
    bits += 5;

    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

export interface EncryptedSecret {
  encrypted: string;
  iv: string;
  tag: string;
}

export class TotpService {
  private readonly encryptionKey: Buffer;

  constructor(key?: string) {
    const rawKey = key || process.env.JWT_SECRET || 'novara-dev-insecure-mock-secret-for-local-testing-only-replace-in-vault';
    this.encryptionKey = crypto.createHash('sha256').update(rawKey).digest();
  }

  /**
   * Generates a new 160-bit (20-byte) cryptographically random Base32 TOTP secret.
   */
  public generateSecret(): string {
    const buffer = crypto.randomBytes(20);
    return base32Encode(buffer);
  }

  /**
   * Builds an RFC 6238 compliant otpauth:// URI.
   */
  public getOtpAuthUrl(email: string, secret: string, issuer = 'Novara Financial'): string {
    const encodedIssuer = encodeURIComponent(issuer);
    const encodedAccount = encodeURIComponent(email);
    return `otpauth://totp/${encodedIssuer}:${encodedAccount}?secret=${secret}&issuer=${encodedIssuer}&algorithm=SHA1&digits=6&period=30`;
  }

  /**
   * Computes a 6-digit TOTP code for a specific time step using HMAC-SHA1.
   */
  public generateCode(secret: string, timestampMs = Date.now()): string {
    const key = base32Decode(secret);
    const timeStep = Math.floor(timestampMs / 1000 / 30);

    const buffer = Buffer.alloc(8);
    buffer.writeBigInt64BE(BigInt(timeStep));

    const hmac = crypto.createHmac('sha1', key).update(buffer).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;

    const binary =
      ((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff);

    const otp = binary % 1000000;
    return otp.toString().padStart(6, '0');
  }

  /**
   * Verifies candidate TOTP code allowing +/- 1 window drift tolerance.
   */
  public verifyCode(candidateCode: string, secret: string, windowSteps = 1): boolean {
    if (!candidateCode || candidateCode.length !== 6) return false;

    const cleanCandidate = candidateCode.trim();
    const now = Date.now();
    const stepDurationMs = 30 * 1000;

    for (let step = -windowSteps; step <= windowSteps; step++) {
      const calculated = this.generateCode(secret, now + step * stepDurationMs);
      const candBuf = Buffer.from(cleanCandidate);
      const calcBuf = Buffer.from(calculated);
      if (candBuf.length === calcBuf.length && crypto.timingSafeEqual(candBuf, calcBuf)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Generates a set of single-use recovery codes (e.g. 8 codes formatted as XXXX-XXXX).
   * Returns plaintext codes (for user display once) and their SHA-256 hashes (for storage).
   */
  public generateRecoveryCodes(count = 8): { plaintextCodes: string[]; hashedCodes: string[] } {
    const plaintextCodes: string[] = [];
    const hashedCodes: string[] = [];

    for (let i = 0; i < count; i++) {
      const part1 = crypto.randomBytes(2).toString('hex').toUpperCase();
      const part2 = crypto.randomBytes(2).toString('hex').toUpperCase();
      const code = `${part1}-${part2}`;
      plaintextCodes.push(code);
      hashedCodes.push(crypto.createHash('sha256').update(code).digest('hex'));
    }

    return { plaintextCodes, hashedCodes };
  }

  /**
   * Encrypts the raw TOTP secret using AES-256-GCM.
   */
  public encryptSecret(secret: string): EncryptedSecret {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    let encrypted = cipher.update(secret, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    const tag = cipher.getAuthTag().toString('hex');

    return {
      encrypted,
      iv: iv.toString('hex'),
      tag,
    };
  }

  /**
   * Decrypts the stored TOTP secret using AES-256-GCM.
   */
  public decryptSecret(encryptedPayload: EncryptedSecret): string {
    const iv = Buffer.from(encryptedPayload.iv, 'hex');
    const tag = Buffer.from(encryptedPayload.tag, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', this.encryptionKey, iv);
    decipher.setAuthTag(tag);

    let decrypted = decipher.update(encryptedPayload.encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  }
}
