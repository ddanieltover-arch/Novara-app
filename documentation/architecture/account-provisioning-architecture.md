# Novara Financial — Customer Account Provisioning Module Architecture
## Stage 1, Prompt 06: Customer Account Provisioning, Lifecycle State Machine & Ledger Integration

### Brand Tagline: *Your World. Your Money. Your Future.*

---

## 1. Executive Summary

The Customer Account Provisioning Module provides simulated internal accounts (`CustomerAccount`) for approved individual customers of Novara Financial. It links each internal account directly to a customer profile and to the underlying double-entry General Ledger via a dedicated liability account (`LIABILITY`).

### Core Invariants & Architectural Principles:
1. **Simulation-Only Scope**: Internal accounts are digital simulated ledger accounts. They are **not** real bank deposit accounts, do **not** possess routing transit numbers (ABA) or IBANs, and do not connect to real money rails or live payment networks.
2. **Strict Eligibility Gating**: Accounts may only be provisioned for customers whose onboarding application has reached verified `APPROVED` status. Unapproved, pending, or rejected applicants are strictly rejected.
3. **No Business Accounts in Stage 1**: Business accounts (`accountType = BUSINESS`) are strictly prohibited in this phase and rejected with `BusinessAccountProhibitedError`.
4. **Market-Permitted Currencies Only**: Supported currencies strictly follow Novara's launch market registry:
   - **United States (`US`)**: `USD` (Primary)
   - **Brazil (`BR`)**: `BRL` (Primary), `USD` (Secondary)
   - **Cameroon / CEMAC (`CM`)**: `XAF` (Primary), `USD` (Secondary)
   Non-launch currencies (e.g., EUR, GBP, AED, CAD, ZAR, NGN) are rejected with `UnsupportedAccountCurrencyError`.
5. **Duplicate Prevention**: A customer may have at most one account per currency. Subsequent provisioning requests for the same customer and currency return HTTP 409 `DuplicateAccountError`.
6. **Zero Mutable Balance Columns**: Customer account balances are **never** stored as mutable numeric columns on the account record. Balances are derived dynamically from immutable posted double-entry journal lines (`LedgerProvisioningService.getDerivedBalance`).
7. **Strict Lifecycle State Machine**: Permitted transitions are strictly validated. Closed accounts achieve permanent terminal status and cannot be reopened or mutated.
8. **Comprehensive Audit Trail**: Every status change, restriction, and administrative action writes an immutable `AccountStatusHistoryRecord` and an `AccountAuditEvent`.

---

## 2. Domain Model & Entities

### CustomerAccount Entity
```typescript
interface CustomerAccount {
  id: string;                       // Unique internal identifier, format: acc-{uuid}
  customerId: string;               // Foreign reference to User/Customer profile
  accountType: CustomerAccountType; // Strictly INDIVIDUAL (BUSINESS prohibited)
  currency: SupportedCurrency;      // USD, BRL, or XAF
  status: CustomerAccountStatus;    // PENDING_ACTIVATION | ACTIVE | RESTRICTED | SUSPENDED | CLOSED
  ledgerAccountId: string;          // Direct link to General Ledger liability account (la-{uuid})
  restrictionReason?: string;       // Reason code if status is RESTRICTED
  restrictionNotes?: string;        // Compliance notes if restricted
  createdAt: string;                // ISO 8601 creation timestamp
  activatedAt?: string;             // ISO 8601 activation timestamp
  closedAt?: string;                // ISO 8601 closure timestamp
}
```

### Derived Balance Summary (Non-Mutable)
```typescript
interface CustomerAccountBalanceSummary {
  accountId: string;
  ledgerAccountId: string;
  currency: SupportedCurrency;
  currentBalance: string;     // Stringified Decimal.js: totalCredits - totalDebits
  availableBalance: string;   // Current balance minus pending holds (defaults to currentBalance)
  pendingDebitBalance: string;
  pendingCreditBalance: string;
  lastCalculatedAt: string;
}
```

---

## 3. Account Lifecycle State Machine

```
               [ Provision Account ]
                         │
                         ▼
             ┌─────────────────────────┐
             │   PENDING_ACTIVATION    │
             └───────────┬─────────────┘
                         │
         ┌───────────────┴───────────────┐
         │ ACTIVATE                      │ CLOSE
         ▼                               ▼
  ┌──────────────┐                 ┌───────────┐
  │    ACTIVE    ├────────────────►│  CLOSED   │ (TERMINAL)
  └──┬────────┬──┘      CLOSE      └───────────┘
     │        │                          ▲
     │RESTRICT│SUSPEND                   │
     ▼        ▼                          │
┌──────────┐┌───────────┐                │
│RESTRICTED││ SUSPENDED ├────────────────┘
└────┬─────┘└─────┬─────┘     CLOSE
     │ LIFT       │ UNSUSPEND
     └────────────┘
```

