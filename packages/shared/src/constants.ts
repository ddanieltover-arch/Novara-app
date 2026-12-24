export const BRAND = {
  name: 'Novara Financial',
  tagline: 'Your World. Your Money. Your Future.',
  version: '0.1.0-alpha.1',
  website: 'https://www.novarafinance.org',
  websiteDisplay: 'www.novarafinance.org',
  supportEmail: 'support@novarafinance.org',
} as const;

export const MARKETS = {
  US: {
    code: 'US',
    name: 'United States',
    primaryCurrency: 'USD',
    dialCode: '+1',
  },
  BRAZIL: {
    code: 'BR',
    name: 'Brazil',
    primaryCurrency: 'BRL',
    dialCode: '+55',
  },
  CAMEROON: {
    code: 'CM',
    name: 'Cameroon',
    primaryCurrency: 'XAF',
    dialCode: '+237',
  },
} as const;
