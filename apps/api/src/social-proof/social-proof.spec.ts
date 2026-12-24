/**
 * Novara Financial — Social Proof Truthfulness, Privacy & k-Anonymity Tests
 */

import {
  filterAndSerializeOrders,
  resolveLocationLabel,
  loadSocialProofConfig,
  socialProofService,
  type RawOrderCandidate,
} from './social-proof.service.ts';

const FORBIDDEN_KEYS = new Set([
  'email', 'phone', 'phoneNumber', 'name', 'firstName', 'lastName',
  'address', 'street', 'postalCode', 'zip', 'orderId', 'customerId',
  'userId', 'ip', 'ipAddress', 'placedAt', 'exactTimestamp', 'paymentDetails',
]);

function makeCandidate(overrides: Partial<RawOrderCandidate> = {}): RawOrderCandidate {
  return {
    status: 'completed',
    paymentStatus: 'paid',
    isTest: false,
    isFraudFlagged: false,
    isManualReview: false,
    isInternalOrStaff: false,
    isRefunded: false,
    isPartiallyRefunded: false,
    isChargeback: false,
    optedOutOfNotices: false,
    placedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
    productId: 'prod-1',
    productName: 'Sample Retail Item',
    productImage: '/img/sample.png',
    productUrl: '/products/sample',
    productKind: 'retail',
    productCategory: 'apparel',
    isPublished: true,
    isVisible: true,
    isInStock: true,
    shippingCountryCode: 'US',
    shippingState: 'Texas',
    shippingCity: 'Austin',
    ...overrides,
  };
}

export async function runSocialProofVerification() {
  const results: Array<{ check: string; passed: boolean; detail: string }> = [];
  const baseConfig = loadSocialProofConfig();

  // 1. Default config excludes financial services and disables purchase notices when 0 orders exist
  const emptyFeed = filterAndSerializeOrders([], {
    ...baseConfig,
    productKindsEnabled: { retail: true, wholesale: true, promo: true },
    excludeCategories: ['financial-services'],
  });
  results.push({
    check: 'Zero orders emit zero purchase notices',
    passed: emptyFeed.length === 0,
    detail: `items=${emptyFeed.length}`,
  });

  // 2. Excludes unpaid, refunded, test, fraud, opted-out, and sensitive categories
  const mixed: RawOrderCandidate[] = [
    makeCandidate({ productId: 'p-unpaid', paymentStatus: 'unpaid' }),
    makeCandidate({ productId: 'p-refunded', isRefunded: true }),
    makeCandidate({ productId: 'p-partial', isPartiallyRefunded: true }),
    makeCandidate({ productId: 'p-test', isTest: true }),
    makeCandidate({ productId: 'p-fraud', isFraudFlagged: true }),
    makeCandidate({ productId: 'p-optout', optedOutOfNotices: true }),
    makeCandidate({ productId: 'p-fin', productCategory: 'financial-services' }),
    makeCandidate({ productId: 'p-recent', placedAt: new Date(Date.now() - 5 * 60 * 1000) }),
    // Valid orders
    ...Array.from({ length: 5 }, (_, idx) =>
      makeCandidate({ productId: `p-ok-${idx}`, productName: `Item ${idx}`, productUrl: `/products/item-${idx}` }),
    ),
  ];

  const filtered = filterAndSerializeOrders(mixed, {
    ...baseConfig,
    productKindsEnabled: { retail: true, wholesale: false, promo: false },
    excludeCategories: ['financial-services'],
    minOrdersToEnablePurchases: 5,
    kThreshold: 3,
  });

  const leakedForbidden = filtered.some((item) =>
    Object.keys(item).some((k) => FORBIDDEN_KEYS.has(k)),
  );
  const leakedBadProduct = filtered.some((item) => !item.productId.startsWith('p-ok-'));

  results.push({
    check: 'Excludes invalid, opted-out, too-recent & sensitive orders',
    passed: filtered.length === 5 && !leakedBadProduct,
    detail: `kept=${filtered.length}, leakedBad=${leakedBadProduct}`,
  });

  results.push({
    check: 'Serialized payload contains zero PII or IDs',
    passed: !leakedForbidden && filtered.every((i) => i.locationLabel === 'Texas'),
    detail: `piiKeyFound=${leakedForbidden}`,
  });

  // 3. k-anonymity broadening: city -> state -> country -> null
  const kCfg = { kThreshold: 3, locationGranularityByCountry: { US: 'state', GB: 'city_or_region', EU: 'country', DEFAULT: 'country' } };
  const gbCity = resolveLocationLabel({ countryCode: 'GB', state: 'England', city: 'London' }, { city: 3, state: 5, country: 10 }, kCfg);
  const gbBroaden = resolveLocationLabel({ countryCode: 'GB', state: 'England', city: 'Bath' }, { city: 1, state: 3, country: 10 }, kCfg);
  const gbCountry = resolveLocationLabel({ countryCode: 'GB', state: 'Wales', city: 'Cardiff' }, { city: 1, state: 1, country: 4 }, kCfg);
  const gbOmit = resolveLocationLabel({ countryCode: 'GB', state: 'Wales', city: 'Cardiff' }, { city: 1, state: 1, country: 2 }, kCfg);

  results.push({
    check: 'k-anonymity location broadening works',
    passed: gbCity === 'London' && gbBroaden === 'England' && gbCountry === 'United Kingdom' && gbOmit === null,
    detail: `city=${gbCity}, state=${gbBroaden}, country=${gbCountry}, omit=${String(gbOmit)}`,
  });

  // 4. Kill switch disables public feed immediately
  const prevKill = process.env.SOCIAL_PROOF_ENABLED;
  process.env.SOCIAL_PROOF_ENABLED = 'false';
  socialProofService.clearCacheForTesting();
  const killedFeed = await socialProofService.getPublicFeed();
  if (prevKill === undefined) delete process.env.SOCIAL_PROOF_ENABLED;
  else process.env.SOCIAL_PROOF_ENABLED = prevKill;
  socialProofService.clearCacheForTesting();

  results.push({
    check: 'Kill switch SOCIAL_PROOF_ENABLED=false disables feed',
    passed: killedFeed.enabled === false && killedFeed.items.length === 0 && killedFeed.source === 'disabled',
    detail: `enabled=${killedFeed.enabled}, source=${killedFeed.source}, items=${killedFeed.items.length}`,
  });

  return results;
}
