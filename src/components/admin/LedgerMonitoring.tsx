/**
 * Novara Financial — General Ledger & Trial Balance
 * Fixes field mapping for TrialBalanceAccountItem (totalDebits, totalCredits, normalBalance)
 * and DbJournalEntryRecord (entryNumber, source, status, postedAt).
 */

import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { subscribeSyncEvents } from '../../utils/liveSync.ts';

export const LedgerMonitoring: React.FC = () => {
  const { apiClient, user } = useCustomerAuth();
  const [selectedCurrency, setSelectedCurrency] = useState<'USD' | 'BRL' | 'XAF'>('USD');
  const [trialBalance, setTrialBalance] = useState<any | null>(null);
  const [ledgerAccounts, setLedgerAccounts] = useState<any[]>([]);
  const [journalEntries, setJournalEntries] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'trial_balance' | 'ledger_accounts' | 'journal_entries'>('trial_balance');
  const [error, setError] = useState<string | null>(null);

  const fetchLedgerData = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    setError(null);
    try {
      const [tbRes, accRes, jeRes] = await Promise.all([
        apiClient.getTrialBalance(selectedCurrency),
        apiClient.listLedgerAccounts(selectedCurrency),
        apiClient.listJournalEntries({ limit: 50 }),
      ]);

      if (tbRes.success && tbRes.data) setTrialBalance(tbRes.data);
      else setTrialBalance(null);
      if (accRes.success && accRes.data) setLedgerAccounts(accRes.data);
      if (jeRes.success && jeRes.data) setJournalEntries(jeRes.data);

      const failures = [
        !tbRes.success ? ((tbRes as any).message || (tbRes as any).error?.message || 'Unable to load trial balance.') : null,
        !accRes.success ? ((accRes as any).message || (accRes as any).error?.message || 'Unable to load ledger accounts.') : null,
        !jeRes.success ? ((jeRes as any).message || (jeRes as any).error?.message || 'Unable to load journal entries.') : null,
      ].filter(Boolean);
      if (failures.length > 0) {
        setError(failures[0] as string);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to reach the ledger service.');
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [apiClient, selectedCurrency]);

  useEffect(() => {
    fetchLedgerData();
    const onFocus = () => fetchLedgerData(true);
    window.addEventListener('focus', onFocus);
    const unsubscribe = subscribeSyncEvents(() => fetchLedgerData(true));
    return () => {
      window.removeEventListener('focus', onFocus);
      unsubscribe();
    };
  }, [fetchLedgerData, user?.id]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-slate-950 tracking-tight">General Ledger</h1>
          <p className="text-sm text-slate-500 mt-1">
            Append-only double-entry books, account balances, and per-currency trial balance verification.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchLedgerData()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-lg text-xs font-medium transition-colors self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
          <span>Re-verify</span>
        </button>
      </div>

      {/* Currency Switcher & Balance State */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="inline-flex p-1 bg-slate-200/70 rounded-lg self-start">
          {(['USD', 'BRL', 'XAF'] as const).map((curr) => (
            <button
              key={curr}
              type="button"
              onClick={() => setSelectedCurrency(curr)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-mono font-medium transition-colors cursor-pointer ${
                selectedCurrency === curr
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {curr}
            </button>
          ))}
        </div>

        {trialBalance && (
          <div className={`inline-flex items-center gap-2 text-xs font-medium ${trialBalance.isBalanced ? 'text-emerald-800' : 'text-rose-700'}`}>
            {trialBalance.isBalanced ? (
              <>
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Balanced ({trialBalance.netDelta} delta)</span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Discrepancy detected ({trialBalance.netDelta})</span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex border-b border-slate-200 text-xs gap-6 overflow-x-auto">
        {[
          { id: 'trial_balance' as const, label: `Trial balance (${selectedCurrency})` },
          { id: 'ledger_accounts' as const, label: `Accounts (${ledgerAccounts.length})` },
          { id: 'journal_entries' as const, label: `Journal entries (${journalEntries.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`pb-3 font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === tab.id
                ? 'border-emerald-900 text-emerald-950'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="px-4 py-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => fetchLedgerData()}
            className="font-semibold text-rose-900 hover:underline whitespace-nowrap cursor-pointer"
          >
            Try again
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="p-12 bg-white border border-slate-200/90 rounded-2xl text-center text-xs text-slate-500 flex flex-col items-center gap-2">
          <RefreshCw className="w-5 h-5 animate-spin text-emerald-800" />
          <span>Calculating double-entry totals…</span>
        </div>
      ) : activeTab === 'trial_balance' ? (
        !trialBalance ? (
          <div className="p-12 bg-white border border-slate-200/90 rounded-2xl text-center text-xs text-slate-500 space-y-2">
            <p>Trial balance data is unavailable for {selectedCurrency}.</p>
            <button
              type="button"
              onClick={() => fetchLedgerData()}
              className="font-semibold text-emerald-900 hover:underline cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-5 bg-white border border-slate-200/90 rounded-xl">
              <div className="text-xs text-slate-500">Total debits</div>
              <div className="text-2xl font-mono font-semibold tabular-nums text-slate-950 mt-1.5">
                {selectedCurrency} {trialBalance.totalDebits}
              </div>
            </div>
            <div className="p-5 bg-white border border-slate-200/90 rounded-xl">
              <div className="text-xs text-slate-500">Total credits</div>
              <div className="text-2xl font-mono font-semibold tabular-nums text-slate-950 mt-1.5">
                {selectedCurrency} {trialBalance.totalCredits}
              </div>
            </div>
            <div className="p-5 bg-white border border-slate-200/90 rounded-xl">
              <div className="text-xs text-slate-500">Net delta</div>
              <div
                className={`text-2xl font-mono font-semibold tabular-nums mt-1.5 ${
                  trialBalance.isBalanced ? 'text-emerald-800' : 'text-rose-700'
                }`}
              >
                {trialBalance.netDelta}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 text-[11px] font-medium text-slate-500 bg-slate-50/60">
                  <tr>
                    <th className="py-3 px-5">Code</th>
                    <th className="py-3 px-4">Account name</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4 text-right">Total debits</th>
                    <th className="py-3 px-4 text-right">Total credits</th>
                    <th className="py-3 px-5 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {trialBalance.accounts?.map((acc: any) => (
                    <tr key={acc.ledgerAccountId} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-5 font-mono font-medium text-slate-950">{acc.accountNumber}</td>
                      <td className="py-3.5 px-4 text-slate-700">{acc.name}</td>
                      <td className="py-3.5 px-4 text-slate-500">{acc.type}</td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {acc.totalDebits ?? '0.0000'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {acc.totalCredits ?? '0.0000'}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono tabular-nums font-semibold text-slate-950">
                        {acc.normalBalance ?? '0.0000'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        )
      ) : activeTab === 'ledger_accounts' ? (
        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 text-[11px] font-medium text-slate-500 bg-slate-50/60">
                <tr>
                  <th className="py-3 px-5">Code</th>
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Currency</th>
                  <th className="py-3 px-4 text-right">Debits</th>
                  <th className="py-3 px-4 text-right">Credits</th>
                  <th className="py-3 px-5 text-right">Net balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledgerAccounts.map((a: any) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-5 font-mono font-medium text-slate-950">{a.accountNumber}</td>
                    <td className="py-3.5 px-4 text-slate-700">{a.name}</td>
                    <td className="py-3.5 px-4 text-slate-500">{a.type}</td>
                    <td className="py-3.5 px-4 font-mono text-slate-600">{a.currency}</td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {a.balance?.totalDebits ?? '0.0000'}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {a.balance?.totalCredits ?? '0.0000'}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono tabular-nums font-semibold text-emerald-900">
                      {a.balance?.netBalance ?? '0.0000'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
          {journalEntries.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500">No journal entries posted yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 text-[11px] font-medium text-slate-500 bg-slate-50/60">
                  <tr>
                    <th className="py-3 px-5">Entry number</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4">Source</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-5 text-right">Posted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {journalEntries.map((je: any) => (
                    <tr key={je.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-5 font-mono font-medium text-slate-950 whitespace-nowrap">
                        {je.entryNumber || je.id}
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 max-w-sm truncate">
                        {je.description}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[11px] text-slate-500">
                        {je.source || 'SYSTEM'}
                      </td>
                      <td
                        className={`py-3.5 px-4 font-medium ${
                          je.status === 'REVERSED' || je.status === 'VOIDED'
                            ? 'text-rose-700'
                            : je.status === 'PENDING'
                              ? 'text-amber-700'
                              : 'text-emerald-800'
                        }`}
                      >
                        {je.status || 'POSTED'}
                      </td>
                      <td className="py-3.5 px-5 text-right text-slate-500 tabular-nums whitespace-nowrap">
                        {(() => {
                          const raw = je.postedAt || je.createdAt;
                          const d = raw ? new Date(raw) : null;
                          return d && !Number.isNaN(d.getTime()) ? d.toLocaleString() : '—';
                        })()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
