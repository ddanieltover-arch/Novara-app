# Novara Financial — Rule-Based Eligibility Engine
**Stage 1, Prompt 04 — Eligibility Evaluation Framework**

## 1. Evaluation Philosophy
The eligibility engine evaluates customer onboarding applications against six deterministic, rule-based criteria before permitting submission for compliance review:
1. **Market Operational Status**: Confirms whether the selected market is launched or accepting sandbox applications.
2. **Customer Type Availability**: Ensures the selected classification (`INDIVIDUAL` vs `BUSINESS`) is activated in the market.
3. **Statutory Age of Majority**: Computes exact legal age from date-of-birth against market thresholds (18 years for US and BR; 21 years for CM).
4. **Mandatory Profile Completeness**: Verifies required fields (legal names, residential address, postal code, nationality).
5. **Contact Channel Verification**: Validates that customer email has completed electronic verification.
6. **Simulated Identity Verification Status**: Checks that at least one primary identification document has reached `APPROVED` status.

## 2. Decision Logic Matrix

| Criterion | Rule Logic | Failure Notice |
|-----------|------------|----------------|
| **Market Status** | `market.status === 'LAUNCH_READY' \|\| 'EXPANSION_PREVIEW'` | "Selected market is not currently accepting applications" |
| **Customer Type** | `customerType === 'INDIVIDUAL' \|\| 'BUSINESS'` | "Business accounts are scheduled for phased rollout" |
| **Legal Majority** | `calculateAge(dob) >= market.legalAgeMajority` | "Applicant must meet minimum legal age of majority ({age} in {market})" |
| **Profile Completeness** | `firstName && lastName && dob && address.street && address.city` | "Profile is incomplete. Please complete step 3" |
| **Email Verification** | `user.isEmailVerified === true` | "Primary email address must be verified prior to onboarding" |
| **KYC Approval** | `requirements.some(r => r.status === 'APPROVED')` | "Identity verification document has not been verified" |

## 3. Disclaimers & Non-Credit Determination
The eligibility assessment:
- Evaluates compliance onboarding readiness only.
- Does **not** perform credit scoring, debt analysis, or underwrite lending products.
- Does not guarantee banking account opening, which remains subject to final compliance review sign-off.
