/**
 * Novara Financial — Compliance & KYC Review Workspace
 * Fixes review eligibility to include UNDER_REVIEW and ADDITIONAL_INFORMATION_REQUIRED.
 * Emits cross-portal sync events so customer KYC status updates immediately.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { CheckCircle2, RefreshCw, X, Lock } from 'lucide-react';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { emitSyncEvent, subscribeSyncEvents } from '../../utils/liveSync.ts';
import { KycFilePreview, KycUploadedFileMeta } from '../kyc/KycDocumentPreviews.tsx';

const REVIEWABLE_STATUSES = ['SUBMITTED', 'UNDER_REVIEW', 'ADDITIONAL_INFORMATION_REQUIRED'];

const STATUS_STYLE: Record<string, string> = {
  APPROVED: 'text-emerald-800',
  SUBMITTED: 'text-blue-700',
  UNDER_REVIEW: 'text-amber-700',
  ADDITIONAL_INFORMATION_REQUIRED: 'text-amber-700',
  REJECTED: 'text-rose-700',
  DRAFT: 'text-slate-500',
};

const STATUS_LABEL: Record<string, string> = {
  APPROVED: 'Approved',
  SUBMITTED: 'Submitted',
  UNDER_REVIEW: 'Under review',
  ADDITIONAL_INFORMATION_REQUIRED: 'Info requested',
  REJECTED: 'Rejected',
  DRAFT: 'Draft',
};

function getAppCurrency(app: any): string {
  const fromServices = app?.selectedServices?.primaryCurrency;
  if (typeof fromServices === 'string' && fromServices.trim()) {
    return fromServices.toUpperCase();
  }
  return app?.market === 'BR' ? 'BRL' : app?.market === 'CM' ? 'XAF' : 'USD';
}

export const ComplianceWorkspace: React.FC = () => {
  const { apiClient, user } = useCustomerAuth();
  const [applications, setApplications] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Review modal state
  const [selectedApp, setSelectedApp] = useState<any | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'APPROVE' | 'REJECT' | 'REQUEST_ADDITIONAL_INFO'>('APPROVE');
  const [approvedTier, setApprovedTier] = useState<'TIER_1_BASIC' | 'TIER_2_ENHANCED' | 'TIER_3_FULL'>('TIER_1_BASIC');
  const [reviewNotes, setReviewNotes] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ success?: string; error?: string } | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  const canReview = user?.role === 'SUPER_ADMIN' || user?.role === 'COMPLIANCE_OFFICER';

  const fetchApplications = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    setError(null);
    try {
      const res = await apiClient.getAdminComplianceApplications();
      if (res.success && res.data) {
        setApplications(res.data);
      } else {
        setError((res as any).error?.message || 'Unable to load compliance applications.');
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to reach the compliance service.');
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [apiClient]);

  useEffect(() => {
    fetchApplications();
    const onFocus = () => fetchApplications(true);
    window.addEventListener('focus', onFocus);
    const unsubscribe = subscribeSyncEvents(() => fetchApplications(true));
    return () => {
      window.removeEventListener('focus', onFocus);
      unsubscribe();
    };
  }, [fetchApplications, user?.id]);

  const handleOpenReview = (app: any) => {
    setSelectedApp(app);
    setReviewDecision('APPROVE');
    setApprovedTier(app.targetTier || 'TIER_1_BASIC');
    setReviewNotes('');
    setRejectionReason('');
    setFeedback(null);
  };

  const handleCommitReview = async () => {
    if (!selectedApp) return;
    setIsSubmitting(true);
    setFeedback(null);

    try {
      const res = await apiClient.reviewComplianceApplication(selectedApp.id, {
        decision: reviewDecision,
        reviewNotes: reviewNotes.trim() || `Reviewed by ${user?.email}`,
        rejectionReason:
          reviewDecision === 'REJECT'
            ? rejectionReason.trim() || 'Failed document verification'
            : undefined,
        approvedTier: reviewDecision === 'APPROVE' ? approvedTier : undefined,
      });

      if (res.success) {
        const decisionText =
          reviewDecision === 'APPROVE'
            ? 'approved'
            : reviewDecision === 'REJECT'
              ? 'rejected'
              : 'returned for additional information';
        const appCurr = getAppCurrency(selectedApp);
        setFeedback({
          success:
            reviewDecision === 'APPROVE'
              ? `Application approved. ${appCurr} account opened automatically.`
              : `Application ${decisionText}.`,
        });
        emitSyncEvent({
          type: 'COMPLIANCE_UPDATED',
          targetCustomerId: selectedApp.userId,
          summary:
            reviewDecision === 'APPROVE'
              ? `Your verification is approved and your ${appCurr} account is ready.`
              : `Your verification application has been ${decisionText}.`,
        });
        await fetchApplications(true);
        if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = window.setTimeout(() => setSelectedApp(null), 950);
      } else {
        setFeedback({ error: (res as any).error?.message || 'Unable to save compliance decision.' });
      }
    } catch (err: any) {
      setFeedback({ error: err?.message || 'Unable to reach the compliance service.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const isReviewable = (status?: string) => Boolean(status && REVIEWABLE_STATUSES.includes(status));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-slate-950 tracking-tight">Compliance & KYC</h1>
          <p className="text-sm text-slate-500 mt-1">
            Review onboarding dossiers, verify regional eligibility, and issue tier decisions.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchApplications()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-lg text-xs font-medium transition-colors self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
          <span>Refresh</span>
        </button>
      </div>

      {!canReview && (
        <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          <Lock className="w-4 h-4 shrink-0 text-amber-700" />
          <span>
            Review decisions require a Compliance Officer or Super Admin role.
          </span>
        </div>
      )}

      {/* Table */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
            <RefreshCw className="w-5 h-5 animate-spin text-emerald-800" />
            <span>Loading applications…</span>
          </div>
        ) : error ? (
          <div className="p-8 text-center text-xs text-rose-700 space-y-2">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => fetchApplications()}
              className="font-semibold text-emerald-900 hover:underline cursor-pointer"
            >
              Try again
            </button>
          </div>
        ) : applications.length === 0 ? (
          <div className="p-12 text-center space-y-1">
            <div className="text-sm font-medium text-slate-900">No applications in queue</div>
            <div className="text-xs text-slate-500">All customer dossiers have been processed.</div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 text-[11px] font-medium text-slate-500 bg-slate-50/60">
                <tr>
                  <th className="py-3 px-5">Application</th>
                  <th className="py-3 px-4">Applicant</th>
                  <th className="py-3 px-4">Market</th>
                  <th className="py-3 px-4">Currency</th>
                  <th className="py-3 px-4">Target tier</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Submitted</th>
                  <th className="py-3 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {applications.map((app) => {
                  const reviewable = isReviewable(app.status) && canReview;
                  return (
                    <tr key={app.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="font-mono font-medium text-slate-950">{app.id}</div>
                        <div className="text-[11px] text-slate-400">{app.currentStep}</div>
                      </td>

                      <td className="py-3.5 px-4 text-slate-700">{app.userEmail || app.userId || '—'}</td>

                      <td className="py-3.5 px-4 font-mono text-slate-600">{app.market}</td>

                      <td className="py-3.5 px-4 font-mono font-semibold text-emerald-900">
                        {getAppCurrency(app)}
                      </td>

                      <td className="py-3.5 px-4 text-slate-700 font-medium">{app.targetTier}</td>

                      <td className="py-3.5 px-4">
                        <span className={`font-medium ${STATUS_STYLE[app.status] || 'text-slate-600'}`}>
                          {STATUS_LABEL[app.status] || app.status}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-slate-500 tabular-nums whitespace-nowrap">
                        {app.submittedAt ? new Date(app.submittedAt).toLocaleDateString() : 'Draft'}
                      </td>

                      <td className="py-3.5 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => handleOpenReview(app)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                            reviewable
                              ? 'bg-emerald-900 hover:bg-emerald-950 text-white'
                              : 'border border-slate-200 hover:bg-slate-100 text-slate-700'
                          }`}
                        >
                          {reviewable ? 'Review' : 'Inspect'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Review Modal */}
      {selectedApp && (
        <div className="fixed inset-0 bg-slate-950/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-100">
              <div>
                <h2 className="font-display text-xl text-slate-950 tracking-tight">
                  Application review
                </h2>
                <p className="text-xs text-slate-500 font-mono mt-0.5">{selectedApp.id}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedApp(null)}
                className="text-slate-400 hover:text-slate-800 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <dl className="grid grid-cols-2 gap-3 text-xs pb-4 border-b border-slate-100">
              <div>
                <dt className="text-slate-400">Applicant</dt>
                <dd className="text-slate-900 font-medium mt-0.5 truncate">{selectedApp.userEmail || selectedApp.userId || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-400">Market & type</dt>
                <dd className="text-slate-900 font-medium mt-0.5">
                  {selectedApp.market} · {selectedApp.customerType}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Signup currency</dt>
                <dd className="text-emerald-900 font-mono font-semibold mt-0.5">
                  {getAppCurrency(selectedApp)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Current status</dt>
                <dd className={`font-medium mt-0.5 ${STATUS_STYLE[selectedApp.status] || 'text-slate-700'}`}>
                  {STATUS_LABEL[selectedApp.status] || selectedApp.status}
                </dd>
              </div>
            </dl>

            {/* Uploaded Identity Document & Passport-Size Photo */}
            {(() => {
              const kycFiles = (selectedApp?.profileDraft?.kycFiles || {}) as Record<
                string,
                KycUploadedFileMeta | undefined
              >;
              const idDoc = kycFiles['identity-document'];
              const photo = kycFiles['passport-photo'];
              if (!idDoc && !photo) return null;
              return (
                <div className="space-y-2 pb-4 border-b border-slate-100">
                  <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                    Submitted verification files
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {idDoc && (
                      <KycFilePreview applicationId={selectedApp.id} file={idDoc} compact />
                    )}
                    {photo && (
                      <KycFilePreview applicationId={selectedApp.id} file={photo} compact />
                    )}
                  </div>
                </div>
              );
            })()}

            {canReview && isReviewable(selectedApp.status) ? (
              <div className="space-y-4 text-xs">
                <div className="space-y-1.5">
                  <label className="font-medium text-slate-700 block">Decision</label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'APPROVE' as const, label: 'Approve' },
                      { id: 'REQUEST_ADDITIONAL_INFO' as const, label: 'Request info' },
                      { id: 'REJECT' as const, label: 'Reject' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setReviewDecision(opt.id)}
                        className={`py-2 px-2 rounded-lg border font-medium transition-colors cursor-pointer ${
                          reviewDecision === opt.id
                            ? opt.id === 'APPROVE'
                              ? 'bg-emerald-900 border-emerald-900 text-white'
                              : opt.id === 'REJECT'
                                ? 'bg-rose-700 border-rose-700 text-white'
                                : 'bg-amber-600 border-amber-600 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {reviewDecision === 'APPROVE' && (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <label className="font-medium text-slate-700 block">Approved tier</label>
                      <select
                        value={approvedTier}
                        onChange={(e) => setApprovedTier(e.target.value as any)}
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900 text-xs focus:outline-none focus:border-emerald-800"
                      >
                        <option value="TIER_1_BASIC">Tier 1 — Basic limits</option>
                        <option value="TIER_2_ENHANCED">Tier 2 — Enhanced limits</option>
                        <option value="TIER_3_FULL">Tier 3 — Full institutional access</option>
                      </select>
                    </div>
                    <p className="text-[11px] text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                      Approving activates the user and automatically opens a{' '}
                      <span className="font-mono font-semibold">{getAppCurrency(selectedApp)}</span>{' '}
                      account.
                    </p>
                  </div>
                )}

                {reviewDecision === 'REJECT' && (
                  <div className="space-y-1.5">
                    <label className="font-medium text-slate-700 block">Rejection reason</label>
                    <input
                      type="text"
                      value={rejectionReason}
                      onChange={(e) => setRejectionReason(e.target.value)}
                      placeholder="e.g. Unable to verify identity document"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900 text-xs focus:outline-none focus:border-rose-600"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="font-medium text-slate-700 block">Reviewer notes</label>
                  <textarea
                    rows={2}
                    value={reviewNotes}
                    onChange={(e) => setReviewNotes(e.target.value)}
                    placeholder="Add context for the compliance record and customer notice…"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900 text-xs focus:outline-none focus:border-emerald-800"
                  />
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-600 space-y-1">
                <p>No further review action is available for this application.</p>
                {selectedApp.reviewNotes && (
                  <p className="text-slate-500">Notes: {selectedApp.reviewNotes}</p>
                )}
              </div>
            )}

            {feedback?.error && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
                {feedback.error}
              </div>
            )}

            {feedback?.success && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
                <span>{feedback.success}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setSelectedApp(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                Close
              </button>

              {canReview && isReviewable(selectedApp.status) && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleCommitReview}
                  className="px-4 py-2 bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving…</span>
                    </>
                  ) : (
                    <span>Save decision</span>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
