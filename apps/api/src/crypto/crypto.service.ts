/**
 * Novara Financial — Cryptocurrency Wallet & Trading Service
 *
 * Fetches live USD digital asset prices from CoinGecko (no API key required)
 * with short-lived caching and graceful indicative fallbacks. Executes BUY and
 * SELL trades strictly server-side, settling fiat against the customer's real
 * double-entry ledger wallet (USD, BRL, or XAF) and persisting every trade in
 * PostgreSQL `account_audit_events` so holdings and cost basis survive restarts.
 */

import crypto from 'node:crypto';
import Decimal from 'decimal.js';
import { databaseService, ledgerPostingService, ledgerStore } from '@novara/database';
import {
  CryptoAssetQuote,
  CryptoChartRange,
  CryptoChartResponse,
  CryptoHoldingDto,
  CryptoMarketResponse,
  CryptoPortfolioSummary,
  CryptoPricePoint,
  CryptoSymbol,
  CryptoTradeDto,
  CryptoTradeInput,
  CryptoTradeResult,
  CryptoTradeSide,
  PlatformCurrencyCode,
} from '@novara/shared';
import {
  CustomerAccountRepository,
  customerAccountRepository,
} from '../accounts/customer-account.repository.ts';
import {
  LedgerProvisioningService,
  ledgerProvisioningService,
} from '../accounts/ledger-provisioning.service.ts';
import { notificationsService } from '../notifications/notifications.service.ts';
import { fxMarketService } from '../transfers/fx-market.service.ts';

interface AssetDefinition {
  symbol: CryptoSymbol;
  coingeckoId: string;
  name: string;
  network: string;
  category: 'Store of Value' | 'Smart Contracts' | 'Stablecoin' | 'Payments';
  accentColor: string;
  quantityDecimals: number;
  priceDecimals: number;
  fallbackPriceUsd: number;
  fallbackChange24hPct: number;
  fallbackVolume24hUsd: number;
  fallbackMarketCapUsd: number;
}

export const SUPPORTED_CRYPTO_ASSETS: readonly AssetDefinition[] = [
  {
    symbol: 'BTC',
    coingeckoId: 'bitcoin',
    name: 'Bitcoin',
    network: 'Bitcoin Mainnet',
    category: 'Store of Value',
    accentColor: '#d97706',
    quantityDecimals: 8,
    priceDecimals: 2,
    fallbackPriceUsd: 94280.5,
    fallbackChange24hPct: 2.14,
    fallbackVolume24hUsd: 38_400_000_000,
    fallbackMarketCapUsd: 1_865_000_000_000,
  },
  {
    symbol: 'ETH',
    coingeckoId: 'ethereum',
    name: 'Ethereum',
    network: 'Ethereum ERC-20',
    category: 'Smart Contracts',
    accentColor: '#4f46e5',
    quantityDecimals: 6,
    priceDecimals: 2,
    fallbackPriceUsd: 3340.25,
    fallbackChange24hPct: 1.68,
    fallbackVolume24hUsd: 19_200_000_000,
    fallbackMarketCapUsd: 402_000_000_000,
  },
  {
    symbol: 'SOL',
    coingeckoId: 'solana',
    name: 'Solana',
    network: 'Solana SPL',
    category: 'Smart Contracts',
    accentColor: '#059669',
    quantityDecimals: 4,
    priceDecimals: 2,
    fallbackPriceUsd: 192.4,
    fallbackChange24hPct: 3.42,
    fallbackVolume24hUsd: 5_100_000_000,
    fallbackMarketCapUsd: 91_800_000_000,
  },
  {
    symbol: 'USDC',
    coingeckoId: 'usd-coin',
    name: 'USD Coin',
    network: 'Ethereum / Base',
    category: 'Stablecoin',
    accentColor: '#2563eb',
    quantityDecimals: 2,
    priceDecimals: 4,
    fallbackPriceUsd: 1.0,
    fallbackChange24hPct: 0.01,
    fallbackVolume24hUsd: 7_600_000_000,
    fallbackMarketCapUsd: 42_500_000_000,
  },
  {
    symbol: 'USDT',
    coingeckoId: 'tether',
    name: 'Tether',
    network: 'Ethereum / Tron',
    category: 'Stablecoin',
    accentColor: '#0d9488',
    quantityDecimals: 2,
    priceDecimals: 4,
    fallbackPriceUsd: 1.0,
    fallbackChange24hPct: 0.0,
    fallbackVolume24hUsd: 62_400_000_000,
    fallbackMarketCapUsd: 138_200_000_000,
  },
  {
    symbol: 'XRP',
    coingeckoId: 'ripple',
    name: 'XRP',
    network: 'XRP Ledger',
    category: 'Payments',
    accentColor: '#475569',
    quantityDecimals: 4,
    priceDecimals: 4,
    fallbackPriceUsd: 2.245,
    fallbackChange24hPct: -0.85,
    fallbackVolume24hUsd: 6_800_000_000,
    fallbackMarketCapUsd: 128_500_000_000,
  },
] as const;

