# Novara Financial — Enterprise Administration Dashboard & Operations Interface
## Stage 2, Prompt 10 Architecture Documentation

---

### Executive Summary

Novara Financial's **Enterprise Administration Dashboard & Operations Interface** constitutes an operational mission control platform separate from the consumer-facing banking platform (Prompt 09). It grants authorized compliance officers, financial operators, system administrators, auditors, and support personnel centralized surveillance, governance, and audit verification capabilities over the core Stage 1 double-entry financial backend.

In accordance with Prompt 10 directives, this system remains strictly **simulation-only**. No real funds, external banking rails (SWIFT, Fedwire, ACH, PIX), live payment processors, or real identity credentials are connected.

---

### 1. Dual-Portal Architecture & Separation of Concerns

The Novara platform is architecturally bifurcated into two distinct authenticated workspaces:

```
+--------------------------------------------------------------------------------------------------+
|                                    Novara Platform Gateway                                        |
+-------------------------------------------------+------------------------------------------------+
                                                  |
                 +--------------------------------+--------------------------------+
                 |                                                                 |
                 v                                                                 v
+----------------------------------+                             +----------------------------------+
| Customer Banking Platform        |                             | Enterprise Administration Portal |
| (Stage 2, Prompt 09)             |                             | (Stage 2, Prompt 10)             |
+----------------------------------+                             +----------------------------------+
| • Emerald & Neutral visual theme |                             | • Operational Slate-950 theme    |
| • 10 customer destinations       |                             | • 11 operational modules         |
| • Consumer account views         |                             | • Platform-wide governance       |
| • Inter-account transfer flow    |                             | • Multi-currency GL audit        |
| • Self-service profile/security  |                             | • Account lifecycle mutations    |
+----------------------------------+                             +----------------------------------+
                 |                                                                 |
                 +--------------------------------+--------------------------------+
                                                  |
                                                  v
                      +--------------------------------------------------------+
                      | Express / REST Backend API (/api/v1)                   |
                      | Role-Based Access Control (RBAC) Middleware            |
                      | Audit Logging & Cryptographic Double-Entry Ledger      |
                      +--------------------------------------------------------+
```

---

### 2. Role-Based Access Control (RBAC) Matrix

Novara enforces strict server-side authorization guards via `requireRoles(...)` and `readOnlyAuditorGuard`. Client-side navigation rendering adapts dynamically to user roles, while backend endpoints block unauthorized requests with `HTTP 403 Forbidden`.

| Operational Module | Route / Capability | SUPER_ADMIN | COMPLIANCE_OFFICER | FINANCE_OPERATOR | SUPPORT | READ_ONLY_AUDITOR |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **Executive Overview** | `GET /api/v1/admin/overview` | ✅ Read | ✅ Read | ✅ Read | ✅ Read | ✅ Read |
| **Customer Directory** | `GET /api/v1/admin/customers` | ✅ Full | ✅ Full | ❌ Blocked | ✅ Read | ✅ Read |
| **Customer Dossier** | `GET /api/v1/admin/customers/:id` | ✅ Full | ✅ Full | ❌ Blocked | ✅ Read | ✅ Read |
| **Account Governance** | `GET /api/v1/accounts` | ✅ Full | ✅ Full | ✅ Full | ✅ Read | ✅ Read |
| **Account Activation** | `POST /api/v1/accounts/:id/activate` | ✅ Execute | ❌ Blocked | ✅ Execute | ❌ Blocked | ❌ 403 Forbidden |
| **Account Restriction** | `POST /api/v1/accounts/:id/restrict` | ✅ Execute | ✅ Execute | ❌ Blocked | ❌ Blocked | ❌ 403 Forbidden |
| **Lift Restriction** | `POST /api/v1/accounts/:id/lift-restriction` | ✅ Execute | ✅ Execute | ❌ Blocked | ❌ Blocked | ❌ 403 Forbidden |
| **Account Suspension** | `POST /api/v1/accounts/:id/suspend` | ✅ Execute | ✅ Execute | ✅ Execute | ❌ Blocked | ❌ 403 Forbidden |
| **Account Closure** | `POST /api/v1/accounts/:id/close` | ✅ Execute | ❌ Blocked | ❌ Blocked | ❌ Blocked | ❌ 403 Forbidden |
| **Transfer Surveillance**| `GET /api/v1/transfers` | ✅ Full | ✅ Full | ✅ Full | ✅ Read | ✅ Read |
| **General Ledger Trial Balance** | `GET /api/v1/ledger/reports/trial-balance` | ✅ Full | ❌ Blocked | ✅ Full | ❌ Blocked | ✅ Read |
| **Ledger Accounts** | `GET /api/v1/ledger/accounts` | ✅ Full | ❌ Blocked | ✅ Full | ❌ Blocked | ✅ Read |
| **Compliance Queue** | `GET /api/v1/admin/compliance/applications` | ✅ Full | ✅ Full | ❌ Blocked | ❌ Blocked | ✅ Read |
| **KYC Adjudication** | `POST /api/v1/admin/compliance/applications/:id/review` | ✅ Approve/Reject | ✅ Approve/Reject | ❌ Blocked | ❌ Blocked | ❌ 403 Forbidden |
| **Staff Directory** | `GET /api/v1/admin/staff` | ✅ Full | ❌ Blocked | ❌ Blocked | ❌ Blocked | ✅ Read |
| **Forensic Audit Logs** | `GET /api/v1/admin/audit-logs` | ✅ Read-Only | ✅ Read-Only | ✅ Read-Only | ❌ Blocked | ✅ Read-Only |
| **Direct Balance Edits**| `PATCH/POST /accounts/:id/balance` | ❌ Prohibited | ❌ Prohibited | ❌ Prohibited | ❌ Prohibited | ❌ Prohibited |

