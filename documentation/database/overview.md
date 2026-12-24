# Novara Financial — Database Architecture & Schema Specification
## Stage 1, Prompt 02: Relational Schema & Double-Entry Financial Data Integrity

### Tagline: *Your World. Your Money. Your Future.*

---

## 1. Executive Summary & Design Principles

Novara Financial's database architecture is built upon financial accounting principles, strict referential integrity, and arbitrary-precision arithmetic. It supports multi-currency customer wallets, international and domestic transfers, regulatory compliance screening, and double-entry general ledgers.

### Non-Negotiable Financial Database Invariants:
1. **Strict Double-Entry Balance**: Every financial movement posts through a `JournalEntry` containing two or more `JournalEntryLine` records. The sum of debits must strictly equal the sum of credits for each distinct currency in the entry.
2. **Immutability of Posted Financials**: Once a `JournalEntry` transitions to `POSTED`, database and application controls prohibit updates or deletes. Any accounting correction must be performed via explicit paired reversal entries (`REVERSED`) or adjustment entries.
3. **Zero Cascade Deletes on Ledgers**: All relationships linking accounts, ledger accounts, transactions, transfers, and journal lines enforce `onDelete: Restrict`. Historical records cannot be deleted.
4. **Arbitrary Storage Precision**: All financial amounts are stored in PostgreSQL as `numeric(28, 4)` (`@db.Decimal(28, 4)` in Prisma) to prevent binary floating-point drift and fractional loss.
5. **Idempotency Guard**: All transactions and journal entries require unique `idempotencyKey` values to eliminate double-spend and network retry duplicates.

---

## 2. Entity Relationship Overview & Domain Separation

The schema separates data into 6 distinct architectural domains:

```
┌─────────────────────────────────┐       ┌─────────────────────────────────┐
│   Customer Identity & Profile   │       │   Customer Accounts & Limits    │
│  - User                         │──────>│  - Account (Multi-Currency)     │
│  - IndividualProfile            │       │  - AccountRestriction           │
│  - BusinessProfile              │       │  - AccountClosure               │
└─────────────────────────────────┘       └─────────────────────────────────┘
                                                           │
                                                           ▼
┌─────────────────────────────────┐       ┌─────────────────────────────────┐
│     Transactions & Transfers    │       │   Double-Entry Accounting Core  │
│  - Transaction                  │──────>│  - JournalEntry (Header)        │
│  - Transfer (Domestic / FX)     │       │  - JournalEntryLine (Deb/Cred)  │
│  - TransferStatusHistory        │       │  - LedgerAccount (Chart of Acc) │
│  - Beneficiary                  │       │  - CurrencyDefinition (Catalog) │
└─────────────────────────────────┘       └─────────────────────────────────┘
                 │                                         │
                 ▼                                         ▼
┌─────────────────────────────────┐       ┌─────────────────────────────────┐
│   Compliance & Verification     │       │   Forensic Audit & Idempotency  │
│  - VerificationRecord (KYC/KYB) │       │  - AuditLog                     │
│  - ComplianceCheck (AML/PEP)    │       │  - AdminRoleAssignment (RBAC)   │
│                                 │       │  - IdempotencyRecord            │
└─────────────────────────────────┘       └─────────────────────────────────┘
```

---

## 3. Detailed Data Models

### Domain 1: Customer Identity & Profiles
- **`User`**: Core authentication and authorization entity. Stores UUID, unique email, hashed password, role (`INDIVIDUAL`, `BUSINESS`, `ADMIN`, `AUDITOR`), account status, and market code (`US`, `BR`, `CM`).
- **`IndividualProfile`**: Personal KYC profile for retail users (`userId`, first/last name, DOB, nationality, phone, address).
- **`BusinessProfile`**: Corporate extension profile (`userId`, legal business name, registration number, tax identifier, business type, registered address).

### Domain 2: Customer Accounts & Restrictions
- **`Account`**: Multi-currency holdings (`userId`, `accountNumber` [unique], `accountType` [CHECKING, SAVINGS, WALLET, MERCHANT], `currency` [ISO code], `status` [PENDING_VERIFICATION, ACTIVE, RESTRICTED, SUSPENDED, CLOSED], timestamps).
- **`AccountRestriction`**: Granular freeze controls (`accountId`, `restrictionType` [TOTAL_FREEZE, DEBIT_BLOCK, CREDIT_BLOCK, FX_BLOCK], `reason`, `appliedByUserId`, `isActive`, `expiresAt`).
- **`AccountClosure`**: Formal audit record of closed customer accounts documenting final reconciliation status and actor identity.

