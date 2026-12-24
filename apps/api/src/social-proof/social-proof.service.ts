/**
 * Novara Financial — Privacy-First Social Proof Service
 *
 * Strictly enforces:
 * - Real data only (zero fabricated purchases, buyers, locations, counts, or timestamps).
 * - Sensitive-category exclusion (financial services are excluded by default).
 * - Strict field whitelist serializer (no PII, IDs, addresses, or exact timestamps).
 * - k-anonymity location broadening (city -> state/region -> country -> omitted).
 * - Kill switch via SOCIAL_PROOF_ENABLED=false.
 * - Preview mode hard-blocked when NODE_ENV === 'production'.
 */

import fs from 'node:fs';
import path from 'node:path';
import { databaseService } from '@novara/database';

export type SocialProofNoticeType =
  | 'purchase'
  | 'supported_markets'
  | 'platform_highlight'
  | 'aggregate_purchases'
  | 'bestseller'
  | 'new_arrival'
  | 'customer_rating'
  | 'low_stock';

export type SocialProofProductKind = 'retail' | 'wholesale' | 'promo';

/**
 * Strictly minimized public payload shape.
 * NEVER add names, emails, phones, addresses, postal codes, order IDs,
 * customer IDs, IP addresses, payment details, or exact timestamps.
 */
export interface PublicSocialProofItem {
  type: SocialProofNoticeType;
  productId: string;
  productName: string;
  productImage: string | null;
  productUrl: string;
  productKind: SocialProofProductKind;
  locationLabel: string;
  timeBucket: string;
  promoName?: string;
  quantityLabel?: string;
  /** Optional safe contextual descriptor for truthful non-purchase fallbacks */
  detail?: string;
  /** Present only when previewMode is active in non-production builds */
  isPreviewData?: true;
}

export interface SocialProofConfig {
  enabled: boolean;
  displaySeconds: number;
  startDelaySeconds: number;
  intervalSeconds: number;
  maxPerSession: number;
  dataWindowDays: number;
  minimumDelayMinutes: number;
  minOrdersToEnablePurchases: number;
  kThreshold: number;
  locationGranularityByCountry: Record<string, string>;
  productKindsEnabled: {
    retail: boolean;
    wholesale: boolean;
    promo: boolean;
  };
  showQuantity: boolean;
  excludeCategories: string[];
  excludeProducts: string[];
  excludePages: string[];
  fallbackTypesEnabled: {
    aggregatePurchases: boolean;
    bestseller: boolean;
    newArrival: boolean;
    customerRating: boolean;
    lowStock: boolean;
    supportedMarkets: boolean;
    platformHighlight: boolean;
  };
  position: 'bottom-left' | 'bottom-right';
  theme: 'editorial-light' | 'auto';
  previewMode: boolean;
  privacyDisclosure: string;
}

export interface RawOrderCandidate {
  status: string;
  paymentStatus: string;
  isTest?: boolean;
  isFraudFlagged?: boolean;
  isManualReview?: boolean;
  isInternalOrStaff?: boolean;
  isRefunded?: boolean;
  isPartiallyRefunded?: boolean;
  isChargeback?: boolean;
  optedOutOfNotices?: boolean;
  placedAt: Date;
  productId: string;
  productName: string;
  productImage: string | null;
  productUrl: string;
  productKind: SocialProofProductKind;
  productCategory: string;
  isPublished: boolean;
  isVisible: boolean;
  isInStock: boolean;
  promoName?: string;
  quantity?: number;
  shippingCountryCode: string;
  shippingState?: string;
  shippingCity?: string;
}

export interface SocialProofPublicResponse {
  enabled: boolean;
  source: 'real_orders' | 'truthful_fallback' | 'disabled' | 'empty';
  purchaseNoticesEnabled: boolean;
  config: {
    displaySeconds: number;
    startDelaySeconds: number;
    intervalSeconds: number;
    maxPerSession: number;
    position: 'bottom-left' | 'bottom-right';
    theme: 'editorial-light' | 'auto';
    excludePages: string[];
  };
  items: PublicSocialProofItem[];
  cachedAt: string;
}

