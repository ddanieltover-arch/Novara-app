# Novara Financial — Session Lifecycle & Token Management
## Stage 1 Security & Invariant Protocols
*Tagline: Your World. Your Money. Your Future.*

---

## 1. Overview & Security Objectives

Session management in Novara Financial combines stateless, short-lived JWT access tokens with stateful, revocable refresh tokens. This architecture provides high-throughput API verification while maintaining immediate server-side revocation and compromise mitigation.

---

## 2. Token Lifecycle Specifications

| Token Type | Lifetime | Storage Location | Invalidation Trigger |
| :--- | :--- | :--- | :--- |
| **Access Token (JWT)** | 15 Minutes | Client Memory / `Authorization: Bearer` | Natural expiration, token signature invalidation, or session revocation check |
| **Refresh Token** | 7 Days | Secure HttpOnly Cookie (`novara_refresh_token`) or Payload | Rotation exchange, user logout, password reset, or reuse detection |
| **Email Verification Token** | 24 Hours | SHA-256 Hash in Database | First successful verification use, or expiration |
| **Password Reset Token** | 1 Hour | SHA-256 Hash in Database | First successful reset, or expiration |
| **MFA Recovery Code** | Permanent until consumed | SHA-256 Hash in Database | Single-use consumption during authentication |

---

## 3. Refresh-Token Rotation & Reuse Detection Invariant

### 3.1 Normal Rotation Workflow
1. Client sends candidate `refreshToken` via `POST /api/v1/auth/refresh`.
2. API calculates $H = \text{SHA-256}(\text{refreshToken})$.
3. API locates the active session in `sessions` table where `refresh_token_hash == H`.
4. If the session is unrevoked and not expired:
   - The current session is immediately marked `is_revoked = true` with reason `ROTATED`.
   - A new refresh token $R_{\text{new}}$ is generated and its hash is persisted in a new session sharing the same `token_family_id`.
   - A new 15-minute access JWT is issued and returned to the client.

### 3.2 Token Reuse Detection & Containment (Attacker Scenario)
If an attacker intercepts an old refresh token $R_{\text{old}}$ and attempts to replay it:
1. API hashes $R_{\text{old}}$ and finds the database session record.
2. The record indicates `is_revoked == true` (it was previously rotated).
3. **Defense Triggered**: The system detects an active token reuse attempt.
4. **Immediate Containment**:
   - Every session sharing `token_family_id` is immediately marked `is_revoked = true` with reason `TOKEN_REUSE_DETECTED`.
   - The legitimate user's active session is terminated, forcing re-authentication.
   - A high-severity audit record `TOKEN_REUSE_DETECTED` is written to `login_security_events`.
   - HTTP `401 Unauthorized` is returned with:
     `"Security violation detected: refresh token reuse. All associated sessions have been terminated."`

---

## 4. Session Revocation Protocols

1. **User Logout (`POST /api/v1/auth/logout`)**:
   - Revokes current session matching token or session ID.
   - Clears `novara_refresh_token` and `novara_access_token` cookies.
2. **Explicit Session Termination (`DELETE /api/v1/auth/sessions/:id`)**:
   - Customer or administrator terminates a specific session from their active session list.
3. **Password Reset (`POST /api/v1/auth/reset-password`)**:
   - Automatically invalidates **ALL** active sessions for that user across all devices.
4. **Account Lockout (5 Failed Attempts)**:
   - Temporarily blocks new logins for 15 minutes. Existing sessions remain subject to token verification.

---

## 5. Cookie Security Headers

When cookie-based authentication is utilized:
```http
Set-Cookie: novara_refresh_token=<token>; Path=/api/v1/auth; HttpOnly; Secure; SameSite=Strict; Max-Age=604800
```
- `HttpOnly`: Prevents client-side JavaScript (XSS) from reading the token.
- `Secure`: Transmitted only over TLS/HTTPS in staging and production.
- `SameSite=Strict`: Protects against Cross-Site Request Forgery (CSRF).
- `Path=/api/v1/auth`: Restricts cookie transmission exclusively to authentication endpoints.
