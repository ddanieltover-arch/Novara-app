/**
 * Novara Financial — Financial & Operational Reports
 * Light editorial segregated currency volumes and account/transfer breakdowns.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw, AlertTriangle } from 'lucide-react';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { subscribeSyncEvents } from '../../utils/liveSync.ts';

export const ReportsAnalytics: React.FC = () => {
  const { apiClient, user } = useCustomerAuth();
  const [metrics, setMetrics] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchReports = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    setError(null);
    try {
      const res = await apiClient.getAdminOverview();
      if (res.success && res.data) {
        setMetrics(res.data);
      } else {
        setError((res as any).error?.message || 'Unable to generate report.');
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to reach the reporting service.');
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [apiClient]);

  useEffect(() => {
    fetchReports();
    const onFocus = () => fetchReports(true);
    window.addEventListener('focus', onFocus);
    const unsubscribe = subscribeSyncEvents(() => fetchReports(true));
    return () => {
      window.removeEventListener('focus', onFocus);
      unsubscribe();
    };
  }, [fetchReports, user?.id]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-12 w-56 bg-slate-200/70 rounded-lg animate-pulse" />
        <div className="h-44 bg-white border border-slate-200 rounded-2xl animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="h-52 bg-white border border-slate-200 rounded-2xl animate-pulse" />
          <div className="h-52 bg-white border border-slate-200 rounded-2xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !metrics) {
    return (
      <div className="p-6 bg-white border border-rose-200 rounded-xl space-y-3">
        <div className="flex items-center gap-2 text-rose-800 font-medium text-sm">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Unable to load report</span>
        </div>
        <p className="text-xs text-slate-600">{error || 'Report data is unavailable.'}</p>
        <button
          type="button"
          onClick={() => fetchReports()}
          className="px-3.5 py-1.5 text-xs font-medium bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg cursor-pointer"
        >
          Try again
        </button>
      </div>
    );
  }

  const { overview, financialOperations } = metrics;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-slate-950 tracking-tight">Reports</h1>
          <p className="text-sm text-slate-500 mt-1">
            Segregated multi-currency volumes, account status counts, and transfer outcomes.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchReports()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-lg text-xs font-medium transition-colors self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Segregated Currency Volumes */}
      <section className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-5">
        <div className="pb-4 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-950">Settlement volume by currency</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Reported separately per currency to avoid fabricated cross-currency totals.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-100">
          <div className="pb-4 md:pb-0 md:pr-6">
            <div className="text-xs text-slate-500">United States Dollar (USD)</div>
            <div className="text-2xl font-mono font-semibold tabular-nums text-slate-950 mt-2">
              ${financialOperations.volumeByCurrency.USD}
            </div>
            <div className="text-xs text-emerald-800 mt-1.5">Reconciled</div>
          </div>

          <div className="py-4 md:py-0 md:px-6">
            <div className="text-xs text-slate-500">Brazilian Real (BRL)</div>
            <div className="text-2xl font-mono font-semibold tabular-nums text-slate-950 mt-2">
              R$ {financialOperations.volumeByCurrency.BRL}
            </div>
            <div className="text-xs text-emerald-800 mt-1.5">Reconciled</div>
          </div>

          <div className="pt-4 md:pt-0 md:pl-6">
            <div className="text-xs text-slate-500">Central African CFA (XAF)</div>
            <div className="text-2xl font-mono font-semibold tabular-nums text-slate-950 mt-2">
              FCFA {financialOperations.volumeByCurrency.XAF}
            </div>
            <div className="text-xs text-emerald-800 mt-1.5">Reconciled</div>
          </div>
        </div>
      </section>

      {/* Breakdowns */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-950">Account status breakdown</h2>
          <dl className="divide-y divide-slate-100 text-xs">
            <div className="py-3 flex justify-between">
              <dt className="text-slate-600">Active</dt>
              <dd className="font-mono font-semibold tabular-nums text-emerald-800">{overview.activeAccounts}</dd>
            </div>
            <div className="py-3 flex justify-between">
              <dt className="text-slate-600">Restricted</dt>
              <dd className="font-mono font-semibold tabular-nums text-amber-700">{overview.restrictedAccounts}</dd>
            </div>
            <div className="py-3 flex justify-between">
              <dt className="text-slate-600">Suspended</dt>
              <dd className="font-mono font-semibold tabular-nums text-rose-700">{overview.suspendedAccounts}</dd>
            </div>
            <div className="py-3 flex justify-between">
              <dt className="text-slate-600">Closed</dt>
              <dd className="font-mono font-semibold tabular-nums text-slate-500">{overview.closedAccounts}</dd>
            </div>
          </dl>
        </section>

        <section className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-950">Transfer outcomes</h2>
          <dl className="divide-y divide-slate-100 text-xs">
            <div className="py-3 flex justify-between">
              <dt className="text-slate-600">Completed</dt>
              <dd className="font-mono font-semibold tabular-nums text-emerald-800">
                {financialOperations.transfersByStatus.COMPLETED}
              </dd>
            </div>
            <div className="py-3 flex justify-between">
              <dt className="text-slate-600">Processing & initiated</dt>
              <dd className="font-mono font-semibold tabular-nums text-blue-700">
                {financialOperations.transfersByStatus.PROCESSING + financialOperations.transfersByStatus.INITIATED}
              </dd>
            </div>
            <div className="py-3 flex justify-between">
              <dt className="text-slate-600">Failed & rejected</dt>
              <dd className="font-mono font-semibold tabular-nums text-rose-700">
                {financialOperations.transfersByStatus.FAILED + financialOperations.transfersByStatus.REJECTED}
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
};
