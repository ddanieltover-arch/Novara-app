# Novara Financial — Internal Transfers & Transaction Processing Architecture
## Stage 1, Prompt 07: Same-Currency Internal Customer Transfers & Ledger Settlement

### Brand Tagline: *Your World. Your Money. Your Future.*

---

## 1. Executive Summary

The Internal Transfers & Transaction Processing module enables verified Novara Financial customers to initiate simulated internal same-currency book transfers between eligible internal accounts. 

Every transfer is settled atomically in the double-entry General Ledger by reducing the institution's liability to the sending customer (DEBIT) and increasing its liability to the receiving customer (CREDIT) by the exact same amount.

### Core Invariants & Architectural Principles:
1. **Simulation-Only Scope**: All transfers and accounts are internal digital simulations. No external payment rails (ACH, Fedwire, PIX, SWIFT, SEPA) or real currency transfers are involved.
2. **Same-Currency Transfers Only**: This milestone strictly supports same-currency transfers (`USD -> USD`, `BRL -> BRL`, `XAF -> XAF`). Cross-currency transfers (FX conversion) are strictly rejected with `CrossCurrencyTransferNotSupportedError`.
3. **Double-Entry General Ledger Invariant**: Every transfer creates an atomic, multi-line journal entry in the General Ledger:
   $$\text{Total Debits} = \text{Total Credits} = \text{Transfer Amount}$$
   $$\text{Net Difference} = 0.0000$$
4. **Zero Mutable Balance Columns**: Customer balances are never stored as mutable numeric fields on account records. Available and current balances are derived dynamically from immutable posted journal lines.
5. **Anti-Overdraft Protection**: Transfers are rejected if the requested amount exceeds the sender's derived available balance (`InsufficientFundsError`). Overdrafts are prohibited.
6. **Account Eligibility & State Machine Guards**:
   - Source accounts must be in `ACTIVE` status. Outbound transfers from `PENDING_ACTIVATION`, `RESTRICTED`, `SUSPENDED`, or `CLOSED` accounts are strictly rejected.
   - Destination accounts cannot be `CLOSED` or `SUSPENDED`.
   - Source and destination accounts must be distinct; self-transfers to the same account are rejected (`SelfTransferProhibitedError`).
7. **Customer Ownership & Access Isolation**: Customers can only initiate transfers from accounts they own. Cross-customer transfer initiation is blocked with HTTP 403 `UnauthorizedTransferError`.
8. **Auditor Read-Only Guard**: The `READ_ONLY_AUDITOR` role can inspect transfer records and audit history across all accounts, but is strictly prohibited from initiating transfers (`AuditorMutationProhibited`).
9. **Idempotency Replay Protection**: Each transfer request accepts a unique `idempotencyKey`. Replaying the same key returns the existing completed transfer without duplicating debits or credits.

---

## 2. Double-Entry Accounting Mechanics

In commercial banking and double-entry accounting, customer deposit accounts and wallet balances are classified as **LIABILITIES** (representing money owed by the financial institution to depositors):

| Account Leg | Classification | Direction | Effect on Liability | Effect on Customer Balance |
| :--- | :--- | :--- | :--- | :--- |
| **Sender Account** (`sourceAccount.ledgerAccountId`) | `LIABILITY` | **DEBIT** | Decreases obligation | Decreases sender balance |
| **Receiver Account** (`destinationAccount.ledgerAccountId`) | `LIABILITY` | **CREDIT** | Increases obligation | Increases receiver balance |

### Journal Entry Invariant Example:
For an internal transfer of **250.0000 USD** from Alice (`SIM-NOVARA-1010-USD-581920`) to Sophia (`SIM-NOVARA-US-USD-847291`):

```
Journal Entry Source: DOMESTIC_TRANSFER
Correlation ID: trf-5020bb35-d6ac-457f-8b2e-b9de5e395ff3
Status: POSTED

Line 1: DEBIT  liability-cust-usd      Amount: 250.0000 USD  (Sender Liability)
Line 2: CREDIT liability-cust-usd-003  Amount: 250.0000 USD  (Receiver Liability)

Sum of Debits:  250.0000 USD
Sum of Credits: 250.0000 USD
Discrepancy:      0.0000 USD  (Perfect mathematical balance)
```

---

## 3. Transfer Lifecycle State Machine

```
                   [ Initiate Transfer Request ]
                                 │
                                 ▼
                     ┌───────────────────────┐
                     │ Pre-Flight Validation │
                     └───────────┬───────────┘
                                 │ (Pass)
                                 ▼
                     ┌───────────────────────┐
                     │   Ledger Posting      │
                     │  (Atomic DEBIT/CREDIT)│
                     └───────────┬───────────┘
                                 │
                 ┌───────────────┴───────────────┐
                 │ Success                       │ Failure
                 ▼                               ▼
          ┌─────────────┐                 ┌─────────────┐
          │  COMPLETED  │                 │   FAILED    │
          └─────────────┘                 └─────────────┘
```

---

## 4. REST API Endpoints

All endpoints are mounted under `/api/v1/transfers`:

| Method | Path | Required Role / Guard | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/transfers/preview` | `authenticate` | Pre-flight preview: validates recipient, checks anti-overdraft balance, returns projected balances and planned ledger lines. |
| `POST` | `/api/v1/transfers` | `authenticate`, `readOnlyAuditorGuard` | Executes same-currency internal transfer, posts balanced double-entry journal entry, and returns updated balances. |
| `GET` | `/api/v1/transfers` | `authenticate` | Lists transfer records (filtered to self for customers; global for authorized staff). |
| `GET` | `/api/v1/transfers/:id` | `authenticate` | Retrieves transfer details by ID, including linked journal lines. |
| `GET` | `/api/v1/transfers/:id/history` | `authenticate` | Retrieves status transition history and audit events. |

---

## 5. Deferred Database Storage Limitations

Per the requirements of Stage 1, database persistence remediation remains deliberately deferred.
- **In-Memory Isolation**: Transfer records, status histories, and audit logs are maintained in `InMemoryTransferRepository`.
- **Data Loss on Restart**: All transfer records reset when the server restarts.
- **Clean Extension**: `TransferRepository` interface mirrors future `PrismaTransferRepository` methods, enabling seamless replacement when database models are migrated.

---

## 6. Testing & Verification

Automated test suite is located in `/apps/api/src/transfers/transfers.spec.ts` (15 tests passing):

```bash
# Run all tests across monorepo (105 tests passing)
bun test

# Run transfer tests specifically (15 tests passing)
bun test apps/api/src/transfers
```

### Test Coverage:
1. Same-currency internal transfer (USD to USD)
2. Double-entry ledger balancing invariant
3. Derived balance verification
4. Anti-overdraft protection
5. Self-transfer prevention
6. Cross-currency transfer prohibition
7. Inactive source account rejection
8. Inactive destination account rejection
9. Customer ownership isolation
10. Unauthorized request rejection
11. Idempotency key replay protection
12. Read-only auditor mutation restrictions
13. Invalid/negative amount rejection
14. Pre-flight transfer preview
15. Ephemeral repository storage markers