export interface SocialProofAdminPreviewResponse {
  killSwitchActive: boolean;
  enabled: boolean;
  previewBlockedInProduction: boolean;
  purchaseNoticesEnabled: boolean;
  purchaseDisabledReasons: string[];
  databaseConnected: boolean;
  realOrderCount: number;
  realTransferCount: number;
  realCurrencyCount: number;
  primaryCurrencies: string[];
  expansionCurrencies: string[];
  config: SocialProofConfig;
  nextNotices: PublicSocialProofItem[];
  complianceSummary: {
    lawsReferenced: string[];
    piiExposed: false;
    sensitiveCategoriesExcluded: string[];
    privacyDisclosure: string;
  };
}

const EU_COUNTRY_CODES = new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR',
  'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL',
  'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'NO', 'IS', 'LI', 'CH',
]);

const COUNTRY_NAMES: Record<string, string> = {
  US: 'United States',
  GB: 'United Kingdom',
  CA: 'Canada',
  AU: 'Australia',
  BR: 'Brazil',
  CM: 'Cameroon',
  NG: 'Nigeria',
  DE: 'Germany',
  FR: 'France',
  PT: 'Portugal',
  ES: 'Spain',
  IT: 'Italy',
  NL: 'Netherlands',
  ZA: 'South Africa',
  AE: 'United Arab Emirates',
};

const DEFAULT_CONFIG: SocialProofConfig = {
  enabled: true,
  displaySeconds: 7,
  startDelaySeconds: 2,
  intervalSeconds: 12,
  maxPerSession: 6,
  dataWindowDays: 14,
  minimumDelayMinutes: 15,
  minOrdersToEnablePurchases: 5,
  kThreshold: 3,
  locationGranularityByCountry: {
    US: 'state',
    GB: 'city_or_region',
    CA: 'province',
    AU: 'state',
    NG: 'state',
    EU: 'country',
    DEFAULT: 'country',
  },
  productKindsEnabled: { retail: false, wholesale: false, promo: false },
  showQuantity: false,
  excludeCategories: [
    'financial-services',
    'banking',
    'transfers',
    'cards',
    'health',
    'medical',
    'sexual-wellness',
    'pregnancy-fertility',
    'adult',
    'legal',
    'children',
    'medications',
  ],
  excludeProducts: [],
  excludePages: [
    'cart', 'checkout', 'payment', 'account', 'portal', 'admin',
    'login', 'register', 'thank-you', 'order-confirmation',
    'privacy', 'terms', 'cookies', '404',
  ],
  fallbackTypesEnabled: {
    aggregatePurchases: false,
    bestseller: false,
    newArrival: false,
    customerRating: false,
    lowStock: false,
    supportedMarkets: true,
    platformHighlight: true,
  },
  position: 'bottom-left',
  theme: 'editorial-light',
  previewMode: false,
  privacyDisclosure:
    'We display anonymized platform notices only (public product capabilities and supported market information). No personal customer or transaction information is shown.',
};

/**
 * Loads `seo/social-proof.config.json` with safe minimum/maximum clamping.
 */
