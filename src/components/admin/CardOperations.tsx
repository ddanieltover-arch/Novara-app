/**
 * Novara Financial — Admin Card Operations Console
 * Light editorial English console view synced live with the customer Cards workspace.
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  CreditCard,
  Snowflake,
  Play,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertCircle,
} from 'lucide-react';
import { AdminCardsOverview, CardRecordDto } from '@novara/shared';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { emitSyncEvent, subscribeSyncEvents } from '../../utils/liveSync.ts';

export const CardOperations: React.FC = () => {
  const { apiClient, user } = useCustomerAuth();
  const [overview, setOverview] = useState<AdminCardsOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const canMutate =
    user?.role === 'SUPER_ADMIN' ||
    user?.role === 'COMPLIANCE_OFFICER' ||
    user?.role === 'SUPPORT';

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await apiClient.getAdminCardsOverview();
      if (res.success && res.data) {
        setOverview(res.data);
      } else {
        setError((res as any).message || (res as any).error?.message || 'Unable to load card operations.');
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load card operations.');
    } finally {
      setIsLoading(false);
    }
  }, [apiClient]);

  useEffect(() => {
    load();
    const unsub = subscribeSyncEvents((evt) => {
      if (evt.type === 'CARD_UPDATED' || evt.type === 'BALANCE_ADJUSTED') {
        load();
      }
    });
    return () => unsub();
  }, [load, user?.id]);

  const handleToggleFreeze = async (card: CardRecordDto) => {
    setBusyId(card.id);
    setBanner(null);
    setError(null);
    try {
      const res =
        card.status === 'FROZEN'
          ? await apiClient.adminUnfreezeCard(card.id, 'Cleared by operations review')
          : await apiClient.adminFreezeCard(card.id, 'Risk hold applied by operations');
      if (res.data) {
        setBanner(
          `${res.data.nickname} (•••• ${res.data.last4}) is now ${res.data.status.toLowerCase()}.`,
        );
        emitSyncEvent({
          type: 'CARD_UPDATED',
          targetCustomerId: card.customerId,
          summary: `Operations ${res.data.status === 'FROZEN' ? 'froze' : 'unfroze'} your card •••• ${res.data.last4}.`,
        });
        await load();
      }
    } catch (err: any) {
      setError(err?.message || 'Action failed.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">Operations · Cards</p>
          <h2 className="font-display text-2xl sm:text-3xl font-medium text-slate-950 tracking-tight mt-0.5">
            Card Operations
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Monitor issued cards, ledger-settled spend volume, and apply operational holds.
          </p>
        </div>

        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 hover:border-slate-300 rounded-lg text-xs font-medium text-slate-700 cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {banner && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{banner}</span>
        </div>
      )}

      {error && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Issued', value: overview?.totalCards ?? 0 },
          { label: 'Active Cards', value: overview?.activeCards ?? 0 },
          { label: 'Frozen Cards', value: overview?.frozenCards ?? 0 },
          {
            label: 'USD Spend Volume',
            value: `$${Number(overview?.totalSettledVolumeByCurrency?.USD || 0).toLocaleString('en-US', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}`,
            mono: true,
          },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white rounded-2xl border border-slate-200 p-5">
            <p className="text-xs text-slate-500">{kpi.label}</p>
            <p
              className={`mt-2 text-2xl font-medium text-slate-950 tabular-nums ${
                kpi.mono ? 'font-mono' : 'font-display'
              }`}
            >
              {kpi.value}
            </p>
            {(() => {
              const brl = Number(overview?.totalSettledVolumeByCurrency?.BRL || 0);
              const xaf = Number(overview?.totalSettledVolumeByCurrency?.XAF || 0);
              const extras = [
                brl > 0 ? `R$ ${brl.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : null,
                xaf > 0 ? `FCFA ${xaf.toLocaleString('en-US', { maximumFractionDigits: 0 })}` : null,
              ].filter(Boolean);
              if (kpi.label === 'USD Spend Volume' && extras.length > 0) {
                return <p className="text-[11px] text-slate-500 mt-1 font-mono">{extras.join(' · ')}</p>;
              }
              return null;
            })()}
          </div>
        ))}
      </div>

      {/* Issued Cards Table */}
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-2">
          <CreditCard className="w-4 h-4 text-emerald-900" />
          <h3 className="text-sm font-semibold text-slate-900">Issued Cards</h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50/80 border-b border-slate-100 text-slate-500 text-left">
              <tr>
                <th className="py-3 px-6 font-medium">Cardholder</th>
                <th className="py-3 px-4 font-medium">Card</th>
                <th className="py-3 px-4 font-medium">Wallet</th>
                <th className="py-3 px-4 font-medium">Month Spend</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-6 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(overview?.cards || []).map((card) => (
                <tr key={card.id} className="hover:bg-slate-50/60">
                  <td className="py-3.5 px-6">
                    <p className="font-semibold text-slate-900">{card.customerEmail || card.customerId}</p>
                    <p className="text-[11px] font-mono text-slate-500">{card.customerId}</p>
                  </td>
                  <td className="py-3.5 px-4">
                    <p className="font-medium text-slate-900">{card.nickname}</p>
                    <p className="text-[11px] font-mono text-slate-500">
                      {card.cardType} · •••• {card.last4}
                    </p>
                  </td>
                  <td className="py-3.5 px-4 font-mono text-slate-700">
                    {card.currency} · {(card.accountNumber || '').slice(-6) || '—'}
                  </td>
                  <td className="py-3.5 px-4 font-mono tabular-nums text-slate-900">
                    {card.currency} {card.spentThisMonth} / {card.monthlyLimit}
                  </td>
                  <td className="py-3.5 px-4">
                    <span
                      className={`font-medium ${
                        card.status === 'ACTIVE'
                          ? 'text-emerald-800'
                          : card.status === 'FROZEN'
                            ? 'text-amber-800'
                            : 'text-slate-500'
                      }`}
                    >
                      {card.status}
                    </span>
                    {card.frozenBy === 'ADMIN' && card.status === 'FROZEN' && (
                      <p className="text-[10px] text-amber-700">Ops Hold</p>
                    )}
                  </td>
                  <td className="py-3.5 px-6 text-right">
                    {canMutate && card.status !== 'CANCELLED' ? (
                      <button
                        type="button"
                        disabled={busyId === card.id}
                        onClick={() => handleToggleFreeze(card)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-800 cursor-pointer disabled:opacity-50"
                      >
                        {card.status === 'FROZEN' ? (
                          <>
                            <Play className="w-3 h-3 text-emerald-700" />
                            Unfreeze
                          </>
                        ) : (
                          <>
                            <Snowflake className="w-3 h-3 text-sky-700" />
                            Freeze
                          </>
                        )}
                      </button>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
              {!isLoading && (!overview?.cards || overview.cards.length === 0) && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No cards issued yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Card Transactions */}
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-slate-900">Recent Card Authorizations</h3>
        </div>
        {!overview?.recentTransactions?.length ? (
          <p className="px-6 py-8 text-xs text-slate-500 text-center">
            No card purchases have been processed yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50/80 border-b border-slate-100 text-slate-500 text-left">
                <tr>
                  <th className="py-3 px-6 font-medium">Merchant</th>
                  <th className="py-3 px-4 font-medium">Customer</th>
                  <th className="py-3 px-4 font-medium">Channel</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-6 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.recentTransactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-3 px-6">
                      <p className="font-semibold text-slate-900">{tx.merchantName}</p>
                      <p className="text-[11px] font-mono text-slate-500">{tx.reference}</p>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">{tx.customerId}</td>
                    <td className="py-3 px-4 text-slate-600">{tx.channel}</td>
                    <td className="py-3 px-4">
                      {tx.status === 'SETTLED' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-800 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Settled
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-700 font-medium">
                          <XCircle className="w-3.5 h-3.5" />
                          Declined
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-6 text-right font-mono font-semibold tabular-nums text-slate-950">
                      {tx.currency} {tx.amount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
