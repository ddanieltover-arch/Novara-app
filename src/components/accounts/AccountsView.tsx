/**
 * Novara Financial — Customer Accounts View
 */

import React, { useState, useEffect, useCallback } from 'react';
import { Wallet, Plus, Search, ShieldAlert, Lock } from 'lucide-react';
import { CustomerAccountWithBalance, CustomerAccountStatus } from '@novara/shared';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { useTranslation } from '../../i18n/translations.ts';
import { subscribeSyncEvents } from '../../utils/liveSync.ts';
import { AccountCard } from '../dashboard/AccountCard.tsx';
import { AccountDetailsModal } from './AccountDetailsModal.tsx';
import { ProvisionAccountModal } from './ProvisionAccountModal.tsx';
import { EmptyState } from '../common/EmptyState.tsx';

interface AccountsViewProps {
  onInitiateTransfer: (account?: CustomerAccountWithBalance) => void;
  onStartKyc?: () => void;
  initialSearchQuery?: string;
}

export const AccountsView: React.FC<AccountsViewProps> = ({
  onInitiateTransfer,
  onStartKyc,
  initialSearchQuery = '',
}) => {
  const { user, apiClient } = useCustomerAuth();
  const { t } = useTranslation();
  const [accounts, setAccounts] = useState<CustomerAccountWithBalance[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedAccount, setSelectedAccount] = useState<CustomerAccountWithBalance | null>(null);
  const [isProvisionModalOpen, setIsProvisionModalOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'ALL' | CustomerAccountStatus>('ALL');
  const [currencyFilter, setCurrencyFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);

  useEffect(() => {
    setSearchQuery(initialSearchQuery);
  }, [initialSearchQuery]);

  const loadAccounts = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await apiClient.getAccounts();
      if (res.data) {
        setAccounts(res.data);
      }
    } catch (err) {
      console.warn('Failed to load accounts:', err);
    } finally {
      setIsLoading(false);
    }
  }, [apiClient]);

  useEffect(() => {
    loadAccounts();
    const onFocus = () => loadAccounts();
    window.addEventListener('focus', onFocus);
    const unsubscribe = subscribeSyncEvents((evt) => {
      if (!evt.targetCustomerId || !user?.id || evt.targetCustomerId === user.id) {
        loadAccounts();
      }
    });
    return () => {
      window.removeEventListener('focus', onFocus);
      unsubscribe();
    };
  }, [loadAccounts, user?.id]);

  const filteredAccounts = accounts.filter((acc) => {
    if (statusFilter !== 'ALL' && acc.status !== statusFilter) return false;
    if (currencyFilter !== 'ALL' && acc.currency !== currencyFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchNum = acc.accountNumber?.toLowerCase().includes(q);
      const matchCurr = acc.currency?.toLowerCase().includes(q);
      const matchType = acc.accountType?.toLowerCase().includes(q);
      if (!matchNum && !matchCurr && !matchType) return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header Row — Light Editorial */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            <span>{t.accounts.badge}</span>
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            <span>{t.accounts.subtitleTag}</span>
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-medium text-slate-950 tracking-tight mt-0.5">
            {t.accounts.title}
          </h2>
          <p className="text-sm text-slate-500 mt-1">{t.accounts.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={() => setIsProvisionModalOpen(true)}
          className="px-4 py-2.5 bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>{t.accounts.openAccount}</span>
        </button>
      </div>

      {/* Account Status Alerts */}
      {accounts.some((a) => a.status === 'RESTRICTED' || a.status === 'SUSPENDED') && (
        <div className="space-y-2">
          {accounts
            .filter((a) => a.status === 'RESTRICTED' || a.status === 'SUSPENDED')
            .map((acc) => {
              const isSuspended = acc.status === 'SUSPENDED';
              const reason = isSuspended ? acc.suspendedReason : acc.restrictionReason;
              return (
                <div
                  key={acc.id}
                  className={`p-3.5 rounded-xl border flex items-start gap-2.5 text-xs ${
                    isSuspended
                      ? 'bg-rose-50 border-rose-200 text-rose-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  {isSuspended ? (
                    <Lock className="w-4 h-4 shrink-0 text-rose-700 mt-0.5" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 shrink-0 text-amber-700 mt-0.5" />
                  )}
                  <div>
                    <p className="font-semibold">
                      {acc.currency} ({acc.accountNumber}) is {acc.status.toLowerCase()}
                    </p>
                    {reason && <p className="mt-0.5 opacity-90">{reason}</p>}
                  </div>
                </div>
              );
            })}
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={t.accounts.searchPlaceholder}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 focus:bg-white"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto pb-1 md:pb-0">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
            {Array.from(
              new Set([
                'ALL',
                ...accounts.map((a) => a.currency),
                'USD',
                'BRL',
                'XAF',
              ]),
            ).map((curr) => (
              <button
                key={curr}
                onClick={() => setCurrencyFilter(curr)}
                className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                  currencyFilter === curr
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {curr === 'ALL' ? t.common.all : curr}
              </button>
            ))}
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="bg-slate-50 border border-slate-200 text-slate-700 text-xs font-medium rounded-xl px-3 py-2 outline-hidden cursor-pointer"
          >
            <option value="ALL">{t.common.allStatuses}</option>
            <option value="ACTIVE">{t.common.active}</option>
            <option value="RESTRICTED">{t.common.restricted}</option>
            <option value="SUSPENDED">{t.common.suspended}</option>
            <option value="CLOSED">{t.common.closed}</option>
          </select>
        </div>
      </div>

      {/* Account Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-48 rounded-2xl bg-slate-200/60" />
          ))}
        </div>
      ) : filteredAccounts.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title={t.accounts.noMatchingTitle}
          description={
            searchQuery || statusFilter !== 'ALL' || currencyFilter !== 'ALL'
              ? t.accounts.noMatchingFiltered
              : t.accounts.noMatchingEmpty
          }
          actionText={t.accounts.openAccount}
          onAction={() => setIsProvisionModalOpen(true)}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredAccounts.map((acc) => (
            <AccountCard
              key={acc.id}
              account={acc}
              onSelect={setSelectedAccount}
              onTransfer={onInitiateTransfer}
            />
          ))}
        </div>
      )}

      {/* Account Details Modal */}
      <AccountDetailsModal
        account={selectedAccount}
        onClose={() => setSelectedAccount(null)}
        onInitiateTransfer={onInitiateTransfer}
      />

      {/* Provision Account Modal */}
      <ProvisionAccountModal
        isOpen={isProvisionModalOpen}
        onClose={() => setIsProvisionModalOpen(false)}
        onStartKyc={() => {
          setIsProvisionModalOpen(false);
          onStartKyc?.();
        }}
        onAccountCreated={(newAcc) => {
          setAccounts((prev) => [...prev, newAcc]);
        }}
      />
    </div>
  );
};
