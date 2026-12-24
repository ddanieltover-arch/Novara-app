/**
 * Novara Financial — Customer Application Layout Shell
 * Harmonized with the light editorial design system of the public website.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { Bell, X, ArrowLeft, Loader2 } from 'lucide-react';
import { Sidebar, NavigationDestination } from './Sidebar.tsx';
import { TopNav } from './TopNav.tsx';
import { MobileNav } from './MobileNav.tsx';
import { AuthPanel } from '../auth/AuthPanel.tsx';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { useTranslation } from '../../i18n/translations.ts';
import { subscribeSyncEvents, SyncEventPayload } from '../../utils/liveSync.ts';
import { QuickActionWidget } from '../dashboard/QuickActionWidget.tsx';
import { ThemeToggle } from '../common/ThemeToggle.tsx';
import { LanguageSwitcher } from '../common/LanguageSwitcher.tsx';

interface CustomerLayoutProps {
  currentDestination: NavigationDestination;
  onNavigate: (dest: NavigationDestination) => void;
  children: React.ReactNode;
  onOpenDevExplorer?: () => void;
  onSwitchToAdminPortal?: () => void;
  onBackToWebsite?: () => void;
  onSearchSelectAccount?: (accountNumber: string) => void;
  onSearchSelectTransfer?: (reference: string) => void;
  onSearchSelectBeneficiary?: (accountNumber: string, currency?: string, name?: string) => void;
}

export const CustomerLayout: React.FC<CustomerLayoutProps> = ({
  currentDestination,
  onNavigate,
  children,
  onOpenDevExplorer,
  onSwitchToAdminPortal,
  onBackToWebsite,
  onSearchSelectAccount,
  onSearchSelectTransfer,
  onSearchSelectBeneficiary,
}) => {
  const { apiClient, user, token, isLoading, refreshUserProfile } = useCustomerAuth();
  const { t } = useTranslation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [liveNotice, setLiveNotice] = useState<SyncEventPayload | null>(null);

  const loadUnreadCount = useCallback(async () => {
    if (!user || !token) return;
    try {
      const res = await apiClient.getUnreadNotificationCount();
      if (res.success && res.data) {
        setUnreadCount(res.data.unreadCount);
      }
    } catch {
      // Keep previous count on transient errors
    }
  }, [apiClient, user, token]);

  useEffect(() => {
    if (!user || !token) {
      setUnreadCount(0);
      setLiveNotice(null);
      return;
    }

    loadUnreadCount();
    const interval = window.setInterval(loadUnreadCount, 10000);
    const onFocus = () => {
      loadUnreadCount();
    };
    window.addEventListener('focus', onFocus);

    const unsubscribe = subscribeSyncEvents((evt) => {
      const matchesUser = !evt.targetCustomerId || evt.targetCustomerId === user.id;
      if (matchesUser) {
        loadUnreadCount();
        if (evt.type === 'COMPLIANCE_UPDATED') {
          refreshUserProfile();
        }
        if (evt.summary) {
          setLiveNotice(evt);
        }
      }
    });

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      unsubscribe();
    };
  }, [loadUnreadCount, user?.id, token, currentDestination, refreshUserProfile]);

  const handleOpenLiveNotice = () => {
    if (!liveNotice) return;
    if (liveNotice.type === 'SUPPORT_UPDATED') {
      onNavigate('support');
    } else if (liveNotice.type === 'CARD_UPDATED') {
      onNavigate('cards');
    } else if (liveNotice.type === 'ACCOUNT_UPDATED' || liveNotice.type === 'BALANCE_ADJUSTED') {
      onNavigate('accounts');
    } else {
      onNavigate('notifications');
    }
    setLiveNotice(null);
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <Loader2 className="w-6 h-6 animate-spin text-emerald-900" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-900">
        <header className="h-16 bg-white border-b border-slate-200/80 px-5 sm:px-8 flex items-center justify-between">
          <button
            type="button"
            onClick={onBackToWebsite}
            className="font-display text-2xl font-medium tracking-tight text-slate-950 hover:text-emerald-900 transition-colors cursor-pointer"
          >
            Novara
          </button>
          <div className="flex items-center gap-2 shrink-0">
            <LanguageSwitcher variant="ghost" />
            <ThemeToggle variant="ghost" />
          </div>
        </header>
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8 shadow-xs">
            <AuthPanel
              mode="customer"
              title="Sign in to Novara"
              subtitle="Access your accounts, transfers, cards, and statements with your account credentials."
              footer={
                onBackToWebsite ? (
                  <div className="pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={onBackToWebsite}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-950 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Back to website</span>
                    </button>
                  </div>
                ) : undefined
              }
            />
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-900 selection:bg-emerald-100 selection:text-emerald-950">
      <div className="flex-1 flex overflow-hidden">
        {/* Desktop Sidebar */}
        <div className="hidden md:flex shrink-0">
          <Sidebar
            currentDestination={currentDestination}
            onNavigate={onNavigate}
            collapsed={collapsed}
            onToggleCollapse={() => setCollapsed(!collapsed)}
            unreadNotificationsCount={unreadCount}
          />
        </div>

        {/* Mobile Navigation Drawer */}
        <MobileNav
          isOpen={mobileNavOpen}
          onClose={() => setMobileNavOpen(false)}
          currentDestination={currentDestination}
          onNavigate={onNavigate}
          unreadCount={unreadCount}
        />

        {/* Content Body */}
        <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
          <TopNav
            currentDestination={currentDestination}
            onNavigate={onNavigate}
            onOpenMobileNav={() => setMobileNavOpen(true)}
            unreadCount={unreadCount}
            onSelectAccountResult={onSearchSelectAccount}
            onSelectTransferResult={onSearchSelectTransfer}
            onSelectBeneficiaryResult={onSearchSelectBeneficiary}
          />

          <main className="flex-1 p-5 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
            {liveNotice && (
              <div className="mb-5 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-4 text-xs text-emerald-950">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Bell className="w-4 h-4 text-emerald-800 shrink-0" />
                  <span className="truncate font-medium">{liveNotice.summary}</span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={handleOpenLiveNotice}
                    className="font-semibold text-emerald-900 hover:underline whitespace-nowrap cursor-pointer"
                  >
                    {t.cards.viewUpdate}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLiveNotice(null)}
                    aria-label={t.cards.dismissNotice}
                    className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
            {children}
          </main>

          {/* Platform Footer */}
          <footer className="py-4 px-6 pb-20 sm:pb-4 sm:pr-48 border-t border-slate-200/80 text-[11px] text-slate-500 bg-white">
            <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
              <span>{t.common.footerNotice}</span>
              <div className="flex items-center gap-3 text-slate-400 shrink-0">
                <span>{t.common.footerRight1}</span>
                <span aria-hidden="true">·</span>
                <span>{t.common.footerRight2}</span>
                {onBackToWebsite && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={onBackToWebsite}
                      className="text-slate-600 hover:text-emerald-900 font-medium underline underline-offset-2 transition-colors cursor-pointer"
                    >
                      Novara.com
                    </button>
                  </>
                )}
              </div>
            </div>
          </footer>
        </div>
      </div>

      {/* Floating Quick Action Widget (Currency Conversion & Swift Transfers) */}
      <QuickActionWidget onNavigate={onNavigate} />
    </div>
  );
};
