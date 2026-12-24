/**
 * Novara Financial — Customer Account Details & Audit History Modal
 * Harmonized light editorial design with EN / PT / FR translations.
 */

import React, { useState, useEffect } from 'react';
import {
  X,
  Wallet,
  ShieldAlert,
  ArrowRightLeft,
  Clock,
  Info,
  Copy,
  Check,
} from 'lucide-react';
import {
  CustomerAccountWithBalance,
  AccountStatusHistoryRecord,
  AccountAuditEvent,
} from '@novara/shared';
import { CurrencyDisplay } from '../common/CurrencyDisplay.tsx';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { useTranslation } from '../../i18n/translations.ts';

interface AccountDetailsModalProps {
  account: CustomerAccountWithBalance | null;
  onClose: () => void;
  onInitiateTransfer?: (account: CustomerAccountWithBalance) => void;
}

export const AccountDetailsModal: React.FC<AccountDetailsModalProps> = ({
  account,
  onClose,
  onInitiateTransfer,
}) => {
  const { apiClient } = useCustomerAuth();
  const { t, locale } = useTranslation();
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState<{
    statusHistory: AccountStatusHistoryRecord[];
    auditEvents: AccountAuditEvent[];
  }>({
    statusHistory: [],
    auditEvents: [],
  });
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    if (account?.id) {
      setLoadingHistory(true);
      apiClient
        .getAccountHistory(account.id)
        .then((res) => {
          if (res.data) setHistory(res.data);
        })
        .catch(() => {})
        .finally(() => setLoadingHistory(false));
    }
  }, [account?.id, apiClient]);

  if (!account) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(account.accountNumber);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/50 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-2xl w-full shadow-xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Light Editorial Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-900 shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-display text-lg font-medium text-slate-950 truncate">
                  {t.cards.accountDetailsTitle}
                </h3>
                <span className="text-[11px] font-mono font-semibold text-emerald-900">
                  {account.currency}
                </span>
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <p className="text-xs font-mono text-slate-500 truncate">{account.accountNumber}</p>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="text-slate-400 hover:text-emerald-900 cursor-pointer shrink-0"
                  aria-label={t.cards.accountDetailsCopy}
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* Balance */}
          <div className="bg-slate-50 rounded-xl p-5 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="text-[11px] font-medium text-slate-500 block mb-1">
                {t.cards.accountDetailsBalance}
              </span>
              <CurrencyDisplay
                amount={account.balance?.netBalance || '0.0000'}
                currency={account.currency}
                size="3xl"
                className="text-slate-950"
                showCode
              />
            </div>

            {account.status === 'ACTIVE' && onInitiateTransfer && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onInitiateTransfer(account);
                }}
                className="px-4 py-2 bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>{t.cards.accountDetailsSend}</span>
              </button>
            )}
          </div>

          {/* Metadata */}
          <div className="grid grid-cols-3 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
              <span className="text-[11px] text-slate-500 block mb-0.5">
                {t.cards.accountDetailsStatus}
              </span>
              <span className="font-semibold text-slate-900">{account.status}</span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
              <span className="text-[11px] text-slate-500 block mb-0.5">
                {t.cards.accountDetailsType}
              </span>
              <span className="font-semibold text-slate-900">{account.accountType || 'WALLET'}</span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
              <span className="text-[11px] text-slate-500 block mb-0.5">
                {t.cards.accountDetailsMarket}
              </span>
              <span className="font-semibold text-slate-900">{account.market}</span>
            </div>
          </div>

          {/* Restriction Notice */}
          {account.isRestricted && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-xs">
              <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <h4 className="font-semibold text-amber-900">{t.cards.accountDetailsRestriction}</h4>
                <p className="text-amber-800 mt-0.5">
                  {account.restrictionReason || t.cards.accountDetailsRestriction}
                </p>
              </div>
            </div>
          )}

          {/* Status History */}
          <div>
            <h4 className="text-xs font-semibold text-slate-900 mb-2.5 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-500" />
              <span>{t.cards.accountDetailsHistory}</span>
            </h4>

            {loadingHistory ? (
              <div className="py-6 text-center text-xs text-slate-400">…</div>
            ) : history.statusHistory.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-500 text-center">
                {t.cards.accountDetailsNoHistory}
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100 text-xs">
                {history.statusHistory.map((h, i) => (
                  <div
                    key={h.id || i}
                    className="p-3 flex items-center justify-between gap-3 hover:bg-slate-50/60"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-900">
                        {h.fromStatus} → {h.toStatus}
                      </span>
                      <p className="text-[11px] text-slate-500 mt-0.5 truncate">{h.reason}</p>
                    </div>
                    <span className="text-[11px] text-slate-400 font-mono shrink-0">
                      {new Date(h.changedAt).toLocaleDateString(locale)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-4 text-[11px] text-slate-500">
          <div className="flex items-center gap-1.5 min-w-0">
            <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate">{t.cards.accountDetailsDisclaimer}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-800 rounded-lg text-xs font-medium transition-colors cursor-pointer shrink-0"
          >
            {t.cards.accountDetailsClose}
          </button>
        </div>
      </div>
    </div>
  );
};
