/**
 * Novara Financial — Authentication & Session Context
 * Real email/password + MFA authentication backed by /api/v1/auth/*.
 * Zero demo accounts, zero preset personas, zero simulated token fallbacks.
 * Access tokens stay in memory; session restore uses the httpOnly refresh cookie.
 */

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { NovaraApiClient } from '@novara/api-client';
import { UserAuthProfile, SessionInfo, PLATFORM_CURRENCIES, PlatformCurrencyCode } from '@novara/shared';

export type SupportedLanguage = 'en' | 'pt' | 'fr';
export type DisplayCurrency = PlatformCurrencyCode;

const SUPPORTED_LANGUAGES: readonly SupportedLanguage[] = ['en', 'pt', 'fr'];

function detectBrowserLanguage(): SupportedLanguage {
  if (typeof navigator === 'undefined') return 'en';
  const primary = (navigator.languages && navigator.languages[0]) || navigator.language || '';
  const code = primary.trim().toLowerCase().split(/[-_]/)[0];
  if (code === 'fr') return 'fr';
  if (code === 'pt') return 'pt';
  if (code === 'en') return 'en';
  return 'en';
}

function getInitialLanguage(): SupportedLanguage {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = window.localStorage.getItem('novara_lang') as SupportedLanguage | null;
    if (saved && SUPPORTED_LANGUAGES.includes(saved)) {
      return saved;
    }
  } catch {
    // Ignore restricted storage contexts
  }
  return detectBrowserLanguage();
}

export interface LoginResult {
  ok: boolean;
  user?: UserAuthProfile;
  requiresMfa?: boolean;
  error?: string;
}

export interface RegisterResult {
  ok: boolean;
  message?: string;
  error?: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  role: 'INDIVIDUAL' | 'BUSINESS';
  market: 'US' | 'BR' | 'CM';
  preferredCurrency: PlatformCurrencyCode;
  phoneNumber?: string;
}

export interface CustomerAuthContextValue {
  user: UserAuthProfile | null;
  token: string | null;
  apiClient: NovaraApiClient;
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  preferredCurrency: DisplayCurrency;
  setPreferredCurrency: (currency: DisplayCurrency) => void;
  isLoading: boolean;
  error: string | null;
  clearError: () => void;
  login: (email: string, password: string, mfaCode?: string) => Promise<LoginResult>;
  register: (payload: RegisterPayload) => Promise<RegisterResult>;
  logout: () => Promise<void>;
  refreshUserProfile: () => Promise<void>;
  sessions: SessionInfo[];
  fetchSessions: () => Promise<void>;
  revokeSession: (sessionId: string) => Promise<boolean>;
}

