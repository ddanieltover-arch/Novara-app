/**
 * Novara Financial — Account Governance & Balance Adjustments
 * Light editorial table with lifecycle transitions and ledger-backed credit/debit adjustments.
 * Emits cross-portal sync events so the customer dashboard updates immediately.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Search,
  RefreshCw,
  CheckCircle2,
  X,
  Lock,
  ArrowUpCircle,
  ArrowDownCircle,
} from 'lucide-react';
import { CustomerAccountWithBalance, CustomerAccountStatus } from '@novara/shared';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { emitSyncEvent, subscribeSyncEvents } from '../../utils/liveSync.ts';

type LifecycleActionType = 'RESTRICT' | 'LIFT_RESTRICTION' | 'SUSPEND' | 'UNSUSPEND' | 'CLOSE' | 'ACTIVATE';

const ACTION_LABELS: Record<LifecycleActionType, string> = {
  ACTIVATE: 'Activate account',
  RESTRICT: 'Restrict account',
  LIFT_RESTRICTION: 'Lift restriction',
  SUSPEND: 'Suspend account',
  UNSUSPEND: 'Unsuspend account',
  CLOSE: 'Close account',
};

const STATUS_STYLE: Record<string, string> = {
  ACTIVE: 'text-emerald-800',
  RESTRICTED: 'text-amber-700',
  SUSPENDED: 'text-rose-700',
  PENDING_ACTIVATION: 'text-blue-700',
  CLOSED: 'text-slate-500',
};

const STATUS_DOT: Record<string, string> = {
  ACTIVE: 'bg-emerald-600',
  RESTRICTED: 'bg-amber-500',
  SUSPENDED: 'bg-rose-600',
  PENDING_ACTIVATION: 'bg-blue-500',
  CLOSED: 'bg-slate-400',
};

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: 'Active',
  RESTRICTED: 'Restricted',
  SUSPENDED: 'Suspended',
  PENDING_ACTIVATION: 'Pending activation',
  CLOSED: 'Closed',
};

function currencySymbol(currency: string) {
  return currency === 'USD' ? '$' : currency === 'BRL' ? 'R$ ' : 'FCFA ';
}

export const AccountManagement: React.FC = () => {
  const { apiClient, user } = useCustomerAuth();
  const [accounts, setAccounts] = useState<CustomerAccountWithBalance[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [currencyFilter, setCurrencyFilter] = useState<string>('ALL');

  // Lifecycle modal state
  const [activeActionModal, setActiveActionModal] = useState<{
    account: CustomerAccountWithBalance;
    action: LifecycleActionType;
  } | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{ success?: string; error?: string } | null>(null);

  // Adjust balance modal state
  const [adjustAccount, setAdjustAccount] = useState<CustomerAccountWithBalance | null>(null);
  const [adjustDirection, setAdjustDirection] = useState<'CREDIT' | 'DEBIT'>('CREDIT');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [isSubmittingAdjust, setIsSubmittingAdjust] = useState(false);
  const [adjustFeedback, setAdjustFeedback] = useState<{ success?: string; error?: string } | null>(null);
  const actionCloseTimerRef = useRef<number | null>(null);
  const adjustCloseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (actionCloseTimerRef.current) window.clearTimeout(actionCloseTimerRef.current);
      if (adjustCloseTimerRef.current) window.clearTimeout(adjustCloseTimerRef.current);
    };
  }, []);

  const canMutateLifecycle =
    user?.role === 'SUPER_ADMIN' ||
    user?.role === 'COMPLIANCE_OFFICER' ||
    user?.role === 'FINANCE_OPERATOR';

  const canAdjustBalance =
    user?.role === 'SUPER_ADMIN' || user?.role === 'FINANCE_OPERATOR';

  const fetchAccounts = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    setError(null);
    try {
      const res = await apiClient.getAccounts({
        status: statusFilter !== 'ALL' ? (statusFilter as CustomerAccountStatus) : undefined,
        currency: currencyFilter !== 'ALL' ? currencyFilter : undefined,
      });

      if (res.success && res.data) {
        setAccounts(res.data);
      } else {
        setError((res as any).error?.message || 'Unable to load customer accounts.');
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to reach the accounts service.');
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [apiClient, statusFilter, currencyFilter]);

  useEffect(() => {
    fetchAccounts();
    const onFocus = () => fetchAccounts(true);
    window.addEventListener('focus', onFocus);
    const unsubscribe = subscribeSyncEvents(() => fetchAccounts(true));
    return () => {
      window.removeEventListener('focus', onFocus);
      unsubscribe();
    };
  }, [fetchAccounts, user?.id]);

  const handleOpenActionModal = (account: CustomerAccountWithBalance, action: LifecycleActionType) => {
    if (!canMutateLifecycle) return;
    setActiveActionModal({ account, action });
    setActionReason('');
    setActionFeedback(null);
  };

  const handleOpenAdjustModal = (account: CustomerAccountWithBalance) => {
    if (!canAdjustBalance || account.status === 'CLOSED') return;
    setAdjustAccount(account);
    setAdjustDirection('CREDIT');
    setAdjustAmount('');
    setAdjustReason('');
    setAdjustFeedback(null);
  };

  const handleExecuteLifecycleAction = async () => {
    if (!activeActionModal) return;
    const { account, action } = activeActionModal;

    setIsSubmittingAction(true);
    setActionFeedback(null);

    try {
      let res;
      switch (action) {
        case 'ACTIVATE':
          res = await apiClient.activateAccount(account.id);
          break;
        case 'RESTRICT':
          res = await apiClient.restrictAccount(account.id, actionReason.trim() || 'Compliance precautionary freeze');
          break;
        case 'LIFT_RESTRICTION':
          res = await apiClient.liftAccountRestriction(account.id, actionReason.trim() || 'Compliance review resolved');
          break;
        case 'SUSPEND':
          res = await apiClient.suspendAccount(account.id, actionReason.trim() || 'Operational investigation');
          break;
        case 'UNSUSPEND':
          res = await apiClient.unsuspendAccount(account.id, actionReason.trim() || 'Suspension cleared');
          break;
        case 'CLOSE':
          res = await apiClient.closeAccount(account.id, actionReason.trim() || 'Account closed by administrator');
          break;
      }

      if (res.success) {
        const nextStatus = res.data?.status || action;
        setActionFeedback({ success: `Account updated to ${STATUS_LABEL[nextStatus] || nextStatus}.` });
        emitSyncEvent({
          type: 'ACCOUNT_UPDATED',
          targetCustomerId: account.customerId,
          accountId: account.id,
          summary: `Account ${account.accountNumber} is now ${STATUS_LABEL[nextStatus] || nextStatus}.`,
        });
        await fetchAccounts(true);
        if (actionCloseTimerRef.current) window.clearTimeout(actionCloseTimerRef.current);
        actionCloseTimerRef.current = window.setTimeout(() => setActiveActionModal(null), 900);
      } else {
        setActionFeedback({ error: (res as any).error?.message || 'Unable to update account status.' });
      }
    } catch (err: any) {
      setActionFeedback({ error: err?.message || 'Unable to complete account transition.' });
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleExecuteBalanceAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustAccount) return;

    const cleanAmount = adjustAmount.trim();
    const numeric = Number(cleanAmount);
    if (!cleanAmount || Number.isNaN(numeric) || numeric <= 0) {
      setAdjustFeedback({ error: 'Enter a valid amount greater than zero.' });
      return;
    }
    if (adjustReason.trim().length < 3) {
      setAdjustFeedback({ error: 'Provide a short reason for the audit record (at least 3 characters).' });
      return;
    }

    setIsSubmittingAdjust(true);
    setAdjustFeedback(null);

    try {
      const res = await apiClient.adjustAccountBalance(adjustAccount.id, {
        direction: adjustDirection,
        amount: cleanAmount,
        reason: adjustReason.trim(),
      });

      if (res.success) {
        const verb = adjustDirection === 'CREDIT' ? 'credited' : 'debited';
        const sign = adjustDirection === 'CREDIT' ? '+' : '-';
        setAdjustFeedback({
          success: `Balance ${verb} ${sign}${adjustAccount.currency} ${cleanAmount} via ledger.`,
        });
        emitSyncEvent({
          type: 'BALANCE_ADJUSTED',
          targetCustomerId: adjustAccount.customerId,
          accountId: adjustAccount.id,
          summary: `Account ${adjustAccount.accountNumber} ${verb} ${sign}${adjustAccount.currency} ${cleanAmount}.`,
        });
        await fetchAccounts(true);
        if (adjustCloseTimerRef.current) window.clearTimeout(adjustCloseTimerRef.current);
        adjustCloseTimerRef.current = window.setTimeout(() => setAdjustAccount(null), 950);
      } else {
        setAdjustFeedback({ error: (res as any).error?.message || 'Balance adjustment was declined.' });
      }
    } catch (err: any) {
      setAdjustFeedback({ error: err?.message || 'Unable to post ledger adjustment.' });
    } finally {
      setIsSubmittingAdjust(false);
    }
  };

  const filteredAccounts = accounts.filter((a) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (a.accountNumber || '').toLowerCase().includes(q) ||
      (a.customerId || '').toLowerCase().includes(q) ||
      (a.id || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-slate-950 tracking-tight">Accounts</h1>
          <p className="text-sm text-slate-500 mt-1">
            Manage account statuses and post ledger-backed credit or debit adjustments. Updates notify customers immediately.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchAccounts()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-lg text-xs font-medium transition-colors self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
          <span>Refresh</span>
        </button>
      </div>

      {!canMutateLifecycle && (
        <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          <Lock className="w-4 h-4 shrink-0 text-amber-700" />
          <span>
            View-only access for your current role. Switch to Super Admin, Compliance Officer, or Finance Operator to change accounts.
          </span>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Search account number or customer ID"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-800 transition-colors"
          />
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700 focus:outline-none focus:border-emerald-800"
          >
            <option value="ALL">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="PENDING_ACTIVATION">Pending activation</option>
            <option value="RESTRICTED">Restricted</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="CLOSED">Closed</option>
          </select>

          <select
            value={currencyFilter}
            onChange={(e) => setCurrencyFilter(e.target.value)}
            aria-label="Filter by currency"
            className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700 focus:outline-none focus:border-emerald-800"
          >
            <option value="ALL">All currencies</option>
            <option value="USD">USD</option>
            <option value="BRL">BRL</option>
            <option value="XAF">XAF</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
            <RefreshCw className="w-5 h-5 animate-spin text-emerald-800" />
            <span>Loading accounts…</span>
          </div>
        ) : error ? (
          <div className="p-8 text-center text-xs text-rose-700 space-y-2">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => fetchAccounts()}
              className="font-semibold text-emerald-900 hover:underline cursor-pointer"
            >
              Try again
            </button>
          </div>
        ) : filteredAccounts.length === 0 ? (
          <div className="p-12 text-center space-y-1">
            <div className="text-sm font-medium text-slate-900">No matching accounts</div>
            <div className="text-xs text-slate-500">Adjust your search or filter selection.</div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 text-[11px] font-medium text-slate-500 bg-slate-50/60">
                <tr>
                  <th className="py-3 px-5">Account</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4 text-right">Balance</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Opened</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAccounts.map((acc) => (
                  <tr key={acc.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="font-mono font-medium text-slate-950">{acc.accountNumber}</div>
                      <div className="text-[11px] text-slate-400">{acc.currency}</div>
                    </td>

                    <td className="py-3.5 px-4 font-mono text-[11px] text-slate-600">
                      {acc.customerId}
                    </td>

                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-950">
                      {currencySymbol(acc.currency)}
                      {acc.balance?.netBalance ?? '0.00'}
                    </td>

                    <td className="py-3.5 px-4">
                      <span className={`inline-flex items-center gap-1.5 font-medium ${STATUS_STYLE[acc.status] || 'text-slate-600'}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT[acc.status] || 'bg-slate-400'}`} />
                        {STATUS_LABEL[acc.status] || acc.status}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-slate-500 tabular-nums whitespace-nowrap">
                      {(() => {
                        const d = acc.createdAt ? new Date(acc.createdAt) : null;
                        return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString() : '—';
                      })()}
                    </td>

                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {canAdjustBalance && acc.status !== 'CLOSED' && (
                          <button
                            type="button"
                            onClick={() => handleOpenAdjustModal(acc)}
                            className="px-2.5 py-1 rounded-md border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-medium text-xs transition-colors cursor-pointer"
                          >
                            Adjust balance
                          </button>
                        )}

                        {acc.status === 'PENDING_ACTIVATION' && (
                          <button
                            type="button"
                            disabled={!canMutateLifecycle}
                            onClick={() => handleOpenActionModal(acc, 'ACTIVATE')}
                            className="px-2.5 py-1 rounded-md border border-slate-200 hover:bg-slate-100 text-emerald-900 font-medium text-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                          >
                            Activate
                          </button>
                        )}

                        {acc.status === 'ACTIVE' && (
                          <>
                            <button
                              type="button"
                              disabled={!canMutateLifecycle}
                              onClick={() => handleOpenActionModal(acc, 'RESTRICT')}
                              className="px-2.5 py-1 rounded-md border border-slate-200 hover:bg-amber-50 hover:border-amber-200 text-amber-800 font-medium text-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            >
                              Restrict
                            </button>
                            <button
                              type="button"
                              disabled={!canMutateLifecycle}
                              onClick={() => handleOpenActionModal(acc, 'SUSPEND')}
                              className="px-2.5 py-1 rounded-md border border-slate-200 hover:bg-rose-50 hover:border-rose-200 text-rose-700 font-medium text-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            >
                              Suspend
                            </button>
                          </>
                        )}

                        {acc.status === 'RESTRICTED' && (
                          <>
                            <button
                              type="button"
                              disabled={!canMutateLifecycle}
                              onClick={() => handleOpenActionModal(acc, 'LIFT_RESTRICTION')}
                              className="px-2.5 py-1 rounded-md border border-slate-200 hover:bg-emerald-50 text-emerald-900 font-medium text-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            >
                              Lift restriction
                            </button>
                            <button
                              type="button"
                              disabled={!canMutateLifecycle}
                              onClick={() => handleOpenActionModal(acc, 'SUSPEND')}
                              className="px-2.5 py-1 rounded-md border border-slate-200 hover:bg-rose-50 text-rose-700 font-medium text-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            >
                              Suspend
                            </button>
                          </>
                        )}

                        {acc.status === 'SUSPENDED' && (
                          <button
                            type="button"
                            disabled={!canMutateLifecycle}
                            onClick={() => handleOpenActionModal(acc, 'UNSUSPEND')}
                            className="px-2.5 py-1 rounded-md border border-slate-200 hover:bg-emerald-50 text-emerald-900 font-medium text-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                          >
                            Restore
                          </button>
                        )}

                        {acc.status !== 'CLOSED' ? (
                          <button
                            type="button"
                            disabled={!canMutateLifecycle}
                            onClick={() => handleOpenActionModal(acc, 'CLOSE')}
                            className="px-2.5 py-1 rounded-md text-slate-500 hover:text-rose-700 hover:bg-rose-50 font-medium text-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                          >
                            Close
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">Closed</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Adjust Balance Modal */}
      {adjustAccount && (
        <div className="fixed inset-0 bg-slate-950/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleExecuteBalanceAdjustment}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full shadow-xl p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-100">
              <div>
                <h2 className="font-display text-xl text-slate-950 tracking-tight">Adjust balance</h2>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  {adjustAccount.accountNumber} · Current {currencySymbol(adjustAccount.currency)}
                  {adjustAccount.balance?.netBalance ?? '0.00'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustAccount(null)}
                className="text-slate-400 hover:text-slate-800 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setAdjustDirection('CREDIT')}
                className={`py-2.5 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  adjustDirection === 'CREDIT'
                    ? 'bg-emerald-900 border-emerald-900 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <ArrowUpCircle className="w-3.5 h-3.5" />
                <span>Credit / Deposit</span>
              </button>
              <button
                type="button"
                onClick={() => setAdjustDirection('DEBIT')}
                className={`py-2.5 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  adjustDirection === 'DEBIT'
                    ? 'bg-rose-700 border-rose-700 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <ArrowDownCircle className="w-3.5 h-3.5" />
                <span>Debit / Withdrawal</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                Amount ({adjustAccount.currency})
              </label>
              <input
                type="text"
                inputMode="decimal"
                placeholder="e.g. 500.00"
                value={adjustAmount}
                onChange={(e) => setAdjustAmount(e.target.value)}
                required
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-mono tabular-nums text-slate-950 focus:outline-none focus:border-emerald-800"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                Reason (shown to customer and audit trail)
              </label>
              <textarea
                rows={3}
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                placeholder="e.g. Provisional credit following wire review"
                required
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-800"
              />
            </div>

            <p className="text-[11px] text-slate-500">
              Posted as a balanced double-entry journal entry against the {adjustAccount.currency} clearing account.
            </p>

            {adjustFeedback?.error && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
                {adjustFeedback.error}
              </div>
            )}

            {adjustFeedback?.success && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
                <span>{adjustFeedback.success}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                disabled={isSubmittingAdjust}
                onClick={() => setAdjustAccount(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmittingAdjust}
                className={`px-4 py-2 text-xs font-semibold text-white rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                  adjustDirection === 'CREDIT'
                    ? 'bg-emerald-900 hover:bg-emerald-950'
                    : 'bg-rose-700 hover:bg-rose-800'
                }`}
              >
                {isSubmittingAdjust ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Posting…</span>
                  </>
                ) : (
                  <span>Post {adjustDirection === 'CREDIT' ? 'credit' : 'debit'}</span>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Lifecycle Confirmation Modal */}
      {activeActionModal && (
        <div className="fixed inset-0 bg-slate-950/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full shadow-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-100">
              <div>
                <h2 className="font-display text-xl text-slate-950 tracking-tight">
                  {ACTION_LABELS[activeActionModal.action]}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  {activeActionModal.account.accountNumber} · {activeActionModal.account.currency}{' '}
                  {activeActionModal.account.balance?.netBalance ?? '0.00'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveActionModal(null)}
                className="text-slate-400 hover:text-slate-800 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                Reason for audit trail and customer notification
              </label>
              <textarea
                rows={3}
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder="Describe the operational or compliance reason…"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-800"
              />
            </div>

            {actionFeedback?.error && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
                {actionFeedback.error}
              </div>
            )}

            {actionFeedback?.success && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
                <span>{actionFeedback.success}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                disabled={isSubmittingAction}
                onClick={() => setActiveActionModal(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmittingAction}
                onClick={handleExecuteLifecycleAction}
                className="px-4 py-2 bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isSubmittingAction ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving…</span>
                  </>
                ) : (
                  <span>Confirm update</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
