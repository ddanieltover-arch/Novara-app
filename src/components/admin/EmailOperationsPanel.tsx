/**
 * Novara Financial — Admin Email Log & Resend Operations Panel
 * Shows Resend configuration readiness (never API keys), strict recipient rules,
 * masked delivery logs, bounce flags, and logged resend overrides.
 */

import React, { useEffect, useState, useCallback } from 'react';
import { Mail, RefreshCw, AlertCircle, ShieldCheck, Send, CheckCircle2 } from 'lucide-react';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';

interface EmailLogItem {
  id: string;
  idempotencyKey: string;
  entityId: string;
  eventType: string;
  template: string;
  recipientRole: string;
  recipientMasked: string;
  bouncedHard: boolean;
  subject: string;
  status: string;
  providerMessageId: string | null;
  attempts: number;
  lastError: string | null;
  redirectedToTestInbox: boolean;
  createdAt: string;
}

interface EmailOverviewPayload {
  config: {
    enabled: boolean;
    configured: boolean;
    from: string;
    replyToConfigured: boolean;
    adminRecipientCount: number;
    webhookConfigured: boolean;
    testRedirectActive: boolean;
    newOrderAdminTrigger: 'created' | 'paid';
    planWarnings: string[];
  };
  contactInquiryCount: number;
  logs: EmailLogItem[];
}

export const EmailOperationsPanel: React.FC = () => {
  const { apiClient, user } = useCustomerAuth();
  const [data, setData] = useState<EmailOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const canResend = Boolean(
    user?.role && ['SUPER_ADMIN', 'SUPPORT', 'FINANCE_OPERATOR'].includes(user.role),
  );

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const json = await apiClient.getAdminEmailLogs();
      if (!json?.success || !json?.data) {
        setError((json as any)?.message || 'Unable to load email logs.');
        return;
      }
      setData(json.data as EmailOverviewPayload);
    } catch (err: any) {
      setError(err?.message || 'Could not reach the email log endpoint.');
    } finally {
      setLoading(false);
    }
  }, [apiClient]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs, user?.id]);

  const handleResend = async (logId: string) => {
    setResendingId(logId);
    setNotice(null);
    try {
      const json = await apiClient.resendAdminEmail(logId);
      if (json?.success) {
        setNotice({ type: 'success', message: 'Email resend queued successfully.' });
        await loadLogs();
      } else {
        setNotice({
          type: 'error',
          message: (json as any)?.message || 'Unable to resend email.',
        });
      }
    } catch (err: any) {
      setNotice({
        type: 'error',
        message: err?.message || 'Failed to resend email.',
      });
    } finally {
      setResendingId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-sm text-slate-500">
        Loading email delivery logs…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white rounded-2xl border border-rose-200 p-6 space-y-3 text-sm text-rose-900">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Unable to load Email Log</p>
            <p className="text-rose-700 mt-1">{error || 'No data returned.'}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadLogs()}
          className="px-3.5 py-1.5 text-xs font-medium bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg cursor-pointer"
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-medium tracking-tight text-slate-950">
            Email Log
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Resend delivery readiness, masked outbound log, bounce flags, and explicit resend actions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadLogs()}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {notice && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{notice.message}</span>
        </div>
      )}

      {/* Readiness summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Resend API Key</p>
          <p className="text-2xl font-display font-medium text-slate-950 mt-1">
            {data.config.configured ? 'Configured' : 'Pending Key'}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {data.config.enabled ? 'EMAIL_ENABLED=true' : 'Killed via EMAIL_ENABLED=false'}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Webhook Verification</p>
          <p className="text-2xl font-display font-medium text-slate-950 mt-1">
            {data.config.webhookConfigured ? 'Active' : 'Pending Secret'}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Svix raw-body verification</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Admin Trigger</p>
          <p className="text-2xl font-display font-medium text-slate-950 mt-1 capitalize">
            {data.config.newOrderAdminTrigger}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {data.config.adminRecipientCount} admin recipient(s)
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Contact Inquiries</p>
          <p className="text-2xl font-display font-medium text-slate-950 mt-1">
            {data.contactInquiryCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {data.config.testRedirectActive ? 'Test inbox redirect ON' : 'Direct routing'}
          </p>
        </div>
      </div>

      {/* Recipient rule & plan warnings */}
      <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-5 space-y-2">
        <div className="flex items-center gap-2 text-emerald-950 font-semibold text-sm">
          <ShieldCheck className="w-4 h-4 text-emerald-800" />
          <span>Strict Recipient Isolation Enforced</span>
        </div>
        <p className="text-xs text-emerald-900/90 leading-relaxed">
          New orders trigger two separate sends (customer and admin). All later status transitions (paid, processing, shipped, delivered, cancelled, refunded) send to the customer only — never CC or BCC to admin.
        </p>
        <ul className="list-disc pl-5 text-[11px] text-emerald-900/80 space-y-0.5">
          {data.config.planWarnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      </div>

      {/* Delivery log */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900">Outbound Delivery Log (Masked)</h2>
          </div>
          <span className="text-xs text-slate-500">{data.logs.length} record(s)</span>
        </div>

        {data.logs.length === 0 ? (
          <div className="p-8 text-sm text-slate-500">
            No outbound email records yet. Submit the Contact form to verify logging and preview delivery status.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] text-slate-500 bg-slate-50/60">
                  <th className="py-3 px-4 font-semibold">Event</th>
                  <th className="py-3 px-4 font-semibold">Role</th>
                  <th className="py-3 px-4 font-semibold">Recipient</th>
                  <th className="py-3 px-4 font-semibold">Subject</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.logs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/50">
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-700">{entry.eventType}</td>
                    <td className="py-3 px-4 text-slate-600 capitalize">{entry.recipientRole}</td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                      {entry.recipientMasked}
                      {entry.bouncedHard && (
                        <span className="ml-1.5 text-rose-700 font-semibold">(Bounce)</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-900 max-w-xs truncate">{entry.subject}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${
                          entry.status === 'delivered' || entry.status === 'sent'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : entry.status === 'bounced' || entry.status === 'failed' || entry.status === 'complained'
                              ? 'bg-rose-50 text-rose-800 border border-rose-200'
                              : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {entry.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {canResend && (
                        <button
                          type="button"
                          disabled={resendingId === entry.id}
                          onClick={() => void handleResend(entry.id)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-900 hover:underline disabled:opacity-50 cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          {resendingId === entry.id ? 'Sending…' : 'Resend'}
                        </button>
                      )}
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
