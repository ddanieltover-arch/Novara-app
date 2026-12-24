# Novara Financial — Role-Based Access Control (RBAC) Matrix
## Stage 1 Permissions & Separation of Duties
*Tagline: Your World. Your Money. Your Future.*

---

## 1. System Roles Overview

Novara Financial defines 7 foundational roles designed according to the principle of least privilege:

1. **`INDIVIDUAL`**: Standard retail customer. Manages personal wallets, initiates transfers, and views own statements.
2. **`BUSINESS`**: Commercial customer account. Accesses corporate accounts, merchant features, and batch operations.
3. **`SUPER_ADMIN`**: Infrastructure administrator. Manages user status, system settings, and administrative credentials. Cannot unilaterally mutate ledger balances.
4. **`COMPLIANCE_OFFICER`**: Anti-Money Laundering (AML) / Know Your Customer (KYC) analyst. Reviews transaction flags, sanction checks, and verification documents.
5. **`FINANCE_OPERATOR`**: Accounting operations specialist. Manages batch settlements, reconciliations, and liquidity reserves via balanced double-entry entries.
6. **`SUPPORT`**: Tier 1/2 customer care agent. Views limited customer diagnostic info and assists with account access. Cannot initiate financial movements.
7. **`READ_ONLY_AUDITOR`**: Internal and external regulatory auditor. Read-only visibility into accounting ledgers, audit logs, and compliance records. **Strictly barred from mutating any state.**

---

## 2. Comprehensive RBAC Permissions Matrix

| Resource & Operation | HTTP Method | `INDIVIDUAL` | `BUSINESS` | `SUPER_ADMIN` | `COMPLIANCE_OFFICER` | `FINANCE_OPERATOR` | `SUPPORT` | `READ_ONLY_AUDITOR` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **View Own Profile** | `GET /users/:id` | **Own Only** | **Own Only** | **Allowed** | **Allowed** | **Denied** | **Allowed** | **Allowed** |
| **Update Own Profile** | `PATCH /users/:id` | **Own Only** | **Own Only** | **Allowed** | **Denied** | **Denied** | **Denied** | **BLOCKED** |
| **View Own Accounts** | `GET /accounts` | **Own Only** | **Own Only** | **Allowed** | **Allowed** | **Allowed** | **Allowed** | **Allowed** |
| **Initiate Transfer** | `POST /transfers` | **Own Funds** | **Own Funds** | **Denied** | **Denied** | **Denied** | **Denied** | **BLOCKED** |
| **View Double-Entry Ledgers** | `GET /ledger/*` | **Denied** | **Denied** | **Allowed** | **Allowed** | **Allowed** | **Denied** | **Allowed** |
| **Post Journal Entry** | `POST /journal` | **Denied** | **Denied** | **Denied** | **Denied** | **Allowed (Balanced Only)** | **Denied** | **BLOCKED** |
| **Direct Balance Edit** | `POST /accounts/:id/balance` | **BLOCKED** | **BLOCKED** | **BLOCKED** | **BLOCKED** | **BLOCKED** | **BLOCKED** | **BLOCKED** |
| **Review Compliance Flags** | `POST /compliance/review` | **Denied** | **Denied** | **Allowed** | **Allowed** | **Denied** | **Denied** | **BLOCKED** |
| **Apply Account Freeze** | `POST /restrictions` | **Denied** | **Denied** | **Allowed** | **Allowed** | **Denied** | **Denied** | **BLOCKED** |
| **View Audit Logs** | `GET /audit-logs` | **Denied** | **Denied** | **Allowed** | **Allowed** | **Allowed** | **Denied** | **Allowed** |
| **Mutate Audit Records** | Any Mutative | **BLOCKED** | **BLOCKED** | **BLOCKED** | **BLOCKED** | **BLOCKED** | **BLOCKED** | **BLOCKED** |

---

## 3. Structural Protections & Invariants

### 3.1 Customer Ownership Isolation Guard (`requireOwnershipOrAdmin`)
Customers can **never** query or mutate resources belonging to another user. If `req.user.userId !== targetUserId`, the request is denied with `403 Forbidden` unless the caller possesses specific supervisory roles (`SUPER_ADMIN`, `SUPPORT`).

### 3.2 Read-Only Auditor Non-Mutation Guard (`readOnlyAuditorGuard`)
Any request with role `READ_ONLY_AUDITOR` executing `POST`, `PUT`, `PATCH`, or `DELETE` is immediately intercepted and rejected:
```json
{
  "success": false,
  "statusCode": 403,
  "message": "Forbidden: READ_ONLY_AUDITOR is strictly prohibited from mutating records.",
  "error": "AuditorMutationProhibited"
}
```

### 3.3 Non-Destructive Administrator Balance Guard (`preventDirectBalanceEdit`)
Even root `SUPER_ADMIN` credentials are strictly prohibited from directly modifying ledger account balances. All financial value transfers must execute through immutable, double-entry balanced journal entries.
