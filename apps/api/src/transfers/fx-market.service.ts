/**
 * Novara Financial — Live Foreign Exchange Market Feed Service
 *
 * Fetches real mid-market reference rates from open.er-api.com (no API key required),
 * caches them in memory for 10 minutes, and provides graceful fallback rates if the
 * upstream endpoint is temporarily unreachable.
 *
 * Note: Canonical server-side conversion rates in FxConversionService remain separate
 * so posted double-entry ledger conversions stay deterministic.
 */

import { Request, Response } from 'express';

export const FX_TICKER_BASE_CURRENCIES = ['USD', 'EUR', 'GBP', 'BRL', 'XAF'] as const;
export type FxTickerBaseCurrency = (typeof FX_TICKER_BASE_CURRENCIES)[number];

export interface FxTickerCurrencyMeta {
  code: string;
  name: string;
  region: string;
  decimals: number;
  defaultPerUsd: number;
}

export const GLOBAL_FX_CURRENCIES: readonly FxTickerCurrencyMeta[] = [
  { code: 'EUR', name: 'Euro', region: 'Eurozone', decimals: 4, defaultPerUsd: 0.9365 },
  { code: 'GBP', name: 'British Pound', region: 'United Kingdom', decimals: 4, defaultPerUsd: 0.7836 },
  { code: 'JPY', name: 'Japanese Yen', region: 'Japan', decimals: 2, defaultPerUsd: 161.76 },
  { code: 'CHF', name: 'Swiss Franc', region: 'Switzerland', decimals: 4, defaultPerUsd: 0.8662 },
  { code: 'CAD', name: 'Canadian Dollar', region: 'Canada', decimals: 4, defaultPerUsd: 1.4381 },
  { code: 'AUD', name: 'Australian Dollar', region: 'Australia', decimals: 4, defaultPerUsd: 1.5393 },
  { code: 'CNY', name: 'Chinese Yuan', region: 'China', decimals: 4, defaultPerUsd: 6.703 },
  { code: 'BRL', name: 'Brazilian Real', region: 'Brazil', decimals: 4, defaultPerUsd: 5.85 },
  { code: 'XAF', name: 'Central African CFA Franc', region: 'CEMAC', decimals: 2, defaultPerUsd: 615.0 },
  { code: 'AED', name: 'UAE Dirham', region: 'United Arab Emirates', decimals: 4, defaultPerUsd: 3.6725 },
  { code: 'ZAR', name: 'South African Rand', region: 'South Africa', decimals: 4, defaultPerUsd: 17.7864 },
  { code: 'NGN', name: 'Nigerian Naira', region: 'Nigeria', decimals: 2, defaultPerUsd: 1585.0 },
  { code: 'USD', name: 'US Dollar', region: 'United States', decimals: 4, defaultPerUsd: 1.0 },
] as const;

const CACHE_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 4500;
const UPSTREAM_URL = 'https://open.er-api.com/v6/latest/USD';

export interface FxTickerQuote {
  code: string;
  name: string;
  region: string;
  decimals: number;
  rate: number;
  baselineRate: number;
  inverseRate: number;
  changePct: number;
  isWalletSupported: boolean;
}

export interface FxTickerResponse {
  baseCurrency: FxTickerBaseCurrency;
  source: 'open_er_api' | 'indicative_fallback';
  sourceUpdatedAt: string;
  fetchedAt: string;
  quotes: FxTickerQuote[];
  disclaimer: string;
}

interface CachedBaseline {
  ratesPerUsd: Record<string, number>;
  source: 'open_er_api' | 'indicative_fallback';
  sourceUpdatedAt: string;
  fetchedAtMs: number;
}

const WALLET_CURRENCIES = new Set(['USD', 'BRL', 'XAF']);

function buildFallbackRates(): Record<string, number> {
  const map: Record<string, number> = {};
  for (const item of GLOBAL_FX_CURRENCIES) {
    map[item.code] = item.defaultPerUsd;
  }
  return map;
}

function resolveDecimals(base: string, quote: string, defaultDecimals: number): number {
  if (quote === 'XAF' || quote === 'NGN') return 2;
  if (quote === 'JPY') return base === 'XAF' ? 4 : 2;
  if (base === 'XAF') return quote === 'USD' || quote === 'EUR' || quote === 'GBP' ? 6 : 4;
  return defaultDecimals;
}

