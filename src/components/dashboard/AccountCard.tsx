/**
 * Novara Financial — Editorial Customer Account Card
 */

import React, { useState } from 'react';
import { ArrowRightLeft, Copy, Check, CheckCircle2, ShieldAlert, Lock, Clock } from 'lucide-react';
import { CustomerAccountWithBalance, CustomerAccountStatus } from '@novara/shared';
import { useTranslation } from '../../i18n/translations.ts';
import { CURRENCY_SYMBOLS } from '../../lib/currencies.ts';

interface AccountCardProps {
  account: CustomerAccountWithBalance;
  onSelect: (account: CustomerAccountWithBalance) => void;
  onTransfer?: (account: CustomerAccountWithBalance) => void;
  hideBalance?: boolean;
}

export const AccountCard: React.FC<AccountCardProps> = ({
  account,
  onSelect,
  onTransfer,
  hideBalance = false,
}) => {
  const { t, locale } = useTranslation();
  const [copied, setCopied] = useState(false);

  const formatMaskedAccount = (num: string): string => {
    if (!num) return '•••• 0000';
    const tail = num.slice(-4);
    return `${account.currency} · •••• ${tail}`;
  };

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(account.accountNumber);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in some sandboxed contexts
    }
  };

  const formatBalance = () => {
    const decimals = account.currency === 'XAF' ? 0 : 2;
    const numeric = Number(account.balance?.netBalance || '0');
    if (Number.isNaN(numeric)) return account.balance?.netBalance || '0';
    return numeric.toLocaleString(locale, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  };

  const renderStatus = (status: CustomerAccountStatus) => {
    switch (status) {
      case 'ACTIVE':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 whitespace-nowrap shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
            {t.common.active}
          </span>
        );
      case 'RESTRICTED':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-800 whitespace-nowrap shrink-0">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-700" />
            {t.common.restricted}
          </span>
        );
      case 'SUSPENDED':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-800 whitespace-nowrap shrink-0">
            <Lock className="w-3.5 h-3.5 text-rose-700" />
            {t.common.suspended}
          </span>
        );
      case 'CLOSED':
        return (
          <span className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
            {t.common.closed}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0">
            <Clock className="w-3.5 h-3.5" />
            {t.common.pending}
          </span>
        );
    }
  };

  const symbol = CURRENCY_SYMBOLS[account.currency] || account.currency;
  const isOperable = account.status === 'ACTIVE';

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(account)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(account);
        }
      }}
      className="bg-white rounded-2xl p-5 border border-slate-200/90 hover:border-slate-300 hover:shadow-md hover:scale-[1.015] active:scale-[0.995] transition-[transform,box-shadow,border-color] duration-200 ease-out transform-gpu motion-reduce:transform-none motion-reduce:transition-none cursor-pointer flex flex-col justify-between gap-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
    >
      {/* Top Row: Title + unboxed status */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-950 capitalize truncate">
            {(account.accountType || 'Wallet').toLowerCase()} {t.accounts.walletAccount}
          </p>
          <div className="flex items-center gap-1.5 mt-0.5">
            <span className="text-xs font-mono text-slate-500 tabular-nums truncate">
              {formatMaskedAccount(account.accountNumber)}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              title={copied ? 'Copied' : 'Copy account number'}
              aria-label={copied ? 'Copied account number' : 'Copy account number'}
              className="p-0.5 text-slate-400 hover:text-emerald-900 transition-colors cursor-pointer shrink-0"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
        {renderStatus(account.status)}
      </div>

      {/* Balance */}
      <div>
        <div className="flex items-baseline gap-1.5">
          <span className="text-sm font-medium text-slate-400">{symbol}</span>
          <span className="font-display text-2xl sm:text-3xl font-medium text-slate-950 tracking-tight tabular-nums">
            {hideBalance ? '•••••' : formatBalance()}
          </span>
        </div>
        <p className="text-xs text-slate-500 mt-1">{t.accounts.overdraftProtected}</p>
      </div>

      {/* Footer Actions */}
      <div className="pt-3.5 border-t border-slate-100 flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-slate-600 hover:text-slate-950 transition-colors">
          {t.accounts.viewDetails}
        </span>

        {isOperable && onTransfer && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTransfer(account);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900 hover:text-emerald-950 cursor-pointer whitespace-nowrap"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span>{t.accounts.transfer}</span>
          </button>
        )}
      </div>
    </div>
  );
};
