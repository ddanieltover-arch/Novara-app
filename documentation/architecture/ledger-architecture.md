# Novara Financial — Persistent Double-Entry Ledger Architecture & Financial Integrity
## Stage 1, Prompt 05: Persistent Ledger Posting Service & Accounting Controls

### Tagline: *Your World. Your Money. Your Future.*

---

## 1. Executive Summary

Novara Financial's general ledger implements strict double-entry bookkeeping, per-currency balancing, arbitrary-precision decimal mathematics (`Decimal.js` and PostgreSQL `NUMERIC(28, 4)`), and immutability controls.

### Core Non-Negotiable Invariants:
1. **At Least Two Lines**: Every journal entry contains $\ge 2$ lines with at least one DEBIT and at least one CREDIT.
2. **Strict Per-Currency Equality**: For every currency present in a journal entry, $\sum \text{Debits} = \sum \text{Credits}$ to 4 decimal places ($0.0000$). No direct cross-currency offsetting is allowed without intermediate balanced clearing legs.
3. **Strictly Positive Monetary Amounts**: Line amounts must be positive ($> 0$). Financial polarity is strictly defined by the `direction` field (`DEBIT` or `CREDIT`).
4. **Immutability of Posted Records**: Once an entry achieves `POSTED` status, it cannot be modified or deleted. Corrections must execute through paired, traceable `REVERSED` entries or explicit `ADJUSTMENT` entries.
5. **Idempotency Protection**: Every posting request requires a unique `idempotencyKey`. Repeated requests return the identical committed journal reference without creating duplicate entries.
6. **No Arbitrary Balance Modification**: Ledger account balances are derived views calculated strictly from immutable posted journal lines. Direct balance mutation endpoints are prohibited.

---

## 2. Ledger Posting Lifecycle & State Machine

```
      [ POST /journal-entries ]
                  │
                  ▼
         Idempotency Check
       (Search idempotency_key)
         ├── Found (POSTED) ──> Return Existing Journal Entry (200 OK)
         └── Not Found
                  │
                  ▼
         Acquire In-Flight Lock
       (Concurrency Protection)
                  │
                  ▼
         Validation Engine
       ├── Line Count >= 2
       ├── Positive Amounts (> 0)
       ├── Active Account Status
       ├── Currency Matching
       └── Per-Currency Zero Balance (Debits == Credits)
                  │
                  ▼
       Atomic Database Transaction
       (BEGIN TRANSACTION ISOLATION READ COMMITTED)
       ├── INSERT INTO journal_entries (status = 'POSTED', posted_at = now())
       ├── INSERT INTO journal_entry_lines (lines 1..N)
       ├── INSERT INTO idempotency_records (key, response_body)
       └── INSERT INTO audit_logs (action = 'JOURNAL_ENTRY_POSTED')
       (COMMIT)
                  │
                  ▼
       Release In-Flight Lock
                  │
                  ▼
      Return 201 Created (JournalEntryWithLines)
```

### State Transitions:
- `PENDING` $\rightarrow$ `POSTED`: Atomic validation and database commitment.
- `POSTED` $\rightarrow$ `REVERSED`: Executed strictly via `POST /journal-entries/:id/reverse`, which generates an inverted counter-entry and timestamps `reversed_at`.
- `POSTED` $\rightarrow$ Modification / Deletion: **STRICTLY BLOCKED** by database triggers and service-layer immutability guards.

---

## 3. Database Transaction Boundaries

All journal postings execute inside a single atomic PostgreSQL transaction wrapper:
```typescript
await databaseService.transaction(async (tx) => {
  // 1. Persist Journal Entry Header
  await tx.journalEntry.create({ ... });

  // 2. Persist Journal Lines atomically
  for (const line of lines) {
    await tx.journalEntryLine.create({ ... });
  }

  // 3. Persist Idempotency Record
  await tx.idempotencyRecord.create({ ... });

  // 4. Record Forensic Audit Log
  await tx.auditLog.create({ ... });
});
```

If any single line insertion fails, an account is inactive, or a duplicate key conflict arises, the entire database transaction rolls back, guaranteeing zero partial writes or orphan records.

---

## 4. Reversal and Adjustment Procedures

### Journal Reversal (`POST /journal-entries/:id/reverse`)
1. Authorized users (`SUPER_ADMIN`, `FINANCE_OPERATOR`) provide a mandatory business reason.
2. The service verifies the target entry is in `POSTED` status.
3. Inverts the accounting polarity of all lines:
   - Original `DEBIT` $\rightarrow$ Reversal `CREDIT`.
   - Original `CREDIT` $\rightarrow$ Reversal `DEBIT`.
4. Posts a new journal entry with `source: 'REVERSAL'`, matching `correlationId`, and stable identifier `REV-YYYYMMDD-[HEX]`.
5. Updates the original journal entry to `status: 'REVERSED'` and records `reversedAt`.
6. Preserves the full audit trail: neither entry is deleted or destroyed.

### Adjustment Entries (`source: 'ADJUSTMENT'`)
Used for administrative reclassifications or fee corrections. Adjustment entries are independent balanced entries with standard multi-line verification, an explicit reason, and complete audit logging.

