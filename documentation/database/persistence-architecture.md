# Novara Financial — Persistence Architecture & Financial Integrity Remediation
## Stage 1, Prompt 08: Persistent PostgreSQL-Backed Architecture

### Tagline: *Your World. Your Money. Your Future.*

---

## 1. Executive Summary

This document specifies the durable persistence architecture of Novara Financial established in **Stage 1, Prompt 08**. Temporary in-memory repositories across critical financial domains (Customer Accounts, Internal Transfers, Double-Entry General Ledger, Authentication, and Onboarding) have been replaced with a unified, production-capable persistence layer backed by **PostgreSQL, Prisma ORM, and RepositoryFactory**.

### Core Tenet
> Novara Financial operates as a **simulation-only financial platform** for testing, development, and architectural validation. No real customer funds, live banking rails (ACH, PIX, SWIFT, Mobile Money), or live banking credentials are used. However, all internal data handling enforces strict production-grade financial invariants, referential integrity, and fail-closed security.

---

## 2. Architecture & Domain Separation

The application's persistence architecture is divided into five core domains:

```
┌─────────────────────────────────────────────────────────────────────────┐
│                      RepositoryFactory / Provider                       │
│     (Enforces Fail-Closed Persistence & Environment Integrity)          │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │
           ┌─────────────────────────┼─────────────────────────┐
           ▼                         ▼                         ▼
┌───────────────────────┐ ┌───────────────────────┐ ┌───────────────────────┐
│  Customer Accounts    │ │  Transfers & Txns     │ │  Double-Entry Ledger  │
│ - PrismaCustomer-     │ │ - PrismaTransfer-     │ │ - LedgerStoreService  │
│   AccountRepository   │ │   Repository          │ │ - LedgerPosting-      │
│ - AccountStatusHistory│ │ - TransferStatus-     │ │   Service             │
│ - AccountAuditEvent   │ │   History             │ │ - JournalEntry        │
│ - Accounts            │ │ - TransferAuditEvent  │ │ - JournalEntryLine    │
└───────────────────────┘ └───────────────────────┘ └───────────────────────┘
           │                         │                         │
           ▼                         ▼                         ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                    PostgreSQL / Prisma Database Engine                  │
│   (NUMERIC(28,4) High-Precision, Restrictive Foreign Keys, Triggers)   │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Fail-Closed Environment Configuration

Novara Financial enforces a **fail-closed operational policy**:

### Production & Staging Rules (`NODE_ENV === 'production'` or `APP_ENV === 'staging'`)
1. **Mandatory DATABASE_URL**: A valid PostgreSQL connection string starting with `postgresql://` or `postgres://` MUST be configured. If missing or invalid, `EnvironmentConfigurationError` is thrown immediately at startup, halting execution.
2. **Zero In-Memory Fallback**: Ephemeral in-memory repositories are strictly prohibited. The application will never silently fall back to ephemeral memory in production or staging.
3. **Database Reachability Required**: If the PostgreSQL database cannot be reached at startup, initialization aborts, refusing to serve financial traffic.

### Development & Test Rules (`NODE_ENV === 'development'` or `NODE_ENV === 'test'`)
1. **Prisma with Connected DB**: When a local PostgreSQL instance is running and reachable, Prisma repositories are utilized.
2. **Controlled Ephemeral Fallback**: When running unit tests or offline local mock sessions where Docker/PostgreSQL is unavailable, development fallback to in-memory repositories is permitted with prominent console warnings:
   ```
   ⚠️ [Novara Persistence Warning]: Running with ephemeral IN-MEMORY storage.
   All customer accounts, transfers, and transactions will be lost upon application restart.
   In-memory mode is strictly prohibited in staging and production.
   ```
3. **Transparency**: All repository instances expose `isEphemeral(): boolean` to indicate their durability status to diagnostics and health endpoints.

---

## 4. Financial Invariants & Concurrency Controls

### 1. Zero Mutable Balances
Customer account balances are **never stored as mutable columns** in `accounts`. All balances are dynamically derived from double-entry journal entries:
$$\text{Customer Liability Balance} = \sum(\text{Credits}) - \sum(\text{Debits})$$
Overdrafts are prevented by pre-flight validation against derived balances before acquiring locks.

### 2. Atomic Transfers
Every internal transfer executes within an atomic database transaction:
1. Validate sender account status (`ACTIVE`), ownership, and currency match.
2. Verify available derived funds: $\text{available} \ge \text{amount}$.
3. Create double-entry journal entry:
   - Debit sender liability account (reducing bank obligation to sender).
   - Credit receiver liability account (increasing bank obligation to receiver).
   - Total debits $\equiv$ total credits.
4. Insert `transactions` record and `transfers` record with unique idempotency key.
5. Record `transfer_status_history` and `transfer_audit_events`.
6. If any step fails, the entire transaction rolls back cleanly without leaving partial records.

### 3. Append-Only Immutability
- **Posted Journal Entries**: Once committed with status `POSTED`, database triggers and repository methods prevent `UPDATE` or `DELETE`. Corrections require explicit paired `REVERSED` entries.
- **Audit & Status History**: `account_audit_events`, `account_status_history`, `transfer_audit_events`, and `transfer_status_history` are strictly append-only.

---

## 5. Schema & Migration Index

| Migration | Identifier | Summary |
|---|---|---|
| `0_init` | Baseline | Core catalog, users, accounts, transactions, transfers, ledger accounts, idempotency |
| `1_security_onboarding_ledger` | Security & KYC | Sessions, MFA, security events, 10-step onboarding, document refs, journal triggers |
| `2_persistence_remediation` | Stage 1, Prompt 08 | Account & transfer status histories, audit events, append-only immutability triggers |

---

## 6. Verification and Health Diagnostics

The health endpoint `/api/v1/health` and `repositoryFactory.getHealthStatus()` report:
- `mode`: `'POSTGRES_PRISMA'` vs `'IN_MEMORY_EPHEMERAL'`
- `isDurable`: `true` if connected to PostgreSQL; `false` in development mock mode
- `databaseConnected`: Live ping measurement
- `failClosedEnforced`: Boolean flag indicating whether fail-closed rules are active for current environment
