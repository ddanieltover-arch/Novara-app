# Neon PostgreSQL Setup Guide

Novara Financial is preconfigured to connect to **Neon PostgreSQL** via Prisma using separate pooled and direct connection strings. Until you add your connection details, the app continues running smoothly in local in-memory mode during development.

## 1. Create a Neon Project
1. Sign in to [Neon Console](https://console.neon.tech/) and create a project (PostgreSQL 16+).
2. Open the **Connection Details** panel for your branch (e.g., `main` or `dev`).
3. Copy **both** connection strings:
   - **Pooled connection** (hostname includes `-pooler`) -> `DATABASE_URL`
   - **Direct connection** (hostname without `-pooler`) -> `DIRECT_URL`

Make sure both URLs include `?sslmode=require`.

## 2. Configure Environment Variables
Copy `.env.example` to `.env` (never commit `.env`) and fill in your two Neon URLs:

```env
DATABASE_URL="postgresql://USER:PASSWORD@ep-your-project-pooler.region.aws.neon.tech/neondb?sslmode=require"
DIRECT_URL="postgresql://USER:PASSWORD@ep-your-project.region.aws.neon.tech/neondb?sslmode=require"
```

When deploying to production or staging, set `NODE_ENV=production` (or `APP_ENV=staging`) and configure `DATABASE_URL` and `DIRECT_URL` in your hosting environment secrets. The server enforces fail-closed persistence in staging and production and will refuse to start without a valid PostgreSQL `DATABASE_URL`.

## 3. Generate the Prisma Client & Run Migrations
Once `DATABASE_URL` and `DIRECT_URL` are set in `.env`, run:

```bash
npm run db:generate
npm run db:migrate
```

Prisma will use `DIRECT_URL` for schema migrations and `DATABASE_URL` (pooled) for runtime queries.

### Useful Database Commands
- `npm run db:validate` — Validate the Prisma schema syntax and URL wiring
- `npm run db:generate` — Regenerate `@prisma/client`
- `npm run db:migrate` — Apply the existing migrations in `packages/database/prisma/migrations/`
- `npm run db:migrate:dev` — Create and apply a new migration during development
- `npm run db:push` — Push schema changes directly without creating a migration (dev branches only)
- `npm run db:studio` — Open Prisma Studio to inspect tables and rows

## 4. Restart the App
Restart the server after updating `.env`. `server.ts` loads `.env` automatically via `dotenv/config`, connects to Neon, and seeds the reference `currency_definitions` catalog (`USD`, `BRL`, `XAF`, `AED`, `ZAR`, `NGN`, `CAD`, `GBP`, `EUR`).

## Notes on Neon & Persistence Scope
- **Scale-to-zero timeouts**: `DatabaseService.transaction()` defaults (`maxWait: 10s`, `timeout: 15s`) accommodate Neon cold-start wakeups.
- **Dev vs. Prod safety**: Neon dev/test branches can be used safely with tests; destructive test runs are blocked when `APP_ENV=production` or the URL contains `prod`/`production`.
- **Current schema coverage**: Accounts, double-entry ledger, transfers, auth, onboarding, beneficiaries, support tickets, and statements have full Prisma models and migrations ready. Card workspace records and FX conversion clearing helpers currently run in memory.
