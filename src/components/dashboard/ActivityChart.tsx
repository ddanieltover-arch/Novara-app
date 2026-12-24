/**
 * Novara Financial — Editorial Transfer Activity Chart
 * Supports switching currencies across loaded transfers and clean hover readout.
 */

import React, { useState, useMemo, useEffect } from 'react';
import { BarChart3 } from 'lucide-react';
import { TransferRecord } from '@novara/shared';
import { useTranslation } from '../../i18n/translations.ts';

interface ActivityChartProps {
  transfers: TransferRecord[];
  primaryCurrency?: string;
  availableCurrencies?: string[];
  isLoading?: boolean;
}

export const ActivityChart: React.FC<ActivityChartProps> = ({
  transfers,
  primaryCurrency = 'USD',
  availableCurrencies = [],
  isLoading = false,
}) => {
  const { t, locale } = useTranslation();

  const currencies = useMemo(() => {
    const set = new Set<string>(availableCurrencies);
    transfers.forEach((tr) => {
      if (tr.currency) set.add(tr.currency);
    });
    if (set.size === 0 && primaryCurrency) set.add(primaryCurrency);
    return Array.from(set);
  }, [availableCurrencies, transfers, primaryCurrency]);

  const [selectedCurrency, setSelectedCurrency] = useState(primaryCurrency);
  const [hoveredItem, setHoveredItem] = useState<TransferRecord | null>(null);

  useEffect(() => {
    if (!currencies.includes(selectedCurrency)) {
      setSelectedCurrency(currencies[0] || primaryCurrency);
    }
  }, [currencies, selectedCurrency, primaryCurrency]);

  const currencyTransfers = useMemo(
    () => transfers.filter((tr) => tr.currency === selectedCurrency),
    [transfers, selectedCurrency],
  );

  const displayItems = useMemo(
    () => currencyTransfers.slice(0, 7).reverse(),
    [currencyTransfers],
  );

  const maxAmount = useMemo(() => {
    let max = 1;
    displayItems.forEach((tr) => {
      const val = parseFloat(tr.amount);
      if (!Number.isNaN(val) && val > max) max = val;
    });
    return max;
  }, [displayItems]);

  const formatAmount = (amount: string, currency: string) => {
    const decimals = currency === 'XAF' ? 0 : 2;
    const num = Number(amount);
    if (Number.isNaN(num)) return `${amount} ${currency}`;
    return `${num.toLocaleString(locale, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })} ${currency}`;
  };

  if (isLoading) {
    return (
      <div className="bg-white rounded-2xl p-6 border border-slate-200/90 animate-pulse space-y-5">
        <div className="h-4 w-32 bg-slate-100 rounded" />
        <div className="h-40 bg-slate-100 rounded-xl" />
      </div>
    );
  }

  return (
    <section className="bg-white rounded-2xl p-6 border border-slate-200/90 flex flex-col justify-between gap-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-950">{t.overview.activityTitle}</h3>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums truncate">
            {hoveredItem
              ? `${hoveredItem.reference.slice(-6)} · ${formatAmount(hoveredItem.amount, hoveredItem.currency)}`
              : `${currencyTransfers.length} ${t.overview.transfersRecorded} · ${selectedCurrency}`}
          </p>
        </div>

        {currencies.length > 1 && (
          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg shrink-0">
            {currencies.map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => {
                  setHoveredItem(null);
                  setSelectedCurrency(code);
                }}
                className={`px-2 py-1 text-[11px] font-mono font-semibold rounded-md transition-colors cursor-pointer ${
                  selectedCurrency === code
                    ? 'bg-white text-slate-950 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {code}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Bars or Empty State */}
      {displayItems.length === 0 ? (
        <div className="py-10 flex flex-col items-center justify-center text-center">
          <BarChart3 className="w-6 h-6 text-slate-300 mb-2" strokeWidth={1.5} />
          <p className="text-xs font-medium text-slate-700">{t.overview.noActivityTitle}</p>
          <p className="text-xs text-slate-400 mt-0.5 max-w-[210px] leading-relaxed">
            {t.overview.noActivityDesc}
          </p>
        </div>
      ) : (
        <div
          className="h-44 flex items-end gap-2.5 pt-4 pb-2 border-b border-slate-100"
          onMouseLeave={() => setHoveredItem(null)}
        >
          {displayItems.map((item, idx) => {
            const amountNum = parseFloat(item.amount) || 0;
            const heightPercent = Math.min(100, Math.max(12, (amountNum / maxAmount) * 100));
            const isCompleted = item.status === 'COMPLETED';
            const isHovered = hoveredItem?.id === item.id;

            return (
              <div
                key={item.id || idx}
                onMouseEnter={() => setHoveredItem(item)}
                className="flex-1 flex flex-col items-center gap-2 h-full justify-end cursor-default"
              >
                <div
                  className="w-full max-w-[28px] rounded-t-md transition-opacity duration-150"
                  style={{ height: `${heightPercent}%` }}
                >
                  <div
                    className={`w-full h-full rounded-t-md transition-colors duration-150 ${
                      isCompleted
                        ? isHovered
                          ? 'bg-emerald-950'
                          : 'bg-emerald-800/85'
                        : 'bg-slate-300'
                    }`}
                  />
                </div>

                <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                  {item.reference.slice(-4)}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Quiet Footer */}
      <p className="text-xs text-slate-500">
        {t.overview.balancedInvariant}
      </p>
    </section>
  );
};
