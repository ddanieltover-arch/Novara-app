/**
 * Novara Financial — Customer Profile & Security Settings View
 */

import React, { useState, useEffect } from 'react';
import {
  User,
  Shield,
  Globe,
  CheckCircle2,
  AlertCircle,
  LogOut,
  Laptop,
  Trash2,
} from 'lucide-react';
import { useCustomerAuth, SupportedLanguage, DisplayCurrency } from '../../context/CustomerAuthContext.tsx';
import { POPULAR_CURRENCY_LIST, OTHER_CURRENCY_LIST } from '../../lib/currencies.ts';
import { useTranslation } from '../../i18n/translations.ts';

export const SettingsView: React.FC = () => {
  const { user, logout, sessions, fetchSessions, revokeSession, apiClient, preferredCurrency, setPreferredCurrency } = useCustomerAuth();
  const { t, language, setLanguage, locale } = useTranslation();
  const [mfaEnrolled, setMfaEnrolled] = useState(false);
  const [mfaSecret, setMfaSecret] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaSuccess, setMfaSuccess] = useState(false);
  const [mfaError, setMfaError] = useState<string | null>(null);

  useEffect(() => {
    fetchSessions();
  }, []);

  const handleEnrollMfa = async () => {
    setMfaError(null);
    try {
      const res = await apiClient.enrollMfa();
      if (res.data?.secret) {
        setMfaSecret(res.data.secret);
      }
    } catch (err: any) {
      setMfaError(err?.message || 'Failed to start MFA enrollment');
    }
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setMfaError(null);
    try {
      const res = await apiClient.verifyMfa({
        code: mfaCode,
        isRecoveryCode: false,
        userId: user?.id,
      });

      if (res.data?.verified) {
        setMfaSuccess(true);
        setMfaEnrolled(true);
        setMfaSecret(null);
        setMfaCode('');
      } else {
        setMfaError('Invalid verification code. Please check your authenticator.');
      }
    } catch (err: any) {
      setMfaError(err?.message || 'MFA verification failed');
    }
  };

  const displayName = user?.email ? user.email.split('@')[0] : 'Customer';

  return (
    <div className="space-y-6">
      {/* Header Row — Light Editorial */}
      <div>
        <p className="text-xs text-slate-500">{t.settings.badge}</p>
        <h2 className="font-display text-2xl sm:text-3xl font-medium text-slate-950 tracking-tight mt-0.5">
          {t.settings.title}
        </h2>
        <p className="text-sm text-slate-500 mt-1">{t.settings.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 6 Cols */}
        <div className="lg:col-span-6 space-y-6">
          <div className="bg-white rounded-2xl p-6 border border-slate-200/90 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <User className="w-4 h-4 text-emerald-900" />
              <span>{t.settings.identityTitle}</span>
            </div>

            <div className="flex items-center gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="w-12 h-12 rounded-xl bg-emerald-900 text-white font-semibold text-sm flex items-center justify-center">
                {displayName.slice(0, 2).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-bold text-slate-900 capitalize">{displayName}</h3>
                <p className="text-xs text-slate-500 truncate">{user?.email}</p>
                <div className="mt-1 flex items-center gap-2">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                    {user?.role || 'INDIVIDUAL'}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {t.settings.marketLabel}: {user?.market || 'US'}
                  </span>
                </div>
              </div>
            </div>

            <div className="text-[11px] text-slate-500 bg-slate-50 p-3 rounded-xl border border-slate-200">
              {t.settings.kycNote}
            </div>
          </div>

          <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-xs space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Globe className="w-4 h-4 text-emerald-700" />
              <span>{t.settings.regionalTitle}</span>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-900 block mb-2">
                {t.settings.displayLanguage}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { code: 'en', label: 'English (US)', flag: '🇺🇸' },
                  { code: 'pt', label: 'Português', flag: '🇧🇷' },
                  { code: 'fr', label: 'Français', flag: '🇨🇲' },
                ].map((l) => (
                  <button
                    key={l.code}
                    onClick={() => setLanguage(l.code as SupportedLanguage)}
                    className={`p-3 rounded-xl text-xs font-bold border transition-all text-center cursor-pointer ${
                      language === l.code
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-950 ring-1 ring-emerald-700'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="text-lg block mb-1">{l.flag}</span>
                    <span>{l.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-900 block mb-2">
                {t.settings.defaultCurrency}
              </label>
              <select
                value={preferredCurrency}
                onChange={(e) => setPreferredCurrency(e.target.value as DisplayCurrency)}
                className="w-full bg-slate-50 border border-slate-200 text-xs font-medium rounded-xl p-2.5 outline-hidden cursor-pointer focus:border-emerald-800"
              >
                <optgroup label="Popular currencies">
                  {POPULAR_CURRENCY_LIST.map((curr) => (
                    <option key={curr.code} value={curr.code}>
                      {curr.code} — {curr.name} ({curr.symbol})
                    </option>
                  ))}
                </optgroup>
                <optgroup label="All other currencies (A–Z)">
                  {OTHER_CURRENCY_LIST.map((curr) => (
                    <option key={curr.code} value={curr.code}>
                      {curr.code} — {curr.name} ({curr.symbol})
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
          </div>
        </div>

        {/* Right 6 Cols */}
        <div className="lg:col-span-6 space-y-6">
          <div className="bg-white rounded-2xl p-6 border border-slate-200/90 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Shield className="w-4 h-4 text-emerald-900" />
                <span>{t.settings.mfaTitle}</span>
              </div>
              <span
                className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                  mfaEnrolled
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {mfaEnrolled ? t.settings.mfaConfigured : t.settings.mfaNotConfigured}
              </span>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              {t.settings.mfaDesc}
            </p>

            {mfaError && (
              <div className="p-3 bg-red-50 text-red-700 text-xs rounded-xl border border-red-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                <span>{mfaError}</span>
              </div>
            )}

            {mfaSuccess && (
              <div className="p-3 bg-emerald-50 text-emerald-800 text-xs rounded-xl border border-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>{t.settings.mfaSuccessMsg}</span>
              </div>
            )}

            {!mfaSecret && !mfaEnrolled && (
              <button
                onClick={handleEnrollMfa}
                className="px-4 py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer"
              >
                {t.settings.mfaEnrollBtn}
              </button>
            )}

            {mfaSecret && (
              <form onSubmit={handleVerifyMfa} className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                <span className="text-[11px] font-bold text-slate-800 block">
                  {t.settings.mfaStep1}
                </span>
                <div className="p-2 bg-white rounded-lg border border-slate-200 font-mono text-xs text-center text-slate-800 font-bold select-all">
                  {mfaSecret}
                </div>

                <span className="text-[11px] font-bold text-slate-800 block">
                  {t.settings.mfaStep2}
                </span>
                <input
                  type="text"
                  placeholder="000000"
                  maxLength={6}
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  className="w-full bg-white border border-slate-200 text-center font-mono text-base font-bold rounded-xl p-2 outline-hidden focus:border-emerald-700"
                />

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setMfaSecret(null)}
                    className="px-3 py-1.5 text-xs text-slate-500 hover:text-slate-800 font-semibold cursor-pointer"
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-emerald-800 text-white rounded-xl text-xs font-bold cursor-pointer"
                  >
                    {t.settings.mfaVerifyBtn}
                  </button>
                </div>
              </form>
            )}
          </div>

          <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Laptop className="w-4 h-4 text-emerald-700" />
                <span>{t.settings.sessionsTitle}</span>
              </div>
              <button
                onClick={fetchSessions}
                className="text-[11px] font-bold text-emerald-800 hover:underline cursor-pointer"
              >
                {t.common.refresh}
              </button>
            </div>

            {sessions.length === 0 ? (
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-500 flex items-center justify-between">
                <span>{t.settings.currentSession}</span>
                <span className="text-emerald-700 font-bold text-[10px]">{t.common.active}</span>
              </div>
            ) : (
              <div className="space-y-2">
                {sessions.map((ses) => (
                  <div
                    key={ses.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-900 block truncate max-w-xs">
                        {ses.deviceInfo || t.settings.currentSession}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        IP: {ses.ipAddress || '127.0.0.1'} • {new Date(ses.createdAt).toLocaleDateString(locale)}
                      </span>
                    </div>

                    <button
                      onClick={() => revokeSession(ses.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                      title="Revoke session"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-red-50/50 rounded-3xl p-5 border border-red-200/80 flex items-center justify-between">
            <div>
              <h4 className="text-xs font-bold text-red-900">{t.settings.signOutTitle}</h4>
              <p className="text-[11px] text-red-700 mt-0.5">{t.settings.signOutDesc}</p>
            </div>
            <button
              onClick={() => logout()}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t.settings.logOutBtn}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