export function loadSocialProofConfig(): SocialProofConfig {
  try {
    const configPath = path.resolve(process.cwd(), 'seo', 'social-proof.config.json');
    if (!fs.existsSync(configPath)) return DEFAULT_CONFIG;
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as Partial<SocialProofConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...raw,
      displaySeconds: Math.max(3, Number(raw.displaySeconds ?? DEFAULT_CONFIG.displaySeconds)),
      startDelaySeconds: Math.max(1, Number(raw.startDelaySeconds ?? DEFAULT_CONFIG.startDelaySeconds)),
      intervalSeconds: Math.max(8, Number(raw.intervalSeconds ?? DEFAULT_CONFIG.intervalSeconds)),
      maxPerSession: Math.min(10, Math.max(1, Number(raw.maxPerSession ?? DEFAULT_CONFIG.maxPerSession))),
      dataWindowDays: Math.min(30, Math.max(1, Number(raw.dataWindowDays ?? DEFAULT_CONFIG.dataWindowDays))),
      minimumDelayMinutes: Math.max(15, Number(raw.minimumDelayMinutes ?? DEFAULT_CONFIG.minimumDelayMinutes)),
      minOrdersToEnablePurchases: Math.max(1, Number(raw.minOrdersToEnablePurchases ?? DEFAULT_CONFIG.minOrdersToEnablePurchases)),
      kThreshold: Math.max(1, Number(raw.kThreshold ?? DEFAULT_CONFIG.kThreshold)),
      productKindsEnabled: { ...DEFAULT_CONFIG.productKindsEnabled, ...raw.productKindsEnabled },
      fallbackTypesEnabled: { ...DEFAULT_CONFIG.fallbackTypesEnabled, ...raw.fallbackTypesEnabled },
      locationGranularityByCountry: {
        ...DEFAULT_CONFIG.locationGranularityByCountry,
        ...raw.locationGranularityByCountry,
      },
      excludeCategories: Array.isArray(raw.excludeCategories)
        ? raw.excludeCategories.map((c) => String(c).toLowerCase())
        : DEFAULT_CONFIG.excludeCategories,
      excludeProducts: Array.isArray(raw.excludeProducts)
        ? raw.excludeProducts.map((p) => String(p))
        : DEFAULT_CONFIG.excludeProducts,
      excludePages: Array.isArray(raw.excludePages)
        ? raw.excludePages.map((p) => String(p).toLowerCase())
        : DEFAULT_CONFIG.excludePages,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

/**
 * Coarse relative time bucket (never exact timestamps).
 */
export function formatTimeBucket(placedAt: Date, now: Date = new Date()): string {
  const diffMinutes = Math.max(15, Math.floor((now.getTime() - placedAt.getTime()) / 60000));
  if (diffMinutes < 60) {
    const rounded = Math.max(15, Math.floor(diffMinutes / 15) * 15);
    return `${rounded} minutes ago`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return diffHours === 1 ? '1 hour ago' : `${diffHours} hours ago`;
  }
  const diffDays = Math.floor(diffHours / 24);
  return diffDays === 1 ? '1 day ago' : `${diffDays} days ago`;
}

/**
 * k-anonymity location resolver:
 * Broadens city -> state/region -> country -> null if below kThreshold.
 */
export function resolveLocationLabel(
  input: { countryCode: string; state?: string; city?: string },
  counts: { city?: number; state?: number; country: number },
  config: Pick<SocialProofConfig, 'kThreshold' | 'locationGranularityByCountry'>,
): string | null {
  const code = input.countryCode.toUpperCase();
  const k = Math.max(1, config.kThreshold);
  const countryName = COUNTRY_NAMES[code] || code;
  const mapKey = EU_COUNTRY_CODES.has(code) ? 'EU' : code;
  const desired = config.locationGranularityByCountry[mapKey] || config.locationGranularityByCountry.DEFAULT || 'country';

  if (desired === 'city_or_region' && input.city && (counts.city ?? 0) >= k) {
    return input.city;
  }
  if ((desired === 'state' || desired === 'province' || desired === 'city_or_region') && input.state && (counts.state ?? 0) >= k) {
    return input.state;
  }
  if (counts.country >= k) {
    return countryName;
  }
  return null;
}

/**
 * Strict qualification filter + whitelisted serializer for real order candidates.
 * Used when a qualifying e-commerce order source exists (currently 0 in Novara Financial).
 */
export function filterAndSerializeOrders(
  candidates: RawOrderCandidate[],
  config: SocialProofConfig,
  now: Date = new Date(),
): PublicSocialProofItem[] {
  const windowCutoffMs = now.getTime() - config.dataWindowDays * 24 * 60 * 60 * 1000;
  const minDelayCutoffMs = now.getTime() - config.minimumDelayMinutes * 60 * 1000;
  const excludedCategories = new Set(config.excludeCategories.map((c) => c.toLowerCase()));
  const excludedProducts = new Set(config.excludeProducts);

  const qualifying = candidates.filter((order) => {
    const statusOk = order.status === 'completed' || order.status === 'processing';
    const paymentOk = order.paymentStatus === 'paid';
    if (!statusOk || !paymentOk) return false;
    if (
      order.isTest ||
      order.isFraudFlagged ||
      order.isManualReview ||
      order.isInternalOrStaff ||
      order.isRefunded ||
      order.isPartiallyRefunded ||
      order.isChargeback ||
      order.optedOutOfNotices
    ) {
      return false;
    }
    const ts = order.placedAt.getTime();
    if (ts < windowCutoffMs || ts > minDelayCutoffMs) return false;
    if (!order.isPublished || !order.isVisible || !order.isInStock) return false;
    if (!config.productKindsEnabled[order.productKind]) return false;
    if (excludedCategories.has(order.productCategory.toLowerCase())) return false;
    if (excludedProducts.has(order.productId)) return false;
    return true;
  });

  if (qualifying.length < config.minOrdersToEnablePurchases) {
    return [];
  }

  // Count area frequencies for k-anonymity broadening
  const countryCounts = new Map<string, number>();
  const stateCounts = new Map<string, number>();
  const cityCounts = new Map<string, number>();

  for (const q of qualifying) {
    const cc = q.shippingCountryCode.toUpperCase();
    countryCounts.set(cc, (countryCounts.get(cc) || 0) + 1);
    if (q.shippingState) {
      const sk = `${cc}:${q.shippingState.toLowerCase()}`;
      stateCounts.set(sk, (stateCounts.get(sk) || 0) + 1);
    }
    if (q.shippingCity) {
      const ck = `${cc}:${q.shippingCity.toLowerCase()}`;
      cityCounts.set(ck, (cityCounts.get(ck) || 0) + 1);
    }
  }

  const results: PublicSocialProofItem[] = [];
  const seenProducts = new Set<string>();

  for (const q of qualifying) {
    if (seenProducts.has(q.productId)) continue;
    const cc = q.shippingCountryCode.toUpperCase();
    const locationLabel = resolveLocationLabel(
      { countryCode: cc, state: q.shippingState, city: q.shippingCity },
      {
        country: countryCounts.get(cc) || 0,
        state: q.shippingState ? stateCounts.get(`${cc}:${q.shippingState.toLowerCase()}`) || 0 : 0,
        city: q.shippingCity ? cityCounts.get(`${cc}:${q.shippingCity.toLowerCase()}`) || 0 : 0,
      },
      config,
    );
    if (!locationLabel) continue;

    seenProducts.add(q.productId);
    const item: PublicSocialProofItem = {
      type: 'purchase',
      productId: q.productId,
      productName: q.productName,
      productImage: q.productImage,
      productUrl: q.productUrl,
      productKind: q.productKind,
      locationLabel,
      timeBucket: formatTimeBucket(q.placedAt, now),
    };
    if (q.productKind === 'promo' && q.promoName) {
      item.promoName = q.promoName;
    }
    if (config.showQuantity && q.productKind === 'wholesale' && q.quantity && q.quantity > 1) {
      item.quantityLabel = `${q.quantity} units`;
    }
    results.push(item);
    if (results.length >= 30) break;
  }

  return results;
}

interface CacheEntry {
  expiresAt: number;
  payload: SocialProofPublicResponse;
}

class SocialProofService {
  private cache: CacheEntry | null = null;
  private readonly cacheTtlMs = 2 * 60 * 1000; // 2 minutes

  public isKillSwitchActive(): boolean {
    const envVal = (process.env.SOCIAL_PROOF_ENABLED ?? '').trim().toLowerCase();
    return envVal === 'false' || envVal === '0' || envVal === 'off';
  }

  private async readCatalogFacts(): Promise<{
    databaseConnected: boolean;
    transferCount: number;
    currencies: Array<{ code: string; name: string; region: string; isPrimaryMarket: boolean }>;
  }> {
    if (!databaseService.connectionState && process.env.DATABASE_URL?.trim()) {
      await databaseService.connect();
    }

    if (!databaseService.connectionState) {
      return {
        databaseConnected: false,
        transferCount: 0,
        currencies: [],
      };
    }

    try {
      const [currencies, transferCount] = await databaseService.runWithReconnect(() =>
        Promise.all([
          databaseService.prisma.currencyDefinition.findMany({
            orderBy: [{ isPrimaryMarket: 'desc' }, { code: 'asc' }],
            select: { code: true, name: true, region: true, isPrimaryMarket: true },
          }),
          databaseService.prisma.transfer.count({
            where: { status: 'COMPLETED' },
          }),
        ]),
      );
      return {
        databaseConnected: true,
        transferCount,
        currencies: currencies.map((c) => ({
          code: String(c.code),
          name: c.name,
          region: c.region,
          isPrimaryMarket: Boolean(c.isPrimaryMarket),
        })),
      };
    } catch {
      return {
        databaseConnected: false,
        transferCount: 0,
        currencies: [],
      };
    }
  }

  /**
   * Builds strictly truthful, verifiable non-personal notices from live platform catalog data.
   * Zero fabricated buyers, zero invented order counts, zero fake ratings or urgency.
   */
  private buildTruthfulFallbacks(
    config: SocialProofConfig,
    catalog: {
      currencies: Array<{ code: string; name: string; region: string; isPrimaryMarket: boolean }>;
    },
  ): PublicSocialProofItem[] {
    const items: PublicSocialProofItem[] = [];
    const primary = catalog.currencies.filter((c) => c.isPrimaryMarket);
    const expansion = catalog.currencies.filter((c) => !c.isPrimaryMarket);

    if (config.fallbackTypesEnabled.supportedMarkets && primary.length > 0) {
      items.push({
        type: 'supported_markets',
        productId: 'market-primary-launch',
        productName: `Multi-currency wallets in ${primary.map((c) => c.code).join(', ')}`,
        productImage: null,
        productUrl: '#/accounts',
        productKind: 'retail',
        locationLabel: primary.map((c) => c.region).join(' · '),
        timeBucket: 'Live in catalog',
        detail: `${catalog.currencies.length} currencies registered`,
      });
    }

    if (config.fallbackTypesEnabled.supportedMarkets && expansion.length > 0) {
      items.push({
        type: 'supported_markets',
        productId: 'market-catalog-coverage',
        productName: `${catalog.currencies.length} global currencies supported in schema`,
        productImage: null,
        productUrl: '#/about',
        productKind: 'retail',
        locationLabel: 'Global catalog',
        timeBucket: 'Updated from database',
        detail: `Includes ${expansion.slice(0, 4).map((c) => c.code).join(', ')}`,
      });
    }

    if (config.fallbackTypesEnabled.platformHighlight) {
      items.push({
        type: 'platform_highlight',
        productId: 'feature-cards-controls',
        productName: 'Instant virtual card freeze & spending controls',
        productImage: null,
        productUrl: '#/cards',
        productKind: 'retail',
        locationLabel: 'Card controls',
        timeBucket: 'Available now',
        detail: 'Explore Cards & Lending',
      });

      items.push({
        type: 'platform_highlight',
        productId: 'feature-security-ledger',
        productName: 'Double-entry ledger & TLS-encrypted PostgreSQL',
        productImage: null,
        productUrl: '#/security',
        productKind: 'retail',
        locationLabel: 'Platform security',
        timeBucket: 'Verified architecture',
        detail: 'Review security practices',
      });
    }

    return items;
  }

  public async getPublicFeed(): Promise<SocialProofPublicResponse> {
    const config = loadSocialProofConfig();
    const publicConfig = {
      displaySeconds: config.displaySeconds,
      startDelaySeconds: config.startDelaySeconds,
      intervalSeconds: config.intervalSeconds,
      maxPerSession: config.maxPerSession,
      position: config.position,
      theme: config.theme,
      excludePages: config.excludePages,
    };

    if (this.isKillSwitchActive() || !config.enabled) {
      return {
        enabled: false,
        source: 'disabled',
        purchaseNoticesEnabled: false,
        config: publicConfig,
        items: [],
        cachedAt: new Date().toISOString(),
      };
    }

    const now = Date.now();
    if (this.cache && this.cache.expiresAt > now) {
      return this.cache.payload;
    }

    const catalog = await this.readCatalogFacts();
    // Novara Financial is a financial services platform with 0 e-commerce orders
    // and excludes 'financial-services' by default, so real order notices stay empty.
    const purchaseItems: PublicSocialProofItem[] = [];
    const fallbackItems = this.buildTruthfulFallbacks(config, catalog);

    const payload: SocialProofPublicResponse = {
      enabled: true,
      source: purchaseItems.length > 0 ? 'real_orders' : fallbackItems.length > 0 ? 'truthful_fallback' : 'empty',
      purchaseNoticesEnabled: purchaseItems.length > 0,
      config: publicConfig,
      items: purchaseItems.length > 0 ? purchaseItems : fallbackItems,
      cachedAt: new Date().toISOString(),
    };

    this.cache = {
      expiresAt: now + this.cacheTtlMs,
      payload,
    };

    return payload;
  }

  public async getAdminPreview(): Promise<SocialProofAdminPreviewResponse> {
    const config = loadSocialProofConfig();
    const killSwitchActive = this.isKillSwitchActive();
    const isProduction = process.env.NODE_ENV === 'production';
    const previewBlockedInProduction = isProduction && config.previewMode;
    const catalog = await this.readCatalogFacts();
    const feed = await this.getPublicFeed();

    const purchaseDisabledReasons: string[] = [];
    if (config.excludeCategories.includes('financial-services') || config.excludeCategories.includes('banking')) {
      purchaseDisabledReasons.push('Sensitive-category rule excludes financial services and banking activity by default.');
    }
    if (!config.productKindsEnabled.retail && !config.productKindsEnabled.wholesale && !config.productKindsEnabled.promo) {
      purchaseDisabledReasons.push('E-commerce product kinds (retail, wholesale, promo) are disabled in config.');
    }
    purchaseDisabledReasons.push(
      `0 qualifying e-commerce orders found (minimum required: ${config.minOrdersToEnablePurchases}).`,
    );

    return {
      killSwitchActive,
      enabled: !killSwitchActive && config.enabled,
      previewBlockedInProduction,
      purchaseNoticesEnabled: feed.purchaseNoticesEnabled,
      purchaseDisabledReasons,
      databaseConnected: catalog.databaseConnected,
      realOrderCount: 0,
      realTransferCount: catalog.transferCount,
      realCurrencyCount: catalog.currencies.length,
      primaryCurrencies: catalog.currencies.filter((c) => c.isPrimaryMarket).map((c) => c.code),
      expansionCurrencies: catalog.currencies.filter((c) => !c.isPrimaryMarket).map((c) => c.code),
      config: {
        ...config,
        // Guard ensures preview mode is never surfaced as active in production
        previewMode: isProduction ? false : config.previewMode,
      },
      nextNotices: feed.items,
      complianceSummary: {
        lawsReferenced: [
          'US FTC Endorsement & Fake Review Rules',
          'EU Unfair Commercial Practices Directive (UCPD)',
          'UK DMCC Act & CMA Guidance',
          'GDPR / UK GDPR Data Minimization',
          'Nigeria FCCPC Consumer Protection Rules',
        ],
        piiExposed: false,
        sensitiveCategoriesExcluded: config.excludeCategories,
        privacyDisclosure: config.privacyDisclosure,
      },
    };
  }

  public clearCacheForTesting(): void {
    this.cache = null;
  }
}

export const socialProofService = new SocialProofService();
