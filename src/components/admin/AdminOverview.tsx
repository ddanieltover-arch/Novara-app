/**
 * Novara Financial — Admin Executive Overview
 * Clean light editorial dashboard with live cross-portal refresh and real ledger integrity.
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  RefreshCw,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
} from 'lucide-react';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { subscribeSyncEvents } from '../../utils/liveSync.ts';
import { AdminDestination, canAccessAdminDestination } from './AdminSidebar.tsx';

interface AdminOverviewProps {
  onNavigate: (dest: AdminDestination) => void;
}

const CURRENCY_META: Array<{ code: 'USD' | 'BRL' | 'XAF'; label: string; symbol: string }> = [
  { code: 'USD', label: 'US Dollar', symbol: '$' },
  { code: 'BRL', label: 'Brazilian Real', symbol: 'R$ ' },
  { code: 'XAF', label: 'Central African CFA', symbol: 'FCFA ' },
];

export const AdminOverview: React.FC<AdminOverviewProps> = ({ onNavigate }) => {
  const { apiClient, user } = useCustomerAuth();
  const [metrics, setMetrics] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchOverview = useCallback(async (silent = false) => {
    if (!user) return;
    if (!silent) setIsLoading(true);
    setError(null);
    try {
      const res = await apiClient.getAdminOverview();
      if (res.success && res.data) {
        setMetrics(res.data);
      } else {
        setError((res as any).error?.message || 'Unable to load overview metrics.');
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to reach the administration service.');
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [apiClient, user]);

  useEffect(() => {
    if (!user) {
      setMetrics(null);
      setIsLoading(false);
      return;
    }
    fetchOverview();
    const onFocus = () => fetchOverview(true);
    window.addEventListener('focus', onFocus);
    const unsubscribe = subscribeSyncEvents(() => fetchOverview(true));
    return () => {
      window.removeEventListener('focus', onFocus);
      unsubscribe();
    };
  }, [fetchOverview, user]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-14 w-72 bg-slate-200/70 rounded-lg animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-56 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error || !metrics) {
    return (
      <div className="p-6 bg-white border border-rose-200 rounded-xl space-y-3">
        <div className="flex items-center gap-2 text-rose-800 font-medium text-sm">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Unable to load overview</span>
        </div>
        <p className="text-xs text-slate-600">{error || 'Overview data is unavailable.'}</p>
        <button
          type="button"
          onClick={() => fetchOverview()}
          className="px-3.5 py-1.5 text-xs font-medium bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg transition-colors cursor-pointer"
        >
          Try again
        </button>
      </div>
    );
  }

  const overview = metrics.overview || {};
  const financialOperations = metrics.financialOperations || {};
  const security = metrics.security || {};
  const transfersByStatus = financialOperations.transfersByStatus || {};
  const canOpen = (dest: AdminDestination) => canAccessAdminDestination(user?.role, dest);
  const navigateIfAllowed = (dest: AdminDestination) => {
    if (canOpen(dest)) onNavigate(dest);
  };
  const totalAccounts =
    (overview.activeAccounts || 0) +
    (overview.pendingAccounts || 0) +
    (overview.restrictedAccounts || 0) +
    (overview.suspendedAccounts || 0) +
    (overview.closedAccounts || 0);

  const isIntegrityBalanced = (entry: any): boolean | null => {
    if (!entry) return null;
    if (typeof entry.isBalanced === 'boolean') return entry.isBalanced;
    const parsedDelta = Number(entry.netDelta);
    if (Number.isFinite(parsedDelta)) return parsedDelta === 0;
    return null;
  };

  const currencyStatuses = CURRENCY_META.map(({ code }) =>
    isIntegrityBalanced(financialOperations?.ledgerIntegrity?.[code]),
  );
  const allBalanced = currencyStatuses.every((status) => status === true);
  const anyUnavailable = currencyStatuses.some((status) => status === null);

  const formatVolume = (code: 'USD' | 'BRL' | 'XAF', raw?: string) => {
    const num = Number(raw || 0);
    if (!Number.isFinite(num)) return code === 'XAF' ? '0' : '0.00';
    const decimals = code === 'XAF' ? 0 : 2;
    return num.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-slate-950 tracking-tight">Overview</h1>
          <p className="text-sm text-slate-500 mt-1">
            Platform balances, customer governance, and ledger reconciliation across USD, BRL, and XAF.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchOverview()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-lg text-xs font-medium transition-colors self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => navigateIfAllowed('customers')}
          disabled={!canOpen('customers')}
          className="text-left p-5 bg-white border border-slate-200/90 hover:border-slate-300 disabled:hover:border-slate-200/90 disabled:cursor-default rounded-xl transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500">Customers</div>
          <div className="text-3xl font-semibold text-slate-950 tabular-nums mt-2 tracking-tight">
            {overview.totalCustomers ?? 0}
          </div>
          <div className="text-xs text-slate-500 mt-2.5 tabular-nums">
            {overview.individualCustomers ?? 0} individual · {overview.businessCustomers ?? 0} business
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigateIfAllowed('accounts')}
          className="text-left p-5 bg-white border border-slate-200/90 hover:border-slate-300 rounded-xl transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500">Accounts</div>
          <div className="text-3xl font-semibold text-slate-950 tabular-nums mt-2 tracking-tight">
            {totalAccounts}
          </div>
          <div className="text-xs mt-2.5 tabular-nums text-slate-500">
            <span className="text-emerald-800">{overview.activeAccounts ?? 0} active</span>
            {' · '}
            <span className={(overview.restrictedAccounts ?? 0) > 0 ? 'text-amber-700' : ''}>
              {overview.restrictedAccounts ?? 0} restricted
            </span>
            {' · '}
            <span className={(overview.suspendedAccounts ?? 0) > 0 ? 'text-rose-700' : ''}>
              {overview.suspendedAccounts ?? 0} suspended
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigateIfAllowed('transfers')}
          className="text-left p-5 bg-white border border-slate-200/90 hover:border-slate-300 rounded-xl transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500">Transfers</div>
          <div className="text-3xl font-semibold text-slate-950 tabular-nums mt-2 tracking-tight">
            {overview.totalTransfers ?? 0}
          </div>
          <div className="text-xs text-slate-500 mt-2.5 tabular-nums">
            {transfersByStatus.COMPLETED ?? 0} completed ·{' '}
            {(transfersByStatus.PROCESSING ?? 0) + (transfersByStatus.INITIATED ?? 0)} processing ·{' '}
            {(transfersByStatus.FAILED ?? 0) + (transfersByStatus.REJECTED ?? 0)} failed
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigateIfAllowed('ledger')}
          disabled={!canOpen('ledger')}
          className="text-left p-5 bg-white border border-slate-200/90 hover:border-slate-300 disabled:hover:border-slate-200/90 disabled:cursor-default rounded-xl transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500">Trial balance</div>
          <div className="flex items-center gap-2 mt-2.5">
            {allBalanced ? (
              <>
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                <span className="text-xl font-semibold text-emerald-900">Balanced</span>
              </>
            ) : anyUnavailable ? (
              <>
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                <span className="text-xl font-semibold text-amber-800">Unavailable</span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0" />
                <span className="text-xl font-semibold text-rose-800">Attention</span>
              </>
            )}
          </div>
          <div className="text-xs text-slate-500 mt-3">
            {allBalanced
              ? 'Debits equal credits in 3 currencies'
              : anyUnavailable
                ? 'Ledger integrity data incomplete'
                : 'One or more currencies out of balance'}
          </div>
        </button>
      </div>

      {/* Segregated Currency Settlement Volumes */}
      <section className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-950">Settlement volume by currency</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Each currency ledger is reconciled independently without cross-currency conversion.
            </p>
          </div>
          {canOpen('ledger') && (
            <button
              type="button"
              onClick={() => onNavigate('ledger')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-900 hover:underline self-start sm:self-auto cursor-pointer"
            >
              <span>Open general ledger</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-100">
          {CURRENCY_META.map(({ code, label, symbol }, index) => {
            const integrity = financialOperations?.ledgerIntegrity?.[code];
            const balancedState = isIntegrityBalanced(integrity);
            const isBalanced = balancedState === true;
            const statusLabel =
              balancedState === true
                ? 'Balanced'
                : balancedState === null
                  ? 'Unavailable'
                  : 'Out of balance';
            return (
              <div
                key={code}
                className={`${index === 0 ? 'pb-5 md:pb-0 md:pr-6' : index === 1 ? 'py-5 md:py-0 md:px-6' : 'pt-5 md:pt-0 md:pl-6'}`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">
                    {code} · {label}
                  </span>
                  <span
                    className={`text-[11px] font-medium ${
                      isBalanced
                        ? 'text-emerald-800'
                        : balancedState === null
                          ? 'text-amber-700'
                          : 'text-rose-700'
                    }`}
                  >
                    {statusLabel}
                  </span>
                </div>

                <div className="text-2xl font-semibold text-slate-950 font-mono tabular-nums mt-2">
                  {symbol}
                  {formatVolume(code, financialOperations?.volumeByCurrency?.[code])}
                </div>

                <dl className="mt-4 space-y-1.5 text-xs font-mono tabular-nums text-slate-600">
                  <div className="flex justify-between">
                    <dt className="text-slate-400 font-sans">Total debits</dt>
                    <dd>{integrity?.totalDebits || '0.0000'}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-400 font-sans">Total credits</dt>
                    <dd>{integrity?.totalCredits || '0.0000'}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-400 font-sans">Net delta</dt>
                    <dd
                      className={
                        isBalanced
                          ? 'text-emerald-800 font-medium'
                          : balancedState === null
                            ? 'text-amber-700 font-medium'
                            : 'text-rose-700 font-medium'
                      }
                    >
                      {integrity?.netDelta ?? '—'}
                    </dd>
                  </div>
                </dl>
              </div>
            );
          })}
        </div>
      </section>

      {/* Operational Queues */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-950">Compliance review queue</h2>
              {canOpen('compliance') && (
                <button
                  type="button"
                  onClick={() => onNavigate('compliance')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-900 hover:underline cursor-pointer"
                >
                  <span>Review queue</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
              Submitted and under-review onboarding dossiers waiting for verification decisions.
            </p>
          </div>
          <div className="flex items-baseline justify-between pt-4 border-t border-slate-100">
            <span className="text-xs text-slate-500">Pending decisions</span>
            <span
              className={`text-2xl font-semibold font-mono tabular-nums ${
                (overview.pendingApplications ?? 0) > 0 ? 'text-amber-700' : 'text-slate-950'
              }`}
            >
              {overview.pendingApplications ?? 0}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-950">Active sessions</h2>
              {canOpen('security') && (
                <button
                  type="button"
                  onClick={() => onNavigate('security')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-900 hover:underline cursor-pointer"
                >
                  <span>Security events</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
              Unrevoked, non-expired authenticated sessions across customer and staff portals.
            </p>
          </div>
          <div className="flex items-baseline justify-between pt-4 border-t border-slate-100">
            <span className="text-xs text-slate-500">Currently active</span>
            <span className="text-2xl font-semibold font-mono tabular-nums text-emerald-900">
              {security.activeSessions ?? 0}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