const ASSET_MAP = new Map<CryptoSymbol, AssetDefinition>(
  SUPPORTED_CRYPTO_ASSETS.map((a) => [a.symbol, a]),
);

type SettlementCurrency = 'USD' | 'BRL' | 'XAF';

const CLEARING_ACCOUNTS: Record<SettlementCurrency, string> = {
  USD: 'asset-clearing-usd',
  BRL: 'asset-clearing-brl',
  XAF: 'asset-clearing-xaf',
};

const FIAT_DECIMALS: Record<SettlementCurrency, number> = {
  USD: 2,
  BRL: 2,
  XAF: 0,
};

const TRADING_FEE_RATE = new Decimal('0.0025'); // 0.25%
const MAX_SINGLE_TRADE_USD = new Decimal('250000');
const MARKET_CACHE_TTL_MS = 2 * 60 * 1000;
const CHART_CACHE_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 4500;

interface MarketCache {
  source: 'coingecko_live' | 'indicative_fallback';
  updatedAt: string;
  fetchedAtMs: number;
  assets: CryptoAssetQuote[];
}

interface ChartCacheEntry {
  fetchedAtMs: number;
  data: CryptoChartResponse;
}

function createHttpError(message: string, status: number, error = 'BadRequest') {
  const err: any = new Error(message);
  err.status = status;
  err.error = error;
  return err;
}

function deriveVaultAddress(customerId: string, symbol: CryptoSymbol): string {
  const digest = crypto
    .createHash('sha256')
    .update(`novara-vault-v1:${customerId}:${symbol}`)
    .digest('hex');

  if (symbol === 'BTC') return `bc1q${digest.slice(0, 34)}`;
  if (symbol === 'ETH' || symbol === 'USDC' || symbol === 'USDT') return `0x${digest.slice(0, 40)}`;
  if (symbol === 'SOL') {
    const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
    let out = '';
    for (let i = 0; i < 40; i++) {
      out += alphabet[parseInt(digest.slice(i % 60, (i % 60) + 2), 16) % alphabet.length];
    }
    return out;
  }
  return `r${digest.slice(0, 33)}`;
}

function buildIndicativeAssets(): CryptoAssetQuote[] {
  return SUPPORTED_CRYPTO_ASSETS.map((a) => ({
    symbol: a.symbol,
    name: a.name,
    network: a.network,
    category: a.category,
    accentColor: a.accentColor,
    quantityDecimals: a.quantityDecimals,
    priceDecimals: a.priceDecimals,
    priceUsd: a.fallbackPriceUsd,
    change24hPct: a.fallbackChange24hPct,
    volume24hUsd: a.fallbackVolume24hUsd,
    marketCapUsd: a.fallbackMarketCapUsd,
  }));
}

