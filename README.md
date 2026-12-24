# Novara Financial

> **Your World. Your Money. Your Future.**

Novara Financial is a modern international digital financial services platform built for individuals and businesses across global markets.

### Primary Launch Markets
- **United States** (USD — United States Dollar)
- **Brazil** (BRL — Brazilian Real)
- **Cameroon** (XAF — Central African CFA Franc)

### Secondary Expansion Markets
- United Arab Emirates (AED)
- South Africa (ZAR)
- Nigeria (NGN)
- Canada (CAD)
- United Kingdom (GBP)
- European Union (EUR)

---

## Stage 1 Development Status: Prompt 08 Complete (Database Persistence & Financial Integrity Remediation)

- **Persistence Architecture**: Production-capable Prisma/PostgreSQL repository layer (`PrismaCustomerAccountRepository`, `PrismaTransferRepository`, `LedgerStoreService`, `RepositoryFactory`).
- **Fail-Closed Configuration**: In-memory repositories are strictly blocked in production and staging (`NODE_ENV === 'production'` or `APP_ENV === 'staging'`), failing closed if `DATABASE_URL` is missing or invalid.
- **Double-Entry General Ledger**: Enforces mathematical balancing (`sum(Debits) === sum(Credits)` per currency).
- **Internal Transfers & Transactions**: Simulation-only same-currency transfers backed by atomic double-entry ledger postings with zero mutable balance columns.
- **Append-Only Immutability**: Immutability triggers and audit records for account status history, account audit events, transfer status history, and transfer audit events.
- **Account Lifecycle State Machine**: Enforces strict transitions (`PENDING_ACTIVATION`, `ACTIVE`, `RESTRICTED`, `SUSPENDED`, `CLOSED` terminal).
- **Anti-Overdraft Protection**: Dynamic derived balance enforcement prevents transfers exceeding available funds.
- **Role-Based Access Control**: Complete customer ownership isolation and auditor read-only guard enforcement.
- **Monetary Precision**: Arbitrary-precision database storage via PostgreSQL `Decimal(28, 4)` and `Decimal.js`.
- **Integrity Controls**: Strict `ON DELETE RESTRICT` on all ledger foreign keys, unique idempotency keys, and immutable posted journal entries.
- **Verification Status**: 116/116 automated tests passing across 11 test suites; Prisma schema verified.

---

## Repository Structure

```
novara-financial/
├── apps/
│   ├── api/                     # NestJS backend API (Port 3333, /api/v1)
│   ├── web/                     # Customer web portal (Next.js & React 19)
│   ├── admin/                   # Administrative operations console (Next.js & React 19)
│   └── mobile/                  # Cross-platform mobile app (React Native & Expo)
│
├── packages/
│   ├── database/                # PostgreSQL 16 Prisma schema, migrations & ledger validation
│   ├── financial-engine/        # High-precision monetary engine (Decimal.js, ISO 4217)
│   ├── validation/              # Zod validation schemas for requests and DTOs
│   ├── config/                  # Environment validation & runtime configuration
│   ├── shared/                  # Common domain models, errors, and constants
│   ├── api-client/              # Typed HTTP client for all apps
│   └── ui/                      # Shared design tokens & UI components
│
├── documentation/
│   ├── database/overview.md     # Complete schema, ERD, and double-entry ledger design
│   ├── architecture/overview.md # High-level architecture and domain boundaries
│   ├── security/baseline.md     # Non-negotiable security and immutability rules
│   └── operations/              # Local development setup guide
│
├── docker-compose.yml           # Local PostgreSQL 16 & Redis 7 services
├── pnpm-workspace.yaml          # Monorepo workspace configuration
└── turbo.json                   # Turborepo task pipeline
```

---

## Local Development & PowerShell Verification Guide

On Windows 10/11 in PowerShell:

```powershell
# 1. Copy safe local development environment template
Copy-Item .env.example .env

# 2. Install workspace dependencies
pnpm install
# Or: bun install / npm install

# 3. Start local PostgreSQL 16 and Redis 7 services
docker compose up -d

# 4. Run automated test suites (105 tests passing)
npm test
# Or: bun test

# 5. Run internal transfers & transactions tests exclusively
bun test apps/api/src/transfers

# 6. Run account provisioning & lifecycle tests exclusively
bun test apps/api/src/accounts

# 6. Run database double-entry ledger tests exclusively
npm run test:db

# 7. Start the backend API service
npm run dev:api

# 8. Start the developer console in browser
npm run dev
```
