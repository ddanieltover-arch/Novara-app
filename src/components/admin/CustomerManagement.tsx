/**
 * Novara Financial — Customer Directory
 * Light editorial directory with dossier inspection modal.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { Search, RefreshCw, X } from 'lucide-react';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { subscribeSyncEvents } from '../../utils/liveSync.ts';

const STATUS_STYLE: Record<string, string> = {
  ACTIVE: 'text-emerald-800',
  RESTRICTED: 'text-amber-700',
  SUSPENDED: 'text-rose-700',
  PENDING_ACTIVATION: 'text-blue-700',
  CLOSED: 'text-slate-500',
};

const KYC_STYLE: Record<string, string> = {
  APPROVED: 'text-emerald-800',
  SUBMITTED: 'text-blue-700',
  UNDER_REVIEW: 'text-amber-700',
  ADDITIONAL_INFORMATION_REQUIRED: 'text-amber-700',
  REJECTED: 'text-rose-700',
  DRAFT: 'text-slate-500',
  NOT_STARTED: 'text-slate-400',
};

function currencySymbol(currency: string) {
  return currency === 'USD' ? '$' : currency === 'BRL' ? 'R$ ' : 'FCFA ';
}

export const CustomerManagement: React.FC = () => {
  const { apiClient, user } = useCustomerAuth();
  const [customers, setCustomers] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [marketFilter, setMarketFilter] = useState('ALL');

  const [selectedCustomer, setSelectedCustomer] = useState<any | null>(null);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<any | null>(null);

  const fetchCustomers = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    setError(null);
    try {
      const res = await apiClient.getAdminCustomers({
        search: search.trim() || undefined,
        role: roleFilter !== 'ALL' ? roleFilter : undefined,
        market: marketFilter !== 'ALL' ? marketFilter : undefined,
      });

      if (res.success && res.data) {
        setCustomers(res.data);
      } else {
        setError((res as any).error?.message || 'Unable to load customers.');
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to reach the customer directory.');
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [apiClient, search, roleFilter, marketFilter]);

  useEffect(() => {
    fetchCustomers();
    const onFocus = () => fetchCustomers(true);
    window.addEventListener('focus', onFocus);
    const unsubscribe = subscribeSyncEvents(() => fetchCustomers(true));
    return () => {
      window.removeEventListener('focus', onFocus);
      unsubscribe();
    };
  }, [fetchCustomers, user?.id]);

  const handleInspectCustomer = async (c: any) => {
    setSelectedCustomer(c);
    setIsDetailLoading(true);
    setDetailData(null);
    try {
      const res = await apiClient.getAdminCustomerById(c.id);
      if (res.success && res.data) {
        setDetailData(res.data);
      }
    } finally {
      setIsDetailLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-slate-950 tracking-tight">Customers</h1>
          <p className="text-sm text-slate-500 mt-1">
            Browse registered customers, verification status, linked accounts, and recent activity.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchCustomers()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-lg text-xs font-medium transition-colors self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Search by email or customer ID"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && fetchCustomers()}
            className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-800"
          />
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            aria-label="Filter by type"
            className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700 focus:outline-none focus:border-emerald-800"
          >
            <option value="ALL">All types</option>
            <option value="INDIVIDUAL">Individual</option>
            <option value="BUSINESS">Business</option>
          </select>

          <select
            value={marketFilter}
            onChange={(e) => setMarketFilter(e.target.value)}
            aria-label="Filter by market"
            className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700 focus:outline-none focus:border-emerald-800"
          >
            <option value="ALL">All markets</option>
            <option value="US">United States (US)</option>
            <option value="BR">Brazil (BR)</option>
            <option value="CM">Cameroon (CM)</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
            <RefreshCw className="w-5 h-5 animate-spin text-emerald-800" />
            <span>Loading customers…</span>
          </div>
        ) : error ? (
          <div className="p-8 text-center text-xs text-rose-700 space-y-2">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => fetchCustomers()}
              className="font-semibold text-emerald-900 hover:underline cursor-pointer"
            >
              Try again
            </button>
          </div>
        ) : customers.length === 0 ? (
          <div className="p-12 text-center space-y-1">
            <div className="text-sm font-medium text-slate-900">No customers found</div>
            <div className="text-xs text-slate-500">Adjust your search or filter options.</div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 text-[11px] font-medium text-slate-500 bg-slate-50/60">
                <tr>
                  <th className="py-3 px-5">Customer</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Market</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">KYC</th>
                  <th className="py-3 px-4">Accounts</th>
                  <th className="py-3 px-4">Registered</th>
                  <th className="py-3 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="font-medium text-slate-950">{c.email}</div>
                      <div className="text-[11px] font-mono text-slate-400">{c.id}</div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">{c.role === 'BUSINESS' ? 'Business' : 'Individual'}</td>
                    <td className="py-3.5 px-4 font-mono text-slate-600">{c.market}</td>
                    <td className={`py-3.5 px-4 font-medium ${STATUS_STYLE[c.status] || 'text-slate-600'}`}>
                      {c.status}
                    </td>
                    <td className={`py-3.5 px-4 font-medium ${KYC_STYLE[c.kycStatus] || 'text-slate-500'}`}>
                      {c.kycStatus}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 tabular-nums">{c.accountsCount}</td>
                    <td className="py-3.5 px-4 text-slate-500 tabular-nums whitespace-nowrap">
                      {new Date(c.registeredAt).toLocaleDateString()}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => handleInspectCustomer(c)}
                        className="font-medium text-emerald-900 hover:underline cursor-pointer"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Customer Dossier Modal */}
      {selectedCustomer && (
        <div className="fixed inset-0 bg-slate-950/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[88vh] overflow-y-auto shadow-xl p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-100">
              <div>
                <h2 className="font-display text-xl text-slate-950 tracking-tight">Customer dossier</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedCustomer.email} · <span className="font-mono">{selectedCustomer.id}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="text-slate-400 hover:text-slate-800 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isDetailLoading ? (
              <div className="py-12 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
                <RefreshCw className="w-5 h-5 animate-spin text-emerald-800" />
                <span>Loading customer profile…</span>
              </div>
            ) : detailData ? (
              <div className="space-y-6">
                <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs pb-4 border-b border-slate-100">
                  <div>
                    <dt className="text-slate-400">Type</dt>
                    <dd className="text-slate-900 font-medium mt-0.5">{detailData.user.role}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Market</dt>
                    <dd className="text-slate-900 font-medium mt-0.5">{detailData.user.market}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Email verified</dt>
                    <dd className="text-emerald-800 font-medium mt-0.5">
                      {detailData.user.isEmailVerified ? 'Verified' : 'Pending'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">KYC status</dt>
                    <dd className="text-slate-900 font-medium mt-0.5">
                      {detailData.onboarding?.status || 'Not started'}
                    </dd>
                  </div>
                </dl>

                <div className="space-y-2">
                  <h3 className="text-xs font-medium text-slate-500">
                    Accounts ({detailData.accounts.length})
                  </h3>
                  {detailData.accounts.length === 0 ? (
                    <p className="text-xs text-slate-400">No accounts opened yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
                      {detailData.accounts.map((acc: any) => (
                        <div key={acc.id} className="px-4 py-3 flex items-center justify-between text-xs">
                          <div>
                            <div className="font-mono font-medium text-slate-950">
                              {acc.accountNumber}{' '}
                              <span className="text-slate-400 font-sans font-normal">· {acc.currency}</span>
                            </div>
                            <div className={`text-[11px] font-medium mt-0.5 ${STATUS_STYLE[acc.status] || 'text-slate-500'}`}>
                              {acc.status}
                            </div>
                          </div>
                          <div className="font-mono font-semibold tabular-nums text-slate-950">
                            {currencySymbol(acc.currency)}
                            {acc.balance.netBalance}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-medium text-slate-500">
                    Recent transfers ({detailData.recentTransfers.length})
                  </h3>
                  {detailData.recentTransfers.length === 0 ? (
                    <p className="text-xs text-slate-400">No transfers recorded.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
                      {detailData.recentTransfers.map((t: any) => (
                        <div key={t.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                          <div>
                            <span className="font-mono font-medium text-slate-900">{t.reference}</span>
                            <span className="text-slate-400 ml-2 tabular-nums">
                              {new Date(t.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 font-mono tabular-nums">
                            <span className="font-semibold text-slate-950">
                              {t.amount} {t.currency}
                            </span>
                            <span className={`font-sans text-[11px] font-medium ${t.status === 'COMPLETED' ? 'text-emerald-800' : 'text-slate-500'}`}>
                              {t.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-rose-700">Unable to load customer details.</p>
            )}

            <div className="pt-3 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="px-4 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-lg text-xs font-medium cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
