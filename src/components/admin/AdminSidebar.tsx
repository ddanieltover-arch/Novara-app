/**
 * Novara Financial — Admin Console Navigation Sidebar
 * Clean light editorial shell with role-aware navigation.
 */

import React from 'react';
import {
  LayoutDashboard,
  Users,
  Wallet,
  ArrowRightLeft,
  BookOpen,
  ShieldCheck,
  ShieldAlert,
  UserCog,
  FileSearch,
  BarChart3,
  LifeBuoy,
  ChevronLeft,
  ChevronRight,
  Lock,
  Sliders,
  CreditCard,
  Globe,
  Mail,
} from 'lucide-react';
import { UserRole } from '@novara/shared';

export type AdminDestination =
  | 'overview'
  | 'customers'
  | 'accounts'
  | 'cards'
  | 'transfers'
  | 'ledger'
  | 'compliance'
  | 'security'
  | 'staff'
  | 'audit'
  | 'reports'
  | 'public-notices'
  | 'email-log'
  | 'support';

interface AdminSidebarProps {
  currentDestination: AdminDestination;
  onNavigate: (dest: AdminDestination) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  userRole?: UserRole | string;
  onOpenDevExplorer?: () => void;
}

interface NavItemConfig {
  id: AdminDestination;
  label: string;
  icon: React.ElementType;
  roles: string[];
  section: 'Operations' | 'Risk & Controls' | 'Insights';
}

const ALL_STAFF_ROLES = [
  'SUPER_ADMIN',
  'COMPLIANCE_OFFICER',
  'FINANCE_OPERATOR',
  'SUPPORT',
  'READ_ONLY_AUDITOR',
];