---

### 3. Core Architectural Modules

#### 3.1 Executive Overview
- Aggregates multi-tenant metrics: total registered customers (broken down by individual vs. business), governed accounts by lifecycle status, and total completed transfers.
- Computes **strictly segregated financial volume** for USD, BRL, and XAF without mathematical cross-addition.
- Real-time double-entry ledger balance checks assert that `Total Debits == Total Credits` with `Net Delta = 0.0000` across all three currencies.

#### 3.2 Customer Directory & Governance
- Searchable customer directory with filters for Customer Type (`INDIVIDUAL`, `BUSINESS`), Status, and Market Jurisdiction (`US`, `BR`, `CM`).
- Comprehensive dossier modal displaying linked customer accounts, derived net balances, KYC clearance tier, and transaction history.

#### 3.3 Account Lifecycle Management
- Supports the full Stage 1 state machine: `PENDING_ACTIVATION`, `ACTIVE`, `RESTRICTED`, `SUSPENDED`, `CLOSED`.
- Mandatory regulatory reason entry for restrictions and suspensions.
- Reason and actor identity recorded permanently in append-only status history and account audit tables.

#### 3.4 Transfer Surveillance & Monitoring
- Real-time inspection of all platform movements with state progression timelines (`INITIATED` -> `PROCESSING` -> `COMPLETED` / `FAILED` / `REJECTED`).
- Links each completed transfer to its associated cryptographic General Ledger journal entry.

#### 3.5 General Ledger & Reconciliation Monitoring
- Direct access to multi-currency trial balance reports.
- Account-level breakdown of assets, liabilities, and equity clearing accounts.
- Prohibits manual balance editing; balances can only change via balanced journal entries.

#### 3.6 Compliance & KYC Workspace
- Adjudication desk for pending customer onboarding applications.
- Allows Compliance Officers to review customer profiles, assign verification tiers (`TIER_1_BASIC`, `TIER_2_ENHANCED`, `TIER_3_FULL`), and record review rationales.

#### 3.7 Risk & Security Intelligence
- Surveillance feed tracking authentication events: login successes, failed password attempts, session creations, and MFA verification challenges.

#### 3.8 Immutable Forensic Audit Logs
- Aggregates events across Account, Transfer, Security, and Ledger domains.
- Append-only invariant: no delete or edit endpoints exist anywhere in the codebase for audit records.

#### 3.9 Support Operations Workspace
- Provides support specialists with a rapid dossier lookup tool (by customer ID or email).
- Discloses the deferred status of external ticketing integrations (Zendesk/Freshdesk) without displaying fabricated data.

---

### 4. Security & Compliance Invariants

1. **Simulation Boundary**:
   All transactions, currencies, balances, and identity documents are simulated development representations.
2. **Double-Entry Balancing**:
   No money is created or destroyed. Every movement requires balanced debit and credit entries.
3. **Auditor Read-Only Guarantee**:
   The `readOnlyAuditorGuard` interceptor enforces that `READ_ONLY_AUDITOR` tokens can never execute HTTP methods that alter system state.
