# Novara Financial — Multi-Market Regulatory Configuration
**Stage 1, Prompt 04 — Market Rules & Localization Engine**

## 1. Overview
Financial regulatory requirements vary significantly across international jurisdictions. Rather than assuming monolithic US rules apply globally, Novara Financial implements a configurable market registry defining:
- Legal age of majority.
- Accepted identity document types.
- National tax identification structures.
- Clearing systems and regulatory oversight bodies.

## 2. Jurisdictional Specifications

### United States (US) — Active Launch Market
- **Status**: `LAUNCH_READY`
- **Primary Currency**: `USD` (Minor units: 2)
- **Legal Age of Majority**: 18 years
- **Primary Identification**: US Passport, Driver's License, State Identification Card
- **Tax Identifier**: SSN / ITIN (9 digits, masked)
- **Regulatory Framework**: FinCEN / Bank Secrecy Act / USA PATRIOT Act / FDIC Pass-Through
- **Clearing Rails**: ACH, Fedwire, The Clearing House RTP

### Brazil (BR) — Expansion Market (Preview / Waitlist)
- **Status**: `EXPANSION_PREVIEW`
- **Primary Currency**: `BRL` (Minor units: 2)
- **Legal Age of Majority**: 18 years
- **Primary Identification**: Carteira Nacional de Habilitação (CNH), Registro Geral (RG)
- **Tax Identifier**: CPF (Cadastro de Pessoas Físicas, 11 digits, masked)
- **Regulatory Framework**: Banco Central do Brasil (BCB) / Conselho de Controle de Atividades Financeiras (COAF)
- **Clearing Rails**: Pix Instant Settlement, TED, STR

### Cameroon (CM) — CEMAC Regional Expansion
- **Status**: `EXPANSION_PREVIEW`
- **Primary Currency**: `XAF` (Minor units: 0 — non-decimal currency)
- **Legal Age of Majority**: **21 years** (*Statutory legal age of majority under national civil code*)
- **Primary Identification**: Carte Nationale d'Identité (CNI), CEMAC Biometric Passport
- **Tax Identifier**: Numéro d'Identifiant Fiscal Unique (NIU)
- **Regulatory Framework**: Commission Bancaire de l'Afrique Centrale (COBAC) / Banque des États de l'Afrique Centrale (BEAC)
- **Clearing Rails**: SYGMA (Large-value RTGS), SYSTAC (Retail clearing), GIMAC (Regional switch)
