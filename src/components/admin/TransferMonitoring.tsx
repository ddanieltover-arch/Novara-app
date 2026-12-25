/**
 * Novara Financial — Transfer Monitoring
 * Light editorial transfer feed with lifecycle inspection drawer.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { Search, RefreshCw, X, ArrowRight } from 'lucide-react';
import { TransferRecord, TransferStatus } from '@novara/shared';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { subscribeSyncEvents } from '../../utils/liveSync.ts';

const STATUS_STYLE: Record<string, string> = {
  COMPLETED: 'text-emerald-800',
  PROCESSING: 'text-blue-700',
  INITIATED: 'text-amber-700',
  FAILED: 'text-rose-700',
  REJECTED: 'text-slate-500',
};

function currencySymbol(currency: string) {
  return currency === 'USD' ? '$' : currency === 'BRL' ? 'R$ ' : 'FCFA ';
}

export const TransferMonitoring: React.FC = () => {
  const { apiClient, user } = useCustomerAuth();
  const [transfers, setTransfers] = useState<TransferRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [currencyFilter, setCurrencyFilter] = useState<string>('ALL');

  const [selectedTransfer, setSelectedTransfer] = useState<TransferRecord | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [statusHistory, setStatusHistory] = useState<any[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const fetchTransfers = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    setError(null);
    try {
      const res = await apiClient.listTransfers({
        status: statusFilter !== 'ALL' ? (statusFilter as TransferStatus) : undefined,
        currency: currencyFilter !== 'ALL' ? currencyFilter : undefined,
        limit: 100,
      });

      if (res.success && res.data) {
        setTransfers(res.data);
      } else {
        setError((res as any).message || (res as any).error?.message || 'Unable to load transfers.');
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to reach the transfer service.');
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [apiClient, statusFilter, currencyFilter]);

  useEffect(() => {
    fetchTransfers();
    const onFocus = () => fetchTransfers(true);
    window.addEventListener('focus', onFocus);
    const unsubscribe = subscribeSyncEvents(() => fetchTransfers(true));
    return () => {
      window.removeEventListener('focus', onFocus);
      unsubscribe();
    };
  }, [fetchTransfers, user?.id]);

  const handleInspectTransfer = async (t: TransferRecord) => {
    setSelectedTransfer(t);
    setHistoryLoading(true);
    setHistoryError(null);
    setStatusHistory([]);
    try {
      const res = await apiClient.getTransferHistory(t.id);
      if (res.success && res.data) {
        setStatusHistory(res.data.statusHistory || []);
      } else {
        setHistoryError((res as any).message || 'Unable to load transfer history.');
      }
    } catch (err: any) {
      setHistoryError(err?.message || 'Unable to load transfer history.');
    } finally {
      setHistoryLoading(false);
    }
  };

  const filteredTransfers = transfers.filter((t) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (t.reference || '').toLowerCase().includes(q) ||
      (t.idempotencyKey || '').toLowerCase().includes(q) ||
      (t.sourceAccountNumber || '').toLowerCase().includes(q) ||
      (t.destinationAccountNumber || '').toLowerCase().includes(q) ||
      (t.sourceCustomerId || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-slate-950 tracking-tight">Transfers</h1>
          <p className="text-sm text-slate-500 mt-1">
            Monitor inter-account settlements, state transitions, and linked journal entries.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchTransfers()}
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
            placeholder="Search reference, account number, or customer ID"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-800"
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
            <option value="COMPLETED">Completed</option>
            <option value="PROCESSING">Processing</option>
            <option value="INITIATED">Initiated</option>
            <option value="FAILED">Failed</option>
            <option value="REJECTED">Rejected</option>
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
            <span>Loading transfers…</span>
          </div>
        ) : error ? (
          <div className="p-8 text-center text-xs text-rose-700 space-y-2">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => fetchTransfers()}
              className="font-semibold text-emerald-900 hover:underline cursor-pointer"
            >
              Try again
            </button>
          </div>
        ) : filteredTransfers.length === 0 ? (
          <div className="p-12 text-center space-y-1">
            <div className="text-sm font-medium text-slate-900">No transfers found</div>
            <div className="text-xs text-slate-500">Try adjusting your search or filter options.</div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 text-[11px] font-medium text-slate-500 bg-slate-50/60">
                <tr>
                  <th className="py-3 px-5">Reference</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Route</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Journal entry</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTransfers.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-5 font-mono font-medium text-slate-950 whitespace-nowrap">
                      {t.reference}
                    </td>

                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-950 whitespace-nowrap">
                      {currencySymbol(t.currency)}
                      {t.amount}
                      <span className="text-[11px] font-normal text-slate-400 ml-1">{t.currency}</span>
                    </td>

                    <td className="py-3.5 px-4 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <span>{t.sourceAccountNumber}</span>
                        <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>{t.destinationAccountNumber}</span>
                      </div>
                    </td>

                    <td className={`py-3.5 px-4 font-medium ${STATUS_STYLE[t.status] || 'text-slate-600'}`}>
                      {t.status}
                    </td>

                    <td className="py-3.5 px-4 font-mono text-[11px] text-slate-500">
                      {t.journalEntryId ? t.journalEntryId.substring(0, 14) : '—'}
                    </td>

                    <td className="py-3.5 px-4 text-slate-500 tabular-nums whitespace-nowrap">
                      {new Date(t.createdAt).toLocaleDateString()}{' '}
                      <span className="text-slate-400">
                        {new Date(t.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </td>

                    <td className="py-3.5 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => handleInspectTransfer(t)}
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

      {/* Inspection Modal */}
      {selectedTransfer && (
        <div className="fixed inset-0 bg-slate-950/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full max-h-[88vh] overflow-y-auto shadow-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-100">
              <div>
                <h2 className="font-display text-xl text-slate-950 tracking-tight">Transfer details</h2>
                <p className="text-xs font-mono text-slate-500 mt-0.5">{selectedTransfer.reference}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTransfer(null)}
                className="text-slate-400 hover:text-slate-800 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <dl className="grid grid-cols-2 gap-4 text-xs pb-4 border-b border-slate-100">
              <div>
                <dt className="text-slate-400">Amount</dt>
                <dd className="text-lg font-mono font-semibold tabular-nums text-slate-950 mt-0.5">
                  {currencySymbol(selectedTransfer.currency)}
                  {selectedTransfer.amount} {selectedTransfer.currency}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Status</dt>
                <dd className={`text-sm font-semibold mt-1 ${STATUS_STYLE[selectedTransfer.status] || 'text-slate-700'}`}>
                  {selectedTransfer.status}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Source account</dt>
                <dd className="font-mono text-slate-900 mt-0.5">{selectedTransfer.sourceAccountNumber}</dd>
                <dd className="text-[11px] font-mono text-slate-400">{selectedTransfer.sourceCustomerId}</dd>
              </div>
              <div>
                <dt className="text-slate-400">Destination account</dt>
                <dd className="font-mono text-slate-900 mt-0.5">{selectedTransfer.destinationAccountNumber}</dd>
                <dd className="text-[11px] font-mono text-slate-400">{selectedTransfer.destinationCustomerId}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-400">Ledger journal entry</dt>
                <dd className="font-mono text-slate-800 mt-0.5">
                  {selectedTransfer.journalEntryId || 'No journal entry posted'}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-400">Idempotency key</dt>
                <dd className="font-mono text-[11px] text-slate-600 mt-0.5 break-all">
                  {selectedTransfer.idempotencyKey}
                </dd>
              </div>
            </dl>

            <div className="space-y-2">
              <h3 className="text-xs font-medium text-slate-500">Status transition history</h3>
              {historyLoading ? (
                <div className="py-6 text-center text-xs text-slate-500">Loading history…</div>
              ) : historyError ? (
                <div className="py-4 px-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {historyError}
                </div>
              ) : statusHistory.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Initial status {selectedTransfer.status} recorded on{' '}
                  {new Date(selectedTransfer.createdAt).toLocaleString()}.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
                  {statusHistory.map((h, idx) => (
                    <div key={h.id || idx} className="px-4 py-3 flex items-center justify-between text-xs">
                      <div>
                        <div className="inline-flex items-center gap-1.5 font-mono">
                          <span className="text-slate-400">{h.fromStatus || 'NEW'}</span>
                          <ArrowRight className="w-3 h-3 text-slate-300" />
                          <span className="font-semibold text-slate-900">{h.toStatus}</span>
                        </div>
                        {h.reason && <div className="text-[11px] text-slate-500 mt-0.5">{h.reason}</div>}
                      </div>
                      <div className="text-right text-[11px] text-slate-400 tabular-nums">
                        <div>
                          {(() => {
                            const d = h.changedAt ? new Date(h.changedAt) : null;
                            return d && !Number.isNaN(d.getTime()) ? d.toLocaleString() : '—';
                          })()}
                        </div>
                        <div>{h.changedBy}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedTransfer(null)}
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