### Transition Matrix & Enforcement Rules

| Current State | Permitted Next States | Trigger Action | Operational Capabilities |
| :--- | :--- | :--- | :--- |
| `PENDING_ACTIVATION` | `ACTIVE`, `CLOSED` | `activate()`, `close()` | Non-operational; cannot post transactions |
| `ACTIVE` | `RESTRICTED`, `SUSPENDED`, `CLOSED` | `restrict()`, `suspend()`, `close()` | Fully operational; can receive and send funds |
| `RESTRICTED` | `ACTIVE`, `CLOSED` | `liftRestriction()`, `close()` | Partial operations; inbound permitted, outbound blocked |
| `SUSPENDED` | `ACTIVE`, `CLOSED` | `unsuspend()`, `close()` | Frozen; both inbound and outbound blocked |
| `CLOSED` | *None* | *Terminal state* | Permanently deactivated; no further transitions allowed |

---

## 4. Ledger Architecture Integration

1. **Liability Account Provisioning**: When a customer account is provisioned, `LedgerProvisioningService.provisionCustomerLedgerAccount()` creates a General Ledger account under category `LIABILITY` (representing the institution's obligation to the customer).
2. **Account Code Scheme**: Internal ledger account codes follow the standardized format:
   ```
   2010-{CURRENCY}-{CUSTOMER_ID_SUFFIX}
   ```
   (e.g., `2010-USD-CUST01`, `2010-BRL-USR002`).
3. **Derived Balances**:
   $$\text{Customer Liability Balance} = \sum \text{Credits} - \sum \text{Debits}$$
   Because liability accounts increase on CREDIT and decrease on DEBIT, customer deposits credit the liability account, and customer withdrawals debit the liability account.

---

## 5. REST API Endpoints

All endpoints are mounted under `/api/v1/accounts`:

| Method | Path | Required Role / Guard | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/` | `authenticate`, `readOnlyAuditorGuard`, Individual Customer or Admin | Provision a new customer account for an approved customer |
| `GET` | `/` | `authenticate`, Customer (filtered to self) or Admin / Auditor (all) | List customer accounts with derived balances |
| `GET` | `/:id` | `authenticate`, Owner or Admin / Auditor | Retrieve account details by ID with live derived balance |
| `GET` | `/:id/history` | `authenticate`, Owner or Admin / Auditor | Retrieve status history and audit events |
| `POST` | `/:id/activate` | `authenticate`, `readOnlyAuditorGuard`, Admin / Ops | Transition account from `PENDING_ACTIVATION` to `ACTIVE` |
| `POST` | `/:id/restrict` | `authenticate`, `readOnlyAuditorGuard`, Compliance / Admin | Restrict account with required reason code and notes |
| `POST` | `/:id/lift-restriction` | `authenticate`, `readOnlyAuditorGuard`, Compliance / Admin | Lift restriction, returning account to `ACTIVE` |
| `POST` | `/:id/suspend` | `authenticate`, `readOnlyAuditorGuard`, Compliance / Admin | Suspend account due to compliance review or fraud alert |
| `POST` | `/:id/unsuspend` | `authenticate`, `readOnlyAuditorGuard`, Compliance / Admin | Re-activate suspended account after review completion |
| `POST` | `/:id/close` | `authenticate`, `readOnlyAuditorGuard`, Customer (self) or Admin | Permanently close account into terminal state |

---

## 6. Deferred Database Persistence Limitations

Per the requirements of Prompt 06, database remediation is deliberately deferred. 

### Current In-Memory Isolation:
- `InMemoryCustomerAccountRepository` implements `CustomerAccountRepository`.
- Ephemeral in-memory Map storage is used.
- Clear `@developmentOnly` warnings are logged at startup:
  > *"CustomerAccountRepository initialized in Development In-Memory mode. Database remediation deferred for Prompt 06. Records will be lost upon application restart."*
- A future migration will introduce Prisma schema models `CustomerAccount`, `AccountStatusHistory`, and `AccountAuditEvent`, swapping the in-memory repository with `PrismaCustomerAccountRepository` without changing service interfaces or domain contracts.

---

## 7. Testing & Verification

Automated test suite is located in `/apps/api/src/accounts/accounts.spec.ts` (13 tests) and passes alongside all existing test suites:

```bash
# Run all tests
bun test

# Run account tests specifically
bun test apps/api/src/accounts/accounts.spec.ts
```

### Coverage Scope:
- Approved individual onboarding verification
- Duplicate account prevention
- Business customer account prohibition
- Non-launch currency rejection
- Customer ownership access isolation
- Permitted state machine transitions
- Terminal state protection (`CLOSED` cannot reopen)
- Derived balance calculation integrity
- Read-only auditor modification blocking
