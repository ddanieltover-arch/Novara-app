/**
 * Novara Financial — Public Accounts & Transfers Page
 */

import React, { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { useMarketingTranslation } from '../../i18n/marketingTranslations.ts';
import { MARKETING_IMAGES } from './assets.ts';
import { MarketingImage } from './MarketingImage.tsx';
import { POPULAR_CURRENCY_LIST, OTHER_CURRENCY_LIST } from '../../lib/currencies.ts';

interface AccountsMarketingPageProps {
  onEnterCustomerPortal: () => void;
}

export const AccountsMarketingPage: React.FC<AccountsMarketingPageProps> = ({
  onEnterCustomerPortal,
}) => {
  const { mt } = useMarketingTranslation();
  const [selectedCode, setSelectedCode] = useState<'USD' | 'BRL' | 'XAF'>('USD');

  const activeCurrency = mt.accounts.tabs.find((tab) => tab.code === selectedCode) || mt.accounts.tabs[0];

  return (
    <div>
      {/* Page Hero */}
      <section className="bg-white border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-semibold text-emerald-900 tracking-wide mb-3">
              {mt.accounts.kicker}
            </p>
            <h1
              className="font-display font-medium text-slate-950 tracking-tight leading-[1.1] text-balance"
              style={{ fontSize: 'clamp(2.15rem, 3.6vw, 3.25rem)' }}
            >
              {mt.accounts.title}
            </h1>
            <p className="mt-5 text-base text-slate-600 leading-relaxed max-w-xl">
              {mt.accounts.body}
            </p>
            <div className="mt-8">
              <button
                type="button"
                onClick={onEnterCustomerPortal}
                className="px-6 py-3 bg-emerald-900 hover:bg-emerald-950 text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <span>{mt.accounts.cta}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 min-h-[260px]">
            <div className="w-full h-full rounded-2xl overflow-hidden border border-slate-200/80 bg-slate-100">
              <MarketingImage
                src={MARKETING_IMAGES.multicurrencyDesk}
                alt="Multi-currency banking desk overlooking city skyline"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Currency Wallet Explorer */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 py-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 mb-10">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-medium text-slate-950 tracking-tight">
              {mt.accounts.selectorTitle}
            </h2>
          </div>

          {/* Interactive segmented control (allowed button group) */}
          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
            {mt.accounts.tabs.map((tab) => (
              <button
                key={tab.code}
                type="button"
                onClick={() => setSelectedCode(tab.code as 'USD' | 'BRL' | 'XAF')}
                className={`px-4 py-2 text-sm font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  selectedCode === tab.code
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {tab.code}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-7 space-y-4">
            <p className="text-xs font-mono text-slate-500 tabular-nums">
              {activeCurrency.code} · {activeCurrency.precision}
            </p>
            <h3 className="font-display text-2xl sm:text-3xl font-medium text-slate-950 tracking-tight">
              {activeCurrency.name}
            </h3>
            <p className="text-sm text-slate-500">{activeCurrency.region}</p>
            <p className="text-base text-slate-600 leading-relaxed pt-2">
              {activeCurrency.summary}
            </p>
          </div>

          <div className="lg:col-span-5 flex flex-col justify-between gap-6 border-t lg:border-t-0 lg:border-l border-slate-100 pt-6 lg:pt-0 lg:pl-10">
            <ul className="space-y-3.5">
              {activeCurrency.highlights.map((item) => (
                <li key={item} className="flex items-start gap-3 text-sm text-slate-700">
                  <Check className="w-4 h-4 text-emerald-800 mt-0.5 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={onEnterCustomerPortal}
              className="self-start inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-900 hover:text-emerald-950 cursor-pointer"
            >
              <span>{mt.accounts.cta}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Popular & Global Currencies Overview */}
        <div className="mt-20">
          <div className="max-w-2xl mb-8">
            <h2 className="font-display text-2xl sm:text-3xl font-medium text-slate-950 tracking-tight">
              {mt.accounts.popularCurrenciesTitle}
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-slate-600 leading-relaxed">
              {mt.accounts.popularCurrenciesBody}
            </p>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-x divide-y divide-slate-100">
              {POPULAR_CURRENCY_LIST.map((c) => (
                <div key={c.code} className="px-4 py-3.5">
                  <p className="font-mono text-sm font-semibold text-slate-950 tabular-nums">
                    {c.code}
                    <span className="ml-1.5 font-normal text-slate-400">{c.symbol}</span>
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">{c.name}</p>
                </div>
              ))}
              <div className="px-4 py-3.5 bg-slate-50/80 flex flex-col justify-center">
                <p className="font-mono text-sm font-semibold text-emerald-900 tabular-nums">
                  +{OTHER_CURRENCY_LIST.length}
                </p>
                <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                  {mt.accounts.otherCurrenciesLabel}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Fee & Transfer Schedule Table */}
        <div className="mt-20">
          <h2 className="font-display text-2xl sm:text-3xl font-medium text-slate-950 tracking-tight mb-6">
            {mt.accounts.feesTitle}
          </h2>
          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                    {mt.accounts.feeHeaders.map((h) => (
                      <th key={h} className="px-6 py-4">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {mt.accounts.fees.map(([service, cost, settlement]) => (
                    <tr key={service} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-6 py-4 font-medium text-slate-900">{service}</td>
                      <td className="px-6 py-4 font-mono tabular-nums text-emerald-900 font-medium">{cost}</td>
                      <td className="px-6 py-4 text-slate-600">{settlement}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
