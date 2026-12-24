/**
 * Novara Financial — Cards & Lending Planning Page
 */

import React, { useState, useMemo } from 'react';
import { useMarketingTranslation } from '../../i18n/marketingTranslations.ts';
import { MARKETING_IMAGES } from './assets.ts';
import { MarketingImage } from './MarketingImage.tsx';

export const CardsAndLendingPage: React.FC = () => {
  const { mt } = useMarketingTranslation();
  const [finish, setFinish] = useState<'emerald' | 'slate'>('emerald');

  // Interactive Loan Repayment Calculator state
  const [principal, setPrincipal] = useState(45000);
  const [annualRate, setAnnualRate] = useState(6.25);
  const [termMonths, setTermMonths] = useState(60);

  const calculation = useMemo(() => {
    const monthlyRate = annualRate / 100 / 12;
    let monthlyPayment = 0;
    if (monthlyRate === 0) {
      monthlyPayment = principal / Math.max(termMonths, 1);
    } else {
      const factor = Math.pow(1 + monthlyRate, termMonths);
      monthlyPayment = (principal * (monthlyRate * factor)) / (factor - 1);
    }
    const totalPaid = monthlyPayment * termMonths;
    const totalInterest = Math.max(0, totalPaid - principal);
    const principalShare = totalPaid > 0 ? (principal / totalPaid) * 100 : 100;
    return {
      monthlyPayment,
      totalPaid,
      totalInterest,
      principalShare,
    };
  }, [principal, annualRate, termMonths]);

  const formatUsd = (amount: number) =>
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 2,
    }).format(amount);

  return (
    <div>
      {/* Hero */}
      <section className="bg-white border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-semibold text-emerald-900 tracking-wide mb-3">
              {mt.cards.kicker}
            </p>
            <h1
              className="font-display font-medium text-slate-950 tracking-tight leading-[1.1] text-balance"
              style={{ fontSize: 'clamp(2.15rem, 3.6vw, 3.25rem)' }}
            >
              {mt.cards.title}
            </h1>
            <p className="mt-5 text-base text-slate-600 leading-relaxed max-w-xl">
              {mt.cards.body}
            </p>
            <p className="mt-6 text-xs text-slate-500">
              {mt.cards.cardRoadmapNote}
            </p>
          </div>

          <div className="lg:col-span-6 flex flex-col gap-4">
            <div className="flex-1 min-h-[260px] rounded-2xl overflow-hidden border border-slate-200/80 bg-slate-100 relative">
              <MarketingImage
                src={MARKETING_IMAGES.paymentCard}
                alt="Minimalist obsidian and emerald debit card resting on pale travertine"
                className={`w-full h-full object-cover transition-all duration-300 ${
                  finish === 'slate' ? 'grayscale-[85%] contrast-[1.06]' : ''
                }`}
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <span className="text-xs font-semibold text-slate-500">{mt.cards.finishLabel}</span>
              <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                {mt.cards.finishes.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFinish(f.id as 'emerald' | 'slate')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      finish === f.id
                        ? 'bg-white text-slate-950 shadow-xs'
                        : 'text-slate-600 hover:text-slate-950'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Card Controls Overview */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 py-16 lg:py-20 border-b border-slate-200/80">
        <h2 className="font-display text-2xl sm:text-3xl font-medium text-slate-950 tracking-tight mb-10">
          {mt.cards.cardSectionTitle}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {mt.cards.controls.map((ctrl, idx) => (
            <div key={ctrl.title} className="pt-6 border-t border-slate-300 space-y-2.5">
              <p className="text-xs font-mono text-slate-500 tabular-nums">0{idx + 1}</p>
              <h3 className="text-lg font-semibold text-slate-950">{ctrl.title}</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{ctrl.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Loan Repayment Calculator */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 py-20">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-semibold text-emerald-900 tracking-wide mb-2">
            {mt.cards.calcKicker}
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-medium text-slate-950 tracking-tight text-balance">
            {mt.cards.calcTitle}
          </h2>
          <p className="mt-3 text-base text-slate-600 leading-relaxed">
            {mt.cards.calcBody}
          </p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Controls */}
          <div className="lg:col-span-7 p-8 space-y-7">
            <div>
              <div className="flex items-center justify-between mb-2">
                <label htmlFor="loan-principal" className="text-sm font-semibold text-slate-800">
                  {mt.cards.principalLabel}
                </label>
                <span className="font-mono text-sm font-semibold text-slate-950 tabular-nums">
                  {formatUsd(principal)}
                </span>
              </div>
              <input
                id="loan-principal"
                type="range"
                min={5000}
                max={500000}
                step={5000}
                value={principal}
                onChange={(e) => setPrincipal(Number(e.target.value))}
                className="w-full accent-emerald-900 cursor-pointer"
              />
              <div className="flex justify-between text-xs text-slate-400 font-mono mt-1 tabular-nums">
                <span>$5,000</span>
                <span>$500,000</span>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label htmlFor="loan-rate" className="text-sm font-semibold text-slate-800">
                  {mt.cards.rateLabel}
                </label>
                <span className="font-mono text-sm font-semibold text-slate-950 tabular-nums">
                  {annualRate.toFixed(2)}%
                </span>
              </div>
              <input
                id="loan-rate"
                type="range"
                min={0}
                max={18}
                step={0.25}
                value={annualRate}
                onChange={(e) => setAnnualRate(Number(e.target.value))}
                className="w-full accent-emerald-900 cursor-pointer"
              />
              <div className="flex justify-between text-xs text-slate-400 font-mono mt-1 tabular-nums">
                <span>0%</span>
                <span>18%</span>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label htmlFor="loan-term" className="text-sm font-semibold text-slate-800">
                  {mt.cards.termLabel}
                </label>
                <span className="font-mono text-sm font-semibold text-slate-950 tabular-nums">
                  {termMonths} mo
                </span>
              </div>
              <input
                id="loan-term"
                type="range"
                min={12}
                max={360}
                step={12}
                value={termMonths}
                onChange={(e) => setTermMonths(Number(e.target.value))}
                className="w-full accent-emerald-900 cursor-pointer"
              />
              <div className="flex justify-between text-xs text-slate-400 font-mono mt-1 tabular-nums">
                <span>12 mo</span>
                <span>360 mo</span>
              </div>
            </div>
          </div>

          {/* Live Summary */}
          <div className="lg:col-span-5 bg-slate-950 text-slate-100 p-8 flex flex-col justify-between gap-8">
            <div>
              <p className="text-xs font-medium text-slate-400">{mt.cards.monthlyLabel}</p>
              <p className="font-display text-4xl sm:text-5xl font-medium text-white tabular-nums mt-2 tracking-tight">
                {formatUsd(calculation.monthlyPayment)}
              </p>

              {/* Proportional bar */}
              <div className="mt-8 space-y-2.5">
                <div className="h-2.5 w-full rounded-full overflow-hidden bg-slate-800 flex">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-200"
                    style={{ width: `${calculation.principalShare}%` }}
                  />
                  <div
                    className="h-full bg-slate-400 transition-all duration-200"
                    style={{ width: `${100 - calculation.principalShare}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-slate-300 tabular-nums">
                  <span>{mt.cards.principalLegend}: {calculation.principalShare.toFixed(0)}%</span>
                  <span>{mt.cards.interestLegend}: {(100 - calculation.principalShare).toFixed(0)}%</span>
                </div>
              </div>
            </div>

            <div className="pt-6 border-t border-slate-800 space-y-3 text-sm tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">{mt.cards.totalInterestLabel}</span>
                <span className="font-mono font-semibold text-slate-200">
                  {formatUsd(calculation.totalInterest)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">{mt.cards.totalPaidLabel}</span>
                <span className="font-mono font-semibold text-white">
                  {formatUsd(calculation.totalPaid)}
                </span>
              </div>
              <p className="text-xs text-slate-500 pt-3 leading-relaxed">
                {mt.cards.calcDisclaimer}
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
