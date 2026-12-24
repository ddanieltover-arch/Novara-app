# Novara Financial — Password & Token Security Standards
## Stage 1 Cryptographic Baselines
*Tagline: Your World. Your Money. Your Future.*

---

## 1. Password Complexity & Hashing Standards

### 1.1 Client & Validation Rules
Enforced in `@novara/validation`:
- **Minimum Length**: 10 characters (NIST SP 800-63B recommends length over character-class complexity).
- **Maximum Length**: 128 characters (prevents DoS via hashing oversized strings).
- **Character Classes**:
  - At least one uppercase character (`[A-Z]`)
  - At least one lowercase character (`[a-z]`)
  - At least one numeric digit (`[0-9]`)
  - At least one special symbol (`[^A-Za-z0-9]`)

### 1.2 Storage Hardening
- **Algorithm**: `scrypt` key derivation function with parameters:
  - Cost $N = 16384$
  - Block size $r = 8$
  - Parallelization $p = 1$
  - Salt: 16 bytes cryptographically random per user.
- **Timing Safe Compare**: All candidate password verification runs through `crypto.timingSafeEqual` after derivation to eliminate execution timing differentials.

---

## 2. Token Security & Entropy

| Token Function | Cryptographic Mechanism | Entropy | In-DB Format |
| :--- | :--- | :--- | :--- |
| **Access Token** | HMAC-SHA256 (`HS256`) | 256-bit signed claims | Not Stored (Stateless JWT) |
| **Refresh Token** | Cryptographic PRNG (32 bytes) | 256 bits | SHA-256 Hex Hash (64 chars) |
| **Email Verification** | Cryptographic PRNG (32 bytes) | 256 bits | SHA-256 Hex Hash (64 chars) |
| **Password Reset** | Cryptographic PRNG (32 bytes) | 256 bits | SHA-256 Hex Hash (64 chars) |
| **MFA Recovery Code** | Random Hex (4 bytes per code) | 32 bits $\times 8$ codes | SHA-256 Hex Hash (64 chars) |

---

## 3. Account Lockout & Throttling Defense

To defeat credential stuffing and brute-force dictionary attacks:
- **Lockout Threshold**: 5 consecutive failed attempts on an account.
- **Lockout Duration**: 15 minutes ($900\text{s}$).
- **HTTP Status**: Returns `423 Locked`.
- **Response Message**:
  `"Account temporarily locked due to multiple failed login attempts. Please retry in 15 minutes."`
- **MFA Rate Limiting**: Max 5 attempts per 10-minute window per IP/user identifier, returning `429 Too Many Requests`.

---

## 4. Log Sanitization & PII Masking

The `StructuredLogger` automatically intercepts and redacts sensitive parameters across all log levels:
- `password` $\rightarrow$ `[REDACTED]`
- `passwordHash` $\rightarrow$ `[REDACTED]`
- `token` / `accessToken` / `refreshToken` $\rightarrow$ `[REDACTED]`
- `secret` / `secretEncrypted` $\rightarrow$ `[REDACTED]`
- `recoveryCode` $\rightarrow$ `[REDACTED]`
- `authorization` header $\rightarrow$ `[REDACTED]`
- Raw JWT strings (`xxx.yyy.zzz`) $\rightarrow$ `[REDACTED_JWT]`