4. **Append-Only Immutability**:
   Audit logs and status history entries cannot be modified or purged through the API.

---

### 5. Stage 2, Prompt 10.1 Security Hardening & PostgreSQL Persistence Verification

In Prompt 10.1, independent inspection and reinforcement of the administrative platform verified:

#### 5.1 Dynamic Repository Architecture & PostgreSQL Persistence
- `customerAccountRepository` and `transferRepository` were refactored from static import bindings to **Dynamic Delegating Repositories** (`DynamicCustomerAccountRepository` and `DynamicTransferRepository`).
- Upon connection to live PostgreSQL (`databaseService.connectionState === true`), all calls dynamically dispatch to `PrismaCustomerAccountRepository` and `PrismaTransferRepository`, seamlessly persisting customer accounts, lifecycle status histories, transfers, and transfer audit events in PostgreSQL 16.
- In-memory ephemeral fallback remains active strictly for disconnected local development, emitting explicit startup warnings and failing closed in production.

#### 5.2 Multi-Domain Forensic Audit Persistence
- Aggregation across 4 unified audit sources:
  1. `account_audit_events`: Account activations, restrictions, suspensions, closures.
  2. `transfer_audit_events`: Transfer initiations, approvals, rejections, reversals.
  3. `login_security_events`: Authentication attempts, lockouts, session updates.
  4. `audit_logs`: General ledger postings, balance reconciliations, and compliance review adjudications (`COMPLIANCE_APPLICATION_APPROVED`, `COMPLIANCE_APPLICATION_REJECTED`, `COMPLIANCE_APPLICATION_INFO_REQUESTED`).
- Live database persistence verified in PostgreSQL table `audit_logs` using append-only triggers.

#### 5.3 Fail-Closed Authentication & Persona Switching Elimination
- Simulated development tokens (`sim-token-*`) are strictly guarded in `guards.ts` and fail closed outside local development/testing environments (`NODE_ENV === 'development' | 'test' | APP_ENV === 'local'`).
- Staff and customer identities are derived strictly from validated server tokens and authenticated database records, never from client-provided headers or frontend state.
- Zero credential exposure verified: `passwordHash`, `mfaSecret`, `recoveryCodes`, and refresh tokens are excluded from all administrative response models.

#### 5.4 Live Verification Gates
- 14 real PostgreSQL integration tests in `apps/api/src/admin/admin-postgres.integration.spec.ts` executed against live PostgreSQL 16 on port 5432, achieving 100% pass rate.
- 17 unit and authorization boundary tests in `apps/api/src/admin/admin.spec.ts` passing.
- 163 total tests passing across 14 test suites in the complete workspace.
- 0 TypeScript compiler errors (`tsc --noEmit`).
- Production frontend bundle successfully compiled via Vite.

---

### 6. Stage 2, Prompt 11 Support Operations & Customer Services Integration

Prompt 11 expands the enterprise administrative portal with an integrated Customer Support workspace:

#### 6.1 Support Operations Workspace (`SupportOperations.tsx`)
- **Queue Navigation & Filtering**: Staff can filter tickets by status (`ALL`, `OPEN`, `IN_PROGRESS`, `WAITING_FOR_CUSTOMER`, `RESOLVED`, `CLOSED`), category, and search by ticket reference, customer email, or subject.
- **Dossier & Communication Hub**: Selecting a ticket reveals full contextual details, customer metadata, and complete bidirectional communication thread.
- **Staff Assignment**: Enables reassignment of tickets between available support staff agents (`SUPPORT`, `SUPER_ADMIN`).
- **Status Lifecycle Control**: Staff can advance ticket states with mandatory reason notes, recording append-only entries in `support_ticket_history`.
- **Staff Response Composer**: Allows staff to compose replies directly to customers, automatically dispatching an in-app notification to the customer.
- **Customer Dossier Lookup**: Rapid search for customer profiles, linked accounts, and ticket histories directly within the administrative view.

#### 6.2 Administrative Endpoints
- `GET /api/v1/admin/support/tickets` — List and filter all customer support tickets
- `GET /api/v1/admin/support/tickets/:id` — Detailed ticket view including history and messages
- `PATCH /api/v1/admin/support/tickets/:id/assign` — Assign ticket to staff agent
- `PATCH /api/v1/admin/support/tickets/:id/status` — Transition ticket status with mandatory reason
- `POST /api/v1/admin/support/tickets/:id/messages` — Post official staff message to ticket thread



