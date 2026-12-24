/**
 * Novara Financial — Customer Top Navigation Bar
 * Clean editorial header with live search, real notification previews, and no duplicated dev buttons.
 */

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Menu,
  Search,
  Bell,
  ArrowRightLeft,
  ChevronDown,
  User,
  Shield,
  LogOut,
  Wallet,
  Receipt,
  Users,
  X,
  Loader2,
} from 'lucide-react';
import {
  CustomerAccountWithBalance,
  TransferRecord,
  BeneficiaryRecord,
  NotificationRecord,
} from '@novara/shared';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { useTranslation } from '../../i18n/translations.ts';
import { CurrencyDisplay } from '../common/CurrencyDisplay.tsx';
import { ThemeToggle } from '../common/ThemeToggle.tsx';
import { LanguageSwitcher } from '../common/LanguageSwitcher.tsx';
import { NavigationDestination } from './Sidebar.tsx';

interface TopNavProps {
  currentDestination: NavigationDestination;
  onNavigate: (dest: NavigationDestination) => void;
  onOpenMobileNav: () => void;
  unreadCount?: number;
  onSwitchToAdminPortal?: () => void;
  onSelectAccountResult?: (accountNumber: string) => void;
  onSelectTransferResult?: (reference: string) => void;
  onSelectBeneficiaryResult?: (accountNumber: string, currency?: string, name?: string) => void;
}

