/**
 * Novara Financial — Spending & Cash-Flow Trend Analysis Chart (Recharts)
 *
 * Visualizes real single-currency inflows, outgoing transfers, and settled card
 * spending derived strictly from loaded ledger records (no fabricated data).
 */

import React, { useMemo, useState, useEffect } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { TrendingUp, ArrowRightLeft, CreditCard } from 'lucide-react';
import Decimal from 'decimal.js';
import { TransferRecord, CardTransactionDto } from '@novara/shared';
import { useTranslation } from '../../i18n/translations.ts';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { NavigationDestination } from '../layout/Sidebar.tsx';

interface CashFlowTrendChartProps {
  transfers: TransferRecord[];
  cardTransactions: CardTransactionDto[];
  availableCurrencies?: string[];
  hideBalances?: boolean;
  isLoading?: boolean;
  onNavigate?: (dest: NavigationDestination) => void;
}

type RangeKey = '7D' | '30D' | '90D';
type ModeKey = 'CASH_FLOW' | 'SPENDING';

interface ChartBucket {
  key: string;
  label: string;
  inflows: number;
  outflows: number;
  outgoingTransfers: number;
  cardSpend: number;
  net: number;
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  BRL: 'R$',
  XAF: 'FCFA ',
};

export const CashFlowTrendChart: React.FC<CashFlowTrendChartProps> = ({
  transfers,
  cardTransactions,
  availableCurrencies = [],
  hideBalances = false,
  isLoading = false,
  onNavigate,
}) => {
  const { user, preferredCurrency } = useCustomerAuth();
  const { t, locale } = useTranslation();

  const currencies = useMemo(() => {
    const set = new Set<string>(availableCurrencies);
    transfers.forEach((tr) => {
      if (tr.currency) set.add(tr.currency);
    });
    cardTransactions.forEach((tx) => {
      if (tx.currency) set.add(tx.currency);
    });
    if (set.size === 0) set.add(preferredCurrency || 'USD');
    return Array.from(set);
  }, [availableCurrencies, transfers, cardTransactions, preferredCurrency]);

  const [selectedCurrency, setSelectedCurrency] = useState<string>(
    currencies.includes(preferredCurrency) ? preferredCurrency : currencies[0] || 'USD',
  );
  const [range, setRange] = useState<RangeKey>('30D');
  const [mode, setMode] = useState<ModeKey>('CASH_FLOW');

  useEffect(() => {
    if (currencies.includes(preferredCurrency)) {
      setSelectedCurrency(preferredCurrency);
    } else if (!currencies.includes(selectedCurrency)) {
      setSelectedCurrency(currencies[0] || 'USD');
    }
  }, [preferredCurrency, currencies]);

  const decimals = selectedCurrency === 'XAF' ? 0 : 2;
  const symbol = CURRENCY_SYMBOLS[selectedCurrency] || `${selectedCurrency} `;

  const formatMoney = (value: number, compact = false) => {
    if (hideBalances) return t.overview.cashFlow.hiddenValue;
    if (compact) {
      if (Math.abs(value) >= 1_000_000) {
        return `${symbol}${(value / 1_000_000).toFixed(1)}M`;
      }
      if (Math.abs(value) >= 1_000) {
        return `${symbol}${(value / 1_000).toFixed(1)}k`;
      }
    }
    return `${symbol}${value.toLocaleString(locale, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })}`;
  };

  const { buckets, totals, hasActivity } = useMemo(() => {
    const days = range === '7D' ? 7 : range === '30D' ? 30 : 90;
    const now = new Date();
    now.setHours(23, 59, 59, 999);
    const start = new Date(now);
    start.setDate(now.getDate() - (days - 1));
    start.setHours(0, 0, 0, 0);

    const map = new Map<string, { inflows: Decimal; outTransfers: Decimal; cardSpend: Decimal; label: string }>();

    const toDayKey = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    const formatBucketLabel = (d: Date) =>
      new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(d);

    if (range === '90D') {
      // Group into weekly buckets across 90 days (~13 buckets)
      const cursor = new Date(start);
      while (cursor <= now) {
        const key = toDayKey(cursor);
        map.set(key, {
          inflows: new Decimal(0),
          outTransfers: new Decimal(0),
          cardSpend: new Decimal(0),
          label: formatBucketLabel(cursor),
        });
        cursor.setDate(cursor.getDate() + 7);
      }
    } else {
      for (let i = 0; i < days; i++) {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        map.set(toDayKey(d), {
          inflows: new Decimal(0),
          outTransfers: new Decimal(0),
          cardSpend: new Decimal(0),
          label: formatBucketLabel(d),
        });
      }
    }

    const bucketKeys = Array.from(map.keys());
    const findBucketKey = (date: Date): string | null => {
      if (date < start || date > now) return null;
      const dayKey = toDayKey(date);
      if (map.has(dayKey)) return dayKey;
      // Weekly bucket lookup for 90D
      for (let i = bucketKeys.length - 1; i >= 0; i--) {
        if (bucketKeys[i] <= dayKey) return bucketKeys[i];
      }
      return bucketKeys[0] || null;
    };

    let sumIn = new Decimal(0);
    let sumOutTransfers = new Decimal(0);
    let sumCardSpend = new Decimal(0);
    let activityCount = 0;

    transfers.forEach((tr) => {
      if (tr.currency !== selectedCurrency || tr.status !== 'COMPLETED') return;
      const dt = new Date(tr.createdAt);
      const bk = findBucketKey(dt);
      if (!bk) return;
      const bucket = map.get(bk)!;
      const amt = new Decimal(tr.amount || '0');
      const isOutgoing = tr.sourceCustomerId === user?.id;
      if (isOutgoing) {
        bucket.outTransfers = bucket.outTransfers.plus(amt);
        sumOutTransfers = sumOutTransfers.plus(amt);
      } else {
        bucket.inflows = bucket.inflows.plus(amt);
        sumIn = sumIn.plus(amt);
      }
      activityCount += 1;
    });

    cardTransactions.forEach((tx) => {
      if (tx.currency !== selectedCurrency || tx.status !== 'SETTLED') return;
      const dt = new Date(tx.createdAt);
      const bk = findBucketKey(dt);
      if (!bk) return;
      const bucket = map.get(bk)!;
      const amt = new Decimal(tx.amount || '0');
      bucket.cardSpend = bucket.cardSpend.plus(amt);
      sumCardSpend = sumCardSpend.plus(amt);
      activityCount += 1;
    });

    const builtBuckets: ChartBucket[] = Array.from(map.entries()).map(([key, v]) => {
      const outflows = v.outTransfers.plus(v.cardSpend);
      const net = v.inflows.minus(outflows);
      return {
        key,
        label: v.label,
        inflows: Number(v.inflows.toFixed(decimals)),
        outflows: Number(outflows.toFixed(decimals)),
        outgoingTransfers: Number(v.outTransfers.toFixed(decimals)),
        cardSpend: Number(v.cardSpend.toFixed(decimals)),
        net: Number(net.toFixed(decimals)),
      };
    });

    const totalOut = sumOutTransfers.plus(sumCardSpend);
    return {
      buckets: builtBuckets,
      totals: {
        inflows: Number(sumIn.toFixed(decimals)),
        outflows: Number(totalOut.toFixed(decimals)),
        cardSpend: Number(sumCardSpend.toFixed(decimals)),
        net: Number(sumIn.minus(totalOut).toFixed(decimals)),
      },
      hasActivity: activityCount > 0,
    };
  }, [transfers, cardTransactions, selectedCurrency, range, locale, user?.id, decimals]);

  if (isLoading) {
    return (
      <section className="bg-white rounded-2xl border border-slate-200/90 p-6 animate-pulse space-y-5">
        <div className="flex justify-between">
          <div className="h-4 w-52 bg-slate-100 rounded" />
          <div className="h-7 w-40 bg-slate-100 rounded-lg" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-12 bg-slate-100 rounded-lg" />
          ))}
        </div>
        <div className="h-56 bg-slate-100 rounded-xl" />
      </section>
    );
  }

  return (
    <section className="bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
      {/* Header Controls */}
      <div className="px-6 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-950 tracking-tight">
            {t.overview.cashFlow.title}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 truncate">
            {t.overview.cashFlow.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* View Mode */}
          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg text-xs">
            {(
              [
                { id: 'CASH_FLOW', label: t.overview.cashFlow.modeCashFlow },
                { id: 'SPENDING', label: t.overview.cashFlow.modeSpending },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMode(opt.id)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  mode === opt.id
                    ? 'bg-white text-slate-950 shadow-2xs font-semibold'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Timeframe */}
          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg text-xs font-mono">
            {(
              [
                { id: '7D', label: t.overview.cashFlow.range7d },
                { id: '30D', label: t.overview.cashFlow.range30d },
                { id: '90D', label: t.overview.cashFlow.range90d },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                  range === opt.id
                    ? 'bg-white text-slate-950 shadow-2xs font-semibold'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Currency Selector */}
          {currencies.length > 1 && (
            <select
              aria-label="Chart currency"
              value={selectedCurrency}
              onChange={(e) => setSelectedCurrency(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-mono font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-lg focus:outline-none focus:border-emerald-800 cursor-pointer"
            >
              {currencies.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 divide-x divide-slate-100 border-b border-slate-100">
        <div className="px-6 py-4">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <span className="w-2 h-2 rounded-sm bg-emerald-800 inline-block" />
            <span>{t.overview.cashFlow.inflows}</span>
          </div>
          <p className="mt-1 font-mono text-base sm:text-lg font-semibold text-emerald-900 tabular-nums">
            {formatMoney(totals.inflows)}
          </p>
        </div>

        <div className="px-6 py-4">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <span className="w-2 h-2 rounded-sm bg-slate-700 inline-block" />
            <span>{t.overview.cashFlow.outflows}</span>
          </div>
          <p className="mt-1 font-mono text-base sm:text-lg font-semibold text-slate-900 tabular-nums">
            {formatMoney(totals.outflows)}
          </p>
        </div>

        <div className="px-6 py-4">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <span className="w-2 h-2 rounded-sm bg-teal-600 inline-block" />
            <span>{t.overview.cashFlow.cardSpend}</span>
          </div>
          <p className="mt-1 font-mono text-base sm:text-lg font-semibold text-teal-800 tabular-nums">
            {formatMoney(totals.cardSpend)}
          </p>
        </div>

        <div className="px-6 py-4">
          <div className="text-[11px] font-medium text-slate-500">
            {t.overview.cashFlow.netFlow}
          </div>
          <p
            className={`mt-1 font-mono text-base sm:text-lg font-semibold tabular-nums ${
              totals.net >= 0 ? 'text-emerald-900' : 'text-rose-700'
            }`}
          >
            {hideBalances
              ? t.overview.cashFlow.hiddenValue
              : `${totals.net > 0 ? '+' : ''}${formatMoney(totals.net)}`}
          </p>
        </div>
      </div>

      {/* Chart Canvas */}
      <div className="p-6">
        {!hasActivity ? (
          <div className="h-56 flex flex-col items-center justify-center text-center px-4">
            <TrendingUp className="w-7 h-7 text-slate-300 mb-2.5" strokeWidth={1.5} />
            <p className="text-sm font-medium text-slate-800">
              {t.overview.cashFlow.emptyTitle}
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-md leading-relaxed">
              {t.overview.cashFlow.emptyDesc}
            </p>
            {onNavigate && (
              <div className="flex items-center gap-2.5 mt-4">
                <button
                  type="button"
                  onClick={() => onNavigate('transfers')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-900 hover:bg-emerald-950 text-white text-xs font-semibold cursor-pointer transition-colors"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  <span>{t.overview.cashFlow.ctaTransfer}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('cards')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer transition-colors"
                >
                  <CreditCard className="w-3.5 h-3.5 text-slate-600" />
                  <span>{t.overview.cashFlow.ctaCards}</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {mode === 'CASH_FLOW' ? (
                <AreaChart data={buckets} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="novaraInflowGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#065f46" stopOpacity={0.18} />
                      <stop offset="95%" stopColor="#065f46" stopOpacity={0.01} />
                    </linearGradient>
                    <linearGradient id="novaraOutflowGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#334155" stopOpacity={0.14} />
                      <stop offset="95%" stopColor="#334155" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={{ stroke: '#e2e8f0' }}
                    minTickGap={22}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={false}
                    width={62}
                    tickFormatter={(v) => (hideBalances ? '••' : formatMoney(Number(v), true))}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: '10px',
                      boxShadow: '0 6px 20px -6px rgba(15, 23, 42, 0.12)',
                      fontSize: '12px',
                    }}
                    labelStyle={{ fontWeight: 600, color: '#0f172a', marginBottom: '4px' }}
                    formatter={(val: any, name: any) => [
                      formatMoney(Number(val || 0)),
                      name === 'inflows'
                        ? t.overview.cashFlow.inflows
                        : t.overview.cashFlow.outflows,
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey="inflows"
                    stroke="#065f46"
                    strokeWidth={2}
                    fill="url(#novaraInflowGrad)"
                    activeDot={{ r: 4, fill: '#064e3b' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="outflows"
                    stroke="#334155"
                    strokeWidth={2}
                    fill="url(#novaraOutflowGrad)"
                    activeDot={{ r: 4, fill: '#0f172a' }}
                  />
                </AreaChart>
              ) : (
                <BarChart data={buckets} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={{ stroke: '#e2e8f0' }}
                    minTickGap={22}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={false}
                    width={62}
                    tickFormatter={(v) => (hideBalances ? '••' : formatMoney(Number(v), true))}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: '10px',
                      boxShadow: '0 6px 20px -6px rgba(15, 23, 42, 0.12)',
                      fontSize: '12px',
                    }}
                    labelStyle={{ fontWeight: 600, color: '#0f172a', marginBottom: '4px' }}
                    formatter={(val: any, name: any) => [
                      formatMoney(Number(val || 0)),
                      name === 'cardSpend'
                        ? t.overview.cashFlow.cardSpend
                        : t.overview.cashFlow.outgoingTransfers,
                    ]}
                  />
                  <Bar
                    dataKey="cardSpend"
                    stackId="spend"
                    fill="#0d9488"
                    radius={[0, 0, 0, 0]}
                    maxBarSize={28}
                  />
                  <Bar
                    dataKey="outgoingTransfers"
                    stackId="spend"
                    fill="#334155"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Subtle Footer */}
      <div className="px-6 py-3 border-t border-slate-100 bg-slate-50/40 flex items-center justify-between text-xs text-slate-500">
        <span>{t.overview.cashFlow.periodNote}</span>
        <span className="font-mono text-slate-700">{selectedCurrency}</span>
      </div>
    </section>
  );
};
