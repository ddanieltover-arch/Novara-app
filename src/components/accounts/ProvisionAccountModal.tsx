/**
 * Novara Financial — Provision New Account Modal
 * Harmonized light editorial design with EN / PT / FR translations.
 */

import React, { useState } from 'react';
import { X, Plus, ShieldCheck, AlertCircle } from 'lucide-react';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { useTranslation } from '../../i18n/translations.ts';
import { CustomerAccountWithBalance, PlatformCurrencyCode } from '@novara/shared';
import { POPULAR_CURRENCY_LIST, OTHER_CURRENCY_LIST } from '../../lib/currencies.ts';

interface ProvisionAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStartKyc?: () => void;
  onAccountCreated: (account: CustomerAccountWithBalance) => void;
}

export const ProvisionAccountModal: React.FC<ProvisionAccountModalProps> = ({
  isOpen,
  onClose,
  onStartKyc,
  onAccountCreated,
}) => {
  const { apiClient, user } = useCustomerAuth();
  const { t } = useTranslation();
  const [currency, setCurrency] = useState<PlatformCurrencyCode>(user?.preferredCurrency || 'USD');
  const [accountType, setAccountType] = useState<'WALLET' | 'CHECKING' | 'SAVINGS'>('WALLET');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [onboardingStatus, setOnboardingStatus] = useState<string | null>(null);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);

  React.useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setError(null);
    setIsCheckingStatus(true);

    apiClient
      .getMyOnboardingApplication()
      .then((res) => {
        if (!cancelled && res?.data?.status) {
          setOnboardingStatus(String(res.data.status));
        }
      })
      .catch(() => {
        if (!cancelled) setOnboardingStatus(null);
      })
      .finally(() => {
        if (!cancelled) setIsCheckingStatus(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, apiClient]);

  if (!isOpen) return null;

  const isOnboardingBlocked = onboardingStatus !== null && onboardingStatus !== 'APPROVED';
  const statusLabel = onboardingStatus
    ? onboardingStatus.replace(/_/g, ' ').toLowerCase()
    : 'not started';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isOnboardingBlocked) {
      setError(
        `Identity verification must be approved before opening a new currency account (current status: ${statusLabel}).`,
      );
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await apiClient.provisionAccount({
        currency,
        accountType,
      });

      if (res.data) {
        onAccountCreated(res.data);
        onClose();
      }
    } catch (err: any) {
      const rawMessage = String(err?.message || '');
      if (
        err?.error === 'UnapprovedCustomerError' ||
        rawMessage.includes('APPROVED onboarding application')
      ) {
        setOnboardingStatus('DRAFT');
        setError(
          'Identity verification must be approved before opening a new currency account. Complete onboarding review first, then try again.',
        );
      } else {
        setError(
          rawMessage || 'Failed to provision account. An account in this currency may already exist.',
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // All 9 supported platform currencies are available via PLATFORM_CURRENCY_LIST

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-xl border border-slate-200 overflow-hidden">
        {/* Light Editorial Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-900">
              <Plus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display text-lg font-medium text-slate-950">
                {t.cards.accountModalOpenTitle}
              </h3>
              <p className="text-xs text-slate-500">{t.cards.accountModalOpenSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {isOnboardingBlocked && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-2 flex-1">
                <div className="space-y-0.5">
                  <p className="font-semibold">KYC verification required</p>
                  <p className="text-amber-900/90 leading-relaxed">
                    Your primary account opens automatically once your identity verification is
                    approved (current status: <span className="font-medium capitalize">{statusLabel}</span>).
                  </p>
                </div>
                {onStartKyc && (
                  <button
                    type="button"
                    onClick={onStartKyc}
                    className="inline-flex items-center px-3 py-1.5 bg-amber-900 hover:bg-amber-950 text-white rounded-lg text-[11px] font-semibold cursor-pointer transition-colors"
                  >
                    Complete KYC verification
                  </button>
                )}
              </div>
            </div>
          )}

          {error && !isOnboardingBlocked && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Select Currency */}
          <div>
            <label
              htmlFor="provision-currency"
              className="text-xs font-semibold text-slate-900 block mb-2"
            >
              {t.cards.accountModalCurrencyLabel}
            </label>
            <select
              id="provision-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as PlatformCurrencyCode)}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800 cursor-pointer"
            >
              <optgroup label="Popular currencies">
                {POPULAR_CURRENCY_LIST.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.code} — {opt.name} ({opt.symbol})
                  </option>
                ))}
              </optgroup>
              <optgroup label="All other currencies (A–Z)">
                {OTHER_CURRENCY_LIST.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.code} — {opt.name} ({opt.symbol})
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          {/* Select Account Type */}
          <div>
            <label className="text-xs font-semibold text-slate-900 block mb-2">
              {t.cards.accountModalTypeLabel}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['WALLET', 'CHECKING', 'SAVINGS'] as const).map((type) => (
                <button
                  type="button"
                  key={type}
                  onClick={() => setAccountType(type)}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    accountType === type
                      ? 'bg-emerald-900 text-white border-emerald-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>
          </div>

          {/* Info note */}
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 text-[11px] text-slate-600 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-800 shrink-0 mt-0.5" />
            <span>{t.cards.accountModalNote}</span>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              {t.cards.cancel}
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isCheckingStatus || isOnboardingBlocked}
              className="px-4 py-2 bg-emerald-900 hover:bg-emerald-950 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
            >
              {isCheckingStatus
                ? t.common.loading
                : isSubmitting
                  ? t.cards.accountModalSubmitting
                  : t.cards.accountModalSubmit}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
