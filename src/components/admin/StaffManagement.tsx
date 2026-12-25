/**
 * Novara Financial — Staff & Role Permissions
 * Light editorial staff directory and role authority reference.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw } from 'lucide-react';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';

const ROLE_SUMMARY = [
  {
    role: 'Super Admin',
    code: 'SUPER_ADMIN',
    description: 'Full access across accounts, balance adjustments, compliance reviews, support, and staff visibility.',
  },
  {
    role: 'Compliance Officer',
    code: 'COMPLIANCE_OFFICER',
    description: 'Reviews KYC applications, restricts or suspends accounts, and audits security records.',
  },
  {
    role: 'Finance Operator',
    code: 'FINANCE_OPERATOR',
    description: 'Posts double-entry balance adjustments, activates accounts, and reconciles trial balances.',
  },
  {
    role: 'Support',
    code: 'SUPPORT',
    description: 'Handles customer tickets, assigns owners, and inspects customer account summaries without balance edits.',
  },
  {
    role: 'Read-Only Auditor',
    code: 'READ_ONLY_AUDITOR',
    description: 'Read access across ledgers, accounts, transfers, and audit logs. All write actions return HTTP 403.',
  },
];

export const StaffManagement: React.FC = () => {
  const { apiClient, user } = useCustomerAuth();
  const [staff, setStaff] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStaff = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiClient.getAdminStaff();
      if (res.success && res.data) {
        setStaff(res.data);
      } else {
        setError((res as any).error?.message || 'Unable to load staff directory.');
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to reach the staff service.');
    } finally {
      setIsLoading(false);
    }
  }, [apiClient]);

  useEffect(() => {
    fetchStaff();
  }, [fetchStaff, user?.id]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-slate-950 tracking-tight">Staff & Roles</h1>
          <p className="text-sm text-slate-500 mt-1">
            Internal team members and least-privilege role enforcement across the Admin Console.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchStaff}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-lg text-xs font-medium transition-colors self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Staff Table */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
            <RefreshCw className="w-5 h-5 animate-spin text-emerald-800" />
            <span>Loading staff directory…</span>
          </div>
        ) : error ? (
          <div className="p-8 text-center text-xs text-rose-700 space-y-2">
            <p>{error}</p>
            <button
              type="button"
              onClick={fetchStaff}
              className="font-semibold text-emerald-900 hover:underline cursor-pointer"
            >
              Try again
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 text-[11px] font-medium text-slate-500 bg-slate-50/60">
                <tr>
                  <th className="py-3 px-5">Staff member</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Market</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Permissions</th>
                  <th className="py-3 px-5 text-right">Added</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staff.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-5">
                      <div className="font-medium text-slate-950">{s.email}</div>
                      <div className="text-[11px] font-mono text-slate-400">{s.id}</div>
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-800 whitespace-nowrap">{s.role}</td>
                    <td className="py-3.5 px-4 font-mono text-slate-600">{s.market}</td>
                    <td
                      className={`py-3.5 px-4 font-medium ${
                        s.status === 'ACTIVE'
                          ? 'text-emerald-800'
                          : s.status === 'SUSPENDED' || s.status === 'DEACTIVATED'
                            ? 'text-rose-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {s.status}
                    </td>
                    <td className="py-3.5 px-4 text-slate-500 text-[11px] max-w-sm">
                      {s.permissions?.length ? s.permissions.join(', ') : '—'}
                    </td>
                    <td className="py-3.5 px-5 text-right text-slate-500 tabular-nums whitespace-nowrap">
                      {(() => {
                        const d = s.createdAt ? new Date(s.createdAt) : null;
                        return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString() : '—';
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Role Reference */}
      <section className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-950">Role authority reference</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Enforced server-side on every administrative route.
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          {ROLE_SUMMARY.map((item) => (
            <div key={item.code} className="py-3.5 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-6 text-xs">
              <div className="sm:w-48 shrink-0">
                <span className="font-semibold text-slate-900">{item.role}</span>
              </div>
              <p className="text-slate-600 leading-relaxed">{item.description}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