### Domain 3: Double-Entry Accounting Core
- **`CurrencyDefinition`**: ISO 4217 reference catalog defining minor units (2 for USD/BRL, 0 for XAF), currency symbols, regions, and primary market flags.
- **`LedgerAccount`**: Chart of accounts classifying accounts into canonical financial categories:
  - `ASSET`: Cash equivalents, partner bank clearing balances, settlement accounts.
  - `LIABILITY`: Customer wallet balances (funds owed to customers).
  - `EQUITY`: Capital reserves and retained earnings.
  - `REVENUE`: Transaction fee income, FX margins, interchange fees.
  - `EXPENSE`: Payment network costs, banking partner processing fees.
- **`JournalEntry`**: Master financial journal header (`id`, `entryNumber` [unique], `idempotencyKey` [unique], `status` [PENDING, POSTED, REVERSED, VOIDED], `source`, `description`, `correlationId`, `postedAt`, `reversedAt`).
- **`JournalEntryLine`**: High-precision line items (`journalEntryId`, `ledgerAccountId`, `direction` [DEBIT, CREDIT], `amount` [Decimal(28, 4)], `currency`).

### Domain 4: Transactions & Transfers
- **`Transaction`**: Customer-facing financial records (`reference` [unique], `idempotencyKey` [unique], `accountId`, `journalEntryId`, `type`, `amount`, `currency`, `feeAmount`, `status`).
- **`Transfer`**: Payment routing metadata for domestic and cross-border movements (`transactionId`, `sourceAccountId`, `destinationAccountId`, `beneficiaryId`, `sourceAmount`, `destAmount`, `exchangeRate` [Decimal(18, 8)], `status`, `reconciliationRef`).
- **`TransferStatusHistory`**: Immutable log tracking every transfer status change (`transferId`, `fromStatus`, `toStatus`, `reason`, `changedBy`, `createdAt`).
- **`Beneficiary`**: Saved domestic and cross-border recipient payment details (`userId`, `beneficiaryName`, `accountIdentifier`, `countryCode`, `currency`, `routingType`).

### Domain 5: Compliance & Identity Verification
- **`VerificationRecord`**: KYC/KYB tier management (`userId`, `tierLevel` [TIER_0 to TIER_3], `status` [NOT_STARTED, PENDING, APPROVED, REJECTED, EXPIRED], `documentType`, `reviewedByUserId`, `expiresAt`).
- **`ComplianceCheck`**: Automated and manual screening records (`userId`, `transactionId`, `checkType` [AML_SCREENING, PEP_CHECK, SANCTIONS_LIST, VELOCITY_CHECK], `status` [CLEAR, FLAGGED, BLOCKED, ESCALATED_TO_AUDIT], `riskScore` [0-100], `flags`).

### Domain 6: Forensic Audit & Distributed Deduplication
- **`AuditLog`**: Immutable append-only audit trail (`actorId`, `targetId`, `action`, `resource`, `ipAddress`, `userAgent`, `metadata` JSON, `createdAt`).
- **`AdminRoleAssignment`**: Granular internal RBAC (`userId`, `role` [SUPER_ADMIN, COMPLIANCE_OFFICER, FINANCE_OPERATOR, READ_ONLY_AUDITOR], `grantedBy`, timestamps).
- **`IdempotencyRecord`**: Distributed execution lock table storing request hashes, HTTP status codes, and serialized responses.

---

## 4. Monetary Precision: Storage vs. Display

| Aspect | Specification | Implementation Detail |
| :--- | :--- | :--- |
| **Database Storage Precision** | `numeric(28, 4)` | Preserves sub-cent fractions, interchange fee fractions (e.g. $0.0025), and cross-currency remainder splits without rounding distortion. |
| **Exchange Rate Precision** | `numeric(18, 8)` | High-precision foreign exchange rates to 8 decimal places for international remittance corridors (e.g., USD/XAF, USD/BRL). |
| **Retail Display Precision** | ISO 4217 minor units | USD (2 decimals), BRL (2 decimals), XAF (0 decimals / whole francs), AED (2 decimals), EUR (2 decimals). |
| **Mathematical Engine** | `Decimal.js` | All in-memory arithmetic uses `MonetaryAmount` wrapping `Decimal.js`. JavaScript native `Number` is strictly banned. |

---

## 5. Migration Strategy & Backup Procedures

### Safe Initial Migration
The initial migration is codified in:
`packages/database/prisma/migrations/0_init/migration.sql`

- Forward-only, non-destructive DDL.
- Generates all enums, tables, unique constraints, foreign-key relationships, and indexes.
- Explicitly binds foreign keys with `ON DELETE RESTRICT` for financial ledgers.

### Backup & Retention Policy
1. **Continuous Write-Ahead Log (WAL) Archiving**: PostgreSQL continuous archiving enables Point-in-Time Recovery (PITR) to any second within a 35-day window.
2. **Immutable Audit Logs**: Audit logs and journal entries have zero purge jobs; they are retained indefinitely for forensic and regulatory audit compliance.
