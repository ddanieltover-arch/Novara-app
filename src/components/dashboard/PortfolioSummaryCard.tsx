/**
 * Novara Financial — Light Editorial Multi-Currency Portfolio Summary
 */

import React from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { CustomerAccountWithBalance } from '@novara/shared';
import { useTranslation } from '../../i18n/translations.ts';
import { useCustomerAuth, DisplayCurrency } from '../../context/CustomerAuthContext.tsx';
import Decimal from 'decimal.js';
import {
  CURRENCY_SYMBOLS,
  PLATFORM_CURRENCY_LIST,
  POPULAR_CURRENCY_LIST,
  OTHER_CURRENCY_LIST,
} from '../../lib/currencies.ts';

interface PortfolioSummaryCardProps {
  accounts: CustomerAccountWithBalance[];
  isLoading?: boolean;
  hideBalances?: boolean;
  onToggleHideBalances?: () => void;
}

const FX_PER_USD: Record<DisplayCurrency, string> = Object.fromEntries(
  PLATFORM_CURRENCY_LIST.map((c) => [c.code, c.fxPerUsd]),
) as Record<DisplayCurrency, string>;

export const PortfolioSummaryCard: React.FC<PortfolioSummaryCardProps> = ({
  accounts,
  isLoading = false,
  hideBalances = false,
  onToggleHideBalances,
}) => {
  const { t, locale } = useTranslation();
  const { preferredCurrency, setPreferredCurrency } = useCustomerAuth();

  // Aggregate balances strictly per currency without cross-currency mixing
  const currencyTotals: Record<string, { available: Decimal; count: number }> = {
    USD: { available: new Decimal(0), count: 0 },
    BRL: { available: new Decimal(0), count: 0 },
    XAF: { available: new Decimal(0), count: 0 },
  };

  accounts.forEach((acc) => {
    const c = acc.currency;
    if (!currencyTotals[c]) {
      currencyTotals[c] = { available: new Decimal(0), count: 0 };
    }
    const net = new Decimal(acc.balance?.netBalance || '0');
    currencyTotals[c].available = currencyTotals[c].available.plus(net);
    currencyTotals[c].count += 1;
  });

  const activeCurrencies = Object.entries(currencyTotals).filter(([_, data]) => data.count > 0);

  // Indicative total converted into the user's persisted display currency
  const totalInPreferred = Object.entries(currencyTotals).reduce((sum, [code, data]) => {
    const rateFromUsd = FX_PER_USD[code as DisplayCurrency];
    if (!rateFromUsd) return sum;
    const inUsd = data.available.div(new Decimal(rateFromUsd));
    return sum.plus(inUsd.mul(new Decimal(FX_PER_USD[preferredCurrency])));
  }, new Decimal(0));

  const currencyNames: Record<string, string> = {
    ...Object.fromEntries(PLATFORM_CURRENCY_LIST.map((c) => [c.code, c.name])),
    USD: t.common.usdName,
    BRL: t.common.brlName,
    XAF: t.common.xafName,
  };

  const formatBalance = (amount: Decimal, code: string) => {
    const decimals = code === 'XAF' ? 0 : 2;
    const numeric = Number(amount.toFixed(decimals));
    if (Number.isNaN(numeric)) return amount.toFixed(decimals);
    return numeric.toLocaleString(locale, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  };

  return (
    <section className="bg-white rounded-2xl border border-slate-200/90 overflow-hidden hover:border-slate-300 hover:shadow-md hover:scale-[1.003] transition-[transform,box-shadow,border-color] duration-200 ease-out transform-gpu motion-reduce:transform-none motion-reduce:transition-none">
      {/* Header Row */}
      <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 tracking-tight">
            {t.overview.consolidatedHoldings}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 truncate">
            {t.overview.segregatedCurrency} · {t.cards.convertedEquivalent}{' '}
            <span className="font-mono font-semibold text-slate-800">
              {preferredCurrency}{' '}
              {hideBalances ? '•••••' : formatBalance(totalInPreferred, preferredCurrency)}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <select
            aria-label="Preferred display currency"
            value={preferredCurrency}
            onChange={(e) => setPreferredCurrency(e.target.value as DisplayCurrency)}
            className="px-2.5 py-1.5 text-xs font-mono font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-lg focus:outline-none focus:border-emerald-800 cursor-pointer"
          >
            <optgroup label="Popular">
              {POPULAR_CURRENCY_LIST.map((curr) => (
                <option key={curr.code} value={curr.code}>
                  {curr.code}
                </option>
              ))}
            </optgroup>
            <optgroup label="All (A–Z)">
              {OTHER_CURRENCY_LIST.map((curr) => (
                <option key={curr.code} value={curr.code}>
                  {curr.code}
                </option>
              ))}
            </optgroup>
          </select>

          {onToggleHideBalances && (
            <button
              type="button"
              onClick={onToggleHideBalances}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-950 border border-slate-200 hover:border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label={hideBalances ? 'Show balances' : 'Hide balances'}
            >
              {hideBalances ? (
                <Eye className="w-3.5 h-3.5" />
              ) : (
                <EyeOff className="w-3.5 h-3.5" />
              )}
              <span>{hideBalances ? 'Show' : 'Hide'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Balances Grid — separated by clean hairline dividers */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="p-6 space-y-3">
              <div className="h-3 w-28 bg-slate-100 rounded" />
              <div className="h-9 w-40 bg-slate-100 rounded" />
              <div className="h-3 w-24 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : activeCurrencies.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500">
          {t.overview.noActiveAccounts}
        </div>
      ) : (
        <div
          className={`grid grid-cols-1 ${
            activeCurrencies.length === 2
              ? 'sm:grid-cols-2'
              : activeCurrencies.length >= 3
                ? 'sm:grid-cols-2 lg:grid-cols-3'
                : 'sm:grid-cols-1'
          } divide-y sm:divide-y-0 sm:divide-x divide-slate-100`}
        >
          {activeCurrencies.map(([code, data]) => {
            const symbol = CURRENCY_SYMBOLS[code] || code;
            return (
              <div key={code} className="p-6 flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="truncate font-medium">
                    <span className="font-mono font-semibold text-slate-900">{code}</span>
                    <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                    <span>{currencyNames[code] || code}</span>
                  </span>
                  <span className="font-mono text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                    {data.count} {data.count === 1 ? t.common.account : t.common.accounts}
                  </span>
                </div>

                <div className="flex items-baseline gap-1.5">
                  <span className="text-base font-medium text-slate-400 font-sans">
                    {symbol}
                  </span>
                  <span className="font-display text-3xl sm:text-4xl font-medium text-slate-950 tracking-tight tabular-nums">
                    {hideBalances ? '•••••' : formatBalance(data.available, code)}
                  </span>
                </div>

                <p className="text-xs text-slate-500">
                  {t.common.availableBalance}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
