/**
 * Novara Financial — Editorial Mobile Navigation Drawer
 */

import React from 'react';
import {
  X,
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
  LogOut,
  Shield,
  ShieldCheck,
  ExternalLink,
} from 'lucide-react';
import { NavigationDestination } from './Sidebar.tsx';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { useTranslation } from '../../i18n/translations.ts';

interface MobileNavProps {
  isOpen: boolean;
  onClose: () => void;
  currentDestination: NavigationDestination;
  onNavigate: (dest: NavigationDestination) => void;
  unreadCount?: number;
  onOpenDevExplorer?: () => void;
}

export const MobileNav: React.FC<MobileNavProps> = ({
  isOpen,
  onClose,
  currentDestination,
  onNavigate,
  unreadCount = 0,
  onOpenDevExplorer,
}) => {
  const { user, logout } = useCustomerAuth();
  const { t } = useTranslation();

  if (!isOpen) return null;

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
      count: unreadCount > 0 ? unreadCount : undefined,
    },
    { id: 'support', label: t.nav.support, icon: HelpCircle },
    { id: 'settings', label: t.nav.settings, icon: Settings },
  ] as const;

  const displayName = user?.email ? user.email.split('@')[0].replace(/[._]/g, ' ') : 'Member';

  return (
    <div className="fixed inset-0 z-50 md:hidden flex">
      <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs" onClick={onClose} />

      <div className="relative w-4/5 max-w-xs bg-white border-r border-slate-200 flex flex-col z-50 text-slate-900 h-full shadow-2xl">
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200/80">
          <span className="font-display text-2xl font-medium tracking-tight text-slate-950">
            Novara
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentDestination === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id as NavigationDestination);
                  onClose();
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-emerald-50 text-emerald-950 font-semibold'
                    : 'text-slate-600 hover:text-slate-950 hover:bg-slate-50 font-medium'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-emerald-800' : 'text-slate-400'}`} />
                <span className="flex-1 text-left">{item.label}</span>
                {(item as any).count !== undefined && (
                  <span className="text-xs font-mono font-semibold text-emerald-900 tabular-nums">
                    {(item as any).count}
                  </span>
                )}
                {(item as any).meta && (
                  <span className="text-[11px] text-slate-400">{(item as any).meta}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200/80 bg-slate-50/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-emerald-900 text-white font-semibold text-xs flex items-center justify-center">
              {displayName.slice(0, 2).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold truncate capitalize text-slate-900">{displayName}</p>
              <p className="text-[11px] text-slate-500 truncate">{user?.market || 'US'} · {user?.role || 'INDIVIDUAL'}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                logout();
                onClose();
              }}
              aria-label={t.nav.signOut}
              className="p-1.5 text-slate-400 hover:text-rose-700 rounded-lg cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
