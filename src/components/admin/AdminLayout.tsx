/**
 * Novara Financial — Admin Console Layout Shell
 * Light editorial theme harmonized with the public site and customer portal.
 * Requires real staff authentication; zero demo personas or role switching.
 */

import React, { useState, useRef, useEffect } from 'react';
import {
  LogOut,
  ChevronRight,
  ChevronDown,
  ArrowLeft,
  Loader2,
} from 'lucide-react';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { AuthPanel, STAFF_ROLES } from '../auth/AuthPanel.tsx';
import { AdminSidebar, AdminDestination } from './AdminSidebar.tsx';
import { ThemeToggle } from '../common/ThemeToggle.tsx';
import { LanguageSwitcher, LANGUAGE_OPTIONS } from '../common/LanguageSwitcher.tsx';

interface AdminLayoutProps {
  currentDestination: AdminDestination;
  onNavigate: (dest: AdminDestination) => void;
  onSwitchToCustomerPlatform: () => void;
  onOpenDevExplorer: () => void;
  children: React.ReactNode;
}

const DESTINATION_LABELS: Record<AdminDestination, string> = {
  overview: 'Overview',
  customers: 'Customers',
  accounts: 'Accounts',
  cards: 'Cards',
  transfers: 'Transfers',
  ledger: 'General Ledger',
  compliance: 'Compliance & KYC',
  security: 'Security',
  staff: 'Staff & Roles',
  audit: 'Audit Trail',
  reports: 'Reports',
  'public-notices': 'Public Notices',
  'email-log': 'Email Log',
  support: 'Support',
};

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  COMPLIANCE_OFFICER: 'Compliance Officer',
  FINANCE_OPERATOR: 'Finance Operator',
  SUPPORT: 'Support',
  READ_ONLY_AUDITOR: 'Read-Only Auditor',
  INDIVIDUAL: 'Individual Customer',
  BUSINESS: 'Business Customer',
};

export const AdminLayout: React.FC<AdminLayoutProps> = ({
  currentDestination,
  onNavigate,
  onSwitchToCustomerPlatform,
  onOpenDevExplorer,
  children,
}) => {
  const { user, isLoading, logout, language } = useCustomerAuth();
  const activeLanguageLabel =
    LANGUAGE_OPTIONS.find((opt) => opt.code === language)?.label || 'English';
  const [collapsed, setCollapsed] = useState(false);
  const [isStaffMenuOpen, setIsStaffMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const isStaff = Boolean(user?.role && STAFF_ROLES.includes(user.role));

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsStaffMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsStaffMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const displayName = user?.email ? user.email.split('@')[0].replace(/[._]/g, ' ') : 'Signed out';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-900 selection:bg-emerald-100 selection:text-emerald-950">
      {/* Header */}
      <header className="h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200/80 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20 shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('overview')}
            className="flex items-center gap-2.5 shrink-0 cursor-pointer"
          >
            <div className="w-8 h-8 rounded-lg bg-emerald-900 flex items-center justify-center font-display font-semibold text-white text-base">
              N
            </div>
            <div className="text-left leading-tight">
              <span className="font-display font-semibold text-slate-950 text-base tracking-tight">
                Novara
              </span>
              <span className="hidden sm:inline text-xs text-slate-400 font-normal ml-2">
                Admin Console
              </span>
            </div>
          </button>

          {isStaff && (
            <div className="hidden md:flex items-center text-xs text-slate-400 pl-4 border-l border-slate-200 gap-1.5 min-w-0">
              <span>Admin</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
              <span className="text-slate-900 font-medium truncate">
                {DESTINATION_LABELS[currentDestination]}
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <LanguageSwitcher variant="bordered" />
          <ThemeToggle variant="bordered" />
          <button
            type="button"
            onClick={onSwitchToCustomerPlatform}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-950 border border-slate-200 hover:border-slate-300 bg-white rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-slate-500" />
            <span className="hidden sm:inline">Customer Portal</span>
          </button>

          {user && (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setIsStaffMenuOpen((prev) => !prev)}
                className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-slate-300 bg-white text-xs transition-colors cursor-pointer"
              >
                <div className="w-7 h-7 rounded-full bg-emerald-900 text-white font-semibold text-[11px] flex items-center justify-center shrink-0">
                  {displayName.slice(0, 2).toUpperCase()}
                </div>
                <div className="text-left hidden md:block leading-tight">
                  <div className="text-slate-900 font-medium capitalize truncate max-w-[130px]">
                    {displayName}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {ROLE_LABELS[user.role] || user.role}
                  </div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {isStaffMenuOpen && (
                <div className="absolute right-0 mt-2 w-60 bg-white border border-slate-200 rounded-xl shadow-xl py-2 z-50">
                  <div className="px-4 py-2 border-b border-slate-100">
                    <div className="text-xs font-semibold text-slate-950 capitalize truncate">
                      {displayName}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">{user.email}</div>
                    <div className="text-[11px] text-emerald-900 font-medium mt-1">
                      {ROLE_LABELS[user.role] || user.role}
                    </div>
                  </div>

                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        void logout();
                        setIsStaffMenuOpen(false);
                      }}
                      className="w-full text-left px-4 py-2 text-xs text-rose-700 hover:bg-rose-50 flex items-center gap-2 transition-colors font-medium cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Main Body */}
      {isLoading ? (
        <main className="flex-1 flex items-center justify-center p-6">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-900" />
        </main>
      ) : isStaff ? (
        <div className="flex-1 flex overflow-hidden">
          <AdminSidebar
            currentDestination={currentDestination}
            onNavigate={onNavigate}
            collapsed={collapsed}
            onToggleCollapse={() => setCollapsed((prev) => !prev)}
            userRole={user?.role}
            onOpenDevExplorer={onOpenDevExplorer}
          />

          <main className="flex-1 min-w-0 overflow-y-auto p-5 sm:p-6 lg:p-8">
            <div className="max-w-6xl mx-auto">{children}</div>
          </main>
        </div>
      ) : (
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 space-y-6 shadow-xs">
            <AuthPanel
              mode="staff"
              title="Staff sign in required"
              subtitle={
                user
                  ? `You are signed in as ${user.email} (${ROLE_LABELS[user.role] || user.role}), which does not have staff console access. Sign in with a staff account below.`
                  : 'Sign in with an authorized staff account to access the Novara Admin Console.'
              }
              footer={
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={onSwitchToCustomerPlatform}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-950 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Return to Customer Portal</span>
                  </button>
                  {user && (
                    <button
                      type="button"
                      onClick={() => void logout()}
                      className="text-xs font-medium text-rose-700 hover:text-rose-900 cursor-pointer"
                    >
                      Sign out
                    </button>
                  )}
                </div>
              }
            />
          </div>
        </main>
      )}

      {/* Footer */}
      <footer className="py-3.5 px-6 border-t border-slate-200/80 bg-white text-[11px] text-slate-500 shrink-0">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>Novara Financial — Operations & Governance Console</span>
          <div className="flex items-center gap-3 text-slate-400 shrink-0">
            <span>{user?.role ? ROLE_LABELS[user.role] || user.role : 'Not signed in'}</span>
            <span aria-hidden="true">·</span>
            <span>{activeLanguageLabel}</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