export const ADMIN_NAV_ITEMS: NavItemConfig[] = [
  {
    id: 'overview',
    label: 'Overview',
    icon: LayoutDashboard,
    roles: ALL_STAFF_ROLES,
    section: 'Operations',
  },
  {
    id: 'customers',
    label: 'Customers',
    icon: Users,
    roles: ['SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'SUPPORT', 'READ_ONLY_AUDITOR'],
    section: 'Operations',
  },
  {
    id: 'accounts',
    label: 'Accounts',
    icon: Wallet,
    roles: ALL_STAFF_ROLES,
    section: 'Operations',
  },
  {
    id: 'cards',
    label: 'Cards',
    icon: CreditCard,
    roles: ALL_STAFF_ROLES,
    section: 'Operations',
  },
  {
    id: 'transfers',
    label: 'Transfers',
    icon: ArrowRightLeft,
    roles: ALL_STAFF_ROLES,
    section: 'Operations',
  },
  {
    id: 'support',
    label: 'Support',
    icon: LifeBuoy,
    roles: ['SUPER_ADMIN', 'SUPPORT', 'READ_ONLY_AUDITOR'],
    section: 'Operations',
  },
  {
    id: 'ledger',
    label: 'General Ledger',
    icon: BookOpen,
    roles: ['SUPER_ADMIN', 'FINANCE_OPERATOR', 'READ_ONLY_AUDITOR'],
    section: 'Risk & Controls',
  },
  {
    id: 'compliance',
    label: 'Compliance & KYC',
    icon: ShieldCheck,
    roles: ['SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'READ_ONLY_AUDITOR'],
    section: 'Risk & Controls',
  },
  {
    id: 'security',
    label: 'Security',
    icon: ShieldAlert,
    roles: ['SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'READ_ONLY_AUDITOR'],
    section: 'Risk & Controls',
  },
  {
    id: 'staff',
    label: 'Staff & Roles',
    icon: UserCog,
    roles: ['SUPER_ADMIN', 'READ_ONLY_AUDITOR'],
    section: 'Risk & Controls',
  },
  {
    id: 'audit',
    label: 'Audit Trail',
    icon: FileSearch,
    roles: ['SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'FINANCE_OPERATOR', 'READ_ONLY_AUDITOR'],
    section: 'Insights',
  },
  {
    id: 'reports',
    label: 'Reports',
    icon: BarChart3,
    roles: ['SUPER_ADMIN', 'FINANCE_OPERATOR', 'COMPLIANCE_OFFICER', 'READ_ONLY_AUDITOR'],
    section: 'Insights',
  },
  {
    id: 'public-notices',
    label: 'Public Notices',
    icon: Globe,
    roles: ALL_STAFF_ROLES,
    section: 'Insights',
  },
  {
    id: 'email-log',
    label: 'Email Log',
    icon: Mail,
    roles: ALL_STAFF_ROLES,
    section: 'Insights',
  },
];

export function canAccessAdminDestination(role: string | undefined, dest: AdminDestination): boolean {
  if (!role) return false;
  const item = ADMIN_NAV_ITEMS.find((entry) => entry.id === dest);
  return item ? item.roles.includes(role) : false;
}

const SECTIONS: Array<NavItemConfig['section']> = ['Operations', 'Risk & Controls', 'Insights'];

export const AdminSidebar: React.FC<AdminSidebarProps> = ({
  currentDestination,
  onNavigate,
  collapsed,
  onToggleCollapse,
  userRole = '',
  onOpenDevExplorer,
}) => {
  return (
    <aside
      className={`bg-white border-r border-slate-200/80 transition-all duration-200 flex flex-col shrink-0 select-none ${
        collapsed ? 'w-[72px]' : 'w-60'
      }`}
    >
      <div className="flex-1 py-4 px-2.5 overflow-y-auto space-y-5">
        {SECTIONS.map((section) => {
          const items = ADMIN_NAV_ITEMS.filter((item) => item.section === section);
          return (
            <div key={section} className="space-y-0.5">
              {!collapsed && (
                <div className="px-3 pb-1.5 text-[11px] font-medium text-slate-400">
                  {section}
                </div>
              )}
              {items.map((item) => {
                const isPermitted = item.roles.includes(userRole);
                const isActive = currentDestination === item.id;
                const Icon = item.icon;

                if (!isPermitted) {
                  return (
                    <div
                      key={item.id}
                      title={`Restricted: requires ${item.roles.join(', ')}`}
                      className={`flex items-center px-3 py-2 rounded-lg text-[13px] text-slate-400 cursor-not-allowed opacity-60 ${
                        collapsed ? 'justify-center' : 'gap-2.5'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      {!collapsed && (
                        <>
                          <span className="truncate flex-1">{item.label}</span>
                          <Lock className="w-3 h-3 shrink-0 text-slate-400" />
                        </>
                      )}
                    </div>
                  );
                }

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    title={collapsed ? item.label : undefined}
                    className={`w-full flex items-center px-3 py-2 rounded-lg text-[13px] transition-colors cursor-pointer ${
                      collapsed ? 'justify-center' : 'gap-2.5'
                    } ${
                      isActive
                        ? 'bg-emerald-900 text-white font-medium'
                        : 'text-slate-600 hover:text-slate-950 hover:bg-slate-100/80 font-medium'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-emerald-100' : 'text-slate-400'
                      }`}
                    />
                    {!collapsed && <span className="truncate text-left">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>

      {/* Bottom utilities */}
      <div className="p-2.5 border-t border-slate-200/80 space-y-1">
        {onOpenDevExplorer && (
          <button
            type="button"
            onClick={onOpenDevExplorer}
            title="Architecture Inspector"
            className={`w-full flex items-center px-3 py-2 rounded-lg text-xs text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer ${
              collapsed ? 'justify-center' : 'gap-2.5'
            }`}
          >
            <Sliders className="w-3.5 h-3.5 shrink-0" />
            {!collapsed && <span className="truncate">Architecture Inspector</span>}
          </button>
        )}

        <button
          type="button"
          onClick={onToggleCollapse}
          className={`w-full flex items-center px-3 py-2 rounded-lg text-xs text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer ${
            collapsed ? 'justify-center' : 'gap-2.5'
          }`}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? (
            <ChevronRight className="w-4 h-4" />
          ) : (
            <>
              <ChevronLeft className="w-4 h-4 shrink-0" />
              <span>Collapse</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
};
