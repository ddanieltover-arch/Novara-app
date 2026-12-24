/**
 * Novara Financial — Extracted Email Brand Kit
 * Source: src/index.css, PublicSiteLayout.tsx, src/i18n/marketingTranslations.ts
 * Confirm with owner before enabling live production sending.
 */

export const EMAIL_BRAND = {
  name: 'Novara Financial',
  shortName: 'Novara',
  tagline: 'Your World. Your Money. Your Future.',
  tone: 'Clear, calm, institutional, and concise — never hype or fake urgency.',
  colors: {
    primary: '#064e3b',       // emerald-900
    primaryHover: '#022c22',  // emerald-950
    accentSoft: '#ecfdf5',    // emerald-50
    accentBorder: '#a7f3d0',  // emerald-200
    background: '#f8fafc',    // slate-50
    surface: '#ffffff',       // white
    surfaceDark: '#0f172a',   // slate-900
    text: '#0f172a',          // slate-900
    heading: '#020617',       // slate-950
    muted: '#64748b',         // slate-500
    border: '#e2e8f0',        // slate-200
    danger: '#be123c',        // rose-700
    dangerSoft: '#fff1f2',    // rose-50
  },
  fonts: {
    display: '"Fraunces", Georgia, "Times New Roman", serif',
    body: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    mono: '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  },
  radii: {
    card: '14px',
    button: '8px',
    badge: '6px',
  },
  logo: {
    // Provide a hosted 2x PNG URL once deployed (SVG is stripped by many email clients)
    pngUrl: '' as string,
    alt: 'Novara Financial',
    width: 128,
    height: 32,
  },
  footer: {
    address: 'www.novarafinance.org · support@novarafinance.org',
    supportEmailPlaceholder: 'support@novarafinance.org',
    websiteUrl: 'https://www.novarafinance.org',
    websiteDisplay: 'www.novarafinance.org',
    websitePath: '/',
    privacyPath: '/#/security',
    supportPath: '/#/contact',
  },
  supportedCurrencies: ['USD', 'BRL', 'XAF'],
  locales: ['en', 'pt', 'fr'] as const,
} as const;
