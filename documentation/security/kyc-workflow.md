# Novara Financial — KYC Workflow & Verification Security
**Stage 1, Prompt 04 — Compliance & Identity Verification Guide**

## 1. Compliance Architecture Principles
1. **Simulation-First Boundary**: Novara Financial strictly simulates KYC verification workflows in development. No real customer PII, biometric scans, or live government identity documents are ever uploaded, processed, or retained.
2. **Deterministic State Transitions**: Verification items transition through explicit lifecycle states (`NOT_STARTED` -> `PENDING` -> `UNDER_REVIEW` -> `APPROVED` / `REJECTED` / `ADDITIONAL_INFORMATION_REQUIRED`).
3. **Immutable Audit History**: Every state change writes an audit record in `OnboardingStatusHistory`, linking the prior status, new status, actor identity, timestamp, and review rationale.
4. **Least-Privilege Review Authority**: Ordinary customers cannot self-approve or review their applications. Review endpoints (`/api/v1/onboarding/applications/:id/review`) enforce role guards restricting execution to `COMPLIANCE_OFFICER` and `SUPER_ADMIN`.

## 2. Verification Tiers & Account Limits

| Tier | Designation | Required Verification | Daily Transaction Limit | Capabilities |
|------|-------------|-----------------------|-------------------------|--------------|
| **Tier 0** | Unverified / Draft | Email confirmation only | $0 (Transfers blocked) | Application draft editing |
| **Tier 1** | Basic Wallet | Government photo ID verified | $1,000 USD | Digital wallet, peer transfers |
| **Tier 2** | Enhanced Banking | Photo ID + Proof of Address | $10,000 USD | Fedwire / ACH clearing, virtual cards |
| **Tier 3** | Full Commercial | Photo ID + Address + Entity Docs | $100,000+ USD | Merchant acquiring, multi-currency FX |

## 3. Simulated Document References
To prevent exposure to actual identification documents, the simulated vault generates structured metadata references:
```json
{
  "documentType": "PASSPORT",
  "documentNumberMasked": "P****4819",
  "issuingCountry": "US",
  "storageReference": "sim-vault://us/passport-17bfc362-97ef-4710-b4f7-c66f2fa22321.mock",
  "mimeType": "application/pdf"
}
```
All numbers are masked before database persistence, protecting against database dumping vulnerabilities.