function normalizeBase(input: unknown): FxTickerBaseCurrency {
  const candidate = String(input || 'USD').trim().toUpperCase();
  if ((FX_TICKER_BASE_CURRENCIES as readonly string[]).includes(candidate)) {
    return candidate as FxTickerBaseCurrency;
  }
  return 'USD';
}

export class FxMarketService {
  private cache: CachedBaseline | null = null;
  private inflight: Promise<CachedBaseline> | null = null;

  private async fetchUpstreamBaseline(): Promise<CachedBaseline> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(UPSTREAM_URL, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });

      if (!response.ok) {
        throw new Error(`Upstream HTTP ${response.status}`);
      }

      const payload = (await response.json()) as {
        result?: string;
        time_last_update_unix?: number;
        time_last_update_utc?: string;
        rates?: Record<string, number>;
      };

      if (payload?.result !== 'success' || !payload?.rates || typeof payload.rates !== 'object') {
        throw new Error('Malformed upstream FX response');
      }

      const ratesPerUsd: Record<string, number> = buildFallbackRates();
      for (const item of GLOBAL_FX_CURRENCIES) {
        const val = payload.rates[item.code];
        if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
          ratesPerUsd[item.code] = val;
        }
      }
      ratesPerUsd.USD = 1;

      const updatedAt = payload.time_last_update_unix
        ? new Date(payload.time_last_update_unix * 1000).toISOString()
        : new Date().toISOString();

      return {
        ratesPerUsd,
        source: 'open_er_api',
        sourceUpdatedAt: updatedAt,
        fetchedAtMs: Date.now(),
      };
    } catch {
      if (this.cache) {
        return {
          ...this.cache,
          fetchedAtMs: Date.now(),
        };
      }
      return {
        ratesPerUsd: buildFallbackRates(),
        source: 'indicative_fallback',
        sourceUpdatedAt: new Date().toISOString(),
        fetchedAtMs: Date.now(),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private async getBaseline(forceRefresh = false): Promise<CachedBaseline> {
    const isFresh = this.cache && Date.now() - this.cache.fetchedAtMs < CACHE_TTL_MS;
    if (!forceRefresh && isFresh && this.cache) {
      return this.cache;
    }

    if (!this.inflight) {
      this.inflight = this.fetchUpstreamBaseline()
        .then((result) => {
          this.cache = result;
          return result;
        })
        .finally(() => {
          this.inflight = null;
        });
    }

    return this.inflight;
  }

  public async getTicker(baseInput?: unknown, forceRefresh = false): Promise<FxTickerResponse> {
    const baseCurrency = normalizeBase(baseInput);
    const baseline = await this.getBaseline(forceRefresh);
    const basePerUsd = baseline.ratesPerUsd[baseCurrency] || 1;

    const quotes: FxTickerQuote[] = GLOBAL_FX_CURRENCIES.filter((c) => c.code !== baseCurrency).map((item) => {
      const quotePerUsd = baseline.ratesPerUsd[item.code] || item.defaultPerUsd;
      const rate = quotePerUsd / basePerUsd;
      const inverseRate = rate > 0 ? 1 / rate : 0;
      const decimals = resolveDecimals(baseCurrency, item.code, item.decimals);

      return {
        code: item.code,
        name: item.name,
        region: item.region,
        decimals,
        rate,
        baselineRate: rate,
        inverseRate,
        changePct: 0,
        isWalletSupported: WALLET_CURRENCIES.has(baseCurrency) && WALLET_CURRENCIES.has(item.code),
      };
    });

    return {
      baseCurrency,
      source: baseline.source,
      sourceUpdatedAt: baseline.sourceUpdatedAt,
      fetchedAt: new Date(baseline.fetchedAtMs).toISOString(),
      quotes,
      disclaimer:
        baseline.source === 'open_er_api'
          ? 'Live daily mid-market reference with simulated intraday tick fluctuations.'
          : 'Indicative reference rates with simulated intraday tick fluctuations.',
    };
  }
}

export const fxMarketService = new FxMarketService();

export const fxMarketController = {
  getTicker: async (req: Request, res: Response): Promise<void> => {
    try {
      const base = typeof req.query.base === 'string' ? req.query.base : 'USD';
      const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      const data = await fxMarketService.getTicker(base, forceRefresh);
      res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=120');
      res.status(200).json({
        success: true,
        data,
        meta: { timestamp: new Date().toISOString() },
      });
    } catch {
      res.status(503).json({
        success: false,
        statusCode: 503,
        message: 'Unable to load foreign exchange rates right now.',
        error: 'FxFeedUnavailable',
      });
    }
  },
};
