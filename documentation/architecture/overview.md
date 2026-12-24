# Novara Financial — Architecture Overview
## Stage 1 Development & Monorepo Platform

### Tagline: *Your World. Your Money. Your Future.*

---

## 1. Executive Summary
Novara Financial is a modern international digital financial services platform built for individuals and businesses across global markets.

- **Primary Launch Markets**: United States (USD), Brazil (BRL), Cameroon (XAF).
- **Secondary Expansion Markets**: UAE (AED), South Africa (ZAR), Nigeria (NGN), Canada (CAD), United Kingdom (GBP), European Union (EUR).
- **Core Technological Principle**: Absolute mathematical and accounting integrity backed by double-entry ledgers and arbitrary-precision decimal computation.

---

## 2. Monorepo Structure & Modular Monolith

```
novara-financial/
├── apps/
│   ├── api/                     # NestJS backend API (Port 3333, /api/v1)
│   ├── web/                     # Customer web application (Next.js & React 19)
│   ├── admin/                   # Administrative operations console (Next.js & React 19)
│   └── mobile/                  # Cross-platform mobile application (React Native & Expo)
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
├── documentation/               # Architecture, Security, Operations & Database docs
├── docker-compose.yml           # Local PostgreSQL 16 & Redis 7 services
├── pnpm-workspace.yaml          # Workspace package boundaries
└── turbo.json                   # Turborepo task pipeline
```

---

## 3. Technology Stack Justification

| Layer | Technology | Architecture Justification |
| :--- | :--- | :--- |
| **Database** | PostgreSQL 16 | ACID transactions, strict constraints, robust numeric types (`numeric(28, 4)`). |
| **ORM** | Prisma ORM | Type-safe queries, migration integrity, strict relations with `onDelete: Restrict`. |
| **Accounting** | Double-Entry Engine | Guarantees debits equal credits per currency. Eliminates silent balance tampering. |
| **Financial Engine** | Decimal.js | Arbitrary-precision decimal arithmetic; prevents binary floating-point drift. |
| **Backend API** | NestJS / Express | Modular architecture, global `/api/v1` prefix, centralized exception filter, security headers. |
| **Cache & Deduplication** | Redis 7 & Idempotency Table | Distributed lock prevention against double-spends and rapid network replays. |
| **Frontend Clients** | React 19 / Next.js / Expo | Cross-platform web, admin, and mobile clients consuming typed `@novara/api-client`. |
