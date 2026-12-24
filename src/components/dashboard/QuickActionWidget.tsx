/**
 * Novara Financial — Quick-Action Floating Widget
 * Provides instant ledger-backed currency conversion (USD / BRL / XAF) and
 * swift same-currency transfers directly from the customer dashboard.
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Decimal from 'decimal.js';
import {
  ArrowLeftRight,
  ArrowUpDown,
  Send,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ChevronRight,
  Sparkles,
} from 'lucide-react';
import {
  CustomerAccountWithBalance,
  BeneficiaryRecord,
  TransferPreviewResult,
  TransferExecutionResult,
} from '@novara/shared';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { useTranslation } from '../../i18n/translations.ts';
import { emitSyncEvent, subscribeSyncEvents } from '../../utils/liveSync.ts';
import { NavigationDestination } from '../layout/Sidebar.tsx';

type WidgetTab = 'convert' | 'transfer';
type FxCurrency = 'USD' | 'BRL' | 'XAF';

const CURRENCIES: FxCurrency[] = ['USD', 'BRL', 'XAF'];

const CURRENCY_SYMBOLS: Record<FxCurrency, string> = {
  USD: '$',
  BRL: 'R$ ',
  XAF: 'FCFA ',
};

const DEFAULT_RATES_PER_USD: Record<FxCurrency, string> = {
  USD: '1',
  BRL: '5.85',
  XAF: '615',
};

const QUICK_AMOUNTS: Record<FxCurrency, string[]> = {
  USD: ['50', '100', '500'],
  BRL: ['100', '500', '1000'],
  XAF: ['5000', '25000', '100000'],
};

interface QuickActionWidgetProps {
  onNavigate: (dest: NavigationDestination) => void;
}

export const QuickActionWidget: React.FC<QuickActionWidgetProps> = ({ onNavigate }) => {
  const { user, apiClient } = useCustomerAuth();
  const { t } = useTranslation();

  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<WidgetTab>('convert');

  // Shared live data
  const [accounts, setAccounts] = useState<CustomerAccountWithBalance[]>([]);
  const [beneficiaries, setBeneficiaries] = useState<BeneficiaryRecord[]>([]);
  const [ratesPerUsd, setRatesPerUsd] = useState<Record<FxCurrency, string>>(DEFAULT_RATES_PER_USD);
  const [isLoadingData, setIsLoadingData] = useState(false);

  // Convert tab state
  const [fromCurrency, setFromCurrency] = useState<FxCurrency>('USD');
  const [toCurrency, setToCurrency] = useState<FxCurrency>('BRL');
  const [convertAmount, setConvertAmount] = useState('100');
  const [convertStep, setConvertStep] = useState<'form' | 'confirm' | 'done'>('form');
  const [convertError, setConvertError] = useState<string | null>(null);
  const [isConverting, setIsConverting] = useState(false);
  const [convertReceipt, setConvertReceipt] = useState<any | null>(null);

  // Swift Transfer tab state
  const [sourceAccountId, setSourceAccountId] = useState('');
  const [recipientMode, setRecipientMode] = useState<'beneficiary' | 'manual'>('beneficiary');
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState('');
  const [manualAccountNumber, setManualAccountNumber] = useState('');
  const [transferAmount, setTransferAmount] = useState('');
  const [transferMemo, setTransferMemo] = useState('');
  const [transferStep, setTransferStep] = useState<'form' | 'confirm' | 'done'>('form');
  const [transferError, setTransferError] = useState<string | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [previewData, setPreviewData] = useState<TransferPreviewResult | null>(null);
  const [transferReceipt, setTransferReceipt] = useState<TransferExecutionResult | null>(null);

  const activeAccounts = useMemo(
    () => accounts.filter((a) => a.status === 'ACTIVE'),
    [accounts],
  );

  const loadWidgetData = useCallback(async () => {
    setIsLoadingData(true);
    try {
      const [accRes, benRes, fxRes] = await Promise.allSettled([
        apiClient.getAccounts(),
        apiClient.getBeneficiaries(),
        apiClient.getFxRates(),
      ]);

      if (accRes.status === 'fulfilled' && accRes.value.data) {
        const loaded = accRes.value.data;
        setAccounts(loaded);
        const actives = loaded.filter((a) => a.status === 'ACTIVE');
        if (actives.length > 0 && !sourceAccountId) {
          setSourceAccountId(actives[0].id);
        }
        if (actives.length > 0 && !actives.some((a) => a.currency === fromCurrency)) {
          const firstCurr = actives[0].currency as FxCurrency;
          if (CURRENCIES.includes(firstCurr)) {
            setFromCurrency(firstCurr);
            if (firstCurr === toCurrency) {
              setToCurrency(CURRENCIES.find((c) => c !== firstCurr) || 'BRL');
            }
          }
        }
      }

      if (benRes.status === 'fulfilled' && benRes.value.data) {
        const activeBens = benRes.value.data.filter((b) => b.status === 'ACTIVE');
        setBeneficiaries(activeBens);
        if (activeBens.length === 0) {
          setRecipientMode('manual');
        }
      }

      if (fxRes.status === 'fulfilled' && fxRes.value.data?.rates) {
        setRatesPerUsd(fxRes.value.data.rates);
      }
    } finally {
      setIsLoadingData(false);
    }
  }, [apiClient, fromCurrency, toCurrency, sourceAccountId]);

  useEffect(() => {
    if (isOpen) {
      loadWidgetData();
    }
  }, [isOpen, loadWidgetData]);

  useEffect(() => {
    const unsubscribe = subscribeSyncEvents((evt) => {
      if (isOpen && (!evt.targetCustomerId || !user?.id || evt.targetCustomerId === user.id)) {
        loadWidgetData();
      }
    });
    return () => unsubscribe();
  }, [isOpen, loadWidgetData, user?.id]);

  // Close with Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen]);

  // Derived conversion values
  const fromAccount = activeAccounts.find((a) => a.currency === fromCurrency);
  const toAccount = activeAccounts.find((a) => a.currency === toCurrency);
  const fromDecimals = fromCurrency === 'XAF' ? 0 : 2;
  const toDecimals = toCurrency === 'XAF' ? 0 : 2;

  const fxRate = useMemo(() => {
    const rFrom = new Decimal(ratesPerUsd[fromCurrency] || '1');
    const rTo = new Decimal(ratesPerUsd[toCurrency] || '1');
    return rTo.div(rFrom);
  }, [ratesPerUsd, fromCurrency, toCurrency]);

  const convertedPreview = useMemo(() => {
    try {
      const amt = new Decimal(convertAmount.trim() || '0');
      if (!amt.isFinite() || amt.lte(0)) return '0';
      return amt.mul(fxRate).toFixed(toDecimals, Decimal.ROUND_HALF_UP);
    } catch {
      return '0';
    }
  }, [convertAmount, fxRate, toDecimals]);

  const handleSwapCurrencies = () => {
    setFromCurrency(toCurrency);
    setToCurrency(fromCurrency);
    setConvertError(null);
    setConvertStep('form');
  };

  const handleFromCurrencyChange = (next: FxCurrency) => {
    setFromCurrency(next);
    if (next === toCurrency) {
      setToCurrency(CURRENCIES.find((c) => c !== next) || 'BRL');
    }
    setConvertError(null);
    setConvertStep('form');
  };

  const handleToCurrencyChange = (next: FxCurrency) => {
    setToCurrency(next);
    if (next === fromCurrency) {
      setFromCurrency(CURRENCIES.find((c) => c !== next) || 'USD');
    }
    setConvertError(null);
    setConvertStep('form');
  };

  const handleReviewConversion = (e: React.FormEvent) => {
    e.preventDefault();
    setConvertError(null);

    if (!fromAccount || !toAccount) return;

    let amt: Decimal;
    try {
      amt = new Decimal(convertAmount.trim());
    } catch {
      setConvertError(t.quickWidget.errValidAmount);
      return;
    }

    if (!amt.isFinite() || amt.lte(0)) {
      setConvertError(t.quickWidget.errValidAmount);
      return;
    }

    const available = new Decimal(fromAccount.balance?.netBalance || '0');
    if (amt.gt(available)) {
      setConvertError(t.quickWidget.errInsufficient);
      return;
    }

    setConvertStep('confirm');
  };

  const handleConfirmConversion = async () => {
    if (!fromAccount || !toAccount) return;
    setIsConverting(true);
    setConvertError(null);
    try {
      const res = await apiClient.convertCurrency({
        sourceAccountId: fromAccount.id,
        destinationAccountId: toAccount.id,
        amount: convertAmount.trim(),
      });

      if (res.success && res.data) {
        setConvertReceipt(res.data);
        setConvertStep('done');
        emitSyncEvent({
          type: 'BALANCE_ADJUSTED',
          targetCustomerId: user?.id,
          summary: `Converted ${res.data.sourceCurrency} ${res.data.sourceAmount} to ${res.data.targetCurrency} ${res.data.targetAmount}.`,
        });
        await loadWidgetData();
      } else {
        setConvertError((res as any).error?.message || t.quickWidget.errValidAmount);
        setConvertStep('form');
      }
    } catch (err: any) {
      setConvertError(err?.message || 'Unable to complete conversion right now.');
      setConvertStep('form');
    } finally {
      setIsConverting(false);
    }
  };

  // Swift transfer derived values
  const selectedSourceAccount = activeAccounts.find((a) => a.id === sourceAccountId);
  const matchingBeneficiaries = useMemo(() => {
    if (!selectedSourceAccount) return beneficiaries;
    return beneficiaries.filter((b) => b.currency === selectedSourceAccount.currency);
  }, [beneficiaries, selectedSourceAccount]);

  const resolvedDestinationAccount = useMemo(() => {
    if (recipientMode === 'beneficiary') {
      return matchingBeneficiaries.find((b) => b.id === selectedBeneficiaryId)?.accountIdentifier || '';
    }
    return manualAccountNumber.trim();
  }, [recipientMode, matchingBeneficiaries, selectedBeneficiaryId, manualAccountNumber]);

  const resolvedRecipientName = useMemo(() => {
    if (recipientMode === 'beneficiary') {
      return matchingBeneficiaries.find((b) => b.id === selectedBeneficiaryId)?.beneficiaryName || '';
    }
    return '';
  }, [recipientMode, matchingBeneficiaries, selectedBeneficiaryId]);

  const handleReviewTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setTransferError(null);

    if (!selectedSourceAccount) {
      setTransferError(t.quickWidget.errNoAccounts);
      return;
    }
    if (!resolvedDestinationAccount) {
      setTransferError(t.quickWidget.errRecipient);
      return;
    }
    if (resolvedDestinationAccount === selectedSourceAccount.accountNumber) {
      setTransferError(t.quickWidget.errSelfTransfer);
      return;
    }

    let amt: Decimal;
    try {
      amt = new Decimal(transferAmount.trim());
    } catch {
      setTransferError(t.quickWidget.errValidAmount);
      return;
    }

    if (!amt.isFinite() || amt.lte(0)) {
      setTransferError(t.quickWidget.errValidAmount);
      return;
    }

    const available = new Decimal(selectedSourceAccount.balance?.netBalance || '0');
    if (amt.gt(available)) {
      setTransferError(t.quickWidget.errInsufficient);
      return;
    }

    setIsPreviewing(true);
    try {
      const res = await apiClient.previewTransfer({
        sourceAccountId: selectedSourceAccount.id,
        destinationAccountNumber: resolvedDestinationAccount,
        amount: amt.toFixed(selectedSourceAccount.currency === 'XAF' ? 0 : 4),
        currency: selectedSourceAccount.currency,
      });

      if (res.data) {
        setPreviewData(res.data);
        setTransferStep('confirm');
      } else {
        setTransferError((res as any).error?.message || t.transfers.errPreview);
      }
    } catch (err: any) {
      setTransferError(err?.message || t.transfers.errPreview);
    } finally {
      setIsPreviewing(false);
    }
  };

  const handleConfirmTransfer = async () => {
    if (!selectedSourceAccount || !previewData) return;
    setIsSending(true);
    setTransferError(null);
    try {
      const idempotencyKey = `swift-${crypto.randomUUID()}`;
      const res = await apiClient.initiateTransfer(
        {
          sourceAccountId: selectedSourceAccount.id,
          destinationAccountNumber: resolvedDestinationAccount,
          amount: previewData.transferAmount,
          currency: selectedSourceAccount.currency,
          description:
            transferMemo.trim() ||
            (resolvedRecipientName ? `Swift transfer to ${resolvedRecipientName}` : 'Swift transfer'),
          idempotencyKey,
        },
        idempotencyKey,
      );

      if (res.data) {
        setTransferReceipt(res.data);
        setTransferStep('done');
        emitSyncEvent({
          type: 'TRANSFER_COMPLETED',
          targetCustomerId: user?.id,
          summary: `Swift transfer ${res.data.transfer?.reference || ''} settled.`,
        });
        await loadWidgetData();
      } else {
        setTransferError((res as any).error?.message || t.transfers.errAuth);
        setTransferStep('form');
      }
    } catch (err: any) {
      setTransferError(err?.message || t.transfers.errAuth);
      setTransferStep('form');
    } finally {
      setIsSending(false);
    }
  };

  const resetConvert = () => {
    setConvertStep('form');
    setConvertReceipt(null);
    setConvertError(null);
  };

  const resetTransfer = () => {
    setTransferStep('form');
    setTransferReceipt(null);
    setPreviewData(null);
    setTransferError(null);
    setTransferAmount('');
    setTransferMemo('');
  };

  const formatAmt = (val: string, decimals: number) => {
    const n = Number(val);
    if (Number.isNaN(n)) return val;
    return n.toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  };

  return (
    <>
      {/* Subtle backdrop on mobile when expanded */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-slate-950/20 backdrop-blur-[1px] z-40 sm:hidden"
          onClick={() => setIsOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Floating Panel */}
      {isOpen && (
        <div
          role="dialog"
          aria-label={t.quickWidget.title}
          className="fixed bottom-20 right-4 sm:right-6 z-50 w-[calc(100vw-2rem)] sm:w-[392px] max-h-[calc(100vh-7rem)] overflow-y-auto bg-white border border-slate-200 rounded-2xl shadow-2xl shadow-slate-950/12 flex flex-col"
        >
          {/* Header */}
          <div className="px-5 pt-4 pb-3 border-b border-slate-100 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-emerald-900 text-white flex items-center justify-center shrink-0">
                <Sparkles className="w-3.5 h-3.5" />
              </div>
              <h2 className="font-display text-lg text-slate-950 tracking-tight truncate">
                {t.quickWidget.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label={t.common.close}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Segmented Mode Tabs */}
          <div className="px-5 pt-3.5">
            <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('convert');
                  setConvertError(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  activeTab === 'convert'
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>{t.quickWidget.convertTab}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('transfer');
                  setTransferError(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  activeTab === 'transfer'
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Send className="w-3.5 h-3.5" />
                <span>{t.quickWidget.transferTab}</span>
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="p-5">
            {isLoadingData && accounts.length === 0 ? (
              <div className="py-10 flex items-center justify-center text-slate-400">
                <Loader2 className="w-5 h-5 animate-spin text-emerald-800" />
              </div>
            ) : activeTab === 'convert' ? (
              convertStep === 'done' && convertReceipt ? (
                <div className="space-y-4 text-center py-2">
                  <div className="w-11 h-11 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-950">{t.quickWidget.convertedTitle}</h3>
                    <p className="font-mono text-base font-semibold tabular-nums text-slate-950 mt-1">
                      {CURRENCY_SYMBOLS[convertReceipt.sourceCurrency as FxCurrency]}
                      {formatAmt(convertReceipt.sourceAmount, convertReceipt.sourceCurrency === 'XAF' ? 0 : 2)}{' '}
                      →{' '}
                      <span className="text-emerald-800">
                        {CURRENCY_SYMBOLS[convertReceipt.targetCurrency as FxCurrency]}
                        {formatAmt(convertReceipt.targetAmount, convertReceipt.targetCurrency === 'XAF' ? 0 : 2)}
                      </span>
                    </p>
                  </div>
                  <dl className="bg-slate-50 border border-slate-100 rounded-xl p-3.5 text-xs space-y-2 text-left">
                    <div className="flex justify-between">
                      <dt className="text-slate-500">{t.quickWidget.referenceLabel}</dt>
                      <dd className="font-mono font-medium text-slate-900">{convertReceipt.reference}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">{t.quickWidget.indicativeRate}</dt>
                      <dd className="font-mono text-slate-700">
                        1 {convertReceipt.sourceCurrency} = {convertReceipt.rate} {convertReceipt.targetCurrency}
                      </dd>
                    </div>
                  </dl>
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={resetConvert}
                      className="py-2.5 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      {t.quickWidget.newAction}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsOpen(false);
                        onNavigate('accounts');
                      }}
                      className="py-2.5 px-3 rounded-xl bg-emerald-900 hover:bg-emerald-950 text-xs font-semibold text-white cursor-pointer"
                    >
                      {t.quickWidget.done}
                    </button>
                  </div>
                </div>
              ) : convertStep === 'confirm' ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500">{t.quickWidget.youConvert}</span>
                      <span className="font-mono font-semibold tabular-nums text-slate-950 text-sm">
                        {CURRENCY_SYMBOLS[fromCurrency]}
                        {formatAmt(convertAmount, fromDecimals)} {fromCurrency}
                      </span>
                    </div>
                    <div className="border-t border-slate-200/70 pt-3 flex items-center justify-between text-xs">
                      <span className="text-slate-500">{t.quickWidget.youReceive}</span>
                      <span className="font-mono font-semibold tabular-nums text-emerald-800 text-sm">
                        {CURRENCY_SYMBOLS[toCurrency]}
                        {formatAmt(convertedPreview, toDecimals)} {toCurrency}
                      </span>
                    </div>
                  </div>

                  <dl className="text-xs space-y-2 px-1">
                    <div className="flex justify-between">
                      <dt className="text-slate-500">{t.quickWidget.indicativeRate}</dt>
                      <dd className="font-mono tabular-nums text-slate-800">
                        1 {fromCurrency} = {fxRate.toFixed(toCurrency === 'XAF' ? 2 : 4)} {toCurrency}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">{t.quickWidget.feeLabel}</dt>
                      <dd className="font-medium text-emerald-800">{t.quickWidget.zeroFee}</dd>
                    </div>
                  </dl>

                  {convertError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                      <span>{convertError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={isConverting}
                      onClick={() => setConvertStep('form')}
                      className="py-2.5 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
                    >
                      {t.quickWidget.back}
                    </button>
                    <button
                      type="button"
                      disabled={isConverting}
                      onClick={handleConfirmConversion}
                      className="py-2.5 px-3 rounded-xl bg-emerald-900 hover:bg-emerald-950 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {isConverting ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>{t.quickWidget.converting}</span>
                        </>
                      ) : (
                        <span>{t.quickWidget.confirmConvert}</span>
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleReviewConversion} className="space-y-3">
                  {/* From Box */}
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/90 space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="font-medium">{t.quickWidget.from}</span>
                      <span>
                        {fromAccount
                          ? `${t.quickWidget.available}: ${CURRENCY_SYMBOLS[fromCurrency]}${formatAmt(
                              fromAccount.balance?.netBalance || '0',
                              fromDecimals,
                            )}`
                          : t.quickWidget.noActiveAccount}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <select
                        value={fromCurrency}
                        onChange={(e) => handleFromCurrencyChange(e.target.value as FxCurrency)}
                        aria-label="Source currency"
                        className="bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-mono font-semibold text-slate-900 focus:outline-none focus:border-emerald-800 cursor-pointer"
                      >
                        {CURRENCIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={convertAmount}
                        onChange={(e) => {
                          setConvertAmount(e.target.value);
                          setConvertError(null);
                        }}
                        placeholder="0.00"
                        className="flex-1 min-w-0 text-right bg-transparent font-mono text-lg font-semibold tabular-nums text-slate-950 focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 pt-0.5 flex-wrap">
                      {QUICK_AMOUNTS[fromCurrency].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setConvertAmount(preset)}
                          className="px-2 py-0.5 rounded-md bg-white border border-slate-200 hover:border-slate-300 text-[11px] font-mono text-slate-600 cursor-pointer"
                        >
                          {preset}
                        </button>
                      ))}
                      {fromAccount && Number(fromAccount.balance?.netBalance || '0') > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setConvertAmount(
                              new Decimal(fromAccount.balance?.netBalance || '0').toFixed(fromDecimals),
                            )
                          }
                          className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-900 cursor-pointer"
                        >
                          {t.quickWidget.max}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Swap Divider */}
                  <div className="relative h-3 flex items-center justify-center">
                    <button
                      type="button"
                      onClick={handleSwapCurrencies}
                      aria-label={t.quickWidget.swapLabel}
                      className="z-10 w-8 h-8 rounded-full bg-white border border-slate-200 hover:border-emerald-700 hover:text-emerald-900 text-slate-600 flex items-center justify-center shadow-xs transition-colors cursor-pointer"
                    >
                      <ArrowUpDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* To Box */}
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/90 space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="font-medium">{t.quickWidget.to}</span>
                      <span>
                        {toAccount
                          ? `${t.quickWidget.available}: ${CURRENCY_SYMBOLS[toCurrency]}${formatAmt(
                              toAccount.balance?.netBalance || '0',
                              toDecimals,
                            )}`
                          : t.quickWidget.noActiveAccount}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <select
                        value={toCurrency}
                        onChange={(e) => handleToCurrencyChange(e.target.value as FxCurrency)}
                        aria-label="Target currency"
                        className="bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-mono font-semibold text-slate-900 focus:outline-none focus:border-emerald-800 cursor-pointer"
                      >
                        {CURRENCIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <div className="flex-1 min-w-0 text-right font-mono text-lg font-semibold tabular-nums text-emerald-900 truncate">
                        {formatAmt(convertedPreview, toDecimals)}
                      </div>
                    </div>
                  </div>

                  {/* Rate Footer */}
                  <div className="px-1 pt-0.5 flex items-center justify-between text-[11px] text-slate-500">
                    <span className="font-mono tabular-nums">
                      1 {fromCurrency} = {fxRate.toFixed(toCurrency === 'XAF' ? 2 : 4)} {toCurrency}
                    </span>
                    <span className="text-emerald-800 font-medium">{t.quickWidget.zeroFee}</span>
                  </div>

                  {convertError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                      <span>{convertError}</span>
                    </div>
                  )}

                  {fromAccount && toAccount ? (
                    <button
                      type="submit"
                      className="w-full py-2.5 bg-emerald-900 hover:bg-emerald-950 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    >
                      {t.quickWidget.reviewConvert}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setIsOpen(false);
                        onNavigate('accounts');
                      }}
                      className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
                    >
                      <span>
                        {t.quickWidget.openAccountPrefix}{' '}
                        {!fromAccount ? fromCurrency : toCurrency}{' '}
                        {t.quickWidget.openAccountSuffix}
                      </span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <p className="text-[10px] text-slate-400 text-center">
                    {t.quickWidget.demoRateNote}
                  </p>
                </form>
              )
            ) : transferStep === 'done' && transferReceipt ? (
              <div className="space-y-4 text-center py-2">
                <div className="w-11 h-11 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-950">{t.quickWidget.sentTitle}</h3>
                  <p className="font-mono text-base font-semibold tabular-nums text-slate-950 mt-1">
                    {transferReceipt.transfer.currency}{' '}
                    {formatAmt(
                      transferReceipt.transfer.amount,
                      transferReceipt.transfer.currency === 'XAF' ? 0 : 2,
                    )}
                  </p>
                </div>
                <dl className="bg-slate-50 border border-slate-100 rounded-xl p-3.5 text-xs space-y-2 text-left">
                  <div className="flex justify-between">
                    <dt className="text-slate-500">{t.quickWidget.referenceLabel}</dt>
                    <dd className="font-mono font-medium text-slate-900">
                      {transferReceipt.transfer.reference}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">{t.quickWidget.recipient}</dt>
                    <dd className="font-mono text-[11px] text-slate-700 truncate">
                      {transferReceipt.transfer.destinationAccountNumber}
                    </dd>
                  </div>
                </dl>
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={resetTransfer}
                    className="py-2.5 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    {t.quickWidget.newAction}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsOpen(false);
                      onNavigate('transactions');
                    }}
                    className="py-2.5 px-3 rounded-xl bg-emerald-900 hover:bg-emerald-950 text-xs font-semibold text-white cursor-pointer"
                  >
                    {t.quickWidget.viewActivity}
                  </button>
                </div>
              </div>
            ) : transferStep === 'confirm' && previewData ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500">{t.common.amount}</span>
                    <span className="font-mono font-semibold tabular-nums text-slate-950 text-sm">
                      {previewData.currency}{' '}
                      {formatAmt(previewData.transferAmount, previewData.currency === 'XAF' ? 0 : 2)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3 border-t border-slate-200/70 pt-2.5">
                    <span className="text-slate-500">{t.quickWidget.recipient}</span>
                    <span className="font-mono text-[11px] text-slate-800 truncate">
                      {resolvedRecipientName ||
                        previewData.destinationAccount.customerMaskedName ||
                        previewData.destinationAccount.accountNumber}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">{t.quickWidget.feeLabel}</span>
                    <span className="font-medium text-emerald-800">{t.quickWidget.freeFee}</span>
                  </div>
                </div>

                {transferError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                    <span>{transferError}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={isSending}
                    onClick={() => setTransferStep('form')}
                    className="py-2.5 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
                  >
                    {t.quickWidget.back}
                  </button>
                  <button
                    type="button"
                    disabled={isSending}
                    onClick={handleConfirmTransfer}
                    className="py-2.5 px-3 rounded-xl bg-emerald-900 hover:bg-emerald-950 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {isSending ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{t.quickWidget.sending}</span>
                      </>
                    ) : (
                      <span>{t.quickWidget.sendNow}</span>
                    )}
                  </button>
                </div>
              </div>
            ) : activeAccounts.length === 0 ? (
              <div className="py-6 text-center space-y-3">
                <p className="text-xs text-slate-500">{t.quickWidget.errNoAccounts}</p>
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onNavigate('accounts');
                  }}
                  className="px-4 py-2 bg-emerald-900 text-white rounded-lg text-xs font-semibold cursor-pointer"
                >
                  {t.overview.openAccount}
                </button>
              </div>
            ) : (
              <form onSubmit={handleReviewTransfer} className="space-y-3.5">
                {/* Source Account */}
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-600 block">
                    {t.quickWidget.sourceAccount}
                  </label>
                  <select
                    value={sourceAccountId}
                    onChange={(e) => {
                      setSourceAccountId(e.target.value);
                      setSelectedBeneficiaryId('');
                      setTransferError(null);
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-emerald-800 cursor-pointer"
                  >
                    {activeAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.currency} · {acc.accountNumber.slice(-6)} —{' '}
                        {CURRENCY_SYMBOLS[acc.currency as FxCurrency] || ''}
                        {formatAmt(acc.balance?.netBalance || '0', acc.currency === 'XAF' ? 0 : 2)}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Recipient */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <label className="font-medium text-slate-600">{t.quickWidget.recipient}</label>
                    {matchingBeneficiaries.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setRecipientMode((m) => (m === 'beneficiary' ? 'manual' : 'beneficiary'))
                        }
                        className="font-semibold text-emerald-900 hover:underline cursor-pointer"
                      >
                        {recipientMode === 'beneficiary'
                          ? t.quickWidget.manualEntry
                          : t.quickWidget.savedRecipients}
                      </button>
                    )}
                  </div>

                  {recipientMode === 'beneficiary' && matchingBeneficiaries.length > 0 ? (
                    <select
                      value={selectedBeneficiaryId}
                      onChange={(e) => {
                        setSelectedBeneficiaryId(e.target.value);
                        setTransferError(null);
                      }}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-emerald-800 cursor-pointer"
                    >
                      <option value="">{t.quickWidget.savedRecipients}…</option>
                      {matchingBeneficiaries.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.beneficiaryName} ({b.accountIdentifier.slice(-6)})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={manualAccountNumber}
                      onChange={(e) => {
                        setManualAccountNumber(e.target.value);
                        setTransferError(null);
                      }}
                      placeholder={t.quickWidget.accountNumberPlaceholder}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-800"
                    />
                  )}
                </div>

                {/* Amount */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <label className="font-medium">{t.common.amount}</label>
                    {selectedSourceAccount && (
                      <button
                        type="button"
                        onClick={() =>
                          setTransferAmount(
                            new Decimal(selectedSourceAccount.balance?.netBalance || '0').toFixed(
                              selectedSourceAccount.currency === 'XAF' ? 0 : 2,
                            ),
                          )
                        }
                        className="font-semibold text-emerald-900 hover:underline cursor-pointer"
                      >
                        {t.quickWidget.max}
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={transferAmount}
                      onChange={(e) => {
                        setTransferAmount(e.target.value);
                        setTransferError(null);
                      }}
                      placeholder="0.00"
                      className="w-full px-3 pr-14 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-sm font-semibold tabular-nums text-slate-950 focus:outline-none focus:border-emerald-800"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] font-semibold text-slate-400">
                      {selectedSourceAccount?.currency || 'USD'}
                    </span>
                  </div>
                </div>

                {/* Memo */}
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-600 block">
                    {t.quickWidget.memoLabel}
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={transferMemo}
                    onChange={(e) => setTransferMemo(e.target.value)}
                    placeholder={t.quickWidget.memoPlaceholder}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-800"
                  />
                </div>

                {transferError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                    <span>{transferError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isPreviewing}
                  className="w-full py-2.5 bg-emerald-900 hover:bg-emerald-950 text-white rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                >
                  {isPreviewing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{t.common.loading}</span>
                    </>
                  ) : (
                    <span>{t.quickWidget.reviewTransfer}</span>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Floating Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-expanded={isOpen}
        aria-label={t.quickWidget.triggerLabel}
        className={`fixed bottom-5 right-4 sm:right-6 z-50 h-12 rounded-full bg-emerald-900 hover:bg-emerald-950 text-white shadow-lg shadow-emerald-950/20 border border-emerald-800/50 transition-all inline-flex items-center justify-center gap-2 cursor-pointer ${
          isOpen ? 'w-12 px-0' : 'px-4'
        }`}
      >
        {isOpen ? (
          <X className="w-5 h-5" />
        ) : (
          <>
            <ArrowLeftRight className="w-4 h-4 text-emerald-100 shrink-0" />
            <span className="text-xs font-semibold whitespace-nowrap hidden sm:inline">
              {t.quickWidget.triggerLabel}
            </span>
          </>
        )}
      </button>
    </>
  );
};
