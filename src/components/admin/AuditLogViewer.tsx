/**
 * Novara Financial — Audit Trail
 * Light editorial append-only log viewer with domain filter and search.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { Search, RefreshCw } from 'lucide-react';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { subscribeSyncEvents } from '../../utils/liveSync.ts';

const SOURCE_STYLE: Record<string, string> = {
  ACCOUNT: 'text-emerald-800',
  TRANSFER: 'text-blue-700',
  SECURITY: 'text-rose-700',
  LEDGER: 'text-slate-800',
};

export const AuditLogViewer: React.FC = () => {
  const { apiClient, user } = useCustomerAuth();
  const [logs, setLogs] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('ALL');

  useEffect(() => {
    const timer = window.setTimeout(() => setAppliedSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const fetchLogs = useCallback(async (silent = false, searchOverride?: string) => {
    if (!silent) setIsLoading(true);
    setError(null);
    const activeSearch = searchOverride !== undefined ? searchOverride.trim() : appliedSearch;
    try {
      const res = await apiClient.getAdminAuditLogs({
        source: sourceFilter !== 'ALL' ? sourceFilter : undefined,
        action: activeSearch || undefined,
        limit: 100,
      });

      if (res.success && res.data) {
        setLogs(res.data);
      } else {
        setError((res as any).message || (res as any).error?.message || 'Unable to load audit records.');
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to reach the audit log service.');
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [apiClient, sourceFilter, appliedSearch]);

  useEffect(() => {
    fetchLogs();
    const onFocus = () => fetchLogs(true);
    window.addEventListener('focus', onFocus);
    const unsubscribe = subscribeSyncEvents(() => fetchLogs(true));
    return () => {
      window.removeEventListener('focus', onFocus);
      unsubscribe();
    };
  }, [fetchLogs, user?.id]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-slate-950 tracking-tight">Audit Trail</h1>
          <p className="text-sm text-slate-500 mt-1">
            Append-only log across account changes, balance adjustments, transfers, security events, and ledger postings.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchLogs()}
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
            placeholder="Search action (e.g. RESTRICT, CREDIT, LOGIN)"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                setAppliedSearch(search.trim());
                void fetchLogs(false, search);
              }
            }}
            className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-800"
          />
        </div>

        <div className="flex items-center gap-2.5">
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            aria-label="Filter by domain"
            className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700 focus:outline-none focus:border-emerald-800"
          >
            <option value="ALL">All domains</option>
            <option value="ACCOUNT">Account</option>
            <option value="TRANSFER">Transfer</option>
            <option value="SECURITY">Security</option>
            <option value="LEDGER">Ledger</option>
          </select>

          <button
            type="button"
            onClick={() => {
              setAppliedSearch(search.trim());
              void fetchLogs(false, search);
            }}
            className="px-3.5 py-2 bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg text-xs font-medium cursor-pointer"
          >
            Apply
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
            <RefreshCw className="w-5 h-5 animate-spin text-emerald-800" />
            <span>Loading audit trail…</span>
          </div>
        ) : error ? (
          <div className="p-8 text-center text-xs text-rose-700 space-y-2">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => fetchLogs()}
              className="font-semibold text-emerald-900 hover:underline cursor-pointer"
            >
              Try again
            </button>
          </div>
        ) : logs.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500">
            No audit events match your current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 text-[11px] font-medium text-slate-500 bg-slate-50/60">
                <tr>
                  <th className="py-3 px-5">Domain</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Actor</th>
                  <th className="py-3 px-4">Details</th>
                  <th className="py-3 px-5 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className={`py-3.5 px-5 font-medium whitespace-nowrap ${SOURCE_STYLE[log.source] || 'text-slate-600'}`}>
                      {log.source}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px] font-medium text-slate-950 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {log.actorId}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 max-w-xs">
                      <div className="truncate font-mono text-[11px]">{log.resource}</div>
                      {log.reason && (
                        <div className="text-[11px] text-slate-500 mt-0.5 truncate">{log.reason}</div>
                      )}
                    </td>
                    <td className="py-3.5 px-5 text-right text-slate-500 font-mono text-[11px] tabular-nums whitespace-nowrap">
                      {(() => {
                        const d = log.timestamp ? new Date(log.timestamp) : null;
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
    </div>
  );
};