function buildSeededChartSeries(
  def: AssetDefinition,
  livePriceUsd: number,
  range: CryptoChartRange,
): CryptoChartResponse {
  const now = Date.now();
  const pointsCount = range === '24H' ? 24 : range === '7D' ? 28 : 30;
  const stepMs =
    range === '24H'
      ? 60 * 60 * 1000
      : range === '7D'
        ? 6 * 60 * 60 * 1000
        : 24 * 60 * 60 * 1000;

  const isStable = def.category === 'Stablecoin';
  const volatility = isStable ? 0.0012 : range === '24H' ? 0.018 : range === '7D' ? 0.048 : 0.095;
  const driftPct = def.fallbackChange24hPct / 100;
  const startFactor = isStable ? 1 : 1 - driftPct * (range === '24H' ? 1 : range === '7D' ? 2.1 : 3.2);

  const seed = crypto
    .createHash('sha256')
    .update(`${def.symbol}:${range}:${new Date().toISOString().slice(0, 10)}`)
    .digest();

  const rawPoints: number[] = [];
  for (let i = 0; i < pointsCount; i++) {
    const progress = i / Math.max(1, pointsCount - 1);
    const wave = Math.sin(progress * Math.PI * 2.5 + seed[0] / 30) * 0.45;
    const jitter = ((seed[i % seed.length] / 255) - 0.5) * 1.1;
    const base = startFactor + (1 - startFactor) * progress;
    const dampenedNoise = (1 - progress) * (wave + jitter) * volatility;
    rawPoints.push(livePriceUsd * Math.max(0.5, base + dampenedNoise));
  }
  rawPoints[rawPoints.length - 1] = livePriceUsd;

  const points: CryptoPricePoint[] = rawPoints.map((price, idx) => {
    const ts = new Date(now - (pointsCount - 1 - idx) * stepMs);
    const label =
      range === '24H'
        ? ts.toISOString().slice(11, 16)
        : ts.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return {
      timestamp: ts.toISOString(),
      label,
      priceUsd: Number(price.toFixed(def.priceDecimals)),
    };
  });

  const prices = points.map((p) => p.priceUsd);
  const first = prices[0] || livePriceUsd;
  const last = prices[prices.length - 1] || livePriceUsd;
  const changePct = first > 0 ? Number((((last - first) / first) * 100).toFixed(2)) : 0;

  return {
    symbol: def.symbol,
    range,
    source: 'indicative_fallback',
    changePct,
    highUsd: Math.max(...prices),
    lowUsd: Math.min(...prices),
    points,
  };
}

export class CryptoService {
  private marketCache: MarketCache | null = null;
  private inflightMarket: Promise<MarketCache> | null = null;
  private chartCache = new Map<string, ChartCacheEntry>();
  private tradesByCustomer = new Map<string, CryptoTradeDto[]>();
  private dbSynced = false;

  constructor(
    private readonly accountRepo: CustomerAccountRepository = customerAccountRepository,
    private readonly ledgerService: LedgerProvisioningService = ledgerProvisioningService,
  ) {}

  public async syncTradesFromDatabase(): Promise<void> {
    if (!databaseService.connectionState) {
      this.dbSynced = true;
      return;
    }
    try {
      const rows = await databaseService.prisma.accountAuditEvent.findMany({
        where: {
          action: { in: ['CRYPTO_BUY_EXECUTED', 'CRYPTO_SELL_EXECUTED'] },
        },
        orderBy: { timestamp: 'asc' },
      });

      const rebuilt = new Map<string, CryptoTradeDto[]>();
      for (const row of rows) {
        const meta = (row.metadata || {}) as Record<string, any>;
        const trade = meta.cryptoTrade as CryptoTradeDto | undefined;
        if (!trade || !trade.customerId || !trade.id) continue;
        const list = rebuilt.get(trade.customerId) || [];
        list.push(trade);
        rebuilt.set(trade.customerId, list);
      }

      // Preserve any trades not yet in DB? Keep DB authoritative once synced.
      for (const [customerId, list] of rebuilt.entries()) {
        list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        this.tradesByCustomer.set(customerId, list);
      }
      this.dbSynced = true;
    } catch (err: any) {
      console.warn('[CryptoService] Could not sync crypto trades from database:', err?.message);
    }
  }

  private async ensureSynced(): Promise<void> {
    if (!this.dbSynced && databaseService.connectionState) {
      await this.syncTradesFromDatabase();
    }
  }

  private async fetchLiveMarketCache(): Promise<MarketCache> {
    const ids = SUPPORTED_CRYPTO_ASSETS.map((a) => a.coingeckoId).join(',');
    const url = `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(ids)}&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true&include_market_cap=true`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`CoinGecko status ${res.status}`);
      const json = (await res.json()) as Record<string, any>;