const configuredApiUrl = (import.meta as any).env?.VITE_API_URL?.trim();
const API_BASE_URL =
  configuredApiUrl ||
  (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000');
const SESSION_HINT_KEY = 'novara_has_session';

const CustomerAuthContext = createContext<CustomerAuthContextValue | undefined>(undefined);

export const CustomerAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [apiClient] = useState(() => new NovaraApiClient({ baseUrl: API_BASE_URL }));
  const [user, setUser] = useState<UserAuthProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [language, setLanguage] = useState<SupportedLanguage>(getInitialLanguage);
  const [preferredCurrency, setPreferredCurrencyState] = useState<DisplayCurrency>('USD');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<SessionInfo[]>([]);

  const clearSessionState = useCallback(() => {
    apiClient.setAccessToken(null);
    setToken(null);
    setUser(null);
    setSessions([]);
    try {
      localStorage.removeItem(SESSION_HINT_KEY);
      localStorage.removeItem('novara_customer_token');
      localStorage.removeItem('novara_customer_user');
    } catch {
      // Non-fatal
    }
  }, [apiClient]);

  // Restore UI preferences and (only if a real session cookie flag exists) refresh access token
  useEffect(() => {
    const initializeAuth = async () => {
      setIsLoading(true);
      try {
        // Purge any legacy token/demo session artifacts stored by older versions
        localStorage.removeItem('novara_customer_token');
        localStorage.removeItem('novara_customer_user');

        const savedCurrency = localStorage.getItem('novara_preferred_currency') as DisplayCurrency;

        setLanguage(getInitialLanguage());
        if (savedCurrency && (PLATFORM_CURRENCIES as readonly string[]).includes(savedCurrency)) {
          setPreferredCurrencyState(savedCurrency);
        }

        const hasSessionHint = localStorage.getItem(SESSION_HINT_KEY) === '1';
        if (hasSessionHint) {
          try {
            const refreshRes = await apiClient.refreshToken();
            const accessToken = refreshRes.data?.tokens?.accessToken;
            if (accessToken) {
              apiClient.setAccessToken(accessToken);
              setToken(accessToken);
              const meRes = await apiClient.getMe();
              if (meRes.data?.user) {
                setUser(meRes.data.user);
              } else {
                clearSessionState();
              }
            } else {
              clearSessionState();
            }
          } catch {
            clearSessionState();
          }
        }
      } catch {
        clearSessionState();
      } finally {
        setIsLoading(false);
      }
    };

    void initializeAuth();
  }, [apiClient, clearSessionState]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
    }
  }, [language]);

  const changeLanguage = (lang: SupportedLanguage) => {
    setLanguage(lang);
    try {
      localStorage.setItem('novara_lang', lang);
    } catch {
      // Non-fatal
    }
  };

  const changePreferredCurrency = (currency: DisplayCurrency) => {
    setPreferredCurrencyState(currency);
    try {
      localStorage.setItem('novara_preferred_currency', currency);
    } catch {
      // Non-fatal
    }
  };

  const clearError = () => setError(null);

  const login = async (email: string, password: string, mfaCode?: string): Promise<LoginResult> => {
    setError(null);
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      const msg = 'Email and password are required.';
      setError(msg);
      return { ok: false, error: msg };
    }

    try {
      const res = await apiClient.login({
        email: trimmedEmail,
        password,
        ...(mfaCode?.trim() ? { mfaCode: mfaCode.trim() } : {}),
      });

      if (res.data?.requiresMfa || res.data?.mfaRequired) {
        return { ok: false, requiresMfa: true, user: res.data.user };
      }

      if (res.data?.tokens?.accessToken && res.data?.user) {
        const accessToken = res.data.tokens.accessToken;
        const profile = res.data.user;

        apiClient.setAccessToken(accessToken);
        setToken(accessToken);
        setUser(profile);
        if (profile.preferredCurrency && (PLATFORM_CURRENCIES as readonly string[]).includes(profile.preferredCurrency)) {
          setPreferredCurrencyState(profile.preferredCurrency);
          try {
            if (!localStorage.getItem('novara_preferred_currency')) {
              localStorage.setItem('novara_preferred_currency', profile.preferredCurrency);
            }
          } catch {
            // Non-fatal
          }
        }
        try {
          localStorage.setItem(SESSION_HINT_KEY, '1');
        } catch {
          // Non-fatal
        }
        return { ok: true, user: profile };
      }

      const fallbackMsg = 'Unable to sign in. Please try again.';
      setError(fallbackMsg);
      return { ok: false, error: fallbackMsg };
    } catch (err: any) {
      const msg = err?.message || 'Invalid credentials. Please verify your email and password.';
      setError(msg);
      return { ok: false, error: msg };
    }
  };

  const register = async (payload: RegisterPayload): Promise<RegisterResult> => {
    setError(null);
    try {
      const res = await apiClient.register({
        email: payload.email.trim().toLowerCase(),
        password: payload.password,
        role: payload.role,
        market: payload.market,
        preferredCurrency: payload.preferredCurrency,
        ...(payload.phoneNumber?.trim() ? { phoneNumber: payload.phoneNumber.trim() } : {}),
      });
      if (res.success) {
        return {
          ok: true,
          message:
            res.data?.message || 'Account created. You can now sign in with your email and password.',
        };
      }
      const msg = 'Unable to create your account. Please try again.';
      setError(msg);
      return { ok: false, error: msg };
    } catch (err: any) {
      const msg = err?.message || 'Unable to create your account.';
      setError(msg);
      return { ok: false, error: msg };
    }
  };

  const logout = async () => {
    try {
      if (token) {
        await apiClient.logout();
      }
    } catch {
      // Non-fatal
    } finally {
      clearSessionState();
    }
  };

  const refreshUserProfile = async () => {
    if (!token) return;
    try {
      const res = await apiClient.getMe();
      if (res.data?.user) {
        setUser(res.data.user);
      }
    } catch (err: any) {
      if (err?.status === 401) {
        clearSessionState();
      }
    }
  };

  const fetchSessions = async () => {
    if (!token) {
      setSessions([]);
      return;
    }
    try {
      const res = await apiClient.getSessions();
      if (res.data?.sessions) {
        setSessions(res.data.sessions);
      }
    } catch {
      setSessions([]);
    }
  };

  const revokeSession = async (sessionId: string): Promise<boolean> => {
    if (!token) return false;
    try {
      await apiClient.revokeSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      return true;
    } catch {
      return false;
    }
  };

  return (
    <CustomerAuthContext.Provider
      value={{
        user,
        token,
        apiClient,
        language,
        setLanguage: changeLanguage,
        preferredCurrency,
        setPreferredCurrency: changePreferredCurrency,
        isLoading,
        error,
        clearError,
        login,
        register,
        logout,
        refreshUserProfile,
        sessions,
        fetchSessions,
        revokeSession,
      }}
    >
      {children}
    </CustomerAuthContext.Provider>
  );
};

export const useCustomerAuth = (): CustomerAuthContextValue => {
  const context = useContext(CustomerAuthContext);
  if (!context) {
    throw new Error('useCustomerAuth must be used within a CustomerAuthProvider');
  }
  return context;
};
