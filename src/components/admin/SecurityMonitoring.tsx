/**
 * Novara Financial — Security Events
 * Light editorial posture summary and filterable security log.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw } from 'lucide-react';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { subscribeSyncEvents } from '../../utils/liveSync.ts';

export const SecurityMonitoring: React.FC = () => {
  const { apiClient, user } = useCustomerAuth();
  const [securityEvents, setSecurityEvents] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [eventTypeFilter, setEventTypeFilter] = useState('ALL');

  const fetchSecurityEvents = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    setError(null);
    try {
      const res = await apiClient.getAdminAuditLogs({ source: 'SECURITY', limit: 100 });
      if (res.success && res.data) {
        setSecurityEvents(res.data);
      } else {
        setError((res as any).message || (res as any).error?.message || 'Unable to load security events.');
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to reach the security log service.');
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [apiClient]);

  useEffect(() => {
    fetchSecurityEvents();
    const onFocus = () => fetchSecurityEvents(true);
    window.addEventListener('focus', onFocus);
    const unsubscribe = subscribeSyncEvents(() => fetchSecurityEvents(true));
    return () => {
      window.removeEventListener('focus', onFocus);
      unsubscribe();
    };
  }, [fetchSecurityEvents, user?.id]);

  const filteredEvents = securityEvents.filter((e) => {
    if (eventTypeFilter === 'ALL') return true;
    return e.action === eventTypeFilter;
  });

  const actionColor = (action?: string) => {
    if (action?.includes('SUCCESS') || action?.includes('VERIFIED')) return 'text-emerald-800';
    if (action?.includes('FAIL') || action?.includes('LOCKED') || action?.includes('REUSE_DETECTED')) {
      return 'text-rose-700';
    }
    if (action?.includes('REVOKED') || action?.includes('RESET')) return 'text-amber-700';
    return 'text-slate-700';
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-slate-950 tracking-tight">Security</h1>
          <p className="text-sm text-slate-500 mt-1">
            Review sign-in activity, authentication challenges, and password reset events.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchSecurityEvents()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-lg text-xs font-medium transition-colors self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 bg-white border border-slate-200/90 rounded-xl">
          <div className="text-xs text-slate-500">Captured events</div>
          <div className="text-2xl font-semibold tabular-nums text-slate-950 mt-1.5">
            {securityEvents.length}
          </div>
          <div className="text-xs text-slate-400 mt-1">Across customer and staff endpoints</div>
        </div>

        <div className="p-5 bg-white border border-slate-200/90 rounded-xl">
          <div className="text-xs text-slate-500">Multi-factor authentication</div>
          <div className="text-2xl font-semibold text-emerald-900 mt-1.5">Supported</div>
          <div className="text-xs text-slate-400 mt-1">TOTP verification available for members</div>
        </div>

        <div className="p-5 bg-white border border-slate-200/90 rounded-xl">
          <div className="text-xs text-slate-500">Failed attempts</div>
          <div className="text-2xl font-semibold tabular-nums text-slate-950 mt-1.5">
            {securityEvents.filter((e) => e.action?.includes('FAIL')).length}
          </div>
          <div className="text-xs text-slate-400 mt-1">In current event window</div>
        </div>
      </div>

      {/* Events Table */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
          <h2 className="text-xs font-semibold text-slate-900">Authentication event log</h2>
          <select
            value={eventTypeFilter}
            onChange={(e) => setEventTypeFilter(e.target.value)}
            aria-label="Filter event type"
            className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none focus:border-emerald-800"
          >
            <option value="ALL">All events</option>
            <option value="LOGIN_SUCCESS">Login succeeded</option>
            <option value="LOGIN_FAILED">Login failed</option>
            <option value="ACCOUNT_LOCKED">Account locked</option>
            <option value="ACCOUNT_UNLOCKED">Account unlocked</option>
            <option value="MFA_ENROLLED">MFA enrolled</option>
            <option value="MFA_VERIFIED">MFA verified</option>
            <option value="MFA_FAILED">MFA failed</option>
            <option value="MFA_RECOVERY_USED">MFA recovery used</option>
            <option value="PASSWORD_RESET_REQUESTED">Password reset requested</option>
            <option value="PASSWORD_RESET_COMPLETED">Password reset completed</option>
            <option value="EMAIL_VERIFICATION_SENT">Verification email sent</option>
            <option value="EMAIL_VERIFIED">Email verified</option>
            <option value="SESSION_REVOKED">Session revoked</option>
            <option value="TOKEN_REFRESHED">Token refreshed</option>
            <option value="TOKEN_REUSE_DETECTED">Token reuse detected</option>
          </select>
        </div>

        {isLoading ? (
          <div className="p-12 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
            <RefreshCw className="w-5 h-5 animate-spin text-emerald-800" />
            <span>Loading security events…</span>
          </div>
        ) : error ? (
          <div className="p-8 text-center text-xs text-rose-700 space-y-2">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => fetchSecurityEvents()}
              className="font-semibold text-emerald-900 hover:underline cursor-pointer"
            >
              Try again
            </button>
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500">
            No security events match this filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 text-[11px] font-medium text-slate-500 bg-slate-50/60">
                <tr>
                  <th className="py-3 px-5">Event ID</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Resource</th>
                  <th className="py-3 px-4">Actor</th>
                  <th className="py-3 px-5 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEvents.map((evt) => (
                  <tr key={evt.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-5 font-mono text-[11px] text-slate-500">{evt.id}</td>
                    <td className={`py-3 px-4 font-mono text-[11px] font-medium ${actionColor(evt.action)}`}>
                      {evt.action}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{evt.resource}</td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-500">{evt.actorId}</td>
                    <td className="py-3 px-5 text-right text-slate-500 tabular-nums whitespace-nowrap">
                      {(() => {
                        const d = evt.timestamp ? new Date(evt.timestamp) : null;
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
