# Novara Financial — Multi-Factor Authentication (MFA) Setup & Recovery
## Stage 1 Foundation & Implementation Guide
*Tagline: Your World. Your Money. Your Future.*

---

## 1. MFA Architecture & Standards Compliance

Novara Financial implements an MFA foundation compliant with **RFC 6238** (Time-Based One-Time Password / TOTP). 

### Key Characteristics:
- **Hash Function**: HMAC-SHA1
- **Period**: 30 seconds
- **Code Length**: 6 numeric digits
- **Secret Entropy**: 160 bits (20 bytes) of cryptographically secure pseudorandom data
- **Secret Encoding**: Base32
- **At-Rest Protection**: Stored encrypted via AES-256-GCM with distinct IV and authentication tag
- **Time Window Drift**: $\pm 1$ step ($30\text{s}$ past or future) to tolerate minor client clock drift
- **Rate Limiting**: Max 5 failed attempts per 10 minutes per client/user

---

## 2. Enrollment Flow (`POST /api/v1/auth/mfa/enroll`)

1. User sends authenticated request with Bearer access token.
2. System generates a fresh 160-bit Base32 secret key.
3. System generates 8 single-use alphanumeric recovery codes formatted as `XXXX-XXXX`.
4. Secret is encrypted with AES-256-GCM and stored in `user_mfa` (status: pending verification).
5. Recovery codes are hashed with SHA-256 and stored in `mfa_recovery_codes`.
6. API returns:
   - Base32 Secret Key (e.g., `MZXW6YTBOI======`)
   - Standard `otpauth://` URI for QR code scanning in authenticator apps (Google Authenticator, Authy, 1Password)
   - Plaintext recovery codes (displayed to the user once)

---

## 3. Verification Flow (`POST /api/v1/auth/mfa/verify`)

1. User submits 6-digit TOTP code or recovery code.
2. If using standard TOTP:
   - System decrypts stored secret via AES-256-GCM.
   - Computes expected codes for $T-1$, $T$, and $T+1$.
   - Uses constant-time comparison (`crypto.timingSafeEqual`).
   - If verified, sets `isEnabled = true` and `verifiedAt = now()`.
3. If using Recovery Code (`XXXX-XXXX`):
   - Computes SHA-256 of candidate recovery code.
   - Matches against unused records in `mfa_recovery_codes`.
   - If found, marks `used_at = now()` (immediate single-use consumption).
   - Replay attempts with that same recovery code are immediately rejected.

---

## 4. Privileged Role Enforcement

Privileged administrative roles:
- `SUPER_ADMIN`
- `COMPLIANCE_OFFICER`
- `FINANCE_OPERATOR`

Upon entering valid email and password, the system checks whether MFA is satisfied. If unverified, the login endpoint returns:
```json
{
  "success": true,
  "data": {
    "requiresMfa": true,
    "sessionToken": "<mfa-challenge-token>"
  }
}
```
Access tokens issued before MFA verification carry `mfaVerified: false` and are blocked from privileged API execution until `POST /api/v1/auth/mfa/verify` is completed.

---

## 5. Development Limitations & Security Notice

- **SMS-Based MFA**: Explicitly omitted in this stage. SMS is vulnerable to SIM-swapping, SS7 interception, and social engineering.
- **Hardware Security Keys (WebAuthn / FIDO2)**: Planned for Stage 2 production deployment.
- **Mock Secrets in Dev**: Local development uses standard test keys configured in `.env.example`. Live production vaults will inject HSM-backed master keys.
