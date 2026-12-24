# Novara Financial — Customer Journey Specification
**Stage 1, Prompt 04 — End-to-End Onboarding Lifecycle**

## 1. Ten-Stage Guided Journey Overview
The customer onboarding process is structured into 10 sequential milestones supporting save-and-resume capabilities:

| Stage # | Step Name | Primary Objective | State Output |
|---------|-----------|-------------------|--------------|
| **1** | `WELCOME_COUNTRY_SELECTION` | Select regulatory jurisdiction (US, BR, CM) | Application created / resumed, market set |
| **2** | `CUSTOMER_TYPE_SELECTION` | Choose customer classification (INDIVIDUAL, BUSINESS) | Customer type recorded |
| **3** | `PROFILE_INFORMATION` | Collect personal identity or corporate entity profile | Individual / Business profile draft stored |
| **4** | `CONTACT_CONFIRMATION` | Verify email address and confirm mobile phone channel | Contact verified flag checked |
| **5** | `SERVICE_PREFERENCES` | Configure base currency, wallet type, remittances | Account service preferences draft saved |
| **6** | `IDENTITY_PREPARATION` | Review market document checklist & requirements | Requirements catalog queried |
| **7** | `SIMULATED_KYC_REVIEW` | Execute simulated document verification & store vault ref | Simulated document reference created |
| **8** | `ELIGIBILITY_ASSESSMENT` | Run rule-based eligibility calculation | Eligibility evaluation breakdown rendered |
| **9** | `DECISION_AND_NOTICES` | Submit application; compliance review execution | Status transitions to UNDER_REVIEW -> APPROVED |
| **10** | `COMPLETION_READINESS` | Prepare ledger accounts and card issuance queues | Account activation readiness established |

## 2. Save-and-Resume Mechanics
- Prospective customers can exit the flow at any step without data loss.
- The `PUT /api/v1/onboarding/draft` endpoint accepts partial updates to both profile and service preferences.
- When an authenticated customer returns, `GET /api/v1/onboarding/my-application` rehydrates the draft state and restores their progress.
- Draft mutations are locked as soon as the application transitions to `UNDER_REVIEW`.

## 3. Business Customer Path
While individual accounts are currently available for simulated onboarding, business accounts follow an identical multi-stage structure:
- Captures legal business name, jurisdiction of incorporation, entity type (LLC, Corporation, Partnership), registration number, and tax ID.
- Identifies authorized representatives (managing members, corporate officers) with contact details.
- Prepares beneficial ownership structures for phased rollout.