      const assets: CryptoAssetQuote[] = SUPPORTED_CRYPTO_ASSETS.map((def) => {
        const row = json[def.coingeckoId];
        const priceUsd = typeof row?.usd === 'number' && row.usd > 0 ? row.usd : def.fallbackPriceUsd;
        const change24hPct =
          typeof row?.usd_24h_change === 'number' ? Number(row.usd_24h_change.toFixed(2)) : def.fallbackChange24hPct;
        const volume24hUsd =
          typeof row?.usd_24h_vol === 'number' && row.usd_24h_vol > 0
            ? row.usd_24h_vol
            : def.fallbackVolume24hUsd;
        const marketCapUsd =
          typeof row?.usd_market_cap === 'number' && row.usd_market_cap > 0
            ? row.usd_market_cap
            : def.fallbackMarketCapUsd;

        return {
          symbol: def.symbol,
          name: def.name,
          network: def.network,
          category: def.category,
          accentColor: def.accentColor,
          quantityDecimals: def.quantityDecimals,
          priceDecimals: def.priceDecimals,
          priceUsd,
          change24hPct,
          volume24hUsd,
          marketCapUsd,
        };
      });

      return {
        source: 'coingecko_live',
        updatedAt: new Date().toISOString(),
        fetchedAtMs: Date.now(),
        assets,
      };
    } catch {
      return {
        source: 'indicative_fallback',
        updatedAt: new Date().toISOString(),
        fetchedAtMs: Date.now(),
        assets: buildIndicativeAssets(),
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  private async getMarketCache(): Promise<MarketCache> {
    if (this.marketCache && Date.now() - this.marketCache.fetchedAtMs < MARKET_CACHE_TTL_MS) {
      return this.marketCache;
    }
    if (!this.inflightMarket) {
      this.inflightMarket = this.fetchLiveMarketCache().finally(() => {
        this.inflightMarket = null;
      });
    }
    const fresh = await this.inflightMarket;
    this.marketCache = fresh;
    return fresh;
  }

  private async getFxPerUsd(): Promise<Record<SettlementCurrency, number>> {
    try {
      const ticker = await fxMarketService.getTicker('USD');
      const brl = ticker.quotes.find((q) => q.code === 'BRL')?.rate || 5.85;
      const xaf = ticker.quotes.find((q) => q.code === 'XAF')?.rate || 615.0;
      return { USD: 1, BRL: brl, XAF: xaf };
    } catch {
      return { USD: 1, BRL: 5.85, XAF: 615.0 };
    }
  }

  public async getMarkets(): Promise<CryptoMarketResponse> {
    const [cache, fxPerUsd] = await Promise.all([this.getMarketCache(), this.getFxPerUsd()]);
    return {
      source: cache.source,
      updatedAt: cache.updatedAt,
      feeRatePct: Number(TRADING_FEE_RATE.times(100).toFixed(2)),
      fxPerUsd,
      assets: cache.assets,
    };
  }

  public async getAssetChart(rawSymbol: string, rawRange?: string): Promise<CryptoChartResponse> {
    const symbol = String(rawSymbol || '').trim().toUpperCase() as CryptoSymbol;
    const def = ASSET_MAP.get(symbol);
    if (!def) {
      throw createHttpError(`Unsupported digital asset '${rawSymbol}'.`, 404, 'UnsupportedAsset');
    }

    const rangeNorm = String(rawRange || '7D').trim().toUpperCase();
    const range: CryptoChartRange =
      rangeNorm === '24H' || rangeNorm === '30D' ? (rangeNorm as CryptoChartRange) : '7D';

    const cacheKey = `${symbol}:${range}`;
    const existing = this.chartCache.get(cacheKey);
    if (existing && Date.now() - existing.fetchedAtMs < CHART_CACHE_TTL_MS) {
      return existing.data;
    }

    const market = await this.getMarketCache();
    const quote = market.assets.find((a) => a.symbol === symbol);
    const livePriceUsd = quote?.priceUsd || def.fallbackPriceUsd;

    const days = range === '24H' ? '1' : range === '7D' ? '7' : '30';
    const url = `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(def.coingeckoId)}/market_chart?vs_currency=usd&days=${days}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`CoinGecko chart status ${res.status}`);
      const json = (await res.json()) as { prices?: Array<[number, number]> };
      const rawPrices = Array.isArray(json.prices) ? json.prices : [];
      if (rawPrices.length < 4) throw new Error('Insufficient chart points');

      // Downsample cleanly to <= 36 points for crisp rendering
      const maxPoints = 36;
      const step = Math.max(1, Math.floor(rawPrices.length / maxPoints));
      const sampled = rawPrices.filter((_, idx) => idx % step === 0 || idx === rawPrices.length - 1);

      const points: CryptoPricePoint[] = sampled.map(([ms, price]) => {
        const ts = new Date(ms);
        const label =
          range === '24H'
            ? ts.toISOString().slice(11, 16)
            : ts.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        return {
          timestamp: ts.toISOString(),
          label,
          priceUsd: Number(price.toFixed(def.priceDecimals)),
        };
      });

      const values = points.map((p) => p.priceUsd);
      const first = values[0] || livePriceUsd;
      const last = values[values.length - 1] || livePriceUsd;
      const changePct = first > 0 ? Number((((last - first) / first) * 100).toFixed(2)) : 0;

      const data: CryptoChartResponse = {
        symbol,
        range,
        source: 'coingecko_live',
        changePct,
        highUsd: Math.max(...values),
        lowUsd: Math.min(...values),
        points,
      };
      this.chartCache.set(cacheKey, { fetchedAtMs: Date.now(), data });
      return data;
    } catch {
      const fallback = buildSeededChartSeries(def, livePriceUsd, range);
      this.chartCache.set(cacheKey, { fetchedAtMs: Date.now(), data: fallback });
      return fallback;
    } finally {
      clearTimeout(timeout);
    }
  }

  private computePositions(tradesDesc: CryptoTradeDto[]): {
    positions: Map<CryptoSymbol, { qty: Decimal; costBasisUsd: Decimal }>;
    realizedPnlUsd: Decimal;
  } {
    const chrono = [...tradesDesc].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const positions = new Map<CryptoSymbol, { qty: Decimal; costBasisUsd: Decimal }>();
    let realizedPnlUsd = new Decimal(0);

    for (const trade of chrono) {
      const qty = new Decimal(trade.assetQuantity);
      const current = positions.get(trade.symbol) || {
        qty: new Decimal(0),
        costBasisUsd: new Decimal(0),
      };

      if (trade.side === 'BUY') {
        current.qty = current.qty.plus(qty);
        current.costBasisUsd = current.costBasisUsd.plus(new Decimal(trade.totalUsdValue));
      } else {
        const avgCost = current.qty.gt(0) ? current.costBasisUsd.div(current.qty) : new Decimal(0);
        const soldCost = avgCost.times(qty);
        const proceedsUsd = new Decimal(trade.totalUsdValue);
        realizedPnlUsd = realizedPnlUsd.plus(proceedsUsd.minus(soldCost));

        current.qty = Decimal.max(new Decimal(0), current.qty.minus(qty));
        current.costBasisUsd = Decimal.max(new Decimal(0), current.costBasisUsd.minus(soldCost));
      }

      positions.set(trade.symbol, current);
    }

    return { positions, realizedPnlUsd };
  }

  public async getPortfolio(customerId: string): Promise<CryptoPortfolioSummary> {
    await this.ensureSynced();
    const market = await this.getMarketCache();
    const trades = [...(this.tradesByCustomer.get(customerId) || [])].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
    const { positions, realizedPnlUsd } = this.computePositions(trades);

    let totalValueUsd = new Decimal(0);
    let totalCostBasisUsd = new Decimal(0);

    const interimHoldings: Array<{
      def: AssetDefinition;
      qty: Decimal;
      costBasisUsd: Decimal;
      priceUsd: number;
      marketValueUsd: Decimal;
    }> = [];

    for (const def of SUPPORTED_CRYPTO_ASSETS) {
      const pos = positions.get(def.symbol);
      const qty = pos?.qty || new Decimal(0);
      const costBasisUsd = pos?.costBasisUsd || new Decimal(0);
      const quote = market.assets.find((a) => a.symbol === def.symbol);
      const priceUsd = quote?.priceUsd || def.fallbackPriceUsd;
      const marketValueUsd = qty.times(priceUsd);

      totalValueUsd = totalValueUsd.plus(marketValueUsd);
      if (qty.gt(0)) {
        totalCostBasisUsd = totalCostBasisUsd.plus(costBasisUsd);
      }

      interimHoldings.push({ def, qty, costBasisUsd, priceUsd, marketValueUsd });
    }

    const holdings: CryptoHoldingDto[] = interimHoldings.map((item) => {
      const avgCostUsd = item.qty.gt(0) ? item.costBasisUsd.div(item.qty).toNumber() : 0;
      const unrealizedPnl = item.qty.gt(0)
        ? item.marketValueUsd.minus(item.costBasisUsd)
        : new Decimal(0);
      const unrealizedPnlPct =
        item.qty.gt(0) && item.costBasisUsd.gt(0)
          ? unrealizedPnl.div(item.costBasisUsd).times(100).toNumber()
          : 0;
      const allocationPct =
        totalValueUsd.gt(0) ? item.marketValueUsd.div(totalValueUsd).times(100).toNumber() : 0;

      return {
        symbol: item.def.symbol,
        name: item.def.name,
        network: item.def.network,
        accentColor: item.def.accentColor,
        quantity: item.qty.toFixed(item.def.quantityDecimals),
        avgCostUsd: Number(avgCostUsd.toFixed(item.def.priceDecimals)),
        priceUsd: item.priceUsd,
        marketValueUsd: Number(item.marketValueUsd.toFixed(2)),
        costBasisUsd: Number(item.costBasisUsd.toFixed(2)),
        unrealizedPnlUsd: Number(unrealizedPnl.toFixed(2)),
        unrealizedPnlPct: Number(unrealizedPnlPct.toFixed(2)),
        allocationPct: Number(allocationPct.toFixed(2)),
        vaultAddress: deriveVaultAddress(customerId, item.def.symbol),
      };
    });

    const totalUnrealized = totalValueUsd.minus(totalCostBasisUsd);
    const totalUnrealizedPct = totalCostBasisUsd.gt(0)
      ? totalUnrealized.div(totalCostBasisUsd).times(100).toNumber()
      : 0;

    return {
      totalValueUsd: Number(totalValueUsd.toFixed(2)),
      totalCostBasisUsd: Number(totalCostBasisUsd.toFixed(2)),
      totalUnrealizedPnlUsd: Number(totalUnrealized.toFixed(2)),
      totalUnrealizedPnlPct: Number(totalUnrealizedPct.toFixed(2)),
      realizedPnlUsd: Number(realizedPnlUsd.toFixed(2)),
      assetsHeldCount: holdings.filter((h) => Number(h.quantity) > 0).length,
      source: market.source,
      updatedAt: market.updatedAt,
      holdings,
      trades: trades.slice(0, 100),
    };
  }

  public async executeTrade(input: CryptoTradeInput, actorId: string): Promise<CryptoTradeResult> {
    await this.ensureSynced();

    const side: CryptoTradeSide =
      input.side === 'BUY' || input.side === 'SELL'
        ? input.side
        : (() => {
            throw createHttpError("Trade side must be 'BUY' or 'SELL'.", 400, 'ValidationError');
          })();

    const symbol = String(input.symbol || '').trim().toUpperCase() as CryptoSymbol;
    const def = ASSET_MAP.get(symbol);
    if (!def) {
      throw createHttpError(`Unsupported digital asset '${input.symbol}'.`, 400, 'UnsupportedAsset');
    }

    if (!input.accountId) {
      throw createHttpError('Select an active Novara wallet to settle this trade.', 400, 'ValidationError');
    }

    const account = await this.accountRepo.findById(input.accountId);
    if (!account) {
      throw createHttpError('Selected Novara wallet could not be found.', 404, 'AccountNotFound');
    }
    if (account.customerId !== actorId) {
      throw createHttpError('You can only trade using your own Novara accounts.', 403, 'Forbidden');
    }
    if (account.status !== 'ACTIVE' || account.isRestricted) {
      throw createHttpError('The selected Novara wallet must be active and unrestricted.', 400, 'AccountNotActive');
    }

    const currency = account.currency as SettlementCurrency;
    if (!CLEARING_ACCOUNTS[currency]) {
      throw createHttpError(`Unsupported settlement currency '${currency}'.`, 400, 'UnsupportedCurrency');
    }
    const fiatDecimals = FIAT_DECIMALS[currency];
    const ledgerDecimals = currency === 'XAF' ? 0 : 4;

    // Self-heal missing ledger linkage on pre-fix accounts
    if (!account.ledgerAccountId) {
      const provisioned = await this.ledgerService.provisionCustomerLedgerAccount({
        customerAccountId: account.id,
        customerId: account.customerId,
        currency,
        accountType: account.accountType,
        simulatedAccountNumber: account.accountNumber,
      });
      await ledgerStore.awaitPendingWrites(provisioned.ledgerAccountId);
      account.ledgerAccountId = provisioned.ledgerAccountId;
    }

    // Strictly server-side pricing
    const [market, fxPerUsd] = await Promise.all([this.getMarketCache(), this.getFxPerUsd()]);
    const quote = market.assets.find((a) => a.symbol === symbol);
    const unitPriceUsd = new Decimal(quote?.priceUsd || def.fallbackPriceUsd);
    const fxRate = new Decimal(fxPerUsd[currency] || 1);

    let assetQty: Decimal;
    let fiatSubtotal: Decimal;
    let feeAmountFiat: Decimal;
    let fiatTotal: Decimal;
    let totalUsdValue: Decimal;

    if (side === 'BUY') {
      let spendFiat: Decimal;
      try {
        spendFiat = new Decimal(String(input.fiatAmount || '').trim());
      } catch {
        throw createHttpError('Enter a valid amount to spend.', 400, 'ValidationError');
      }
      if (!spendFiat.isFinite() || spendFiat.lte(0)) {
        throw createHttpError('Order amount must be greater than zero.', 400, 'ValidationError');
      }

      const spendUsd = spendFiat.div(fxRate);
      if (spendUsd.lt(new Decimal('1'))) {
        throw createHttpError('Minimum buy order is $1.00 equivalent.', 400, 'ValidationError');
      }
      if (spendUsd.gt(MAX_SINGLE_TRADE_USD)) {
        throw createHttpError('Single trade cannot exceed $250,000 equivalent.', 400, 'LimitExceeded');
      }

      fiatTotal = spendFiat.toDecimalPlaces(fiatDecimals, Decimal.ROUND_HALF_UP);
      feeAmountFiat = fiatTotal.times(TRADING_FEE_RATE).toDecimalPlaces(fiatDecimals, Decimal.ROUND_HALF_UP);
      fiatSubtotal = fiatTotal.minus(feeAmountFiat);
      const subtotalUsd = fiatSubtotal.div(fxRate);
      assetQty = subtotalUsd.div(unitPriceUsd).toDecimalPlaces(def.quantityDecimals, Decimal.ROUND_DOWN);

      if (assetQty.lte(0)) {
        throw createHttpError(`Order amount is too small for ${symbol}.`, 400, 'ValidationError');
      }

      totalUsdValue = assetQty.times(unitPriceUsd);

      const balance = await this.ledgerService.getDerivedBalance(account.ledgerAccountId);
      if (new Decimal(balance.netBalance).lt(fiatTotal)) {
        throw createHttpError(
          `Insufficient balance in ${currency} wallet. Available: ${currency} ${new Decimal(balance.netBalance).toFixed(fiatDecimals)}.`,
          400,
          'InsufficientFunds',
        );
      }
    } else {
      try {
        assetQty = new Decimal(String(input.assetQuantity || '').trim());
      } catch {
        throw createHttpError(`Enter a valid ${symbol} quantity to sell.`, 400, 'ValidationError');
      }
      if (!assetQty.isFinite() || assetQty.lte(0)) {
        throw createHttpError('Sell quantity must be greater than zero.', 400, 'ValidationError');
      }

      const existingTrades = this.tradesByCustomer.get(actorId) || [];
      const { positions } = this.computePositions(existingTrades);
      const heldQty = positions.get(symbol)?.qty || new Decimal(0);

      if (assetQty.gt(heldQty)) {
        throw createHttpError(
          `Insufficient ${symbol} balance. Available: ${heldQty.toFixed(def.quantityDecimals)} ${symbol}.`,
          400,
          'InsufficientAssetBalance',
        );
      }

      const grossUsd = assetQty.times(unitPriceUsd);
      if (grossUsd.lt(new Decimal('1'))) {
        throw createHttpError('Minimum sell order is $1.00 equivalent.', 400, 'ValidationError');
      }
      if (grossUsd.gt(MAX_SINGLE_TRADE_USD)) {
        throw createHttpError('Single trade cannot exceed $250,000 equivalent.', 400, 'LimitExceeded');
      }

      fiatSubtotal = grossUsd.times(fxRate).toDecimalPlaces(fiatDecimals, Decimal.ROUND_HALF_UP);
      feeAmountFiat = fiatSubtotal.times(TRADING_FEE_RATE).toDecimalPlaces(fiatDecimals, Decimal.ROUND_HALF_UP);
      fiatTotal = fiatSubtotal.minus(feeAmountFiat);
      totalUsdValue = fiatTotal.div(fxRate);
    }

    const reference = `CRY-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const ledgerAmt = fiatTotal.toFixed(ledgerDecimals);
    const displayFiatTotal = fiatTotal.toFixed(fiatDecimals);
    const displayQty = assetQty.toFixed(def.quantityDecimals);

    const lines =
      side === 'BUY'
        ? [
            {
              ledgerAccountId: account.ledgerAccountId,
              direction: 'DEBIT' as const,
              amount: ledgerAmt,
              currency,
              description: `Crypto buy ${displayQty} ${symbol} (${reference})`,
            },
            {
              ledgerAccountId: CLEARING_ACCOUNTS[currency],
              direction: 'CREDIT' as const,
              amount: ledgerAmt,
              currency,
              description: `Digital asset desk clearing (${reference})`,
            },
          ]
        : [
            {
              ledgerAccountId: CLEARING_ACCOUNTS[currency],
              direction: 'DEBIT' as const,
              amount: ledgerAmt,
              currency,
              description: `Digital asset desk payout clearing (${reference})`,
            },
            {
              ledgerAccountId: account.ledgerAccountId,
              direction: 'CREDIT' as const,
              amount: ledgerAmt,
              currency,
              description: `Crypto sell ${displayQty} ${symbol} (${reference})`,
            },
          ];

    const journalEntry = await ledgerPostingService.postAdjustmentEntry({
      idempotencyKey: `crypto-trade-${reference}`,
      correlationId: `corr-${reference}`,
      actorId,
      reason: `Crypto ${side.toLowerCase()} ${displayQty} ${symbol} @ $${unitPriceUsd.toFixed(def.priceDecimals)}`,
      description: `Crypto ${side} ${displayQty} ${symbol} (${currency} ${displayFiatTotal})`,
      lines,
    });

    const nowIso = new Date().toISOString();
    const trade: CryptoTradeDto = {
      id: `ctrd-${crypto.randomUUID()}`,
      reference,
      customerId: actorId,
      accountId: account.id,
      accountNumber: account.accountNumber,
      side,
      symbol,
      assetName: def.name,
      assetQuantity: displayQty,
      unitPriceUsd: Number(unitPriceUsd.toFixed(def.priceDecimals)),
      fiatCurrency: currency,
      fiatSubtotal: fiatSubtotal.toFixed(fiatDecimals),
      feeAmountFiat: feeAmountFiat.toFixed(fiatDecimals),
      fiatTotal: displayFiatTotal,
      fxRatePerUsd: Number(fxRate.toFixed(4)),
      totalUsdValue: Number(totalUsdValue.toFixed(2)),
      feeRatePct: Number(TRADING_FEE_RATE.times(100).toFixed(2)),
      journalEntryId: journalEntry.id,
      createdAt: nowIso,
    };

    // Durably persist trade record inside account_audit_events (survives restarts)
    await this.accountRepo.recordAuditEvent({
      id: `aud-${crypto.randomUUID()}`,
      accountId: account.id,
      actorId,
      action: side === 'BUY' ? 'CRYPTO_BUY_EXECUTED' : 'CRYPTO_SELL_EXECUTED',
      reason: `${side} ${displayQty} ${symbol} (${currency} ${displayFiatTotal})`,
      metadata: {
        reference,
        journalEntryId: journalEntry.id,
        cryptoTrade: trade,
      },
      timestamp: nowIso,
    });

    const existingList = this.tradesByCustomer.get(actorId) || [];
    this.tradesByCustomer.set(actorId, [trade, ...existingList]);

    const updatedBalance = await this.ledgerService.getDerivedBalance(account.ledgerAccountId);
    const updatedBalStr = new Decimal(updatedBalance.netBalance).toFixed(fiatDecimals);

    notificationsService
      .create({
        userId: actorId,
        category: 'TRANSFER',
        title: side === 'BUY' ? `${symbol} Purchase Executed` : `${symbol} Sale Executed`,
        message: `${side === 'BUY' ? 'Bought' : 'Sold'} ${displayQty} ${symbol} for ${currency} ${displayFiatTotal}. Wallet balance: ${currency} ${updatedBalStr}.`,
        referenceId: journalEntry.id,
        referenceType: 'ACCOUNT',
      })
      .catch(() => {});

    const portfolio = await this.getPortfolio(actorId);

    return {
      trade,
      portfolio,
      updatedAccountBalance: updatedBalStr,
    };
  }
}

export const cryptoService = new CryptoService();