---

## 5. Multi-Currency Foundation & Isolation

Supported Currencies:
`USD`, `BRL`, `XAF`, `AED`, `ZAR`, `NGN`, `CAD`, `GBP`, `EUR`.

### Strict Currency Isolation Rule:
Currencies cannot directly cancel each other out. Cross-currency operations (e.g. remittance from USD to BRL) require balanced currency clearing legs:
- **USD Leg**:
  - Debit: Customer USD Wallet ($200.0000)
  - Credit: USD FX Clearing Account ($200.0000)
  - *Net USD Difference*: $0.0000$
- **BRL Leg**:
  - Debit: BRL FX Clearing Account (R$ 1,080.0000)
  - Credit: Recipient BRL Wallet (R$ 1,080.0000)
  - *Net BRL Difference*: $0.0000$

---

## 6. Normal Balance Classification & Trial Balance

### Normal Account Balances:
| Classification | Normal Balance Formula | Example Accounts |
| :--- | :--- | :--- |
| **ASSET** | $\text{Debits} - \text{Credits}$ | 1010-USD (Bank Clearing), 1090-USD (FX Clearing) |
| **LIABILITY** | $\text{Credits} - \text{Debits}$ | 2010-USD (Customer Custody), 2010-BRL (Customer PIX) |
| **EQUITY** | $\text{Credits} - \text{Debits}$ | 3010-USD (Capital Reserves) |
| **REVENUE** | $\text{Credits} - \text{Debits}$ | 4010-USD (Platform Fee Income) |
| **EXPENSE** | $\text{Debits} - \text{Credits}$ | 5010-USD (Banking Partner Fees) |

### Trial Balance Engine (`GET /reports/trial-balance?currency=USD`)
Calculates net balances across all accounts for the requested currency. Asserts:
$$\sum \text{Total Debits} - \sum \text{Total Credits} = 0.0000$$
Returns `isBalanced: true` when debits equal credits.

---

## 7. Authentication, Sessions & Onboarding Persistence

- **Session Records (`sessions`)**: Persists refresh-token SHA-256 hashes, device info, client IP, token families, and revocation states.
- **MFA Records (`user_mfa` & `mfa_recovery_codes`)**: Stores AES-256-GCM encrypted TOTP secrets with dedicated IV and authentication tags. Recovery codes are hashed with SHA-256 before storage.
- **Security Audit (`login_security_events`)**: Records logins, failures, locks, and token events.
- **Onboarding Applications (`onboarding_applications`)**: Persists 10-stage guided progress, simulated document references, eligibility assessments, and administrative review status history.
- **Approved Onboarding Integration**: When an application reaches `APPROVED`, the system activates the user and idempotently provisions a simulated customer wallet liability ledger account (`LIABILITY`, currency aligned with the primary market: US $\rightarrow$ USD, BR $\rightarrow$ BRL, CM $\rightarrow$ XAF).

---

## 8. Financial Integrity Invariant Enforcement Matrix

| Invariant | Database-Level Enforcement (PostgreSQL) | Application-Level Enforcement (NestJS / TypeScript) |
| :--- | :--- | :--- |
| **Positive Line Amounts** | `CHECK (amount > 0)` constraint on `journal_entry_lines` | Validated in `LedgerPostingService` using `Decimal.isNegative()` / `isZero()` |
| **Account Inactive Guard** | Foreign key references table; `is_active` check | Checked before transaction begins in `LedgerPostingService` |
| **Unique Idempotency Key** | `UNIQUE INDEX` on `idempotency_key` | Deduplication lookup + in-flight concurrency lock in `LedgerStoreService` |
| **Posted Immutability** | PostgreSQL `BEFORE UPDATE OR DELETE` trigger on `journal_entries` and `journal_entry_lines` | `PostedRecordImmutableError` thrown in `LedgerStoreService` |
| **Debits == Credits Balance** | Verified via atomic batch logic in application; enforced before commit | Strict Decimal.js balance assertion in `validateJournalEntryBalance()` |
| **Customer Ownership Isolation** | Foreign key linking `customer_account_id` to `Account` | Enforced in `LedgerService.getAccountEntries()` & `getAccountBalance()` |
| **Auditor Read-Only** | Role permissions | `readOnlyAuditorGuard` intercepting mutative HTTP methods (POST, PUT, PATCH, DELETE) |
| **No Direct Balance Edits** | Schema contains no balance column; balances are computed views | `preventDirectBalanceEdit` route interceptor returning HTTP 403 |

---

## 9. Database Backup & Disaster Recovery Procedures

1. **Continuous Archiving**: Continuous WAL archiving to secure object storage enables Point-In-Time Recovery (PITR) to any target second.
2. **Immutable Retention**: Ledger tables (`journal_entries`, `journal_entry_lines`, `idempotency_records`, `audit_logs`) have zero automated purge jobs.
3. **Automated Verification**: Regular automated restores verify ledger integrity by recalculating global trial balances across all currencies from zero point.
