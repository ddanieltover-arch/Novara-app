/**
 * Novara Financial — Security & Ledger Architecture Page
 */

import React from 'react';
import { ArrowRight } from 'lucide-react';
import { useMarketingTranslation } from '../../i18n/marketingTranslations.ts';
import { MARKETING_IMAGES } from './assets.ts';
import { MarketingImage } from './MarketingImage.tsx';

interface SecurityMarketingPageProps {
  onEnterCustomerPortal: () => void;
  onOpenDevExplorer: () => void;
}

export const SecurityMarketingPage: React.FC<SecurityMarketingPageProps> = ({
  onEnterCustomerPortal,
  onOpenDevExplorer,
}) => {
  const { mt } = useMarketingTranslation();

  return (
    <div>
      {/* Hero */}
      <section className="bg-slate-950 text-slate-100 border-b border-slate-800">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 lg:py-22 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-semibold text-emerald-400 tracking-wide mb-3">
              {mt.security.kicker}
            </p>
            <h1
              className="font-display font-medium text-white tracking-tight leading-[1.1] text-balance"
              style={{ fontSize: 'clamp(2.15rem, 3.6vw, 3.25rem)' }}
            >
              {mt.security.title}
            </h1>
            <p className="mt-5 text-base text-slate-300 leading-relaxed max-w-xl">
              {mt.security.body}
            </p>
          </div>

          <div className="lg:col-span-6 min-h-[260px]">
            <div className="w-full h-full rounded-2xl overflow-hidden border border-slate-800 bg-slate-900">
              <MarketingImage
                src={MARKETING_IMAGES.securityVault}
                alt="Interlocking anodized dark slate steel fins and laminated glass panels"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Three Security Pillars */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 py-20">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
          {mt.security.pillars.map((pillar) => (
            <div key={pillar.title} className="pt-6 border-t border-slate-300 space-y-3">
              <h2 className="text-lg font-semibold text-slate-950 tracking-tight">{pillar.title}</h2>
              <p className="text-sm text-slate-600 leading-relaxed">{pillar.body}</p>
            </div>
          ))}
        </div>

        {/* Verification & Access Tiers */}
        <div className="mt-20">
          <h2 className="font-display text-2xl sm:text-3xl font-medium text-slate-950 tracking-tight mb-6">
            {mt.security.tiersTitle}
          </h2>
          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                    {mt.security.tierHeaders.map((h) => (
                      <th key={h} className="px-6 py-4">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {mt.security.tiers.map(([tier, req, access]) => (
                    <tr key={tier} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-6 py-4 font-semibold text-slate-950 whitespace-nowrap">{tier}</td>
                      <td className="px-6 py-4 text-slate-700">{req}</td>
                      <td className="px-6 py-4 text-slate-600">{access}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Call to Inspect Live Controls */}
        <div className="mt-20 bg-white border border-slate-200/90 rounded-2xl p-8 lg:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="max-w-xl">
            <h2 className="font-display text-2xl sm:text-3xl font-medium text-slate-950 tracking-tight">
              {mt.security.ctaTitle}
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-slate-600 leading-relaxed">
              {mt.security.ctaBody}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={onEnterCustomerPortal}
              className="px-6 py-3 bg-emerald-900 hover:bg-emerald-950 text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <span>{mt.security.ctaPrimary}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenDevExplorer}
              className="px-5 py-3 text-sm font-semibold text-slate-800 border border-slate-300 hover:border-slate-400 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {mt.security.ctaSecondary}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
