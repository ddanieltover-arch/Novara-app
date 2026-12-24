# Novara Financial — Customer Onboarding Architecture
**Stage 1, Prompt 04 — System Architecture Specification**

## 1. Architectural Overview
The Novara Financial Onboarding Subsystem provides a robust, state-machine-driven customer identity and verification lifecycle. Built with strict tenant and ownership isolation, the engine guides prospective customers through a multi-stage onboarding journey while adhering to the core architectural principles of zero real PII storage, multi-market regulatory rules, and least-privilege administrative oversight.

```
                    ┌──────────────────────────────────────────────┐
                    │          Customer Web / Mobile Client        │
                    └──────────────────────┬───────────────────────┘
                                           │
                        HTTP /api/v1/onboarding/* (JWT / Session)
                                           │
                                           ▼
                    ┌──────────────────────────────────────────────┐
                    │             Onboarding Controller            │
                    │   - Ownership Guards (Customer Isolation)    │
                    │   - RBAC Guards (Supervisory Reviews)        │
                    └──────────────────────┬───────────────────────┘
                                           │
                                           ▼
                    ┌──────────────────────────────────────────────┐
                    │              Onboarding Service              │
                    │   - Step Lifecycle & State Transitions       │
                    │   - Draft Save-and-Resume Serialization      │
                    │   - Submission Freezing & Replay Defense     │
                    └──────┬───────────────┬────────────────┬──────┘
                           │               │                │
                           ▼               ▼                ▼
            ┌──────────────────────┐ ┌───────────┐ ┌────────────────┐
            │ Market Rule Registry │ │Eligibility│ │Simulated Vault│
            │  - US (Launch 18+)   │ │  Engine   │ │ - Token Ptr  │
            │  - BR (Preview 18+)  │ │- Age, KYC │ │ - Masked ID  │
            │  - CM (CEMAC 21+)    │ │  Email    │ │ - Audit Hash │
            └──────────────────────┘ └───────────┘ └────────────────┘
```

## 2. Core Architectural Pillars

### 2.1 State-Machine Driven Progression
The application status follows an explicit, audited state machine:
- `DRAFT`: Initial draft state; step data can be incrementally updated and saved.
- `IN_PROGRESS`: Customer is actively executing verification steps.
- `UNDER_REVIEW`: Application has been submitted; drafts are locked from further customer edits.
- `ADDITIONAL_INFORMATION_REQUIRED`: Compliance officer has requested clarifications or secondary documents.
- `APPROVED`: Compliance officer has verified eligibility; activates customer account readiness.
- `REJECTED`: Application declined based on regulatory or sanctions policy.
- `EXPIRED`: Time-to-live expired without completion.

### 2.2 Customer Ownership Isolation
Ordinary customers (`INDIVIDUAL`, `BUSINESS`) are strictly confined to their own application instances. Requests to access or mutate applications belonging to another user ID trigger immediate `403 Forbidden` responses. Only authorized supervisory roles (`SUPER_ADMIN`, `COMPLIANCE_OFFICER`, and `SUPPORT`) can view external applications, and only `COMPLIANCE_OFFICER` and `SUPER_ADMIN` can execute review decisions.

### 2.3 Simulated Vault Policy (Zero Real PII Storage)
To satisfy stringent privacy and security guidelines during development:
- Real identity documents are neither requested nor uploaded.
- Upload endpoints generate simulated vault references: `sim-vault://<market>/<docType>-<uuid>`.
- Sensitive tax identifiers and document numbers are stored masked only (`***-**-4819`).
- Hash pointers guarantee non-reversible auditing without plaintext leakage.

### 2.4 Separation of Pre-Onboarding from Accounting Ledger
Prospective customers do not possess active double-entry accounts until onboarding is approved. The Onboarding Subsystem manages preliminary identity profiles, service preferences, and verification tiers independently. Upon formal approval, the system transitions to `COMPLETION_READINESS`, preparing ledger accounts and payment rails for provisioning.