export const TopNav: React.FC<TopNavProps> = ({
  currentDestination,
  onNavigate,
  onOpenMobileNav,
  unreadCount = 0,
  onSwitchToAdminPortal,
  onSelectAccountResult,
  onSelectTransferResult,
  onSelectBeneficiaryResult,
}) => {
  const { user, apiClient, logout } = useCustomerAuth();
  const { t, locale } = useTranslation();

  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showNotificationsPreview, setShowNotificationsPreview] = useState(false);

  // Real notifications preview state
  const [notificationsPreview, setNotificationsPreview] = useState<NotificationRecord[]>([]);
  const [loadingNotifs, setLoadingNotifs] = useState(false);

  // Live global search state
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchDataLoaded, setSearchDataLoaded] = useState(false);
  const [searchAccounts, setSearchAccounts] = useState<CustomerAccountWithBalance[]>([]);
  const [searchTransfers, setSearchTransfers] = useState<TransferRecord[]>([]);
  const [searchBeneficiaries, setSearchBeneficiaries] = useState<BeneficiaryRecord[]>([]);

  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setSearchDataLoaded(false);
    setSearchQuery('');
    setSearchAccounts([]);
    setSearchTransfers([]);
    setSearchBeneficiaries([]);
    setNotificationsPreview([]);
    setShowProfileMenu(false);
    setShowNotificationsPreview(false);
    setIsSearchOpen(false);
  }, [user?.id]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setShowProfileMenu(false);
        setShowNotificationsPreview(false);
        setIsSearchOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowProfileMenu(false);
        setShowNotificationsPreview(false);
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const ensureSearchData = async () => {
    if (!user || searchDataLoaded) return;
    try {
      const [accRes, trfRes, benRes] = await Promise.allSettled([
        apiClient.getAccounts(),
        apiClient.listTransfers({ limit: 50 }),
        apiClient.getBeneficiaries(),
      ]);
      let anySucceeded = false;
      if (accRes.status === 'fulfilled' && accRes.value.success && accRes.value.data) {
        setSearchAccounts(accRes.value.data);
        anySucceeded = true;
      }
      if (trfRes.status === 'fulfilled' && trfRes.value.success && trfRes.value.data) {
        setSearchTransfers(trfRes.value.data);
        anySucceeded = true;
      }
      if (benRes.status === 'fulfilled' && benRes.value.success && benRes.value.data) {
        setSearchBeneficiaries(benRes.value.data.filter((b) => b.status === 'ACTIVE'));
        anySucceeded = true;
      }
      if (anySucceeded) {
        setSearchDataLoaded(true);
      }
    } catch {
      // Allow retrying on next focus/change
    }
  };

  const loadNotificationsPreview = useCallback(async () => {
    if (!user) return;
    setLoadingNotifs(true);
    try {
      const res = await apiClient.getNotifications({ limit: 4 });
      if (res.success && res.data) {
        setNotificationsPreview(res.data);
      }
    } catch {
      setNotificationsPreview([]);
    } finally {
      setLoadingNotifs(false);
    }
  }, [apiClient, user]);

  useEffect(() => {
    if (showNotificationsPreview && user) {
      void loadNotificationsPreview();
    }
  }, [showNotificationsPreview, unreadCount, user, loadNotificationsPreview]);

  const filteredResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return {
        accounts: searchAccounts.slice(0, 3),
        transfers: searchTransfers.slice(0, 3),
        beneficiaries: searchBeneficiaries.slice(0, 3),
      };
    }

    return {
      accounts: searchAccounts
        .filter(
          (a) =>
            a.accountNumber?.toLowerCase().includes(q) ||
            a.currency?.toLowerCase().includes(q) ||
            a.accountType?.toLowerCase().includes(q) ||
            a.status?.toLowerCase().includes(q),
        )
        .slice(0, 4),
      transfers: searchTransfers
        .filter(
          (tr) =>
            tr.reference?.toLowerCase().includes(q) ||
            tr.description?.toLowerCase().includes(q) ||
            tr.currency?.toLowerCase().includes(q) ||
            tr.sourceAccountNumber?.toLowerCase().includes(q) ||
            tr.destinationAccountNumber?.toLowerCase().includes(q),
        )
        .slice(0, 4),
      beneficiaries: searchBeneficiaries
        .filter(
          (b) =>
            b.beneficiaryName?.toLowerCase().includes(q) ||
            b.accountIdentifier?.toLowerCase().includes(q) ||
            b.currency?.toLowerCase().includes(q),
        )
        .slice(0, 4),
    };
  }, [searchQuery, searchAccounts, searchTransfers, searchBeneficiaries]);

  const totalMatches =
    filteredResults.accounts.length +
    filteredResults.transfers.length +
    filteredResults.beneficiaries.length;

  const currentInfo = t.nav.titles[currentDestination] || {
    title: 'Novara',
    subtitle: t.common.brandTagline,
  };

  const displayName = user?.email ? user.email.split('@')[0].replace(/[._]/g, ' ') : 'Member';

  const closeAllMenus = () => {
    setShowProfileMenu(false);
    setShowNotificationsPreview(false);
    setIsSearchOpen(false);
  };

  const formatShortTime = (iso: string) => {
    try {
      const date = new Date(iso);
      const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
      const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
      if (diffSec < 60) return rtf.format(0, 'second');
      if (diffSec < 3600) return rtf.format(-Math.floor(diffSec / 60), 'minute');
      if (diffSec < 86400) return rtf.format(-Math.floor(diffSec / 3600), 'hour');
      return date.toLocaleDateString(locale);
    } catch {
      return '';
    }
  };

  return (
    <header
      ref={headerRef}
      className="h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200/80 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20"
    >
      {/* Left: Mobile Toggle & Page Title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="md:hidden p-2 text-slate-600 hover:text-slate-950 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          aria-label="Open menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <h1 className="text-base sm:text-lg font-semibold text-slate-950 tracking-tight truncate">
          {currentInfo.title}
        </h1>
      </div>

      {/* Middle: Live Search Bar (Desktop) */}
      <div className="hidden lg:flex items-center flex-1 max-w-md mx-4 relative">
        <div className="relative w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onFocus={() => {
              closeAllMenus();
              setIsSearchOpen(true);
              ensureSearchData();
            }}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setIsSearchOpen(true);
              ensureSearchData();
            }}
            placeholder={t.nav.searchPlaceholder}
            className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800 focus:bg-white transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Search Results Dropdown */}
        {isSearchOpen && (
          <div className="absolute left-0 right-0 top-full mt-2 bg-white rounded-xl shadow-xl border border-slate-200 py-2 z-50 max-h-96 overflow-y-auto">
            {totalMatches === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-400">
                {searchQuery.trim() ? t.nav.noSearchResults : t.nav.searchHint}
              </div>
            ) : (
              <div className="space-y-2">
                {filteredResults.accounts.length > 0 && (
                  <div>
                    <div className="px-3 py-1 text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
                      <Wallet className="w-3 h-3" />
                      <span>{t.nav.accounts}</span>
                    </div>
                    {filteredResults.accounts.map((acc) => (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => {
                          setIsSearchOpen(false);
                          setSearchQuery('');
                          if (onSelectAccountResult) onSelectAccountResult(acc.accountNumber);
                          else onNavigate('accounts');
                        }}
                        className="w-full px-3 py-2 flex items-center justify-between hover:bg-slate-50 transition-colors text-left cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 truncate">
                            {acc.currency} {acc.accountType}
                          </p>
                          <p className="text-[11px] font-mono text-slate-400 truncate">
                            {acc.accountNumber}
                          </p>
                        </div>
                        <CurrencyDisplay
                          amount={acc.balance?.netBalance || '0'}
                          currency={acc.currency}
                          size="sm"
                          className="text-xs! text-slate-800 font-semibold shrink-0 ml-2"
                        />
                      </button>
                    ))}
                  </div>
                )}

                {filteredResults.beneficiaries.length > 0 && (
                  <div className={filteredResults.accounts.length > 0 ? 'pt-2 border-t border-slate-100' : ''}>
                    <div className="px-3 py-1 text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
                      <Users className="w-3 h-3" />
                      <span>{t.nav.beneficiaries}</span>
                    </div>
                    {filteredResults.beneficiaries.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setIsSearchOpen(false);
                          setSearchQuery('');
                          if (onSelectBeneficiaryResult) {
                            onSelectBeneficiaryResult(b.accountIdentifier, b.currency, b.beneficiaryName);
                          } else {
                            onNavigate('beneficiaries');
                          }
                        }}
                        className="w-full px-3 py-2 flex items-center justify-between hover:bg-slate-50 transition-colors text-left cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 truncate">{b.beneficiaryName}</p>
                          <p className="text-[11px] font-mono text-slate-400 truncate">{b.accountIdentifier}</p>
                        </div>
                        <span className="text-xs font-mono font-medium text-slate-500 shrink-0 ml-2">
                          {b.currency}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {filteredResults.transfers.length > 0 && (
                  <div
                    className={
                      filteredResults.accounts.length > 0 || filteredResults.beneficiaries.length > 0
                        ? 'pt-2 border-t border-slate-100'
                        : ''
                    }
                  >
                    <div className="px-3 py-1 text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
                      <Receipt className="w-3 h-3" />
                      <span>{t.nav.transactions}</span>
                    </div>
                    {filteredResults.transfers.map((tr) => (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() => {
                          setIsSearchOpen(false);
                          setSearchQuery('');
                          if (onSelectTransferResult) onSelectTransferResult(tr.reference);
                          else onNavigate('transactions');
                        }}
                        className="w-full px-3 py-2 flex items-center justify-between hover:bg-slate-50 transition-colors text-left cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 truncate">
                            {tr.description || tr.reference}
                          </p>
                          <p className="text-[11px] font-mono text-slate-400 truncate">{tr.reference}</p>
                        </div>
                        <CurrencyDisplay
                          amount={tr.amount}
                          currency={tr.currency}
                          size="sm"
                          className="text-xs! text-slate-800 font-semibold shrink-0 ml-2"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Primary Action */}
        <button
          type="button"
          onClick={() => onNavigate('transfers')}
          className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
        >
          <ArrowRightLeft className="w-3.5 h-3.5" />
          <span>{t.nav.newTransfer}</span>
        </button>

        {/* Theme Toggle */}
        <ThemeToggle variant="ghost" />

        {/* Language Selector */}
        <LanguageSwitcher variant="ghost" />

        {/* Notifications Bell (real API data) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              const next = !showNotificationsPreview;
              closeAllMenus();
              setShowNotificationsPreview(next);
              if (next) loadNotificationsPreview();
            }}
            className="p-2 text-slate-600 hover:text-slate-950 hover:bg-slate-100 rounded-lg transition-colors relative cursor-pointer"
            title={t.nav.notifications}
            aria-label={t.nav.notifications}
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-emerald-700" />
            )}
          </button>

          {showNotificationsPreview && (
            <div className="absolute right-0 mt-2 w-80 bg-white rounded-xl shadow-xl border border-slate-200 p-3 z-50">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                <span className="text-xs font-semibold text-slate-950">
                  {t.nav.notifications}
                  {unreadCount > 0 ? ` (${unreadCount})` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowNotificationsPreview(false);
                    onNavigate('notifications');
                  }}
                  className="text-xs font-semibold text-emerald-900 hover:underline cursor-pointer"
                >
                  {t.common.viewAll}
                </button>
              </div>

              {loadingNotifs ? (
                <div className="py-6 flex items-center justify-center text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin" />
                </div>
              ) : notificationsPreview.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  {t.notifications.emptyTitle}
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {notificationsPreview.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        setShowNotificationsPreview(false);
                        onNavigate('notifications');
                      }}
                      className="w-full text-left py-2.5 px-1.5 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-xs truncate ${n.isRead ? 'font-medium text-slate-700' : 'font-semibold text-slate-950'}`}>
                          {n.title}
                        </span>
                        <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                          {formatShortTime(n.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{n.message}</p>
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setShowNotificationsPreview(false);
                  onNavigate('notifications');
                }}
                className="w-full mt-2 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg transition-colors text-center cursor-pointer"
              >
                {t.nav.goToNotifications}
              </button>
            </div>
          )}
        </div>

        {/* User Profile Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              const next = !showProfileMenu;
              closeAllMenus();
              setShowProfileMenu(next);
            }}
            className="flex items-center gap-1.5 p-1 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <div className="w-8 h-8 rounded-full bg-emerald-900 text-white font-semibold text-xs flex items-center justify-center">
              {displayName.slice(0, 2).toUpperCase()}
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:inline" />
          </button>

          {showProfileMenu && (
            <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-xl border border-slate-200 py-2 z-50">
              <div className="px-4 py-2 border-b border-slate-100">
                <p className="text-xs font-semibold text-slate-950 capitalize">{displayName}</p>
                <p className="text-[11px] text-slate-500 truncate">{user?.email}</p>
              </div>

              <div className="py-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileMenu(false);
                    onNavigate('settings');
                  }}
                  className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <User className="w-3.5 h-3.5 text-slate-400" />
                  <span>{t.nav.accountProfile}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileMenu(false);
                    onNavigate('support');
                  }}
                  className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <Shield className="w-3.5 h-3.5 text-slate-400" />
                  <span>{t.nav.helpSupport}</span>
                </button>
              </div>

              <div className="pt-1 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileMenu(false);
                    logout();
                  }}
                  className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-rose-700 hover:bg-rose-50 transition-colors font-medium cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5 text-rose-600" />
                  <span>{t.nav.signOut}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
