# Novara Financial — Customer Platform Interface Architecture

## Stage 2, Prompt 09

> **Document Version:** 1.0
> **Date:** 2026-11-04
> **Status:** Complete

---

## 1. Overview

The Customer Platform Interface is the first complete customer-facing web application for Novara Financial. It transitions the project from backend infrastructure development (Stage 1) to the actual product interface customers will use.

This remains a **simulation-only platform**. No real money, external banking connections, live payment processing, real customer documents, or production financial operations are introduced.

---

## 2. Technology Stack

| Layer | Technology |
|---|---|
| Framework | React 19 |
| Build Tool | Vite 8.3 |
| Styling | Tailwind CSS v4 |
| Typography | Plus Jakarta Sans |
| Language | TypeScript (strict) |
| Runtime | Bun 1.4.4 |
| State Management | React Context (CustomerAuthContext) |
| API Communication | NovaraApiClient (typed REST client) |
| Backend | Express.js + Prisma + PostgreSQL 16 |

---

## 3. Brand Identity & Design System

### Color Palette

| Token | Value | Usage |
|---|---|---|
| Primary Emerald | `#064e3b` | Navigation, buttons, active states |
| Deep Emerald | `#022c22` | Dark accents, headers |
| Mint Accent | `#d1fae5` | Subtle highlights |
| Background | `#f8fafc` (slate-50) | Page background |
| Card Background | `#ffffff` | Content cards |
| Primary Text | `#1e293b` (slate-800) | Body text |
| Secondary Text | `#64748b` (slate-500) | Labels, metadata |
| Border | `#e2e8f0` (slate-200) | Card borders, dividers |

### Typography

- **Font Family:** Plus Jakarta Sans (loaded via Google Fonts CDN)
- **Fallback Stack:** system-ui, -apple-system, sans-serif

### Design Principles

1. Professional and trustworthy fintech aesthetic
2. Minimal visual clutter with clear information hierarchy
3. Excellent spacing, alignment, and consistent iconography
4. Subtle transitions and hover states
5. Responsive desktop → tablet → mobile layouts
6. Accessible contrast, keyboard navigation, and focus states

---

## 4. Application Architecture

### Component Hierarchy

```
App.tsx
├── CustomerAuthProvider (context)
│   ├── CustomerLayout
│   │   ├── SimulationBanner
│   │   ├── Sidebar (desktop, collapsible)
│   │   ├── MobileNav (drawer)
│   │   ├── TopNav (header bar)
│   │   └── {active view}
│   │       ├── OverviewDashboard
│   │       ├── AccountsView
│   │       ├── TransfersView
│   │       ├── TransactionsView
│   │       ├── CardsView
│   │       ├── BeneficiariesView
│   │       ├── StatementsView
│   │       ├── NotificationsView
│   │       ├── SupportView
│   │       └── SettingsView
│   └── DeveloperExplorer (modal overlay, Stage 1 tools)
```

### State Management

- **CustomerAuthContext** provides:
  - `user` — authenticated user profile
  - `token` — access token
  - `apiClient` — typed `NovaraApiClient` instance
  - `language` — selected language (en/pt/fr)
  - `sessions` — active session list
  - Persona switching (Alex Rivera, Mateo Silva, Sophia Martinez)

- **App.tsx** manages:
  - `currentDestination` — active navigation view
  - `isDevExplorerOpen` — Stage 1 developer tools modal
  - `transferSourceAccount` — cross-view transfer pre-selection

---

## 5. Navigation Destinations

| # | Destination | Component | Backend API Integration |
|---|---|---|---|
| 1 | Overview | `OverviewDashboard` | GET `/api/v1/accounts`, GET `/api/v1/transfers` |
| 2 | Accounts | `AccountsView` | GET/POST `/api/v1/accounts` |
| 3 | Transfers | `TransfersView` | POST `/api/v1/transfers/preview`, POST `/api/v1/transfers` |
| 4 | Transactions | `TransactionsView` | GET `/api/v1/transfers` |
| 5 | Cards | `CardsView` | None (Stage 3 roadmap) |
| 6 | Beneficiaries | `BeneficiariesView` | None (client-side simulation) |
| 7 | Statements | `StatementsView` | GET `/api/v1/transfers` |
| 8 | Notifications | `NotificationsView` | None (client-side simulation) |
| 9 | Support | `SupportView` | None (FAQ + simulated ticket) |
| 10 | Settings | `SettingsView` | POST `/api/v1/auth/mfa/*`, GET/DELETE `/api/v1/auth/sessions` |

---

## 6. Dashboard (Overview)

The primary landing screen includes:

1. **Welcome Section** — Personalized greeting with authenticated user name and date
2. **Portfolio Summary** — Multi-currency balances (USD, BRL, XAF) displayed separately; no cross-currency addition without live conversion
3. **Account Cards** — Individual account cards with masked numbers, balance, and quick-transfer action
4. **Quick Actions** — New account, transfer, view transactions shortcuts
5. **Recent Activity** — Latest transfers table with status indicators
6. **Activity Chart** — Dynamic transfer volume curve from real ledger data
7. **Security Posture** — MFA status and active session count

