/**
 * Novara Financial — Customer Transfers View
 * Supports beneficiary pre-fill, matching source currency auto-selection, and EN/PT/FR translations.
 */

import React, { useState, useEffect } from 'react';
import {
  ArrowRightLeft,
  AlertCircle,
  CheckCircle2,
  Clock,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import {
  CustomerAccountWithBalance,
  TransferRecord,
  TransferPreviewResult,
  TransferExecutionResult,
} from '@novara/shared';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { useTranslation } from '../../i18n/translations.ts';
import { emitSyncEvent, subscribeSyncEvents } from '../../utils/liveSync.ts';
import { CurrencyDisplay } from '../common/CurrencyDisplay.tsx';
import { TransferPreviewModal } from './TransferPreviewModal.tsx';
import { TransferReceiptModal } from './TransferReceiptModal.tsx';
import Decimal from 'decimal.js';

interface TransfersViewProps {
  initialSourceAccount?: CustomerAccountWithBalance | null;
  initialDestinationAccountNumber?: string;
  initialDestinationCurrency?: string;
  initialDestinationName?: string;
  onClearDestinationPrefill?: () => void;
}

export const TransfersView: React.FC<TransfersViewProps> = ({
  initialSourceAccount,
  initialDestinationAccountNumber,
  initialDestinationCurrency,
  initialDestinationName,
  onClearDestinationPrefill,
}) => {
  const { user, apiClient } = useCustomerAuth();
  const { t, locale } = useTranslation();
  const [accounts, setAccounts] = useState<CustomerAccountWithBalance[]>([]);
  const [transfersHistory, setTransfersHistory] = useState<TransferRecord[]>([]);
  const [selectedSourceId, setSelectedSourceId] = useState<string>('');
  const [destinationAccountNumber, setDestinationAccountNumber] = useState<string>(
    initialDestinationAccountNumber || '',
  );
  const [prefilledName, setPrefilledName] = useState<string | undefined>(initialDestinationName);
  const [amount, setAmount] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Pre-flight preview & receipt state
  const [previewData, setPreviewData] = useState<TransferPreviewResult | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState<boolean>(false);
  const [isPreviewLoading, setIsPreviewLoading] = useState<boolean>(false);
  const [receiptData, setReceiptData] = useState<TransferExecutionResult | null>(null);
  const [isReceiptOpen, setIsReceiptOpen] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Apply beneficiary pre-fill updates whenever props change
  useEffect(() => {
    if (initialDestinationAccountNumber) {
      setDestinationAccountNumber(initialDestinationAccountNumber);
      setPrefilledName(initialDestinationName);
    }
  }, [initialDestinationAccountNumber, initialDestinationName]);

  // Auto-match source account currency when beneficiary currency is provided
  useEffect(() => {
    if (accounts.length === 0) return;
    if (initialSourceAccount) {
      setSelectedSourceId(initialSourceAccount.id);
      return;
    }
    if (initialDestinationCurrency) {
      const matchingAccount = accounts.find(
        (a) => a.currency === initialDestinationCurrency && a.status === 'ACTIVE',
      ) || accounts.find((a) => a.currency === initialDestinationCurrency);
      if (matchingAccount) {
        setSelectedSourceId(matchingAccount.id);
        return;
      }
    }
    if (!selectedSourceId) {
      setSelectedSourceId(accounts[0].id);
    }
  }, [accounts, initialSourceAccount, initialDestinationCurrency]);

  // Load accounts and transfers
  const loadData = async () => {
    setIsLoading(true);
    try {
      const [accRes, trfRes] = await Promise.allSettled([
        apiClient.getAccounts(),
        apiClient.listTransfers({ limit: 20 }),
      ]);

      if (accRes.status === 'fulfilled' && accRes.value.data) {
        setAccounts(accRes.value.data);
      }

      if (trfRes.status === 'fulfilled' && trfRes.value.data) {
        setTransfersHistory(trfRes.value.data);
      }
    } catch (err) {
      console.warn('Failed to load transfer dependencies:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const onFocus = () => loadData();
    window.addEventListener('focus', onFocus);
    const unsubscribe = subscribeSyncEvents((evt) => {
      if (!evt.targetCustomerId || !user?.id || evt.targetCustomerId === user.id) {
        loadData();
      }
    });
    return () => {
      window.removeEventListener('focus', onFocus);
      unsubscribe();
    };
  }, [user?.id]);

  const sourceAccount = accounts.find((a) => a.id === selectedSourceId);
  const sourceBalance = new Decimal(sourceAccount?.balance?.netBalance || '0');

  const handleClearPrefill = () => {
    setDestinationAccountNumber('');
    setPrefilledName(undefined);
    onClearDestinationPrefill?.();
  };

  // Request Pre-Flight Preview
  const handlePreFlightPreview = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!sourceAccount) {
      setError(t.transfers.errNoSource);
      return;
    }

    if (!destinationAccountNumber.trim()) {
      setError(t.transfers.errNoDest);
      return;
    }

    if (sourceAccount.accountNumber === destinationAccountNumber.trim()) {
      setError(t.transfers.errSelfTransfer);
      return;
    }

    let decAmount: Decimal;
    try {
      decAmount = new Decimal(amount);
      if (decAmount.isZero() || decAmount.isNegative() || decAmount.isNaN()) {
        setError(t.transfers.errInvalidAmount);
        return;
      }
      if (decAmount.greaterThan(sourceBalance)) {
        setError(t.transfers.errInsufficient);
        return;
      }
    } catch {
      setError(t.transfers.errNumeric);
      return;
    }

    setIsPreviewLoading(true);
    try {
      const res = await apiClient.previewTransfer({
        sourceAccountId: sourceAccount.id,
        destinationAccountNumber: destinationAccountNumber.trim(),
        amount: decAmount.toFixed(4),
        currency: sourceAccount.currency,
      });

      if (res.data) {
        setPreviewData(res.data);
        setIsPreviewOpen(true);
      }
    } catch (err: any) {
      setError(err?.message || t.transfers.errPreview);
    } finally {
      setIsPreviewLoading(false);
    }
  };

  // Authorize & Post Transfer
  const handleAuthorizeTransfer = async () => {
    if (!sourceAccount || !previewData) return;

    setIsSubmitting(true);
    setError(null);
    try {
      const idempotencyKey = `idemp-${crypto.randomUUID()}`;
      const res = await apiClient.initiateTransfer(
        {
          sourceAccountId: sourceAccount.id,
          destinationAccountNumber: destinationAccountNumber.trim(),
          amount: previewData.transferAmount,
          currency: sourceAccount.currency,
          description: description.trim() || (prefilledName ? `Transfer to ${prefilledName}` : 'Internal transfer'),
          idempotencyKey,
        },
        idempotencyKey,
      );

      if (res.data) {
        setIsPreviewOpen(false);
        setReceiptData(res.data);
        setIsReceiptOpen(true);

        // Clear form
        setAmount('');
        setDescription('');
        setDestinationAccountNumber('');
        setPrefilledName(undefined);
        onClearDestinationPrefill?.();

        // Refresh accounts and transfers
        emitSyncEvent({
          type: 'TRANSFER_COMPLETED',
          targetCustomerId: user?.id,
          summary: `Transfer ${res.data.transfer?.reference || ''} completed.`,
        });
        await loadData();
      }
    } catch (err: any) {
      setError(err?.message || t.transfers.errAuth);
      setIsPreviewOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSelectQuickRecipient = (accountNum: string, currency: string, label: string) => {
    setDestinationAccountNumber(accountNum);
    setPrefilledName(label);
    const matching = accounts.find((a) => a.currency === currency && a.status === 'ACTIVE');
    if (matching) {
      setSelectedSourceId(matching.id);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header Row — Light Editorial */}
      <div>
        <p className="text-xs text-slate-500">
          <span>{t.transfers.badge}</span>
          <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
          <span>{t.transfers.subtitleTag}</span>
        </p>
        <h2 className="font-display text-2xl sm:text-3xl font-medium text-slate-950 tracking-tight mt-0.5">
          {t.transfers.title}
        </h2>
        <p className="text-sm text-slate-500 mt-1">{t.transfers.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Transfer Form (Left 7 Cols) */}
        <div className="lg:col-span-7 bg-white rounded-2xl p-6 sm:p-7 border border-slate-200/90">
          <form onSubmit={handlePreFlightPreview} className="space-y-5">
            {prefilledName && destinationAccountNumber && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3 text-xs text-emerald-900">
                <div className="flex items-center gap-2 min-w-0">
                  <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="truncate">
                    {t.transfers.prefilledLabel}{' '}
                    <strong className="font-bold">{prefilledName}</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleClearPrefill}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{t.transfers.clearPrefill}</span>
                </button>
              </div>
            )}

            {error && (
              <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{error}</span>
              </div>
            )}

            {/* Source Account Selector */}
            <div>
              <label className="text-xs font-bold text-slate-900 block mb-2">
                {t.transfers.step1}
              </label>
              {accounts.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                  {t.transfers.noAccounts}
                </div>
              ) : (
                <div className="space-y-2">
                  <select
                    value={selectedSourceId}
                    onChange={(e) => setSelectedSourceId(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 text-slate-900 text-xs font-medium rounded-xl p-3 focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 outline-hidden cursor-pointer"
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.currency} {t.transfers.wallet} ({acc.accountNumber}) — {t.transfers.available}:{' '}
                        {acc.balance?.netBalance || '0.0000'} {acc.currency}
                      </option>
                    ))}
                  </select>

                  {sourceAccount && (
                    <div className="p-3 bg-emerald-50/70 border border-emerald-100 rounded-xl flex items-center justify-between text-xs">
                      <span className="text-emerald-900 font-semibold">
                        {t.common.availableBalance} ({sourceAccount.currency}):
                      </span>
                      <CurrencyDisplay
                        amount={sourceAccount.balance?.netBalance || '0.0000'}
                        currency={sourceAccount.currency}
                        size="md"
                        className="text-emerald-950 font-bold"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Destination Account */}
            <div>
              <label className="text-xs font-bold text-slate-900 block mb-2">
                {t.transfers.step2}
              </label>
              <input
                type="text"
                placeholder={t.transfers.recipientPlaceholder}
                value={destinationAccountNumber}
                onChange={(e) => {
                  setDestinationAccountNumber(e.target.value);
                  if (prefilledName) setPrefilledName(undefined);
                }}
                className="w-full bg-slate-50 border border-slate-200 text-slate-900 font-mono text-xs rounded-xl p-3 focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 outline-hidden"
              />
              <span className="text-[11px] text-slate-400 mt-1 block">
                {t.transfers.sameCurrencyHint} ({sourceAccount?.currency || 'USD'}).
              </span>

              {/* Quick Persona account shortcuts */}
              <div className="mt-2.5 flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-semibold text-slate-400 uppercase">
                  {t.transfers.quickRecipients}
                </span>
                {[
                  { label: 'Mateo Silva (BRL)', num: 'SIM-NOVARA-1010-BRL-849201', curr: 'BRL' },
                  { label: 'Sophia Martinez (USD)', num: 'SIM-NOVARA-1010-USD-592810', curr: 'USD' },
                  { label: 'Alex Rivera (USD 2)', num: 'SIM-NOVARA-1010-USD-381042', curr: 'USD' },
                ].map((qr, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSelectQuickRecipient(qr.num, qr.curr, qr.label)}
                    className="text-[10px] px-2.5 py-1 rounded-md bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-slate-600 transition-colors cursor-pointer"
                  >
                    {qr.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Amount */}
            <div>
              <label className="text-xs font-bold text-slate-900 block mb-2">
                {t.transfers.step3}
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-slate-400 text-sm">
                  {sourceAccount?.currency === 'BRL' ? 'R$' : sourceAccount?.currency === 'XAF' ? 'FCFA' : '$'}
                </span>
                <input
                  type="text"
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full pl-12 pr-16 py-3 bg-slate-50 border border-slate-200 text-slate-900 font-mono text-sm font-bold rounded-xl focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 outline-hidden"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 font-bold text-slate-400 text-xs">
                  {sourceAccount?.currency || 'USD'}
                </span>
              </div>

              {/* Quick Amount Buttons */}
              <div className="mt-2 flex items-center gap-2 flex-wrap">
                {['25.00', '50.00', '100.00', '250.00'].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setAmount(amt)}
                    className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer transition-colors"
                  >
                    +{amt}
                  </button>
                ))}
                {sourceBalance.greaterThan(0) && (
                  <button
                    type="button"
                    onClick={() => setAmount(sourceBalance.toFixed(sourceAccount?.currency === 'XAF' ? 0 : 2))}
                    className="text-[11px] px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold cursor-pointer"
                  >
                    {t.transfers.maxAvailable}
                  </button>
                )}
              </div>
            </div>

            {/* Description / Memo */}
            <div>
              <label className="text-xs font-bold text-slate-900 block mb-2">
                {t.transfers.step4}
              </label>
              <input
                type="text"
                placeholder={t.transfers.descPlaceholder}
                value={description}
                maxLength={100}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 text-slate-900 text-xs rounded-xl p-3 focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 outline-hidden"
              />
            </div>

            {/* Submit Action */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={isPreviewLoading || accounts.length === 0}
                className="w-full py-3 bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold tracking-wide uppercase transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                {isPreviewLoading ? (
                  <>
                    <Clock className="w-4 h-4 animate-spin" />
                    <span>{t.transfers.calculating}</span>
                  </>
                ) : (
                  <>
                    <ArrowRightLeft className="w-4 h-4 text-emerald-300" />
                    <span>{t.transfers.previewAndAuthorize}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Transfer Rules & Summary (Right 5 Cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white rounded-2xl p-6 border border-slate-200/90">
            <div className="flex items-center gap-2 mb-3">
              <ShieldCheck className="w-4 h-4 text-emerald-900" />
              <h3 className="text-sm font-semibold text-slate-900">{t.transfers.rulesTitle}</h3>
            </div>

            <ul className="space-y-3 text-xs text-slate-600">
              <li className="flex items-start gap-2.5">
                <span className="w-1.5 h-1.5 rounded-sm bg-emerald-800 shrink-0 mt-1.5" />
                <span>
                  <strong className="text-slate-900">{t.transfers.rule1Title}</strong> {t.transfers.rule1Body}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-1.5 h-1.5 rounded-sm bg-emerald-800 shrink-0 mt-1.5" />
                <span>
                  <strong className="text-slate-900">{t.transfers.rule2Title}</strong> {t.transfers.rule2Body}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-1.5 h-1.5 rounded-sm bg-emerald-800 shrink-0 mt-1.5" />
                <span>
                  <strong className="text-slate-900">{t.transfers.rule3Title}</strong> {t.transfers.rule3Body}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-1.5 h-1.5 rounded-sm bg-emerald-800 shrink-0 mt-1.5" />
                <span>
                  <strong className="text-slate-900">{t.transfers.rule4Title}</strong> {t.transfers.rule4Body}
                </span>
              </li>
            </ul>
          </div>

          <div className="bg-white rounded-2xl p-6 border border-slate-200/90">
            <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider mb-2">
              {t.transfers.feePolicyTitle}
            </h4>
            <div className="flex items-center justify-between text-xs py-2 border-b border-slate-100">
              <span className="text-slate-500">{t.transfers.internalFeeLabel}</span>
              <span className="font-bold text-emerald-700">{t.transfers.freeFee}</span>
            </div>
            <div className="flex items-center justify-between text-xs py-2 border-b border-slate-100">
              <span className="text-slate-500">{t.transfers.speedLabel}</span>
              <span className="font-bold text-slate-800">{t.transfers.speedValue}</span>
            </div>
            <div className="flex items-center justify-between text-xs py-2">
              <span className="text-slate-500">{t.transfers.postingLabel}</span>
              <span className="font-bold text-slate-800">{t.transfers.postingValue}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Transfer History Table */}
      <div className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/90 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base font-extrabold text-slate-900">{t.transfers.historyTitle}</h3>
            <p className="text-xs text-slate-400">{t.transfers.historySubtitle}</p>
          </div>
          <span className="text-xs font-bold text-slate-500">
            {transfersHistory.length} {t.transfers.totalRecords}
          </span>
        </div>

        {isLoading ? (
          <div className="text-center py-10 text-xs text-slate-400">{t.common.loading}</div>
        ) : transfersHistory.length === 0 ? (
          <div className="text-center py-10 text-xs text-slate-400">
            {t.transfers.noHistory}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 font-semibold uppercase text-[10px] tracking-wider">
                  <th className="pb-3">{t.common.reference}</th>
                  <th className="pb-3">{t.transfers.routingHeader}</th>
                  <th className="pb-3">{t.common.date}</th>
                  <th className="pb-3">{t.common.amount}</th>
                  <th className="pb-3 text-right">{t.common.status}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transfersHistory.map((trf) => (
                  <tr key={trf.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 pr-2">
                      <span className="font-bold text-slate-900 block">{trf.reference}</span>
                      <span className="text-[10px] text-slate-400 truncate max-w-xs block">
                        {trf.description || t.nav.transfers}
                      </span>
                    </td>
                    <td className="py-3 font-mono text-[11px] text-slate-600">
                      <div>{t.transfers.from}: {trf.sourceAccountNumber.slice(-6)}</div>
                      <div>{t.transfers.to}: {trf.destinationAccountNumber.slice(-6)}</div>
                    </td>
                    <td className="py-3 text-slate-500 whitespace-nowrap">
                      {new Date(trf.createdAt).toLocaleDateString(locale)}
                    </td>
                    <td className="py-3 whitespace-nowrap">
                      <CurrencyDisplay
                        amount={trf.amount}
                        currency={trf.currency}
                        size="sm"
                        className="text-slate-900 font-bold"
                        showCode
                      />
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        {trf.status === 'COMPLETED' ? t.common.settled : trf.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pre-Flight Preview Modal */}
      <TransferPreviewModal
        isOpen={isPreviewOpen}
        onClose={() => setIsPreviewOpen(false)}
        previewData={previewData}
        description={description}
        onConfirm={handleAuthorizeTransfer}
        isSubmitting={isSubmitting}
      />

      {/* Post-Execution Receipt Modal */}
      <TransferReceiptModal
        isOpen={isReceiptOpen}
        onClose={() => setIsReceiptOpen(false)}
        result={receiptData}
      />
    </div>
  );
};
