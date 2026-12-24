import { MarketVerificationRule, PLATFORM_CURRENCIES } from '@novara/shared';

/**
 * Novara Financial — Market Verification & Regulatory Rules Catalog
 *
 * Defines country-specific verification requirements, acceptable documents,
 * minimum legal age, and service availability across launch and expansion markets.
 */

export const MARKET_VERIFICATION_RULES: Record<string, MarketVerificationRule> = {
  US: {
    marketCode: 'US',
    marketName: 'United States',
    isLaunchMarket: true,
    status: 'ACTIVE',
    supportedCurrencies: [...PLATFORM_CURRENCIES],
    legalMinimumAge: 18,
    acceptableIdDocuments: [
      {
        type: 'PASSPORT',
        label: 'U.S. Passport or Foreign Passport with U.S. Visa',
        simulatedFormat: '9 alphanumeric characters (e.g., A12345678)',
      },
      {
        type: 'DRIVERS_LICENSE',
        label: 'State Driver’s License or State ID',
        simulatedFormat: 'State-issued alphanumeric identifier',
      },
      {
        type: 'PROOF_OF_ADDRESS',
        label: 'Utility Bill or Bank Statement (< 90 days)',
        simulatedFormat: 'Address match verification document',
      },
    ],
    requiresProofOfAddress: true,
    requiresTaxId: true,
    taxIdLabel: 'Social Security Number (SSN - Last 4 simulated)',
    availableServices: [
      'PERSONAL_WALLET_USD',
      'DOMESTIC_ACH_TRANSFER',
      'CROSS_BORDER_REMITTANCE',
      'VIRTUAL_DEBIT_CARD',
      'MULTI_CURRENCY_HOLDING',
    ],
    regulatoryNotice:
      'USA PATRIOT Act and FinCEN Customer Due Diligence rule compliance (simulated demonstration environment).',
  },
  BR: {
    marketCode: 'BR',
    marketName: 'Brazil',
    isLaunchMarket: false,
    status: 'PREVIEW_WAITLIST',
    supportedCurrencies: [...PLATFORM_CURRENCIES],
    legalMinimumAge: 18,
    acceptableIdDocuments: [
      {
        type: 'NATIONAL_ID',
        label: 'Registro Geral (RG) or CNH (Carteira Nacional de Habilitação)',
        simulatedFormat: 'Brazilian Identity Document format',
      },
      {
        type: 'PASSPORT',
        label: 'Passaporte Brasileiro',
        simulatedFormat: '2 letters followed by 6 digits',
      },
      {
        type: 'PROOF_OF_ADDRESS',
        label: 'Comprovante de Residência (Conta de consumo)',
        simulatedFormat: 'Address match utility document',
      },
    ],
    requiresProofOfAddress: true,
    requiresTaxId: true,
    taxIdLabel: 'Cadastro de Pessoas Físicas (CPF - 11 digits simulated)',
    availableServices: [
      'PERSONAL_WALLET_BRL',
      'PIX_INSTANT_SETTLEMENT',
      'CROSS_BORDER_REMITTANCE_US_BR',
      'MULTI_CURRENCY_HOLDING',
    ],
    regulatoryNotice:
      'Banco Central do Brasil (BACEN) Resolution 4,753/2019 framework (planned expansion).',
  },
  CM: {
    marketCode: 'CM',
    marketName: 'Cameroon (CEMAC Zone)',
    isLaunchMarket: false,
    status: 'PREVIEW_WAITLIST',
    supportedCurrencies: [...PLATFORM_CURRENCIES],
    legalMinimumAge: 21, // Civil majority age under Cameroon national law
    acceptableIdDocuments: [
      {
        type: 'NATIONAL_ID',
        label: 'Carte Nationale d’Identité (CNI)',
        simulatedFormat: 'Cameroon CNI format (10-12 digits)',
      },
      {
        type: 'PASSPORT',
        label: 'Passeport de la République du Cameroun',
        simulatedFormat: 'Cameroon Passport format',
      },
      {
        type: 'PROOF_OF_ADDRESS',
        label: 'Certificat de Domicile / Facture Eneo ou Camwater',
        simulatedFormat: 'Address certification receipt',
      },
    ],
    requiresProofOfAddress: false,
    requiresTaxId: false,
    taxIdLabel: 'Numéro d’Identifiant Fiscal Unique (NIU - Optional)',
    availableServices: [
      'PERSONAL_WALLET_XAF',
      'GIMAC_CEMAC_SETTLEMENT',
      'MOBILE_MONEY_INTEROPERABILITY',
      'CROSS_BORDER_REMITTANCE',
    ],
    regulatoryNotice:
      'COBAC Regulation R-2016/01 on customer identification and AML in the CEMAC region (planned expansion).',
  },
};

export function getMarketConfig(marketCode: string): MarketVerificationRule {
  const normalized = (marketCode || 'US').toUpperCase();
  const rule = MARKET_VERIFICATION_RULES[normalized];
  if (!rule) {
    throw new Error(`Unsupported or unconfigured market: '${marketCode}'`);
  }
  return rule;
}

export function getAllMarkets(): MarketVerificationRule[] {
  return Object.values(MARKET_VERIFICATION_RULES);
}
