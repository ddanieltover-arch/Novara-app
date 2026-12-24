/**
 * Novara Financial — About / Institution Page
 */

import React from 'react';
import { useMarketingTranslation } from '../../i18n/marketingTranslations.ts';
import { MARKETING_IMAGES } from './assets.ts';
import { MarketingImage } from './MarketingImage.tsx';

export const AboutMarketingPage: React.FC = () => {
  const { mt } = useMarketingTranslation();

  return (
    <div>
      {/* Header */}
      <section className="bg-white border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 lg:py-22">
          <div className="max-w-3xl mb-12">
            <p className="text-xs font-semibold text-emerald-900 tracking-wide mb-3">
              {mt.about.kicker}
            </p>
            <h1
              className="font-display font-medium text-slate-950 tracking-tight leading-[1.1] text-balance"
              style={{ fontSize: 'clamp(2.15rem, 3.6vw, 3.25rem)' }}
            >
              {mt.about.title}
            </h1>
            <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed">
              {mt.about.body}
            </p>
          </div>

          <div className="aspect-[16/8] w-full rounded-2xl overflow-hidden border border-slate-200/80 bg-slate-100">
            <MarketingImage
              src={MARKETING_IMAGES.globalOffices}
              alt="Modern financial institution meeting lounge with oak slats and natural light"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Operating Principles */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 py-20 border-b border-slate-200/80">
        <h2 className="font-display text-2xl sm:text-3xl font-medium text-slate-950 tracking-tight mb-10">
          {mt.about.principlesTitle}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
          {mt.about.principles.map((p, idx) => (
            <div key={p.title} className="pt-6 border-t border-slate-300 space-y-2.5">
              <p className="text-xs font-mono text-slate-500 tabular-nums">0{idx + 1}</p>
              <h3 className="text-lg font-semibold text-slate-950">{p.title}</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{p.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Regional Presence */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 py-20">
        <h2 className="font-display text-2xl sm:text-3xl font-medium text-slate-950 tracking-tight mb-10">
          {mt.about.marketsTitle}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {mt.about.markets.map((m) => (
            <div key={m.city} className="bg-white border border-slate-200/90 rounded-2xl p-7 space-y-2">
              <p className="text-xs font-mono text-emerald-900 font-medium">{m.currency} · {m.region}</p>
              <h3 className="font-display text-2xl font-medium text-slate-950">{m.city}</h3>
              <p className="text-sm text-slate-600 leading-relaxed pt-1">{m.detail}</p>
            </div>
          ))}
        </div>

        {/* Quiet Transparency Notice */}
        <div className="mt-14 pt-8 border-t border-slate-200 max-w-3xl">
          <h3 className="text-sm font-semibold text-slate-900">{mt.about.noticeTitle}</h3>
          <p className="text-sm text-slate-600 leading-relaxed mt-1.5">{mt.about.noticeBody}</p>
        </div>
      </section>
    </div>
  );
};
