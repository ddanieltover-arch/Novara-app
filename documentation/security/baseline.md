# Novara Financial — Security Baseline & Data Integrity Rules
## Stage 1 Development & Database Hardening

---

## 1. Non-Negotiable Operational Security Rules

1. **Simulated Development Environment**: Novara Financial is operating strictly in a local development, testing, and simulation mode.
2. **NO Real Banking Credentials**: Strictly forbidden to store, configure, or commit live bank routing credentials, API keys, client secrets, or private keys.
3. **NO Real Customer PII**: Never store real customer social security numbers, passport copies, tax identifiers, or live email accounts.
4. **NO Live Payment Rails**: Prohibited from connecting services to live ACH, Pix, FedNow, SWIFT, SEPA, or Mobile Money networks.
5. **NO Unchecked Balance Mutability**: Balances are computed projections of immutable posted journal entry lines; administrators are strictly barred from directly overwriting balance fields.

---

## 2. Database Data Integrity & Immutability Rules

### 1. Cascade Deletion Prevention
All foreign keys for financial records (`JournalEntry`, `JournalEntryLine`, `LedgerAccount`, `Account`, `Transaction`, `Transfer`) enforce:
`ON DELETE RESTRICT`
This guarantees that no user or administrative deletion operation can cascade to destroy accounting ledgers or audit logs.

### 2. Journal Entry Immutability
Once a `JournalEntry` is marked `POSTED`, application invariants and database constraints prohibit `UPDATE` or `DELETE` operations. Corrections must post through a new paired reversal entry (`REVERSED`) or adjustment entry.

### 3. Double-Entry Balance Verification
Before posting, every candidate journal entry must pass the double-entry invariant:
$$\sum \text{Debits} = \sum \text{Credits}$$
within each currency. Attempting to balance across different currencies without intermediate FX clearing pools triggers a `DoubleEntryBalanceError`.

### 4. Idempotency Key Guard
All financial operations require an `idempotencyKey` backed by unique database indexes on `transactions` and `journal_entries`, preventing network retries or client replays from executing duplicate transactions.
