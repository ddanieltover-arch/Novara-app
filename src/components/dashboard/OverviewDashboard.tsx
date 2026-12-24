/**
 * Novara Financial — Customer Overview Dashboard
 * Light editorial layout aligned with the public website.
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Plus,
  Clock,
  CheckCircle2,
  XCircle,
  RotateCcw,
  ChevronRight,
  AlertCircle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Lock,
} from 'lucide-react';
import { CustomerAccountWithBalance, TransferRecord, CardTransactionDto } from '@novara/shared';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { useTranslation } from '../../i18n/translations.ts';
import { subscribeSyncEvents } from '../../utils/liveSync.ts';
import { PortfolioSummaryCard } from './PortfolioSummaryCard.tsx';
import { FxTickerBar } from './FxTickerBar.tsx';
import { AccountCard } from './AccountCard.tsx';
import { ActivityChart } from './ActivityChart.tsx';
import { CashFlowTrendChart } from './CashFlowTrendChart.tsx';
import { CurrencyDisplay } from '../common/CurrencyDisplay.tsx';
import { AccountDetailsModal } from '../accounts/AccountDetailsModal.tsx';
import { TransactionDetailsModal } from '../transactions/TransactionDetailsModal.tsx';
import { NavigationDestination } from '../layout/Sidebar.tsx';

interface OverviewDashboardProps {
  onNavigate: (dest: NavigationDestination) => void;
  onSelectAccount: (account: CustomerAccountWithBalance) => void;
  onOpenNewAccountModal: () => void;
  onInitiateTransfer?: (account: CustomerAccountWithBalance) => void;
}

type ActivityFilter = 'ALL' | 'INCOMING' | 'OUTGOING';

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  onNavigate,
  onOpenNewAccountModal,
  onInitiateTransfer,
}) => {
  const { user, apiClient, preferredCurrency } = useCustomerAuth();
  const { t, locale } = useTranslation();

  const [accounts, setAccounts] = useState<CustomerAccountWithBalance[]>([]);
  const [transfers, setTransfers] = useState<TransferRecord[]>([]);
  const [cardTransactions, setCardTransactions] = useState<CardTransactionDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [kycStatus, setKycStatus] = useState<string | null>(null);
  const [kycCurrency, setKycCurrency] = useState<string | null>(null);

  const [hideBalances, setHideBalances] = useState(false);
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('ALL');

  // Interactive detail modals directly from the dashboard
  const [selectedAccount, setSelectedAccount] = useState<CustomerAccountWithBalance | null>(null);
  const [selectedTransaction, setSelectedTransaction] = useState<TransferRecord | null>(null);

  const loadDashboardData = useCallback(async () => {
    if (!user) {
      setAccounts([]);
      setTransfers([]);
      setCardTransactions([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setFetchError(null);
    try {
      const [accRes, trfRes, cardTxRes, kycRes] = await Promise.allSettled([
        apiClient.getAccounts(),
        apiClient.listTransfers({ limit: 100 }),
        apiClient.listCardTransactions(),
        apiClient.getMyOnboardingApplication(),
      ]);

      const failedSections: string[] = [];
      if (accRes.status === 'fulfilled' && accRes.value.success && accRes.value.data) {
        setAccounts(accRes.value.data);
      } else {
        failedSections.push('accounts');
      }

      if (trfRes.status === 'fulfilled' && trfRes.value.success && trfRes.value.data) {
        setTransfers(trfRes.value.data);
      } else {
        failedSections.push('transfers');
      }

      if (cardTxRes.status === 'fulfilled' && cardTxRes.value.success && cardTxRes.value.data?.transactions) {
        setCardTransactions(cardTxRes.value.data.transactions);
      }

      if (kycRes.status === 'fulfilled' && kycRes.value?.data) {
        setKycStatus(String(kycRes.value.data.status));
        const rawCurr = kycRes.value.data.selectedServices?.primaryCurrency;
        if (typeof rawCurr === 'string') {
          setKycCurrency(rawCurr.toUpperCase());
        }
      }

      if (failedSections.length > 0) {
        setFetchError(
          failedSections.length === 2
            ? 'Unable to load your accounts and activity right now.'
            : `Unable to load your ${failedSections[0]} right now.`,
        );
      }
    } catch {
      setFetchError('Unable to load your accounts and activity right now.');
    } finally {
      setIsLoading(false);
    }
  }, [apiClient, user]);

  useEffect(() => {
    if (!user) {
      setAccounts([]);
      setTransfers([]);
      setCardTransactions([]);
      setFetchError(null);
      setIsLoading(false);
      return;
    }

    loadDashboardData();
    const onFocus = () => loadDashboardData();
    window.addEventListener('focus', onFocus);
    const unsubscribe = subscribeSyncEvents((evt) => {
      if (!evt.targetCustomerId || evt.targetCustomerId === user.id) {
        loadDashboardData();
      }
    });
    return () => {
      window.removeEventListener('focus', onFocus);
      unsubscribe();
    };
  }, [loadDashboardData, user]);

  const alertAccounts = useMemo(
    () =>
      accounts.filter(
        (a) =>
          a.status === 'RESTRICTED' ||
          a.status === 'SUSPENDED' ||
          a.status === 'CLOSED',
      ),
    [accounts],
  );

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return t.overview.goodMorning;
    if (hour < 18) return t.overview.goodAfternoon;
    return t.overview.goodEvening;
  };

  const formattedDate = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date());

  const displayName = user?.email ? user.email.split('@')[0].replace(/[._]/g, ' ') : 'Member';

  const filteredTransfers = useMemo(() => {
    const base =
      activityFilter === 'ALL'
        ? transfers
        : activityFilter === 'OUTGOING'
          ? transfers.filter((tr) => tr.sourceCustomerId === user?.id)
          : transfers.filter((tr) => tr.sourceCustomerId !== user?.id);
    return base.slice(0, 6);
  }, [transfers, activityFilter, user?.id]);

  const availableCurrencies = useMemo(
    () => Array.from(new Set(accounts.map((a) => a.currency).filter(Boolean))),
    [accounts],
  );

  const renderTransferStatus = (status: string) => {
    switch (status) {
      case 'COMPLETED':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 whitespace-nowrap">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
            {t.common.settled}
          </span>
        );
      case 'PROCESSING':
      case 'INITIATED':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-800 whitespace-nowrap">
            <Clock className="w-3.5 h-3.5 text-blue-600" />
            {t.common.processing}
          </span>
        );
      case 'REJECTED':
      case 'FAILED':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-800 whitespace-nowrap">
            <XCircle className="w-3.5 h-3.5 text-rose-600" />
            {t.common.failed}
          </span>
        );
      case 'REVERSED':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-purple-800 whitespace-nowrap">
            <RotateCcw className="w-3.5 h-3.5 text-purple-600" />
            {t.common.reversed}
          </span>
        );
      default:
        return (
          <span className="text-xs font-medium text-slate-600 whitespace-nowrap">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Compact Editorial Greeting Row (no duplicate banner or redundant CTA) */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            <span>{formattedDate}</span>
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            <span>{t.overview.verifiedSession}</span>
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-medium text-slate-950 tracking-tight capitalize mt-0.5">
            {getGreeting()}, {displayName}
          </h2>
        </div>

        <button
          type="button"
          onClick={onOpenNewAccountModal}
          className="self-start sm:self-auto px-4 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 hover:border-slate-400 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 text-slate-600" />
          <span>{t.overview.openAccount}</span>
        </button>
      </div>

      {/* Error / Retry Banner */}
      {fetchError && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-4 text-sm text-rose-800">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{fetchError}</span>
          </div>
          <button
            type="button"
            onClick={loadDashboardData}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-900 hover:underline whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t.common.retry}</span>
          </button>
        </div>
      )}

      {/* KYC Onboarding Banner (shown until verification is approved) */}
      {kycStatus && kycStatus !== 'APPROVED' && (
        <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5 min-w-0">
            <ShieldCheck className="w-4 h-4 text-emerald-800 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="font-semibold text-emerald-950">
                {kycStatus === 'SUBMITTED' || kycStatus === 'UNDER_REVIEW'
                  ? 'Identity verification under review'
                  : 'Complete identity verification (KYC)'}
              </p>
              <p className="text-emerald-900/80 mt-0.5 leading-relaxed">
                {kycStatus === 'SUBMITTED' || kycStatus === 'UNDER_REVIEW'
                  ? `Your ${kycCurrency || user?.preferredCurrency || preferredCurrency} account will open automatically once compliance approves your dossier.`
                  : `Verify your identity to automatically open your ${kycCurrency || user?.preferredCurrency || preferredCurrency} account.`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('kyc')}
            className="px-3.5 py-2 bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg text-xs font-semibold whitespace-nowrap self-start sm:self-center cursor-pointer transition-colors"
          >
            {kycStatus === 'SUBMITTED' || kycStatus === 'UNDER_REVIEW' ? 'View status' : 'Start KYC'}
          </button>
        </div>
      )}

      {/* Account Status Banners (reflects Admin restriction / suspension / closure immediately) */}
      {alertAccounts.length > 0 && (
        <div className="space-y-2.5">
          {alertAccounts.map((acc) => {
            const isSuspended = acc.status === 'SUSPENDED';
            const isClosed = acc.status === 'CLOSED';
            const reason = isSuspended
              ? acc.suspendedReason
              : isClosed
                ? acc.closedReason
                : acc.restrictionReason;
            return (
              <div
                key={acc.id}
                className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                  isSuspended
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : isClosed
                      ? 'bg-slate-100 border-slate-300 text-slate-800'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  {isSuspended ? (
                    <Lock className="w-4 h-4 shrink-0 text-rose-700 mt-0.5" />
                  ) : (
                    <ShieldAlert
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        isClosed ? 'text-slate-600' : 'text-amber-700'
                      }`}
                    />
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {acc.currency} account ({acc.accountNumber}) is {acc.status.toLowerCase()}
                    </p>
                    {reason && (
                      <p className="mt-0.5 opacity-90">{reason}</p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(isClosed ? 'accounts' : 'support')}
                  className="font-semibold underline underline-offset-2 whitespace-nowrap self-start sm:self-center cursor-pointer"
                >
                  {isClosed ? 'View details' : 'Contact support'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Live Global FX Ticker Bar */}
      <FxTickerBar onNavigate={onNavigate} />

      {/* Light Editorial Multi-Currency Portfolio Summary */}
      <PortfolioSummaryCard
        accounts={accounts}
        isLoading={isLoading}
        hideBalances={hideBalances}
        onToggleHideBalances={() => setHideBalances((v) => !v)}
      />

      {/* Spending & Cash-Flow Trend Analysis (Recharts) */}
      <CashFlowTrendChart
        transfers={transfers}
        cardTransactions={cardTransactions}
        availableCurrencies={availableCurrencies}
        hideBalances={hideBalances}
        isLoading={isLoading}
        onNavigate={onNavigate}
      />

      {/* Accounts Grid */}
      <section>
        <div className="flex items-baseline justify-between gap-4 mb-3.5">
          <h3 className="text-sm font-semibold text-slate-950 tracking-tight">
            {t.overview.yourAccounts}
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('accounts')}
            className="text-xs font-semibold text-emerald-900 hover:text-emerald-950 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <span>{t.overview.viewAllAccounts} ({accounts.length})</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-44 rounded-2xl bg-white border border-slate-200/80 p-5 space-y-4">
                <div className="h-4 w-28 bg-slate-100 rounded" />
                <div className="h-8 w-36 bg-slate-100 rounded" />
                <div className="h-3 w-24 bg-slate-100 rounded mt-auto" />
              </div>
            ))}
          </div>
        ) : accounts.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 border border-slate-200/90 text-center">
            <p className="text-sm text-slate-500">{t.overview.noActiveAccounts}</p>
            <button
              type="button"
              onClick={onOpenNewAccountModal}
              className="mt-4 px-4 py-2 bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg text-xs font-semibold cursor-pointer"
            >
              {t.overview.openCurrencyAccount}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {accounts.map((account) => (
              <AccountCard
                key={account.id}
                account={account}
                hideBalance={hideBalances}
                onSelect={(acc) => setSelectedAccount(acc)}
                onTransfer={(acc) =>
                  onInitiateTransfer ? onInitiateTransfer(acc) : onNavigate('transfers')
                }
              />
            ))}
          </div>
        )}
      </section>

      {/* Bottom Asymmetric Split: Recent Activity Table + Activity Chart & Security */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Recent Activity Table */}
        <section className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-950">{t.overview.recentMovements}</h3>
              <p className="text-xs text-slate-500 mt-0.5">{t.overview.recentMovementsSubtitle}</p>
            </div>

            <div className="flex items-center gap-3">
              {/* Interactive segmented filter */}
              <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
                {(
                  [
                    { id: 'ALL', label: t.common.all },
                    { id: 'INCOMING', label: 'In' },
                    { id: 'OUTGOING', label: 'Out' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActivityFilter(tab.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      activityFilter === tab.id
                        ? 'bg-white text-slate-950 shadow-2xs font-semibold'
                        : 'text-slate-600 hover:text-slate-950'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => onNavigate('transactions')}
                className="text-xs font-semibold text-emerald-900 hover:text-emerald-950 inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer"
              >
                <span>{t.overview.fullLedger}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {isLoading ? (
            <div className="p-6 space-y-3 animate-pulse">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-10 bg-slate-100 rounded-lg" />
              ))}
            </div>
          ) : filteredTransfers.length === 0 ? (
            <div className="py-12 px-6 text-center text-sm text-slate-500">
              {t.overview.noRecentTransfers}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 text-xs font-medium text-slate-500">
                    <th className="px-6 py-3">{t.overview.referenceMemo}</th>
                    <th className="px-4 py-3">{t.common.date}</th>
                    <th className="px-4 py-3 text-right">{t.common.amount}</th>
                    <th className="px-6 py-3 text-right">{t.common.status}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredTransfers.map((tr) => {
                    const isSender = tr.sourceCustomerId === user?.id;
                    const dateStr = new Date(tr.createdAt).toLocaleDateString(locale, {
                      month: 'short',
                      day: 'numeric',
                    });

                    return (
                      <tr
                        key={tr.id}
                        onClick={() => setSelectedTransaction(tr)}
                        className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                      >
                        <td className="px-6 py-3.5">
                          <span className="font-medium text-slate-950 block truncate max-w-[240px]">
                            {tr.description || t.nav.transfers}
                          </span>
                          <span className="font-mono text-xs text-slate-400 tabular-nums">
                            {tr.reference}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                          {dateStr}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap tabular-nums">
                          {hideBalances ? (
                            <span className="font-mono text-xs text-slate-400">•••••</span>
                          ) : (
                            <CurrencyDisplay
                              amount={tr.amount}
                              currency={tr.currency}
                              size="sm"
                              prefixSign={isSender ? '-' : '+'}
                              className={isSender ? 'text-slate-900 font-semibold' : 'text-emerald-800 font-semibold'}
                            />
                          )}
                        </td>
                        <td className="px-6 py-3.5 text-right whitespace-nowrap">
                          {renderTransferStatus(tr.status)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="px-6 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 bg-slate-50/40">
            <span>{t.overview.ledgerBacked}</span>
            <button
              type="button"
              onClick={() => onNavigate('transfers')}
              className="font-semibold text-emerald-900 hover:underline cursor-pointer"
            >
              {t.overview.newTransferLink}
            </button>
          </div>
        </section>

        {/* Right Rail: Activity Chart + Real MFA Security Card */}
        <div className="lg:col-span-4 space-y-6">
          <ActivityChart
            transfers={transfers}
            primaryCurrency={
              availableCurrencies.includes(preferredCurrency)
                ? preferredCurrency
                : accounts[0]?.currency || preferredCurrency || 'USD'
            }
            availableCurrencies={availableCurrencies}
            isLoading={isLoading}
          />

          <section className="bg-white rounded-2xl p-6 border border-slate-200/90 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-950">{t.overview.securityPosture}</h3>
              <span
                className={`text-xs font-semibold ${
                  user?.mfaEnabled ? 'text-emerald-800' : 'text-amber-800'
                }`}
              >
                {user?.mfaEnabled ? 'MFA On' : 'MFA Off'}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {user?.mfaEnabled
                ? 'Two-factor authentication is active on your profile alongside rotating session tokens.'
                : t.overview.securityDesc}
            </p>
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
              <span className="text-slate-500">{t.overview.mfaProtection}</span>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="font-semibold text-emerald-900 hover:text-emerald-950 hover:underline cursor-pointer"
              >
                {t.overview.availableInSettings}
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* Inline Detail Modals */}
      <AccountDetailsModal
        account={selectedAccount}
        onClose={() => setSelectedAccount(null)}
        onInitiateTransfer={(acc) => {
          setSelectedAccount(null);
          if (onInitiateTransfer) onInitiateTransfer(acc);
          else onNavigate('transfers');
        }}
      />

      <TransactionDetailsModal
        transaction={selectedTransaction}
        onClose={() => setSelectedTransaction(null)}
      />
    </div>
  );
};
