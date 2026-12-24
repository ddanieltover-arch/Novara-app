/**
 * Novara Financial — Real Email / Password / MFA Sign-In & Registration Form
 * Used across the public Sign In modal, Customer Portal auth gate, and Admin Console staff gate.
 * Contains zero demo accounts, zero preset personas, and zero hardcoded credentials.
 */

import React, { useState } from 'react';
import { Eye, EyeOff, Loader2, AlertCircle, CheckCircle2, Shield } from 'lucide-react';
import { UserAuthProfile, PlatformCurrencyCode } from '@novara/shared';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { POPULAR_CURRENCY_LIST, OTHER_CURRENCY_LIST } from '../../lib/currencies.ts';

export const STAFF_ROLES = [
  'SUPER_ADMIN',
  'COMPLIANCE_OFFICER',
  'FINANCE_OPERATOR',
  'SUPPORT',
  'READ_ONLY_AUDITOR',
];

interface AuthPanelProps {
  mode: 'customer' | 'staff';
  initialTab?: 'signin' | 'register';
  onSuccess?: (user: UserAuthProfile) => void;
  title?: string;
  subtitle?: string;
  footer?: React.ReactNode;
}

export const AuthPanel: React.FC<AuthPanelProps> = ({
  mode,
  initialTab = 'signin',
  onSuccess,
  title,
  subtitle,
  footer,
}) => {
  const { login, register, logout } = useCustomerAuth();
  const [tab, setTab] = useState<'signin' | 'register'>(mode === 'staff' ? 'signin' : initialTab);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [preferredCurrency, setPreferredCurrency] = useState<PlatformCurrencyCode>('USD');
  const [mfaCode, setMfaCode] = useState('');
  const [requiresMfa, setRequiresMfa] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const resetMessages = () => {
    setFormError(null);
    setFormSuccess(null);
  };

  const handleTabSwitch = (nextTab: 'signin' | 'register') => {
    setTab(nextTab);
    setRequiresMfa(false);
    setMfaCode('');
    resetMessages();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setFormError('Please enter a valid email address.');
      return;
    }

    if (tab === 'register') {
      if (password.length < 10) {
        setFormError('Password must be at least 10 characters long.');
        return;
      }
      if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
        setFormError('Password must include uppercase, lowercase, a number, and a symbol.');
        return;
      }
      if (password !== confirmPassword) {
        setFormError('Passwords do not match.');
        return;
      }

      const trimmedPhone = phoneNumber.trim();
      if (trimmedPhone.length < 7 || trimmedPhone.length > 24 || !/^[+\d\s\-().]+$/.test(trimmedPhone)) {
        setFormError('Please enter a valid phone number.');
        return;
      }

      setSubmitting(true);
      try {
        const derivedMarket: 'US' | 'BR' | 'CM' =
          preferredCurrency === 'BRL' ? 'BR' : preferredCurrency === 'XAF' ? 'CM' : 'US';
        const res = await register({
          email: trimmedEmail,
          password,
          role: 'INDIVIDUAL',
          market: derivedMarket,
          preferredCurrency,
          phoneNumber: trimmedPhone,
        });
        if (!res.ok) {
          setFormError(res.error || 'Unable to create your account.');
          return;
        }
        setFormSuccess(res.message || 'Account created. Sign in below to continue.');
        setConfirmPassword('');
        setPhoneNumber('');
        setTab('signin');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!password) {
      setFormError('Please enter your password.');
      return;
    }

    if (requiresMfa && !mfaCode.trim()) {
      setFormError('Enter your 6-digit authenticator code or recovery code.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await login(trimmedEmail, password, requiresMfa ? mfaCode : undefined);

      if (result.requiresMfa) {
        setRequiresMfa(true);
        setFormSuccess('Enter the verification code from your authenticator app to finish signing in.');
        return;
      }

      if (!result.ok || !result.user) {
        setFormError(result.error || 'Invalid email or password.');
        return;
      }

      if (mode === 'staff' && !STAFF_ROLES.includes(result.user.role)) {
        await logout();
        setFormError('This account does not have staff permissions for the Admin Console.');
        return;
      }

      setRequiresMfa(false);
      setMfaCode('');
      if (onSuccess) {
        onSuccess(result.user);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {(title || subtitle) && (
        <div className="space-y-1.5">
          {mode === 'staff' && (
            <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700 mb-3">
              <Shield className="w-5 h-5" />
            </div>
          )}
          {title && (
            <h2 className="font-display text-2xl font-medium text-slate-950 tracking-tight">
              {title}
            </h2>
          )}
          {subtitle && (
            <p className="text-sm text-slate-600 leading-relaxed">{subtitle}</p>
          )}
        </div>
      )}

      {mode === 'customer' && (
        <div className="inline-flex w-full p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => handleTabSwitch('signin')}
            className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              tab === 'signin'
                ? 'bg-white text-slate-950 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => handleTabSwitch('register')}
            className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              tab === 'register'
                ? 'bg-white text-slate-950 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Create Account
          </button>
        </div>
      )}

      {formError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-xs text-rose-900">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <span className="block">{formError}</span>
            {mode === 'customer' && tab === 'signin' && (
              <button
                type="button"
                onClick={() => handleTabSwitch('register')}
                className="font-semibold text-rose-900 underline underline-offset-2 hover:text-rose-950 cursor-pointer"
              >
                New to Novara? Create an account
              </button>
            )}
          </div>
        </div>
      )}

      {formSuccess && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5 text-xs text-emerald-950">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <span>{formSuccess}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor={`auth-email-${mode}`}
            className="text-xs font-semibold text-slate-700 block"
          >
            Email address
          </label>
          <input
            id={`auth-email-${mode}`}
            type="email"
            autoComplete="email"
            required
            disabled={submitting || requiresMfa}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={mode === 'staff' ? 'staff@company.com' : 'you@example.com'}
            className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800 disabled:bg-slate-50"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor={`auth-password-${mode}`}
            className="text-xs font-semibold text-slate-700 block"
          >
            Password
          </label>
          <div className="relative">
            <input
              id={`auth-password-${mode}`}
              type={showPassword ? 'text' : 'password'}
              autoComplete={tab === 'register' ? 'new-password' : 'current-password'}
              required
              disabled={submitting || requiresMfa}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={tab === 'register' ? 'At least 10 characters' : 'Enter your password'}
              className="w-full pl-3.5 pr-10 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800 disabled:bg-slate-50"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {tab === 'register' && (
            <p className="text-[11px] text-slate-500">
              Minimum 10 characters with uppercase, lowercase, number, and symbol.
            </p>
          )}
        </div>

        {tab === 'register' && (
          <>
            <div className="space-y-1.5">
              <label
                htmlFor={`auth-confirm-${mode}`}
                className="text-xs font-semibold text-slate-700 block"
              >
                Confirm password
              </label>
              <input
                id={`auth-confirm-${mode}`}
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                disabled={submitting}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your password"
                className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={`auth-phone-${mode}`}
                className="text-xs font-semibold text-slate-700 block"
              >
                Phone number
              </label>
              <input
                id={`auth-phone-${mode}`}
                type="tel"
                autoComplete="tel"
                required
                disabled={submitting}
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="+1 415 555 0199"
                className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={`auth-currency-${mode}`}
                className="text-xs font-semibold text-slate-700 block"
              >
                Account currency
              </label>
              <select
                id={`auth-currency-${mode}`}
                value={preferredCurrency}
                disabled={submitting}
                onChange={(e) => setPreferredCurrency(e.target.value as PlatformCurrencyCode)}
                className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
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
              <p className="text-[11px] text-slate-500">
                Your {preferredCurrency} account opens automatically once your KYC verification is approved.
              </p>
            </div>
          </>
        )}

        {tab === 'signin' && requiresMfa && (
          <div className="space-y-1.5">
            <label
              htmlFor={`auth-mfa-${mode}`}
              className="text-xs font-semibold text-slate-700 block"
            >
              Authenticator or recovery code
            </label>
            <input
              id={`auth-mfa-${mode}`}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              disabled={submitting}
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value)}
              placeholder="123456"
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm font-mono tracking-wider text-slate-900 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
            />
            <button
              type="button"
              onClick={() => {
                setRequiresMfa(false);
                setMfaCode('');
                resetMessages();
              }}
              className="text-[11px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Use a different email address
            </button>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 px-4 bg-emerald-900 hover:bg-emerald-950 text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
        >
          {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>
            {tab === 'register'
              ? 'Create account'
              : requiresMfa
                ? 'Verify & Sign In'
                : mode === 'staff'
                  ? 'Sign in to Admin Console'
                  : 'Sign In'}
          </span>
        </button>
      </form>

      {mode === 'staff' && (
        <p className="text-xs text-slate-500 leading-relaxed">
          Staff accounts are provisioned by a workspace administrator. No default or demo credentials are enabled.
        </p>
      )}

      {footer}
    </div>
  );
};
