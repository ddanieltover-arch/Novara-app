/**
 * Novara Financial — Public Landing Page (Home)
 * Narrative arc: Proposition -> Capabilities -> Proof/Governance -> Market Voices -> Conversion
 */

import React from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { PublicPage, useMarketingTranslation } from '../../i18n/marketingTranslations.ts';
import { MARKETING_IMAGES } from './assets.ts';
import { MarketingImage } from './MarketingImage.tsx';
import { AnimatedMetricValue } from './AnimatedMetricValue.tsx';

interface HomePageProps {
  onNavigatePage: (page: PublicPage) => void;
  onEnterCustomerPortal: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  onNavigatePage,
  onEnterCustomerPortal,
}) => {
  const { mt } = useMarketingTranslation();

  const navigateAndScroll = (page: PublicPage) => {
    onNavigatePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div>
      {/* 1. Hero — Balanced 2-column split + full-width proof strip below */}
      <section className="bg-white border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 pt-12 pb-14 lg:pt-16 lg:pb-18">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-semibold text-emerald-900 tracking-wide mb-4">
                {mt.home.heroEyebrow}
              </p>
              <h1
                className="font-display font-medium text-slate-950 tracking-tight leading-[1.08] text-balance"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.65rem)' }}
              >
                {mt.home.heroTitle}
              </h1>
              <p className="mt-6 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                {mt.home.heroBody}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-5">
                <button
                  type="button"
                  onClick={onEnterCustomerPortal}
                  className="px-6 py-3 bg-emerald-900 hover:bg-emerald-950 text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
                >
                  <span>{mt.home.primaryCta}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => navigateAndScroll('accounts')}
                  className="text-sm font-semibold text-slate-800 hover:text-emerald-900 underline underline-offset-4 decoration-slate-300 hover:decoration-emerald-800 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {mt.home.secondaryCta}
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 min-h-[280px] sm:min-h-[360px] lg:min-h-[420px]">
              <div className="w-full h-full rounded-2xl overflow-hidden border border-slate-200/80 bg-slate-100">
                <MarketingImage
                  src={MARKETING_IMAGES.heroArchitecture}
                  alt="Modern travertine and glass banking atrium bathed in morning daylight"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* Full-width 4-column proof strip directly below hero split */}
          <div className="mt-14 pt-10 border-t border-slate-200/80 grid grid-cols-2 lg:grid-cols-4 gap-8">
            {mt.home.stats.map((stat, index) => (
              <div key={stat.label} className="space-y-1">
                <p className="font-display text-3xl sm:text-4xl font-medium text-slate-950 tabular-nums tracking-tight">
                  <AnimatedMetricValue value={stat.value} delayMs={index * 90} />
                </p>
                <p className="text-sm font-semibold text-slate-900">{stat.label}</p>
                <p className="text-xs text-slate-500 leading-relaxed">{stat.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 2. Capabilities — Asymmetric Bento Grid */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 py-20 lg:py-24">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-semibold text-emerald-900 tracking-wide mb-2">
            {mt.home.capabilitiesKicker}
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-medium text-slate-950 tracking-tight text-balance">
            {mt.home.capabilitiesTitle}
          </h2>
          <p className="mt-3 text-base text-slate-600 leading-relaxed">
            {mt.home.capabilitiesIntro}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Marquee Card 01 (span 7) */}
          <article className="lg:col-span-7 bg-white border border-slate-200/90 rounded-2xl overflow-hidden flex flex-col justify-between">
            <div className="aspect-[16/9] w-full overflow-hidden bg-slate-100">
              <MarketingImage
                src={MARKETING_IMAGES.multicurrencyDesk}
                alt="Walnut desk with dark emerald travel folio overlooking a financial district"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-7 flex-1 flex flex-col justify-between gap-5">
              <div>
                <h3 className="text-xl font-semibold text-slate-950 tracking-tight">
                  {mt.home.cap1Title}
                </h3>
                <p className="mt-2.5 text-sm sm:text-base text-slate-600 leading-relaxed">
                  {mt.home.cap1Body}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigateAndScroll('accounts')}
                className="self-start inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-900 hover:text-emerald-950 cursor-pointer"
              >
                <span>{mt.home.cap1Link}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </article>

          {/* Card 02 (span 5) — Clean typographic card */}
          <article className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl p-8 flex flex-col justify-between gap-8">
            <div>
              <h3 className="text-xl font-semibold text-slate-950 tracking-tight">
                {mt.home.cap2Title}
              </h3>
              <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
                {mt.home.cap2Body}
              </p>

              <div className="mt-8 pt-6 border-t border-slate-100 space-y-3 text-sm font-mono tabular-nums">
                <div className="flex items-center justify-between text-slate-700">
                  <span>USD → USD</span>
                  <span className="font-semibold text-emerald-900">$0.00 fee</span>
                </div>
                <div className="flex items-center justify-between text-slate-700">
                  <span>BRL → BRL</span>
                  <span className="font-semibold text-emerald-900">R$0.00 fee</span>
                </div>
                <div className="flex items-center justify-between text-slate-700">
                  <span>XAF → XAF</span>
                  <span className="font-semibold text-emerald-900">0 FCFA fee</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => navigateAndScroll('accounts')}
              className="self-start inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-900 hover:text-emerald-950 cursor-pointer"
            >
              <span>{mt.home.cap2Link}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </article>

          {/* Card 03 (span 5) — Payment card macro */}
          <article className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl overflow-hidden flex flex-col justify-between">
            <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100">
              <MarketingImage
                src={MARKETING_IMAGES.paymentCard}
                alt="Matte obsidian and brushed emerald metal payment card on travertine stone"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-7 flex-1 flex flex-col justify-between gap-4">
              <div>
                <h3 className="text-xl font-semibold text-slate-950 tracking-tight">
                  {mt.home.cap3Title}
                </h3>
                <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
                  {mt.home.cap3Body}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigateAndScroll('cards')}
                className="self-start inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-900 hover:text-emerald-950 cursor-pointer"
              >
                <span>{mt.home.cap3Link}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </article>

          {/* Card 04 (span 7) — Global Offices editorial visual */}
          <article className="lg:col-span-7 bg-white border border-slate-200/90 rounded-2xl overflow-hidden flex flex-col justify-between">
            <div className="aspect-[16/9] w-full overflow-hidden bg-slate-100">
              <MarketingImage
                src={MARKETING_IMAGES.globalOffices}
                alt="Serene oak-slatted financial lounge overlooking greenery"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-7 flex-1 flex flex-col justify-between gap-4">
              <div>
                <h3 className="text-xl font-semibold text-slate-950 tracking-tight">
                  {mt.home.cap4Title}
                </h3>
                <p className="mt-2.5 text-sm sm:text-base text-slate-600 leading-relaxed">
                  {mt.home.cap4Body}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigateAndScroll('contact')}
                className="self-start inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-900 hover:text-emerald-950 cursor-pointer"
              >
                <span>{mt.home.cap4Link}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </article>
        </div>
      </section>

      {/* 3. Ledger & Governance Band (Deep Slate Editorial Contrast) */}
      <section className="bg-slate-950 text-slate-100 py-20 lg:py-24">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <p className="text-xs font-semibold text-emerald-400 tracking-wide">
              {mt.home.securityKicker}
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-medium text-white tracking-tight leading-tight text-balance">
              {mt.home.securityTitle}
            </h2>
            <p className="text-base text-slate-300 leading-relaxed">
              {mt.home.securityBody}
            </p>

            <ul className="space-y-3 pt-2">
              {mt.home.securityPoints.map((pt) => (
                <li key={pt} className="flex items-start gap-3 text-sm text-slate-200 leading-relaxed">
                  <Check className="w-4 h-4 text-emerald-400 mt-1 shrink-0" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => navigateAndScroll('security')}
                className="inline-flex items-center gap-2 text-sm font-semibold text-white hover:text-emerald-300 underline underline-offset-4 decoration-slate-600 hover:decoration-emerald-400 transition-colors cursor-pointer"
              >
                <span>{mt.home.securityCta}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Double-Entry Proof Panel */}
          <div className="lg:col-span-6 bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-6 py-5 border-b border-slate-800">
              <p className="text-sm font-semibold text-white">{mt.home.ledgerExampleTitle}</p>
              <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                {mt.home.ledgerExampleSub}
              </p>
            </div>

            <div className="divide-y divide-slate-800 text-sm">
              <div className="px-6 py-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-slate-200 font-medium">{mt.home.ledgerDebitLabel}</p>
                  <p className="text-xs text-slate-400 font-mono mt-0.5">SIM-NOVARA-1010-USD-653496</p>
                </div>
                <span className="font-mono font-semibold text-rose-300 tabular-nums whitespace-nowrap">
                  −1,250.00
                </span>
              </div>

              <div className="px-6 py-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-slate-200 font-medium">{mt.home.ledgerCreditLabel}</p>
                  <p className="text-xs text-slate-400 font-mono mt-0.5">SIM-NOVARA-1010-USD-592810</p>
                </div>
                <span className="font-mono font-semibold text-emerald-300 tabular-nums whitespace-nowrap">
                  +1,250.00
                </span>
              </div>

              <div className="px-6 py-4 bg-slate-950/60 flex items-center justify-between gap-4">
                <p className="text-slate-300 font-semibold">{mt.home.ledgerNetLabel}</p>
                <span className="font-mono font-semibold text-white tabular-nums">
                  0.00 USD
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Regional Member Voices */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 py-20 lg:py-24">
        <div className="max-w-xl mb-12">
          <p className="text-xs font-semibold text-emerald-900 tracking-wide mb-2">
            {mt.home.voicesKicker}
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-medium text-slate-950 tracking-tight text-balance">
            {mt.home.voicesTitle}
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {mt.home.voices.map((v) => (
            <figure
              key={v.name}
              className="pt-6 border-t border-slate-300 flex flex-col justify-between gap-6"
            >
              <blockquote className="text-sm sm:text-base text-slate-700 leading-relaxed">
                “{v.quote}”
              </blockquote>
              <figcaption>
                <p className="text-sm font-semibold text-slate-950">{v.name}</p>
                <p className="text-xs text-slate-500 mt-0.5">{v.role}</p>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* 5. Closing Conversion Band */}
      <section className="bg-white border-t border-slate-200/80">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-20 flex flex-col lg:flex-row lg:items-end justify-between gap-8">
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl sm:text-4xl font-medium text-slate-950 tracking-tight text-balance">
              {mt.home.closingTitle}
            </h2>
            <p className="mt-3 text-base text-slate-600 leading-relaxed">
              {mt.home.closingBody}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={onEnterCustomerPortal}
              className="px-6 py-3 bg-emerald-900 hover:bg-emerald-950 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {mt.home.closingCta}
            </button>
            <button
              type="button"
              onClick={() => navigateAndScroll('contact')}
              className="px-5 py-3 text-sm font-semibold text-slate-800 border border-slate-300 hover:border-slate-400 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {mt.home.closingSecondary}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
