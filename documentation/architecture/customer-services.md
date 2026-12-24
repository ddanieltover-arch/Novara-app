# Novara Financial — Customer Services Backend & Integration Architecture
**Milestone**: Stage 2, Prompt 11  
**Author**: Antigravity  
**Status**: Implemented & Verified  

---

## 1. Executive Summary

Prompt 11 completes the persistent backend services and UI integrations for four critical customer workflows:
1. **Beneficiary Management**: Persistent directory of transfer recipients with strict user ownership isolation, duplicate prevention, and audit trail.
2. **In-App Notification Management**: Asynchronous and transactional notifications for account actions, transfers, KYC status updates, and support messages.
3. **Customer Support & Ticketing**: End-to-end customer support lifecycle (`OPEN` -> `IN_PROGRESS` -> `WAITING_FOR_CUSTOMER` -> `RESOLVED` -> `CLOSED`), bidirectional messaging threads, assignment, and administrative support operations.
4. **Statement Generation & Transaction Exports**: Date-filtered statement previews and CSV/formatted document downloads derived strictly from immutable General Ledger double-entry lines using `Decimal.js`, signed with single-use download tokens.

> [!IMPORTANT]
> **Simulation Boundary**: Novara Financial is a pure simulation financial platform. No live banking rails, external wire networks (Fedwire/SWIFT/SPEI), payment processors, real cards, SMS, or email services are connected. Beneficiaries represent simulated internal recipients only. All generated reports bear the mandatory disclaimer:
> `SIMULATED ACCOUNT ACTIVITY REPORT — NOT AN OFFICIAL BANK STATEMENT`

---

## 2. Beneficiary Management Architecture

### 2.1 Domain Model & PostgreSQL Persistence
Beneficiaries persist in PostgreSQL table `beneficiaries` via Prisma:
- **`id`**: Unique string identifier (`ben-...`).
- **`user_id`**: Foreign key to `users.id` with `onDelete: Cascade`.
- **`beneficiary_name`**: Human-readable recipient label.
- **`beneficiary_type`**: `INDIVIDUAL` | `BUSINESS`.
- **`account_identifier`**: Destination simulated account (e.g., `SIM-NOVARA-1010-USD-123456`).
- **`currency`**: Supported currency (`USD`, `BRL`, `XAF`).
- **`country_code`**: Two-letter ISO country code.
- **`routing_type`**: `LOCAL` | `ACH` | `WIRE` | `PIX` | `SWIFT`.
- **`status`**: `ACTIVE` | `INACTIVE`.
- **`created_at` / `updated_at`**: Timestamps.

### 2.2 Security & Invariant Rules
- **Customer Ownership Isolation**: Every query (`GET`, `PATCH`, `DELETE`) enforces `WHERE user_id = :authenticatedUserId`. Attempts to view or mutate another user's beneficiary return `404 Not Found`.
- **Duplicate Prevention**: A single customer cannot add the same `account_identifier` and `currency` combination more than once while in `ACTIVE` status. Multiple customers may independently register the same destination identifier.
- **Audit Logging**: Creation, updating, and soft deletion emit append-only audit events to `ledgerStore` with `resource = 'BENEFICIARY'`.

### 2.3 API Endpoints
- `POST /api/v1/beneficiaries` — Create new beneficiary
- `GET /api/v1/beneficiaries` — List authenticated user's active beneficiaries
- `GET /api/v1/beneficiaries/:id` — Get beneficiary details
- `PATCH /api/v1/beneficiaries/:id` — Update beneficiary name or description
- `DELETE /api/v1/beneficiaries/:id` — Soft-delete beneficiary

---

## 3. In-App Notification Management

### 3.1 Domain Model & Persistence
Stored in PostgreSQL table `notifications`:
- **`id`**: Unique identifier (`notif-...`).
- **`user_id`**: Recipient user ID (`users.id`).
- **`category`**: `SECURITY` | `TRANSFER` | `ACCOUNT` | `COMPLIANCE` | `SUPPORT` | `SYSTEM`.
- **`title`**: Summary headline.
- **`message`**: Notification narrative.
- **`is_read`**: Boolean read state flag.
- **`read_at`**: Timestamp when marked read.
- **`reference_id` / `reference_type`**: Optional linkage to transfers, tickets, or accounts.
- **`metadata`**: JSON payload for contextual details.

### 3.2 Notification Triggers
Notifications are dispatched asynchronously across key lifecycle events:
- **Transfers (`TransfersService`)**: Dispatches on transfer completion to sender and receiver.
- **Accounts (`AccountsService`)**: Dispatches on account activation, restriction, restriction lift, suspension, unsuspension, and closure.
- **KYC Onboarding (`OnboardingService`)**: Dispatches on application review (approval, rejection, or request for information).
- **Customer Support (`SupportTicketService`)**: Dispatches on ticket creation, staff assignment, and staff response.

