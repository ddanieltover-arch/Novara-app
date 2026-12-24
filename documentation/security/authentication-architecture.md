# Novara Financial — Authentication Architecture
## Stage 1 Development & Production-Grade Security Foundation
*Tagline: Your World. Your Money. Your Future.*

---

## 1. Executive Summary & Zero-Trust Posture

Novara Financial's authentication foundation is architected under zero-trust and defense-in-depth principles. At Stage 1, all identity flows operate exclusively on simulated development accounts without connection to external production directories, live payment rails, or third-party SMS/email providers.

### Key Architectural Tenets
1. **No Plaintext Credential Storage**: All customer passwords, refresh tokens, email verification tokens, password reset tokens, and MFA recovery codes are cryptographically salted, hashed, or encrypted before writing to persistent storage.
2. **Generic Error Responses**: Authentication failures return uniform, generic messages (e.g., `"Invalid credentials. Please verify your email and password."`) to eliminate user enumeration vectors.
3. **Defense Against Token Reuse**: Refresh token rotation issues single-use tokens; replaying a previously consumed token triggers immediate family-wide invalidation.
4. **Least Privilege & Role Isolation**: Customer identity and ledger records are segregated from administrative operations. Privileged administrative roles require multi-factor authentication.
5. **Separation of Duties**: Read-only auditors are structurally blocked from mutative operations. Balance adjustments must traverse double-entry financial journal balance invariants.

---

## 2. Cryptographic Architecture

### 2.1 Password Hashing Engine (`scrypt` / Argon2id)
- **Algorithm**: `scrypt` (NIST SP 800-132 / RFC 7914) with Argon2id compatibility.
- **Salt**: 16 cryptographically random bytes generated via `crypto.randomBytes(16)`.
- **Cost Parameters**:
  - $N = 16384$ (CPU/memory cost parameter)
  - $r = 8$ (Block size)
  - $p = 1$ (Parallelization parameter)
  - Key Length: 32 bytes (256 bits)
  - Max Memory: 64 MB
- **Storage Serialization**:
  `$scrypt$N=16384,r=8,p=1$<salt-hex>$<hash-hex>`
- **Verification**: `crypto.timingSafeEqual` prevents side-channel execution timing attacks.

### 2.2 Access Tokens (JWT)
- **Algorithm**: HMAC-SHA256 (`HS256`).
- **Signature Secret**: Rotatable 256-bit cryptographically secure key from environment (`JWT_SECRET`).
- **Standard Expiration**: 15 minutes (`900 seconds`).
- **Token Claims**:
  - `sub`: Unique user UUID (`usr-...`)
  - `email`: Normalized email address
  - `role`: System RBAC role
  - `sessionId`: Session UUID for immediate server-side revocation capability
  - `mfaVerified`: Boolean indicating whether MFA challenge has been satisfied
  - `iat`: Timestamp of issue
  - `exp`: Timestamp of expiration
  - `iss`: `novara-financial-api`

### 2.3 Refresh Tokens & Rotation
- **Token Generation**: 32 cryptographically random bytes (256-bit entropy, 64-character hex string).
- **At-Rest Storage**: Single-direction cryptographic hash (`SHA-256`). The raw token is **never** written to database disk.
- **Token Family Identifier**: Every chain of rotated tokens shares a `tokenFamilyId` UUID.
- **Expiration**: Configurable, default 7 days (`604800 seconds`).

### 2.4 Multi-Factor Authentication (RFC 6238 TOTP)
- **Algorithm**: Time-Based One-Time Password with HMAC-SHA1.
- **Secret**: 160-bit cryptographically random key, Base32 encoded (26–32 characters).
- **At-Rest Storage**: Encrypted with AES-256-GCM using random 12-byte IV and 16-byte authentication tag.
- **URI Format**: `otpauth://totp/Novara%20Financial:{email}?secret={secret}&issuer=Novara%20Financial&algorithm=SHA1&digits=6&period=30`
- **Window Tolerance**: $\pm 1$ time-step window ($30\text{s}$) drift tolerance.
- **Recovery Codes**: 8 high-entropy backup codes (`XXXX-XXXX`), stored as individual SHA-256 hashes. Single-use only.

---

## 3. High-Level Authentication Sequence

```
[Client]                      [Novara API Gateway]                  [AuthStore / DB]
   |                                   |                                   |
   |--- 1. POST /register ------------>|                                   |
   |    (email, password, role)        |--- Salt & Scrypt Hash ----------->|
   |                                   |--- Generate Verification Token -->|
   |                                   |<-- Store User & Token Record -----|
   |<-- 201 Created (simulated email) -|                                   |
   |                                   |                                   |
   |--- 2. POST /verify-email -------->|                                   |
   |    (token)                        |--- Hash Token & Validate -------->|
   |                                   |<-- Set isEmailVerified = true ----|
   |<-- 200 OK (Email Verified) -------|                                   |
   |                                   |                                   |
   |--- 3. POST /login --------------->|                                   |
   |    (email, password)              |--- Check Lockout & Verify Hash -->|
   |                                   |--- Issue Access JWT & Refresh --->|
   |                                   |<-- Store Refresh Token Hash ------|
   |<-- 200 OK (Tokens & Cookie) ------|                                   |
   |                                   |                                   |
   |--- 4. POST /refresh ------------->|                                   |
   |    (refreshToken)                 |--- Hash & Lookup Session -------->|
   |                                   |--- If Revoked: PURGE FAMILY ----->|
   |                                   |--- If Valid: Mark ROTATED ------->|
   |                                   |<-- Save New Refresh Hash ---------|
   |<-- 200 OK (New Tokens) -----------|                                   |
```
