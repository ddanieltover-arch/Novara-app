/**
 * Novara Financial — Editorial Customer Platform Sidebar
 */

import React from 'react';
import {
  LayoutDashboard,
  Wallet,
  ArrowRightLeft,
  Receipt,
  CreditCard,
  Bitcoin,
  Users,
  FileText,
  Bell,
  HelpCircle,
  Settings,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Shield,
  ShieldCheck,
  ExternalLink,
} from 'lucide-react';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { useTranslation } from '../../i18n/translations.ts';

export type NavigationDestination =
  | 'overview'
  | 'kyc'
  | 'accounts'
  | 'transfers'
  | 'transactions'
  | 'cards'
  | 'crypto'
  | 'beneficiaries'
  | 'statements'
  | 'notifications'
  | 'support'
  | 'settings';

interface SidebarProps {
  currentDestination: NavigationDestination;
  onNavigate: (dest: NavigationDestination) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  unreadNotificationsCount?: number;
  onOpenDevExplorer?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentDestination,
  onNavigate,
  collapsed,
  onToggleCollapse,
  unreadNotificationsCount = 0,
  onOpenDevExplorer,
}) => {
  const { user, logout } = useCustomerAuth();
  const { t } = useTranslation();

  const navItems = [
    { id: 'overview', label: t.nav.overview, icon: LayoutDashboard },
    { id: 'kyc', label: t.nav.kyc, icon: ShieldCheck },
    { id: 'accounts', label: t.nav.accounts, icon: Wallet },
    { id: 'transfers', label: t.nav.transfers, icon: ArrowRightLeft },
    { id: 'transactions', label: t.nav.transactions, icon: Receipt },
    { id: 'cards', label: t.nav.cards, icon: CreditCard },
    { id: 'crypto', label: t.nav.crypto, icon: Bitcoin },
    { id: 'beneficiaries', label: t.nav.beneficiaries, icon: Users },
    { id: 'statements', label: t.nav.statements, icon: FileText },
    {
      id: 'notifications',
      label: t.nav.notifications,
      icon: Bell,
      count: unreadNotificationsCount > 0 ? unreadNotificationsCount : undefined,
    },
    { id: 'support', label: t.nav.support, icon: HelpCircle },
    { id: 'settings', label: t.nav.settings, icon: Settings },
  ] as const;

  const displayName = user?.email ? user.email.split('@')[0].replace(/[._]/g, ' ') : 'Member';

  return (
    <aside
      className={`relative flex flex-col bg-white border-r border-slate-200/90 transition-all duration-200 select-none z-30 ${
        collapsed ? 'w-[72px]' : 'w-60'
      }`}
    >
      {/* Brand Wordmark */}
      <div className="h-16 flex items-center px-5 border-b border-slate-200/80">
        <button
          type="button"
          onClick={() => onNavigate('overview')}
          className="font-display text-2xl font-medium tracking-tight text-slate-950 hover:text-emerald-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          title="Novara"
        >
          {collapsed ? 'N' : 'Novara'}
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 py-4 px-3 space-y-0.5 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentDestination === item.id;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id as NavigationDestination)}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer ${
                isActive
                  ? 'bg-emerald-50 text-emerald-950 font-semibold'
                  : 'text-slate-600 hover:text-slate-950 hover:bg-slate-50 font-medium'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  isActive ? 'text-emerald-800' : 'text-slate-400'
                }`}
                strokeWidth={isActive ? 2.1 : 1.8}
              />
              {!collapsed && (
                <span className="truncate flex-1 text-left">{item.label}</span>
              )}
              {!collapsed && (item as any).count !== undefined && (
                <span className="text-xs font-mono font-semibold text-emerald-900 tabular-nums">
                  {(item as any).count}
                </span>
              )}
              {!collapsed && (item as any).meta && (
                <span className="text-[11px] text-slate-400 font-normal">
                  {(item as any).meta}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Collapse Toggle */}
      <button
        type="button"
        onClick={onToggleCollapse}
        className="hidden md:flex absolute -right-3 top-20 w-6 h-6 rounded-full bg-white border border-slate-200 text-slate-500 items-center justify-center hover:text-slate-900 hover:border-slate-300 transition-colors cursor-pointer z-40"
        title={collapsed ? t.nav.expandSidebar : t.nav.collapseSidebar}
        aria-label={collapsed ? t.nav.expandSidebar : t.nav.collapseSidebar}
      >
        {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
      </button>

      {/* Member Profile & Sign Out */}
      <div className="p-3.5 border-t border-slate-200/80 bg-slate-50/60">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-emerald-900 flex items-center justify-center font-semibold text-white text-xs shrink-0">
            {displayName.slice(0, 2).toUpperCase()}
          </div>
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate capitalize">{displayName}</p>
              <p className="text-[11px] text-slate-500 truncate">{user?.market || 'US'} · {user?.role || 'INDIVIDUAL'}</p>
            </div>
          )}
          {!collapsed && (
            <button
              type="button"
              onClick={() => logout()}
              title={t.nav.signOut}
              aria-label={t.nav.signOut}
              className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-slate-200/60 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
};