---

## 7. Multi-Currency Safety

The platform strictly enforces currency isolation:

- USD, BRL, and XAF balances are **never added together**
- Portfolio totals are displayed per-currency
- A clear notice explains that no live conversion source is available
- `CurrencyDisplay` component respects ISO 4217 minor units:
  - USD: 2 decimals
  - BRL: 2 decimals
  - XAF: 0 decimals (whole francs)

---

## 8. Transfer Flow

1. User selects source account and enters destination account number + amount
2. Client validates amount format (positive, up to 4 decimal places)
3. `POST /api/v1/transfers/preview` returns pre-flight projections with double-entry ledger lines
4. `TransferPreviewModal` shows complete debit/credit breakdown
5. On confirmation, `POST /api/v1/transfers` with `crypto.randomUUID()` idempotency key
6. `TransferReceiptModal` shows settlement confirmation with copyable reference

---

## 9. Simulated vs. Real Features

### Real Backend Integration
- Account listing, provisioning, and details
- Internal same-currency transfers
- Transfer preview with ledger projection
- Transaction/transfer history
- MFA enrollment and verification
- Session management (list, revoke)
- Authentication and persona switching

### Simulated (Clearly Marked)
- Beneficiary directory (client-side only)
- Notifications (generated from transfer events)
- Support ticket submission
- Statement PDF export
- Card issuance (Stage 3 roadmap)

---

## 10. Responsive Design

### Desktop (≥ 768px)
- Persistent collapsible left sidebar (256px → 80px)
- Full top navigation with search, language switcher, notification bell
- Multi-column card layouts

### Mobile (< 768px)
- Hamburger menu with sliding drawer
- Compact header with essential controls
- Single-column card layout
- Touch-friendly controls and tap targets

---

## 11. Stage 1 Preservation

All Stage 1 developer and architecture tools are preserved and accessible via the **"Dev & Ledger Tools"** button in the sidebar footer. This opens a full-screen modal containing:

- Internal Transfers Explorer (Prompt 07)
- Account Provisioning Explorer (Prompt 06)
- Ledger Posting Explorer (Prompt 05)
- Guided Onboarding Flow (Prompt 04)
- Auth, Sessions & RBAC Console (Prompt 03)
- Database Architecture Overview
- Double-Entry Invariant Lab
- Prisma Models & Schema
- Monetary Precision & Storage
- Integrity & Security Controls
- PowerShell Verification Guide

---

## 12. File Inventory

### New Files (Prompt 09)

| Path | Purpose |
|---|---|
| `src/context/CustomerAuthContext.tsx` | Auth context, persona switching, session management |
| `src/components/common/SimulationBanner.tsx` | Simulation disclaimer banner |
| `src/components/common/CurrencyDisplay.tsx` | ISO 4217 currency formatting |
| `src/components/common/EmptyState.tsx` | Reusable empty state |
| `src/components/layout/Sidebar.tsx` | Desktop navigation sidebar |
| `src/components/layout/TopNav.tsx` | Top navigation bar |
| `src/components/layout/MobileNav.tsx` | Mobile navigation drawer |
| `src/components/layout/CustomerLayout.tsx` | Application shell |
| `src/components/dashboard/OverviewDashboard.tsx` | Main dashboard |
| `src/components/dashboard/PortfolioSummaryCard.tsx` | Multi-currency portfolio |
| `src/components/dashboard/AccountCard.tsx` | Account cards |
| `src/components/dashboard/ActivityChart.tsx` | Transfer volume chart |
| `src/components/accounts/AccountsView.tsx` | Account directory |
| `src/components/accounts/AccountDetailsModal.tsx` | Account inspector |
| `src/components/accounts/ProvisionAccountModal.tsx` | New account modal |
| `src/components/transfers/TransfersView.tsx` | Transfer form + history |
| `src/components/transfers/TransferPreviewModal.tsx` | Pre-flight preview |
| `src/components/transfers/TransferReceiptModal.tsx` | Settlement receipt |
| `src/components/transactions/TransactionsView.tsx` | Transaction history + CSV export |
| `src/components/transactions/TransactionDetailsModal.tsx` | Transaction inspector |
| `src/components/cards/CardsView.tsx` | Card issuance roadmap |
| `src/components/beneficiaries/BeneficiariesView.tsx` | Beneficiary directory |
| `src/components/statements/StatementsView.tsx` | Statement exporter |
| `src/components/notifications/NotificationsView.tsx` | Notification centre |
| `src/components/support/SupportView.tsx` | Help centre |
| `src/components/settings/SettingsView.tsx` | Settings + MFA + sessions |
| `src/components/dev/DeveloperExplorer.tsx` | Stage 1 tools preservation |

### Modified Files (Prompt 09)

| Path | Change |
|---|---|
| `src/App.tsx` | Rewired to use CustomerAuthProvider + CustomerLayout |
| `src/index.css` | Plus Jakarta Sans + custom scrollbars |
| `index.html` | Updated font link + brand metadata |
| `packages/api-client/src/client.ts` | Added customer-facing API methods |