### 3.3 API Endpoints
- `GET /api/v1/notifications` — Paginated notifications with category filtering
- `GET /api/v1/notifications/unread-count` — Count of unread notifications for badge display
- `PATCH /api/v1/notifications/:id/read` — Mark individual notification as read
- `PATCH /api/v1/notifications/read-all` — Mark all user notifications as read
- `DELETE /api/v1/notifications/:id` — Delete notification

---

## 4. Customer Support Ticketing System

### 4.1 Relational Architecture
Support tickets are modeled across three normalized relational tables in PostgreSQL:
1. **`support_tickets`**:
   - `id`, `ticket_reference` (e.g. `TCK-20261113-ABC123`), `customer_id`, `subject`, `category`, `description`, `priority`, `status`, `assigned_staff_id`, `closed_at`, `created_at`, `updated_at`.
2. **`support_messages`**:
   - `id`, `ticket_id`, `sender_id`, `sender_role`, `message`, `is_staff`, `created_at`.
3. **`support_ticket_history`**:
   - `id`, `ticket_id`, `actor_id`, `previous_status`, `new_status`, `action`, `reason`, `created_at`.

### 4.2 State Machine
The support ticket lifecycle strictly enforces valid transitions:
```mermaid
stateDiagram-v2
    [*] --> OPEN: Customer creates ticket
    OPEN --> IN_PROGRESS: Staff picks up / assigns
    OPEN --> CLOSED: Customer or staff cancels/closes
    IN_PROGRESS --> WAITING_FOR_CUSTOMER: Staff requests info
    WAITING_FOR_CUSTOMER --> IN_PROGRESS: Customer replies
    IN_PROGRESS --> RESOLVED: Staff resolves ticket
    WAITING_FOR_CUSTOMER --> RESOLVED: Staff resolves ticket
    RESOLVED --> IN_PROGRESS: Customer reopens / disputes
    RESOLVED --> CLOSED: Confirmed closed
    CLOSED --> [*]: Final state (immutable)
```

- Any attempt to execute an invalid transition (e.g. `OPEN` directly to `RESOLVED` or transitions out of `CLOSED`) throws `InvalidTicketStatusTransitionError` (400 Bad Request).
- Every transition appends an immutable entry to `support_ticket_history`.

### 4.3 RBAC & Separation of Duties
- **Customers**: Can only list, view, and reply to their own tickets. Creating a ticket sends an immediate in-app confirmation notification.
- **Staff (`SUPPORT`, `SUPER_ADMIN`)**: Can list all customer tickets, assign tickets to agents, transition statuses with mandatory reason codes, and post official responses.
- **Auditors (`READ_ONLY_AUDITOR`)**: Can view all tickets, messages, and audit histories, but mutation endpoints return `403 Forbidden`.

---

## 5. Statement Generation & Transaction Exports

### 5.1 Financial Integrity & Double-Entry Invariants
Statements are generated directly from the immutable General Ledger journal lines:
1. **Opening Balance Derivation**: Computed by summing all `POSTED` journal entries affecting the account with `posted_at < startDate`.
2. **Period Transactions**: Filtered where `posted_at >= startDate AND posted_at <= endDate`.
3. **Closing Balance Derivation**: Computed by aggregating opening balance with net debits/credits during the period using `Decimal.js`:
   $$\text{Closing Balance} = \text{Opening Balance} + \sum \text{Credits} - \sum \text{Debits}$$
4. **Currency Isolation**: Transactions are strictly restricted to the account's home currency (`USD`, `BRL`, or `XAF`). No currency conversions or mixed denominations occur.

### 5.2 Formats & Secure Downloads
- **CSV Export**: Machine-readable RFC 4180 compliant CSV format with transaction references, dates, debit/credit legs, counterparty details, and running balance.
- **Document Export (PDF/TXT)**: Clean formatted text statement ready for printing or download, featuring header metadata, account details, opening balance, tabular ledger postings, closing balance, and the mandatory simulation disclaimer.
- **Download Tokens**: Exports produce a temporary, high-entropy single-use download token (`stmt-tok-...`) persisted in `statement_records`. Downloads are served via `GET /api/v1/statements/download/:token`.

---

## 6. Verification & Test Coverage

All customer services are verified with unit tests and live PostgreSQL integration tests:
- `apps/api/src/beneficiaries/beneficiaries.spec.ts` (7 tests)
- `apps/api/src/notifications/notifications.spec.ts` (7 tests)
- `apps/api/src/support/support.spec.ts` (8 tests)
- `apps/api/src/statements/statements.spec.ts` (5 tests)
- `apps/api/src/customer-services-postgres.integration.spec.ts` (5 tests against PostgreSQL 16)

Total repository test suite: **195 passed tests across 19 test files (0 failures)**. Typecheck: **0 compiler errors**.

