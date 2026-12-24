/**
 * Novara Financial — Cryptocurrency Wallet & Trading View
 * Institutional flat-surface workspace backed by live market quotes (server-proxied)
 * and double-entry fiat settlement against the member's Novara wallets.
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Decimal from 'decimal.js';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Copy,
  Check,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  TrendingUp,
  TrendingDown,
  Wallet,
  ShieldCheck,
} from 'lucide-react';
import {
  CryptoAssetQuote,
  CryptoChartRange,
  CryptoChartResponse,
  CryptoHoldingDto,
  CryptoMarketResponse,
  CryptoPortfolioSummary,
  CryptoSymbol,
  CryptoTradeDto,
  CryptoTradeSide,
  CustomerAccountWithBalance,
} from '@novara/shared';
import { useCustomerAuth, type SupportedLanguage } from '../../context/CustomerAuthContext.tsx';
import { useTranslation } from '../../i18n/translations.ts';
import { emitSyncEvent, subscribeSyncEvents } from '../../utils/liveSync.ts';
import { CURRENCY_SYMBOLS } from '../../lib/currencies.ts';

interface CryptoCopy {
  portfolioValue: string;
  unrealizedPnl: string;
  realizedPnl: string;
  assetsHeld: string;
  liveQuotes: string;
  indicativeQuotes: string;
  refresh: string;
  high: string;
  low: string;
  tabMarkets: string;
  tabHoldings: string;
  colAsset: string;
  colPrice: string;
  col24h: string;
  colBalance: string;
  colValue: string;
  colAvgCost: string;
  colPnl: string;
  buy: string;
  sell: string;
  walletLabel: string;
  noWalletTitle: string;
  noWalletDesc: string;
  amountToSpend: string;
  quantityToSell: string;
  available: string;
  estimatedReceive: string;
  estimatedPayout: string;
  unitPrice: string;
  fxRate: string;
  tradingFee: string;
  totalDebit: string;
  netProceeds: string;
  submitBuy: string;
  submitSell: string;
  processing: string;
  vaultTitle: string;
  vaultNote: string;
  copyAddress: string;
  copied: string;
  historyTitle: string;
  filterAll: string;
  colDate: string;
  colSide: string;
  colQty: string;
  colTotal: string;
  colRef: string;
  emptyHoldings: string;
  emptyHistory: string;
  tradeSuccessBuy: string;
  tradeSuccessSell: string;
  maxBtn: string;
  minNote: string;
}

const COPY: Record<SupportedLanguage, CryptoCopy> = {
  en: {
    portfolioValue: 'Crypto Portfolio Value',
    unrealizedPnl: 'Unrealized P&L',
    realizedPnl: 'Realized P&L',
    assetsHeld: 'Assets Held',
    liveQuotes: 'Live market prices',
    indicativeQuotes: 'Indicative reference prices',
    refresh: 'Refresh',
    high: 'High',
    low: 'Low',
    tabMarkets: 'Markets',
    tabHoldings: 'Your Holdings',
    colAsset: 'Asset',
    colPrice: 'Price (USD)',
    col24h: '24h Change',
    colBalance: 'Holdings',
    colValue: 'Value (USD)',
    colAvgCost: 'Avg Cost',
    colPnl: 'Unrealized P&L',
    buy: 'Buy',
    sell: 'Sell',
    walletLabel: 'Settlement Wallet',
    noWalletTitle: 'Active wallet required',
    noWalletDesc: 'Open or activate a USD, BRL, or XAF account in Accounts before placing a trade.',
    amountToSpend: 'Amount to Spend',
    quantityToSell: 'Quantity to Sell',
    available: 'Available',
    estimatedReceive: 'Estimated Receive',
    estimatedPayout: 'Estimated Payout',
    unitPrice: 'Market Price',
    fxRate: 'FX Rate',
    tradingFee: 'Trading Fee',
    totalDebit: 'Total Debit',
    netProceeds: 'Net Credit',
    submitBuy: 'Buy',
    submitSell: 'Sell',
    processing: 'Executing...',
    vaultTitle: 'Vault Storage Address',
    vaultNote: 'Dedicated custody address for receiving and storing this asset.',
    copyAddress: 'Copy address',
    copied: 'Copied',
    historyTitle: 'Order History',
    filterAll: 'All',
    colDate: 'Date',
    colSide: 'Side',
    colQty: 'Quantity',
    colTotal: 'Settlement',
    colRef: 'Reference',
    emptyHoldings: 'You do not hold any digital assets yet. Buy from the trade panel to build your portfolio.',
    emptyHistory: 'No crypto orders executed yet.',
    tradeSuccessBuy: 'Purchase executed',
    tradeSuccessSell: 'Sale executed',
    maxBtn: 'Max',
    minNote: 'Minimum order is $1.00 equivalent.',
  },
  fr: {
    portfolioValue: 'Valeur du portefeuille crypto',
    unrealizedPnl: 'P&L latent',
    realizedPnl: 'P&L réalisé',
    assetsHeld: 'Actifs détenus',
    liveQuotes: 'Prix de marché en direct',
    indicativeQuotes: 'Prix indicatifs de référence',
    refresh: 'Actualiser',
    high: 'Haut',
    low: 'Bas',
    tabMarkets: 'Marchés',
    tabHoldings: 'Vos avoirs',
    colAsset: 'Actif',
    colPrice: 'Prix (USD)',
    col24h: 'Variation 24h',
    colBalance: 'Quantité',
    colValue: 'Valeur (USD)',
    colAvgCost: 'Coût moyen',
    colPnl: 'P&L latent',
    buy: 'Acheter',
    sell: 'Vendre',
    walletLabel: 'Portefeuille de règlement',
    noWalletTitle: 'Compte actif requis',
    noWalletDesc: 'Ouvrez ou activez un compte USD, BRL ou XAF dans Comptes avant de passer un ordre.',
    amountToSpend: 'Montant à dépenser',
    quantityToSell: 'Quantité à vendre',
    available: 'Disponible',
    estimatedReceive: 'Estimation reçue',
    estimatedPayout: 'Estimation créditée',
    unitPrice: 'Prix du marché',
    fxRate: 'Taux de change',
    tradingFee: 'Frais de transaction',
    totalDebit: 'Débit total',
    netProceeds: 'Crédit net',
    submitBuy: 'Acheter',
    submitSell: 'Vendre',
    processing: 'Exécution...',
    vaultTitle: 'Adresse du coffre-fort',
    vaultNote: 'Adresse dédiée pour recevoir et conserver cet actif.',
    copyAddress: 'Copier l’adresse',
    copied: 'Copié',
    historyTitle: 'Historique des ordres',
    filterAll: 'Tous',
    colDate: 'Date',
    colSide: 'Sens',
    colQty: 'Quantité',
    colTotal: 'Règlement',
    colRef: 'Référence',
    emptyHoldings: 'Vous ne détenez encore aucun actif numérique. Utilisez le panneau d’ordre pour acheter.',
    emptyHistory: 'Aucun ordre crypto exécuté pour le moment.',
    tradeSuccessBuy: 'Achat exécuté',
    tradeSuccessSell: 'Vente exécutée',
    maxBtn: 'Max',
    minNote: 'Ordre minimum équivalent à 1,00 $.',
  },
  pt: {
    portfolioValue: 'Valor da Carteira Cripto',
    unrealizedPnl: 'P&L não realizado',
    realizedPnl: 'P&L realizado',
    assetsHeld: 'Ativos em carteira',
    liveQuotes: 'Preços de mercado ao vivo',
    indicativeQuotes: 'Preços indicativos de referência',
    refresh: 'Atualizar',
    high: 'Máxima',
    low: 'Mínima',
    tabMarkets: 'Mercados',
    tabHoldings: 'Meus Ativos',
    colAsset: 'Ativo',
    colPrice: 'Preço (USD)',
    col24h: 'Variação 24h',
    colBalance: 'Quantidade',
    colValue: 'Valor (USD)',
    colAvgCost: 'Preço médio',
    colPnl: 'P&L não realizado',
    buy: 'Comprar',
    sell: 'Vender',
    walletLabel: 'Carteira de liquidação',
    noWalletTitle: 'Conta ativa necessária',
    noWalletDesc: 'Abra ou ative uma conta USD, BRL ou XAF em Contas antes de negociar.',
    amountToSpend: 'Valor a investir',
    quantityToSell: 'Quantidade a vender',
    available: 'Disponível',
    estimatedReceive: 'Estimativa a receber',
    estimatedPayout: 'Estimativa de crédito',
    unitPrice: 'Preço de mercado',
    fxRate: 'Taxa de câmbio',
    tradingFee: 'Taxa de negociação',
    totalDebit: 'Débito total',
    netProceeds: 'Crédito líquido',
    submitBuy: 'Comprar',
    submitSell: 'Vender',
    processing: 'Executando...',
    vaultTitle: 'Endereço do cofre',
    vaultNote: 'Endereço dedicado para recebimento e custódia deste ativo.',
    copyAddress: 'Copiar endereço',
    copied: 'Copiado',
    historyTitle: 'Histórico de ordens',
    filterAll: 'Todos',
    colDate: 'Data',
    colSide: 'Lado',
    colQty: 'Quantidade',
    colTotal: 'Liquidação',
    colRef: 'Referência',
    emptyHoldings: 'Você ainda não possui ativos digitais. Use o painel de negociação para comprar.',
    emptyHistory: 'Nenhuma ordem cripto executada ainda.',
    tradeSuccessBuy: 'Compra executada',
    tradeSuccessSell: 'Venda executada',
    maxBtn: 'Máx',
    minNote: 'Ordem mínima equivalente a US$ 1,00.',
  },
};

function formatUsd(value: number, decimals = 2, locale = 'en-US'): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

function formatCompactUsd(value: number): string {
  if (value >= 1e12) return `$${(value / 1e12).toFixed(2)}T`;
  if (value >= 1e9) return `$${(value / 1e9).toFixed(1)}B`;
  if (value >= 1e6) return `$${(value / 1e6).toFixed(1)}M`;
  return `$${value.toFixed(0)}`;
}

const AssetBadge: React.FC<{ symbol: string; color: string; size?: 'sm' | 'md' }> = ({
  symbol,
  color,
  size = 'md',
}) => {
  const dim = size === 'sm' ? 'w-7 h-7 text-[10px]' : 'w-9 h-9 text-xs';
  return (
    <div
      className={`${dim} rounded-full flex items-center justify-center font-mono font-semibold text-white shrink-0`}
      style={{ backgroundColor: color }}
      aria-hidden="true"
    >
      {symbol.slice(0, 3)}
    </div>
  );
};

export const CryptoWalletView: React.FC = () => {
  const { apiClient, user, language } = useCustomerAuth();
  const { locale } = useTranslation();
  const c = COPY[language] || COPY.en;

  const [markets, setMarkets] = useState<CryptoMarketResponse | null>(null);
  const [portfolio, setPortfolio] = useState<CryptoPortfolioSummary | null>(null);
  const [accounts, setAccounts] = useState<CustomerAccountWithBalance[]>([]);
  const [selectedSymbol, setSelectedSymbol] = useState<CryptoSymbol>('BTC');
  const [chartRange, setChartRange] = useState<CryptoChartRange>('7D');
  const [chart, setChart] = useState<CryptoChartResponse | null>(null);
  const [loadingChart, setLoadingChart] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTableTab, setActiveTableTab] = useState<'MARKETS' | 'HOLDINGS'>('MARKETS');
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'BUY' | 'SELL'>('ALL');

  // Trade ticket state
  const [side, setSide] = useState<CryptoTradeSide>('BUY');
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [fiatAmount, setFiatAmount] = useState('100');
  const [assetQuantity, setAssetQuantity] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [tradeFeedback, setTradeFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [copiedAddress, setCopiedAddress] = useState(false);

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setIsLoading(true);
      else setIsRefreshing(true);
      setError(null);

      try {
        const [mktRes, portRes, accRes] = await Promise.all([
          apiClient.getCryptoMarkets(),
          apiClient.getCryptoPortfolio(),
          apiClient.getAccounts(),
        ]);

        if (mktRes.success && mktRes.data) {
          setMarkets(mktRes.data);
        } else {
          setError((mktRes as any).error?.message || 'Unable to load market quotes.');
        }

        if (portRes.success && portRes.data) {
          setPortfolio(portRes.data);
        }

        if (accRes.success && accRes.data) {
          const active = accRes.data.filter(
            (a) => a.status === 'ACTIVE' && !a.isRestricted && ['USD', 'BRL', 'XAF'].includes(a.currency),
          );
          setAccounts(active);
          setSelectedAccountId((prev) =>
            prev && active.some((a) => a.id === prev) ? prev : active[0]?.id || '',
          );
        }
      } catch (err: any) {
        setError(err?.message || 'Failed to load crypto wallet data.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [apiClient],
  );

  const loadChart = useCallback(
    async (symbol: CryptoSymbol, range: CryptoChartRange) => {
      setLoadingChart(true);
      try {
        const res = await apiClient.getCryptoChart(symbol, range);
        if (res.success && res.data) {
          setChart(res.data);
        }
      } catch {
        // Keep previous chart on transient fetch error
      } finally {
        setLoadingChart(false);
      }
    },
    [apiClient],
  );

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  useEffect(() => {
    loadChart(selectedSymbol, chartRange);
  }, [selectedSymbol, chartRange, loadChart]);

  useEffect(() => {
    const unsubscribe = subscribeSyncEvents((evt) => {
      if (
        evt.type === 'BALANCE_ADJUSTED' ||
        evt.type === 'ACCOUNT_UPDATED' ||
        evt.type === 'TRANSFER_COMPLETED' ||
        evt.type === 'CRYPTO_UPDATED'
      ) {
        if (!evt.targetCustomerId || evt.targetCustomerId === user?.id) {
          loadData(true);
        }
      }
    });
    return unsubscribe;
  }, [loadData, user?.id]);

  const selectedAsset: CryptoAssetQuote | undefined = useMemo(
    () => markets?.assets.find((a) => a.symbol === selectedSymbol),
    [markets, selectedSymbol],
  );

  const selectedHolding: CryptoHoldingDto | undefined = useMemo(
    () => portfolio?.holdings.find((h) => h.symbol === selectedSymbol),
    [portfolio, selectedSymbol],
  );

  const selectedAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId),
    [accounts, selectedAccountId],
  );

  const heldAssets = useMemo(
    () => (portfolio?.holdings || []).filter((h) => Number(h.quantity) > 0),
    [portfolio],
  );

  const filteredTrades: CryptoTradeDto[] = useMemo(() => {
    const list = portfolio?.trades || [];
    if (historyFilter === 'ALL') return list;
    return list.filter((t) => t.side === historyFilter);
  }, [portfolio, historyFilter]);

  const feeRatePct = markets?.feeRatePct ?? 0.25;
  const fxRate = useMemo(() => {
    if (!selectedAccount || !markets) return 1;
    return markets.fxPerUsd[selectedAccount.currency as 'USD' | 'BRL' | 'XAF'] || 1;
  }, [selectedAccount, markets]);

  const fiatDecimals = selectedAccount?.currency === 'XAF' ? 0 : 2;
  const fiatSymbol = selectedAccount ? CURRENCY_SYMBOLS[selectedAccount.currency] || '$' : '$';

  // Live order preview
  const orderPreview = useMemo(() => {
    if (!selectedAsset || !selectedAccount) return null;
    const feeFraction = new Decimal(feeRatePct).div(100);
    const priceUsd = new Decimal(selectedAsset.priceUsd);
    const fx = new Decimal(fxRate);

    try {
      if (side === 'BUY') {
        const clean = fiatAmount.trim();
        if (!clean) return null;
        const spend = new Decimal(clean);
        if (!spend.isFinite() || spend.lte(0)) return null;
        const fee = spend.times(feeFraction).toDecimalPlaces(fiatDecimals, Decimal.ROUND_HALF_UP);
        const netFiat = spend.minus(fee);
        const estQty = netFiat
          .div(fx)
          .div(priceUsd)
          .toDecimalPlaces(selectedAsset.quantityDecimals, Decimal.ROUND_DOWN);
        return {
          feeFiat: fee.toFixed(fiatDecimals),
          totalFiat: spend.toFixed(fiatDecimals),
          estQty: estQty.toFixed(selectedAsset.quantityDecimals),
          isValid: estQty.gt(0) && spend.div(fx).gte(1),
        };
      } else {
        const clean = assetQuantity.trim();
        if (!clean) return null;
        const qty = new Decimal(clean);
        if (!qty.isFinite() || qty.lte(0)) return null;
        const grossFiat = qty.times(priceUsd).times(fx).toDecimalPlaces(fiatDecimals, Decimal.ROUND_HALF_UP);
        const fee = grossFiat.times(feeFraction).toDecimalPlaces(fiatDecimals, Decimal.ROUND_HALF_UP);
        const netPayout = grossFiat.minus(fee);
        return {
          feeFiat: fee.toFixed(fiatDecimals),
          grossFiat: grossFiat.toFixed(fiatDecimals),
          totalFiat: netPayout.toFixed(fiatDecimals),
          isValid: qty.times(priceUsd).gte(1),
        };
      }
    } catch {
      return null;
    }
  }, [selectedAsset, selectedAccount, side, fiatAmount, assetQuantity, feeRatePct, fxRate, fiatDecimals]);

  const handleSubmitTrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount || !selectedAsset) return;
    setTradeFeedback(null);
    setIsSubmitting(true);

    try {
      const res = await apiClient.executeCryptoTrade(
        side === 'BUY'
          ? {
              accountId: selectedAccount.id,
              side: 'BUY',
              symbol: selectedAsset.symbol,
              fiatAmount: fiatAmount.trim(),
            }
          : {
              accountId: selectedAccount.id,
              side: 'SELL',
              symbol: selectedAsset.symbol,
              assetQuantity: assetQuantity.trim(),
            },
      );

      if (res.success && res.data) {
        const { trade, portfolio: updatedPortfolio } = res.data;
        setPortfolio(updatedPortfolio);
        if (side === 'SELL') setAssetQuantity('');
        const label = side === 'BUY' ? c.tradeSuccessBuy : c.tradeSuccessSell;
        setTradeFeedback({
          type: 'ok',
          text: `${label}: ${trade.assetQuantity} ${trade.symbol} · ${trade.fiatCurrency} ${trade.fiatTotal} (${trade.reference})`,
        });
        emitSyncEvent({
          type: 'CRYPTO_UPDATED',
          targetCustomerId: user?.id,
          accountId: selectedAccount.id,
          summary: `${trade.side} ${trade.assetQuantity} ${trade.symbol}`,
        });
        emitSyncEvent({
          type: 'BALANCE_ADJUSTED',
          targetCustomerId: user?.id,
          accountId: selectedAccount.id,
        });
        await loadData(true);
      } else {
        setTradeFeedback({
          type: 'err',
          text: (res as any).error?.message || 'Unable to execute trade.',
        });
      }
    } catch (err: any) {
      setTradeFeedback({
        type: 'err',
        text: err?.message || 'Unable to execute trade.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickBuyPercent = (pct: number) => {
    if (!selectedAccount) return;
    const avail = new Decimal(selectedAccount.balance.netBalance || '0');
    if (avail.lte(0)) return;
    const val = avail.times(pct).toDecimalPlaces(fiatDecimals, Decimal.ROUND_DOWN);
    setFiatAmount(val.toFixed(fiatDecimals));
  };

  const handleQuickSellPercent = (pct: number) => {
    if (!selectedHolding || !selectedAsset) return;
    const held = new Decimal(selectedHolding.quantity || '0');
    if (held.lte(0)) return;
    const val = held.times(pct).toDecimalPlaces(selectedAsset.quantityDecimals, Decimal.ROUND_DOWN);
    setAssetQuantity(val.toFixed(selectedAsset.quantityDecimals));
  };

  const handleCopyAddress = async () => {
    if (!selectedHolding?.vaultAddress) return;
    try {
      await navigator.clipboard.writeText(selectedHolding.vaultAddress);
      setCopiedAddress(true);
      window.setTimeout(() => setCopiedAddress(false), 1800);
    } catch {
      // Clipboard may be restricted
    }
  };

  const handleSelectAsset = (symbol: CryptoSymbol) => {
    setSelectedSymbol(symbol);
    setTradeFeedback(null);
    if (side === 'SELL') setAssetQuantity('');
  };

  const chartPositive = (chart?.changePct ?? selectedAsset?.change24hPct ?? 0) >= 0;
  const strokeColor = chartPositive ? '#059669' : '#e11d48';

  if (isLoading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-24 bg-white border border-slate-200 rounded-xl" />
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-8 h-96 bg-white border border-slate-200 rounded-xl" />
          <div className="xl:col-span-4 h-96 bg-white border border-slate-200 rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Portfolio KPI Summary Strip — Single flat container with hairline dividers */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">{c.portfolioValue}</p>
            <p className="mt-1.5 text-2xl font-semibold text-slate-950 font-mono tabular-nums tracking-tight">
              {formatUsd(portfolio?.totalValueUsd ?? 0, 2, locale)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {markets?.source === 'coingecko_live' ? c.liveQuotes : c.indicativeQuotes}
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">{c.unrealizedPnl}</p>
            {(() => {
              const pnl = portfolio?.totalUnrealizedPnlUsd ?? 0;
              const pct = portfolio?.totalUnrealizedPnlPct ?? 0;
              const positive = pnl >= 0;
              return (
                <>
                  <p
                    className={`mt-1.5 text-2xl font-semibold font-mono tabular-nums tracking-tight ${
                      pnl === 0 ? 'text-slate-950' : positive ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {pnl >= 0 ? '+' : ''}
                    {formatUsd(pnl, 2, locale)}
                  </p>
                  <p className="mt-1 text-xs font-mono tabular-nums text-slate-500">
                    {pct >= 0 ? '+' : ''}
                    {pct.toFixed(2)}%
                  </p>
                </>
              );
            })()}
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">{c.realizedPnl}</p>
            {(() => {
              const rpnl = portfolio?.realizedPnlUsd ?? 0;
              const positive = rpnl >= 0;
              return (
                <>
                  <p
                    className={`mt-1.5 text-2xl font-semibold font-mono tabular-nums tracking-tight ${
                      rpnl === 0 ? 'text-slate-950' : positive ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {rpnl >= 0 ? '+' : ''}
                    {formatUsd(rpnl, 2, locale)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {c.tradingFee} · {feeRatePct.toFixed(2)}%
                  </p>
                </>
              );
            })()}
          </div>

          <div className="p-5 flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500">{c.assetsHeld}</p>
              <p className="mt-1.5 text-2xl font-semibold text-slate-950 font-mono tabular-nums tracking-tight">
                {portfolio?.assetsHeldCount ?? 0}
                <span className="text-sm font-normal text-slate-400">
                  {' '}
                  / {markets?.assets.length ?? 6}
                </span>
              </p>
              <p className="mt-1 text-xs text-slate-500">BTC · ETH · SOL · USDC</p>
            </div>
            <button
              type="button"
              onClick={() => {
                loadData(true);
                loadChart(selectedSymbol, chartRange);
              }}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-950 border border-slate-200 hover:border-slate-300 bg-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{c.refresh}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Main 12-Column Trading Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left 8 Columns: Price Chart + Markets / Holdings Table */}
        <div className="xl:col-span-8 space-y-6 min-w-0">
          {/* Interactive Asset Chart Panel */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
            {selectedAsset && (
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-100">
                <div className="flex items-center gap-3.5 min-w-0">
                  <AssetBadge symbol={selectedAsset.symbol} color={selectedAsset.accentColor} />
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <h2 className="text-lg font-semibold text-slate-950 tracking-tight">
                        {selectedAsset.name}
                      </h2>
                      <span className="text-xs font-mono text-slate-500">{selectedAsset.symbol}</span>
                      <span className="text-xs text-slate-400" aria-hidden="true">·</span>
                      <span className="text-xs text-slate-500 truncate">{selectedAsset.network}</span>
                    </div>
                    <div className="flex items-baseline gap-3 mt-1 flex-wrap">
                      <span className="text-2xl font-semibold text-slate-950 font-mono tabular-nums tracking-tight">
                        {formatUsd(selectedAsset.priceUsd, selectedAsset.priceDecimals, locale)}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-mono font-semibold tabular-nums ${
                          chartPositive ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {chartPositive ? (
                          <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        {(chart?.changePct ?? selectedAsset.change24hPct) >= 0 ? '+' : ''}
                        {(chart?.changePct ?? selectedAsset.change24hPct).toFixed(2)}% ({chartRange})
                      </span>
                    </div>
                  </div>
                </div>

                {/* Segmented Timeframe Control */}
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start shrink-0">
                  {(['24H', '7D', '30D'] as CryptoChartRange[]).map((rng) => (
                    <button
                      key={rng}
                      type="button"
                      onClick={() => setChartRange(rng)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        chartRange === rng
                          ? 'bg-white text-slate-950 shadow-xs'
                          : 'text-slate-600 hover:text-slate-950'
                      }`}
                    >
                      {rng}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Chart Viewport */}
            <div className="mt-5 h-64 w-full">
              {chart && chart.points.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chart.points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="cryptoAreaFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={strokeColor} stopOpacity={0.18} />
                        <stop offset="95%" stopColor={strokeColor} stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={28}
                    />
                    <YAxis
                      domain={['auto', 'auto']}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickLine={false}
                      axisLine={false}
                      width={72}
                      tickFormatter={(v: number) =>
                        selectedAsset && selectedAsset.priceDecimals >= 4
                          ? `$${v.toFixed(2)}`
                          : `$${v.toLocaleString('en-US', { maximumFractionDigits: 0 })}`
                      }
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid #334155',
                        borderRadius: '8px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                      itemStyle={{ color: '#f8fafc', fontFamily: 'monospace' }}
                      labelStyle={{ color: '#94a3b8', marginBottom: '2px' }}
                      formatter={(val: any) => [
                        formatUsd(Number(val), selectedAsset?.priceDecimals ?? 2, locale),
                        selectedSymbol,
                      ]}
                    />
                    <Area
                      type="monotone"
                      dataKey="priceUsd"
                      stroke={strokeColor}
                      strokeWidth={2}
                      fill="url(#cryptoAreaFill)"
                      isAnimationActive={!loadingChart}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-sm text-slate-400">
                  Loading price history...
                </div>
              )}
            </div>

            {/* Quiet Range Metadata Line */}
            {chart && selectedAsset && (
              <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500">
                <span className="font-mono tabular-nums">
                  {c.high} ({chartRange}):{' '}
                  <strong className="text-slate-900 font-semibold">
                    {formatUsd(chart.highUsd, selectedAsset.priceDecimals, locale)}
                  </strong>
                </span>
                <span className="font-mono tabular-nums">
                  {c.low} ({chartRange}):{' '}
                  <strong className="text-slate-900 font-semibold">
                    {formatUsd(chart.lowUsd, selectedAsset.priceDecimals, locale)}
                  </strong>
                </span>
                <span className="font-mono tabular-nums">
                  24h Vol:{' '}
                  <strong className="text-slate-900 font-semibold">
                    {formatCompactUsd(selectedAsset.volume24hUsd)}
                  </strong>
                </span>
                <span className="font-mono tabular-nums">
                  Mkt Cap:{' '}
                  <strong className="text-slate-900 font-semibold">
                    {formatCompactUsd(selectedAsset.marketCapUsd)}
                  </strong>
                </span>
              </div>
            )}
          </section>

          {/* Markets & Holdings Table */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setActiveTableTab('MARKETS')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    activeTableTab === 'MARKETS'
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {c.tabMarkets} ({markets?.assets.length ?? 0})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTableTab('HOLDINGS')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    activeTableTab === 'HOLDINGS'
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {c.tabHoldings} ({heldAssets.length})
                </button>
              </div>
            </div>

            {activeTableTab === 'MARKETS' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 text-xs font-medium text-slate-500">
                      <th className="py-3 px-5">{c.colAsset}</th>
                      <th className="py-3 px-4 text-right">{c.colPrice}</th>
                      <th className="py-3 px-4 text-right">{c.col24h}</th>
                      <th className="py-3 px-4 text-right hidden sm:table-cell">{c.colBalance}</th>
                      <th className="py-3 px-5 text-right">{c.colValue}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {(markets?.assets || []).map((asset) => {
                      const h = portfolio?.holdings.find((item) => item.symbol === asset.symbol);
                      const isSelected = asset.symbol === selectedSymbol;
                      const pos = asset.change24hPct >= 0;
                      return (
                        <tr
                          key={asset.symbol}
                          onClick={() => handleSelectAsset(asset.symbol)}
                          className={`transition-colors cursor-pointer ${
                            isSelected ? 'bg-emerald-50/60' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="py-3.5 px-5">
                            <div className="flex items-center gap-3">
                              <AssetBadge symbol={asset.symbol} color={asset.accentColor} size="sm" />
                              <div>
                                <div className="font-semibold text-slate-950 leading-tight">
                                  {asset.name}
                                </div>
                                <div className="text-xs text-slate-500 mt-0.5">
                                  {asset.symbol} · {asset.category}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium text-slate-950">
                            {formatUsd(asset.priceUsd, asset.priceDecimals, locale)}
                          </td>
                          <td
                            className={`py-3.5 px-4 text-right font-mono tabular-nums font-medium ${
                              pos ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {pos ? '+' : ''}
                            {asset.change24hPct.toFixed(2)}%
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-600 hidden sm:table-cell">
                            {h && Number(h.quantity) > 0 ? h.quantity : '0'}
                          </td>
                          <td className="py-3.5 px-5 text-right font-mono tabular-nums font-semibold text-slate-950">
                            {formatUsd(h?.marketValueUsd ?? 0, 2, locale)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : heldAssets.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Wallet className="w-7 h-7 text-slate-300 mx-auto" />
                <p className="text-sm text-slate-500 max-w-md mx-auto">{c.emptyHoldings}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 text-xs font-medium text-slate-500">
                      <th className="py-3 px-5">{c.colAsset}</th>
                      <th className="py-3 px-4 text-right">{c.colBalance}</th>
                      <th className="py-3 px-4 text-right hidden sm:table-cell">{c.colAvgCost}</th>
                      <th className="py-3 px-4 text-right">{c.colValue}</th>
                      <th className="py-3 px-5 text-right">{c.colPnl}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {heldAssets.map((h) => {
                      const pos = h.unrealizedPnlUsd >= 0;
                      const asset = markets?.assets.find((a) => a.symbol === h.symbol);
                      return (
                        <tr
                          key={h.symbol}
                          onClick={() => handleSelectAsset(h.symbol)}
                          className={`transition-colors cursor-pointer ${
                            h.symbol === selectedSymbol ? 'bg-emerald-50/60' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="py-3.5 px-5">
                            <div className="flex items-center gap-3">
                              <AssetBadge symbol={h.symbol} color={h.accentColor} size="sm" />
                              <div>
                                <div className="font-semibold text-slate-950 leading-tight">{h.name}</div>
                                <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                                  {h.symbol} · {h.allocationPct.toFixed(1)}%
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-950">
                            {h.quantity}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-600 hidden sm:table-cell">
                            {formatUsd(h.avgCostUsd, asset?.priceDecimals ?? 2, locale)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-950">
                            {formatUsd(h.marketValueUsd, 2, locale)}
                          </td>
                          <td
                            className={`py-3.5 px-5 text-right font-mono tabular-nums font-medium ${
                              pos ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {pos ? '+' : ''}
                            {formatUsd(h.unrealizedPnlUsd, 2, locale)}{' '}
                            <span className="text-xs">
                              ({pos ? '+' : ''}
                              {h.unrealizedPnlPct.toFixed(1)}%)
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Right 4 Columns: Buy / Sell Trade Ticket + Vault Storage Address */}
        <aside className="xl:col-span-4 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
            {/* Segmented Buy / Sell Control */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-5">
              <button
                type="button"
                onClick={() => {
                  setSide('BUY');
                  setTradeFeedback(null);
                }}
                className={`py-2 text-sm font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  side === 'BUY'
                    ? 'bg-emerald-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {c.buy} {selectedSymbol}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSide('SELL');
                  setTradeFeedback(null);
                }}
                className={`py-2 text-sm font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  side === 'SELL'
                    ? 'bg-rose-700 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {c.sell} {selectedSymbol}
              </button>
            </div>

            {accounts.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-1.5">
                <Wallet className="w-6 h-6 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-slate-900">{c.noWalletTitle}</p>
                <p className="text-xs text-slate-600 leading-relaxed">{c.noWalletDesc}</p>
              </div>
            ) : (
              <form onSubmit={handleSubmitTrade} className="space-y-4">
                {/* Asset Selector */}
                <div>
                  <label
                    htmlFor="crypto-asset-select"
                    className="block text-xs font-medium text-slate-600 mb-1.5"
                  >
                    {c.colAsset}
                  </label>
                  <select
                    id="crypto-asset-select"
                    value={selectedSymbol}
                    onChange={(e) => handleSelectAsset(e.target.value as CryptoSymbol)}
                    className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border border-slate-200 rounded-lg text-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-800/30 focus:border-emerald-800"
                  >
                    {(markets?.assets || []).map((a) => (
                      <option key={a.symbol} value={a.symbol}>
                        {a.name} ({a.symbol}) — {formatUsd(a.priceUsd, a.priceDecimals, locale)}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Settlement Wallet Selector */}
                <div>
                  <label
                    htmlFor="crypto-wallet-select"
                    className="block text-xs font-medium text-slate-600 mb-1.5"
                  >
                    {c.walletLabel}
                  </label>
                  <select
                    id="crypto-wallet-select"
                    value={selectedAccountId}
                    onChange={(e) => setSelectedAccountId(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-medium bg-white border border-slate-200 rounded-lg text-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-800/30 focus:border-emerald-800"
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.currency} · {acc.accountNumber.slice(-6)} ({CURRENCY_SYMBOLS[acc.currency] || ''}
                        {new Decimal(acc.balance.netBalance || '0').toFixed(acc.currency === 'XAF' ? 0 : 2)})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Amount / Quantity Input */}
                {side === 'BUY' ? (
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <label htmlFor="crypto-fiat-amount" className="font-medium text-slate-600">
                        {c.amountToSpend} ({selectedAccount?.currency})
                      </label>
                      <span className="text-slate-500 font-mono tabular-nums">
                        {c.available}: {fiatSymbol}
                        {new Decimal(selectedAccount?.balance.netBalance || '0').toFixed(fiatDecimals)}
                      </span>
                    </div>
                    <input
                      id="crypto-fiat-amount"
                      type="number"
                      step={selectedAccount?.currency === 'XAF' ? '1' : '0.01'}
                      min="0"
                      value={fiatAmount}
                      onChange={(e) => setFiatAmount(e.target.value)}
                      placeholder="100.00"
                      className="w-full px-3.5 py-2.5 text-base font-mono tabular-nums font-semibold bg-white border border-slate-200 rounded-lg text-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-800/30 focus:border-emerald-800"
                    />
                    <div className="grid grid-cols-4 gap-1.5 mt-2">
                      {[0.1, 0.25, 0.5, 1].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => handleQuickBuyPercent(pct)}
                          className="py-1.5 text-xs font-medium text-slate-600 hover:text-slate-950 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                        >
                          {pct === 1 ? c.maxBtn : `${pct * 100}%`}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <label htmlFor="crypto-asset-qty" className="font-medium text-slate-600">
                        {c.quantityToSell} ({selectedSymbol})
                      </label>
                      <span className="text-slate-500 font-mono tabular-nums">
                        {c.available}: {selectedHolding?.quantity || '0'}
                      </span>
                    </div>
                    <input
                      id="crypto-asset-qty"
                      type="number"
                      step="any"
                      min="0"
                      value={assetQuantity}
                      onChange={(e) => setAssetQuantity(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3.5 py-2.5 text-base font-mono tabular-nums font-semibold bg-white border border-slate-200 rounded-lg text-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-800/30 focus:border-emerald-800"
                    />
                    <div className="grid grid-cols-4 gap-1.5 mt-2">
                      {[0.25, 0.5, 0.75, 1].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => handleQuickSellPercent(pct)}
                          className="py-1.5 text-xs font-medium text-slate-600 hover:text-slate-950 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                        >
                          {pct === 1 ? c.maxBtn : `${pct * 100}%`}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Order Breakdown (Hairline rows, zero nested card box) */}
                <div className="pt-3 border-t border-slate-100 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-slate-600">
                    <span>{c.unitPrice}</span>
                    <span className="font-mono tabular-nums font-medium text-slate-900">
                      {selectedAsset
                        ? formatUsd(selectedAsset.priceUsd, selectedAsset.priceDecimals, locale)
                        : '—'}
                    </span>
                  </div>
                  {selectedAccount && selectedAccount.currency !== 'USD' && (
                    <div className="flex items-center justify-between text-slate-600">
                      <span>{c.fxRate}</span>
                      <span className="font-mono tabular-nums font-medium text-slate-900">
                        1 USD = {fxRate.toFixed(selectedAccount.currency === 'XAF' ? 2 : 4)}{' '}
                        {selectedAccount.currency}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-slate-600">
                    <span>
                      {c.tradingFee} ({feeRatePct.toFixed(2)}%)
                    </span>
                    <span className="font-mono tabular-nums font-medium text-slate-900">
                      {orderPreview ? `${fiatSymbol}${orderPreview.feeFiat}` : '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-sm font-semibold text-slate-950">
                    <span>{side === 'BUY' ? c.estimatedReceive : c.netProceeds}</span>
                    <span className="font-mono tabular-nums">
                      {orderPreview
                        ? side === 'BUY'
                          ? `${orderPreview.estQty} ${selectedSymbol}`
                          : `${fiatSymbol}${orderPreview.totalFiat}`
                        : '—'}
                    </span>
                  </div>
                </div>

                {tradeFeedback && (
                  <div
                    className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                      tradeFeedback.type === 'ok'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    {tradeFeedback.type === 'ok' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" />
                    )}
                    <span className="leading-relaxed break-all">{tradeFeedback.text}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting || !orderPreview?.isValid}
                  className={`w-full py-2.5 px-4 rounded-lg text-sm font-semibold text-white transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    side === 'BUY'
                      ? 'bg-emerald-900 hover:bg-emerald-950'
                      : 'bg-rose-700 hover:bg-rose-800'
                  }`}
                >
                  {isSubmitting
                    ? c.processing
                    : `${side === 'BUY' ? c.submitBuy : c.submitSell} ${selectedSymbol}`}
                </button>

                <p className="text-[11px] text-slate-500 text-center">{c.minNote}</p>
              </form>
            )}
          </section>

          {/* Custody / Vault Receive Address Panel */}
          {selectedHolding && (
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-800 shrink-0" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-slate-950">{c.vaultTitle}</h3>
                </div>
                <span className="text-xs font-mono text-slate-500">{selectedHolding.symbol}</span>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">{c.vaultNote}</p>
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <div className="text-[11px] text-slate-500">{selectedHolding.network}</div>
                <div className="text-xs font-mono text-slate-900 break-all select-all leading-relaxed">
                  {selectedHolding.vaultAddress}
                </div>
                <button
                  type="button"
                  onClick={handleCopyAddress}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-950 border border-slate-200 hover:border-slate-300 bg-white rounded-lg transition-colors cursor-pointer"
                >
                  {copiedAddress ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      <span>{c.copied}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-slate-500" />
                      <span>{c.copyAddress}</span>
                    </>
                  )}
                </button>
              </div>
            </section>
          )}
        </aside>
      </div>

      {/* Executed Orders History Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-950">{c.historyTitle}</h3>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['ALL', 'BUY', 'SELL'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setHistoryFilter(f)}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  historyFilter === f
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {f === 'ALL' ? c.filterAll : f === 'BUY' ? c.buy : c.sell}
              </button>
            ))}
          </div>
        </div>

        {filteredTrades.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">{c.emptyHistory}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 text-xs font-medium text-slate-500">
                  <th className="py-3 px-5">{c.colDate}</th>
                  <th className="py-3 px-4">{c.colSide}</th>
                  <th className="py-3 px-4">{c.colAsset}</th>
                  <th className="py-3 px-4 text-right">{c.colQty}</th>
                  <th className="py-3 px-4 text-right hidden md:table-cell">{c.colPrice}</th>
                  <th className="py-3 px-4 text-right">{c.colTotal}</th>
                  <th className="py-3 px-5 text-right hidden lg:table-cell">{c.colRef}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredTrades.map((trade) => {
                  const isBuy = trade.side === 'BUY';
                  const sym = CURRENCY_SYMBOLS[trade.fiatCurrency] || '';
                  return (
                    <tr key={trade.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-5 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                        {new Date(trade.createdAt).toLocaleString(locale, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold ${
                            isBuy ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {isBuy ? (
                            <ArrowDownLeft className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          {isBuy ? c.buy : c.sell}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-950 whitespace-nowrap">
                        {trade.assetName}{' '}
                        <span className="text-xs font-mono text-slate-500">{trade.symbol}</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-950 whitespace-nowrap">
                        {trade.assetQuantity} {trade.symbol}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 hidden md:table-cell whitespace-nowrap">
                        {formatUsd(trade.unitPriceUsd, trade.unitPriceUsd < 10 ? 4 : 2, locale)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-950 whitespace-nowrap">
                        {isBuy ? '-' : '+'}
                        {sym}
                        {trade.fiatTotal} {trade.fiatCurrency}
                      </td>
                      <td className="py-3 px-5 text-right font-mono text-xs text-slate-500 hidden lg:table-cell whitespace-nowrap">
                        {trade.reference}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
