/**
 * Novara Financial — Admin Public Notices & Compliance Panel
 * Read-only preview of sanitized notices, real database volume counts,
 * sensitive-category exclusions, k-anonymity rules, and kill-switch status.
 */

import React, { useEffect, useState, useCallback } from 'react';
import { ShieldCheck, Globe, RefreshCw, AlertCircle, Eye, Lock } from 'lucide-react';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';

interface AdminPreviewData {
  killSwitchActive: boolean;
  enabled: boolean;
  previewBlockedInProduction: boolean;
  purchaseNoticesEnabled: boolean;
  purchaseDisabledReasons: string[];
  databaseConnected: boolean;
  realOrderCount: number;
  realTransferCount: number;
  realCurrencyCount: number;
  primaryCurrencies: string[];
  expansionCurrencies: string[];
  config: {
    displaySeconds: number;
    startDelaySeconds: number;
    intervalSeconds: number;
    maxPerSession: number;
    dataWindowDays: number;
    minimumDelayMinutes: number;
    minOrdersToEnablePurchases: number;
    kThreshold: number;
    position: string;
    excludePages: string[];
    excludeCategories: string[];
    locationGranularityByCountry: Record<string, string>;
  };
  nextNotices: Array<{
    type: string;
    productId: string;
    productName: string;
    productUrl: string;
    locationLabel: string;
    timeBucket: string;
    detail?: string;
  }>;
  complianceSummary: {
    lawsReferenced: string[];
    piiExposed: false;
    sensitiveCategoriesExcluded: string[];
    privacyDisclosure: string;
  };
}

export const SocialProofPanel: React.FC = () => {
  const { apiClient, user } = useCustomerAuth();
  const [data, setData] = useState<AdminPreviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPreview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const json = await apiClient.getAdminSocialProofPreview();
      if (!json?.success || !json?.data) {
        setError((json as any)?.message || 'Unable to load public notice settings.');
        return;
      }
      setData(json.data as AdminPreviewData);
    } catch (err: any) {
      setError(err?.message || 'Could not reach the preview endpoint.');
    } finally {
      setLoading(false);
    }
  }, [apiClient]);

  useEffect(() => {
    void loadPreview();
  }, [loadPreview, user?.id]);

  if (loading && !data) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-sm text-slate-500">
        Loading public notices configuration…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white rounded-2xl border border-rose-200 p-6 space-y-3 text-sm text-rose-900">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Unable to load Public Notices</p>
            <p className="text-rose-700 mt-1">{error || 'No data returned.'}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadPreview()}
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
            Public Notices
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Read-only configuration and live preview of anonymized notices shown on the public marketing site.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadPreview()}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh preview
        </button>
      </div>

      {/* Real volume & safety overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Widget Status</p>
          <p className="text-2xl font-display font-medium text-slate-950 mt-1">
            {data.enabled ? 'Fallback Active' : 'Disabled'}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {data.killSwitchActive ? 'Killed via SOCIAL_PROOF_ENABLED=false' : 'No purchase popups emitted'}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Qualifying Orders</p>
          <p className="text-2xl font-display font-medium text-slate-950 mt-1">{data.realOrderCount}</p>
          <p className="text-[11px] text-slate-500 mt-1">
            Minimum required: {data.config.minOrdersToEnablePurchases}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Catalog Currencies</p>
          <p className="text-2xl font-display font-medium text-slate-950 mt-1">{data.realCurrencyCount}</p>
          <p className="text-[11px] text-slate-500 mt-1">
            Primary: {data.primaryCurrencies.join(', ') || 'None'}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Privacy Threshold</p>
          <p className="text-2xl font-display font-medium text-slate-950 mt-1">k = {data.config.kThreshold}</p>
          <p className="text-[11px] text-slate-500 mt-1">
            City → State → Country broadening
          </p>
        </div>
      </div>

      {/* Why purchase notices are off */}
      <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-5 space-y-2">
        <div className="flex items-center gap-2 text-emerald-950 font-semibold text-sm">
          <ShieldCheck className="w-4 h-4 text-emerald-800" />
          <span>Purchase notices are intentionally paused (real data only)</span>
        </div>
        <ul className="list-disc pl-5 text-xs text-emerald-900/90 space-y-1">
          {data.purchaseDisabledReasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      </div>

      {/* Read-only preview of sanitized notices */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Eye className="w-4 h-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900">Next Sanitized Notices Preview</h2>
          </div>
          <span className="text-xs text-slate-500">{data.nextNotices.length} eligible items</span>
        </div>
        {data.nextNotices.length === 0 ? (
          <div className="p-6 text-sm text-slate-500">No eligible notices will display right now.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {data.nextNotices.map((item) => (
              <div key={item.productId} className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200/70 text-emerald-900 flex items-center justify-center shrink-0">
                    <Globe className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900">{item.productName}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {item.locationLabel} · {item.timeBucket} · Target: <span className="font-mono">{item.productUrl}</span>
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-medium text-slate-600 bg-slate-100 px-2.5 py-1 rounded-md self-start sm:self-center shrink-0">
                  {item.type}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Rules, timing & privacy disclosure */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Display & Timing Rules</h2>
          <dl className="grid grid-cols-2 gap-y-2.5 text-xs">
            <dt className="text-slate-500">Visible duration</dt>
            <dd className="text-slate-900 font-medium">{data.config.displaySeconds}s (pauses on hover/focus)</dd>
            <dt className="text-slate-500">Initial delay</dt>
            <dd className="text-slate-900 font-medium">{data.config.startDelaySeconds}s after idle</dd>
            <dt className="text-slate-500">Interval</dt>
            <dd className="text-slate-900 font-medium">Every {data.config.intervalSeconds}s</dd>
            <dt className="text-slate-500">Session cap</dt>
            <dd className="text-slate-900 font-medium">Max {data.config.maxPerSession} per session</dd>
            <dt className="text-slate-500">Position</dt>
            <dd className="text-slate-900 font-medium">{data.config.position} (desktop)</dd>
            <dt className="text-slate-500">Kill switch</dt>
            <dd className="text-slate-900 font-mono text-[11px]">SOCIAL_PROOF_ENABLED=false</dd>
          </dl>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900">Privacy & Compliance Safeguards</h2>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            {data.complianceSummary.privacyDisclosure}
          </p>
          <p className="text-[11px] text-slate-500">
            <span className="font-semibold text-slate-700">Excluded categories:</span>{' '}
            {data.complianceSummary.sensitiveCategoriesExcluded.join(', ')}
          </p>
          <p className="text-[11px] text-slate-500">
            Edit settings in <span className="font-mono">seo/social-proof.config.json</span>.
          </p>
        </div>
      </div>
    </div>
  );
};
