/**
 * Novara Financial — Enterprise Administration Service
 * Stage 2, Prompt 10
 *
 * Implements administrative data aggregation, executive metrics,
 * customer and staff inspection, compliance reviews, and multi-source
 * forensic audit log querying with strict role separation.
 */

import { authStore } from '../auth/auth-store.service.ts';
import { customerAccountRepository } from '../accounts/customer-account.repository.ts';
import { transferRepository } from '../transfers/transfer.repository.ts';
import { ledgerService } from '../ledger/ledger.service.ts';
import { ledgerProvisioningService } from '../accounts/ledger-provisioning.service.ts';
import { onboardingStore } from '../onboarding/onboarding-store.service.ts';
import { onboardingService } from '../onboarding/onboarding.service.ts';
import { databaseService } from '@novara/database';
import { UserRole } from '@novara/shared';
import Decimal from 'decimal.js';

export interface AdminExecutiveMetrics {
  overview: {
    totalCustomers: number;
    individualCustomers: number;
    businessCustomers: number;
    totalStaff: number;
    activeAccounts: number;
    pendingAccounts: number;
    restrictedAccounts: number;
    suspendedAccounts: number;
    closedAccounts: number;
    totalTransfers: number;
    pendingApplications: number;
  };
  financialOperations: {
    // Currencies are strictly separated without cross-currency addition
    volumeByCurrency: {
      USD: string;
      BRL: string;
      XAF: string;
    };
    transfersByStatus: {
      INITIATED: number;
      PROCESSING: number;
      COMPLETED: number;
      FAILED: number;
      REJECTED: number;
    };
    ledgerIntegrity: {
      USD: { isBalanced: boolean; netDelta: string; totalDebits: string; totalCredits: string };
      BRL: { isBalanced: boolean; netDelta: string; totalDebits: string; totalCredits: string };
      XAF: { isBalanced: boolean; netDelta: string; totalDebits: string; totalCredits: string };
      allCurrenciesBalanced: boolean;
    };
  };
  security: {
    totalSecurityEvents: number;
    activeSessions: number;
  };
}

export interface AdminCustomerSummary {
  id: string;
  email: string;
  role: 'INDIVIDUAL' | 'BUSINESS';
  status: string;
  market: string;
  isEmailVerified: boolean;
  registeredAt: string;
  accountsCount: number;
  kycStatus: 'NOT_STARTED' | 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
  kycTier?: string;
  accounts: Array<{
    id: string;
    accountNumber: string;
    currency: string;
    status: string;
    balance: string;
  }>;
}

export interface AdminStaffMember {
  id: string;
  email: string;
  role: UserRole;
  status: string;
  market: string;
  isEmailVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  permissions: string[];
}

export interface AdminAuditLogEntry {
  id: string;
  source: 'ACCOUNT' | 'TRANSFER' | 'SECURITY' | 'LEDGER';
  actorId: string;
  action: string;
  resource: string;
  reason?: string;
  metadata?: Record<string, any>;
  timestamp: string;
}

export class AdminService {
  /**
   * Get consolidated executive overview metrics
   */
  public async getExecutiveMetrics(): Promise<AdminExecutiveMetrics> {
    const allUsers = await authStore.getAllUsers();
    const customers = allUsers.filter((u) => u.role === 'INDIVIDUAL' || u.role === 'BUSINESS');
    const individuals = customers.filter((u) => u.role === 'INDIVIDUAL');
    const businesses = customers.filter((u) => u.role === 'BUSINESS');
    const staff = allUsers.filter((u) => u.role !== 'INDIVIDUAL' && u.role !== 'BUSINESS');

    const accounts = await customerAccountRepository.list();
    const activeAccounts = accounts.filter((a) => a.status === 'ACTIVE').length;
    const pendingAccounts = accounts.filter((a) => a.status === 'PENDING_ACTIVATION').length;
    const restrictedAccounts = accounts.filter((a) => a.status === 'RESTRICTED').length;
    const suspendedAccounts = accounts.filter((a) => a.status === 'SUSPENDED').length;
    const closedAccounts = accounts.filter((a) => a.status === 'CLOSED').length;

    const transfers = await transferRepository.list();
    const transfersByStatus = {
      INITIATED: transfers.filter((t) => t.status === 'INITIATED').length,
      PROCESSING: transfers.filter((t) => t.status === 'PROCESSING').length,
      COMPLETED: transfers.filter((t) => t.status === 'COMPLETED').length,
      FAILED: transfers.filter((t) => t.status === 'FAILED').length,
      REJECTED: transfers.filter((t) => t.status === 'REJECTED').length,
    };

    // Calculate volume strictly per currency without cross-currency addition
    const volumeByCurrency = {
      USD: '0.0000',
      BRL: '0.0000',
      XAF: '0',
    };

    let usdSum = new Decimal(0);
    let brlSum = new Decimal(0);
    let xafSum = new Decimal(0);

    for (const t of transfers) {
      if (t.status === 'COMPLETED') {
        const amt = new Decimal(t.amount);
        if (t.currency === 'USD') usdSum = usdSum.plus(amt);
        else if (t.currency === 'BRL') brlSum = brlSum.plus(amt);
        else if (t.currency === 'XAF') xafSum = xafSum.plus(amt);
      }
    }

    volumeByCurrency.USD = usdSum.toFixed(4);
    volumeByCurrency.BRL = brlSum.toFixed(4);
    volumeByCurrency.XAF = xafSum.toFixed(0);

    // Ledger integrity trial balances
    const usdTrial = ledgerService.getTrialBalance('USD');
    const brlTrial = ledgerService.getTrialBalance('BRL');
    const xafTrial = ledgerService.getTrialBalance('XAF');

    const allCurrenciesBalanced = usdTrial.isBalanced && brlTrial.isBalanced && xafTrial.isBalanced;

    const allApps = await onboardingStore.getAllApplications();
    const pendingApps = allApps.filter((a) => a.status === 'SUBMITTED' || a.status === 'UNDER_REVIEW').length;

    const securityEvents = authStore.getSecurityEvents(100);
    const activeSessions = authStore.getTotalActiveSessions();

    return {
      overview: {
        totalCustomers: customers.length,
        individualCustomers: individuals.length,
        businessCustomers: businesses.length,
        totalStaff: staff.length,
        activeAccounts,
        pendingAccounts,
        restrictedAccounts,
        suspendedAccounts,
        closedAccounts,
        totalTransfers: transfers.length,
        pendingApplications: pendingApps,
      },
      financialOperations: {
        volumeByCurrency,
        transfersByStatus,
        ledgerIntegrity: {
          USD: {
            isBalanced: usdTrial.isBalanced,
            netDelta: usdTrial.netDelta,
            totalDebits: usdTrial.totalDebits,
            totalCredits: usdTrial.totalCredits,
          },
          BRL: {
            isBalanced: brlTrial.isBalanced,
            netDelta: brlTrial.netDelta,
            totalDebits: brlTrial.totalDebits,
            totalCredits: brlTrial.totalCredits,
          },
          XAF: {
            isBalanced: xafTrial.isBalanced,
            netDelta: xafTrial.netDelta,
            totalDebits: xafTrial.totalDebits,
            totalCredits: xafTrial.totalCredits,
          },
          allCurrenciesBalanced,
        },
      },
      security: {
        totalSecurityEvents: securityEvents.length,
        activeSessions,
      },
    };
  }

  /**
   * List all registered customers with account summaries and KYC states
   */
  public async listCustomers(filter?: {
    search?: string;
    role?: string;
    status?: string;
    market?: string;
  }): Promise<AdminCustomerSummary[]> {
    const allUsers = await authStore.getAllUsers();
    let customers = allUsers.filter((u) => u.role === 'INDIVIDUAL' || u.role === 'BUSINESS');

    if (filter?.role && filter.role !== 'ALL') {
      customers = customers.filter((c) => c.role === filter.role);
    }
    if (filter?.status && filter.status !== 'ALL') {
      customers = customers.filter((c) => c.status === filter.status);
    }
    if (filter?.market && filter.market !== 'ALL') {
      customers = customers.filter((c) => c.market === filter.market);
    }
    if (filter?.search) {
      const q = filter.search.toLowerCase().trim();
      customers = customers.filter(
        (c) => c.email.toLowerCase().includes(q) || c.id.toLowerCase().includes(q),
      );
    }

    const summaries: AdminCustomerSummary[] = [];

    for (const c of customers) {
      const userAccounts = await customerAccountRepository.findByCustomerId(c.id);
      const app = onboardingStore.findActiveApplicationByUserId(c.id);

      const accountsSummary = [];
      for (const acc of userAccounts) {
        const bal = await ledgerProvisioningService.getDerivedBalance(acc.ledgerAccountId);
        accountsSummary.push({
          id: acc.id,
          accountNumber: acc.accountNumber,
          currency: acc.currency,
          status: acc.status,
          balance: bal.netBalance,
        });
      }

      summaries.push({
        id: c.id,
        email: c.email,
        role: c.role as any,
        status: c.status,
        market: c.market,
        isEmailVerified: c.isEmailVerified,
        registeredAt: c.createdAt ? new Date(c.createdAt).toISOString() : new Date().toISOString(),
        accountsCount: userAccounts.length,
        kycStatus: (app?.status as any) || 'NOT_STARTED',
        kycTier: app?.targetTier || undefined,
        accounts: accountsSummary,
      });
    }

    return summaries;
  }

  /**
   * Get complete customer details for administrative inspection
   */
  public async getCustomerById(customerId: string): Promise<any> {
    const user = authStore.findUserById(customerId);
    if (!user) {
      throw new Error(`Customer '${customerId}' was not found.`);
    }

    const accounts = await customerAccountRepository.findByCustomerId(customerId);
    const enrichedAccounts = [];
    for (const acc of accounts) {
      const bal = await ledgerProvisioningService.getDerivedBalance(acc.ledgerAccountId);
      const history = await customerAccountRepository.getStatusHistory(acc.id);
      enrichedAccounts.push({
        ...acc,
        balance: bal,
        statusHistory: history,
      });
    }

    const app = onboardingStore.findActiveApplicationByUserId(customerId);
    const appHistory = app ? onboardingStore.getHistoryForApplication(app.id) : [];
    const transfers = await transferRepository.list({ customerId });

    return {
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        status: user.status,
        market: user.market,
        isEmailVerified: user.isEmailVerified,
        createdAt: user.createdAt,
        lastLoginAt: user.lastLoginAt,
      },
      accounts: enrichedAccounts,
      onboarding: app ? { ...app, history: appHistory } : null,
      recentTransfers: transfers.slice(0, 10),
    };
  }

  /**
   * List staff members and role assignments
   */
  public async listStaff(): Promise<AdminStaffMember[]> {
    const allUsers = await authStore.getAllUsers();
    const staff = allUsers.filter((u) => u.role !== 'INDIVIDUAL' && u.role !== 'BUSINESS');

    const rolePermissions: Record<string, string[]> = {
      SUPER_ADMIN: [
        'MANAGE_ALL_ACCOUNTS',
        'LIFECYCLE_MUTATION',
        'COMPLIANCE_REVIEW',
        'LEDGER_REVERSAL',
        'POST_JOURNAL_ENTRY',
        'MANAGE_STAFF',
        'VIEW_AUDIT_LOGS',
        'VIEW_SECURITY_METRICS',
      ],
      COMPLIANCE_OFFICER: [
        'COMPLIANCE_REVIEW',
        'RESTRICT_ACCOUNT',
        'LIFT_RESTRICTION',
        'SUSPEND_ACCOUNT',
        'UNSUSPEND_ACCOUNT',
        'VIEW_AUDIT_LOGS',
        'VIEW_CUSTOMER_PROFILES',
      ],
      FINANCE_OPERATOR: [
        'POST_JOURNAL_ENTRY',
        'REVERSE_JOURNAL_ENTRY',
        'ACTIVATE_ACCOUNT',
        'SUSPEND_ACCOUNT',
        'UNSUSPEND_ACCOUNT',
        'TRIAL_BALANCE_REPORT',
      ],
      SUPPORT: [
        'READ_CUSTOMER_ACCOUNTS',
        'READ_CUSTOMER_TRANSFERS',
        'READ_CUSTOMER_PROFILES',
        'SUPPORT_TICKET_MANAGEMENT',
      ],
      READ_ONLY_AUDITOR: [
        'AUDIT_LEDGER_READ',
        'AUDIT_ACCOUNTS_READ',
        'AUDIT_TRANSFERS_READ',
        'AUDIT_LOGS_READ',
        'AUDIT_TRIAL_BALANCE_READ',
        'MUTATIONS_STRICTLY_PROHIBITED',
      ],
    };

    return staff.map((s) => ({
      id: s.id,
      email: s.email,
      role: s.role,
      status: s.status,
      market: s.market,
      isEmailVerified: s.isEmailVerified,
      lastLoginAt: s.lastLoginAt ? new Date(s.lastLoginAt).toISOString() : null,
      createdAt: s.createdAt ? new Date(s.createdAt).toISOString() : new Date().toISOString(),
      permissions: rolePermissions[s.role] || [],
    }));
  }

  /**
   * Multi-source forensic audit log query
   */
  public async listAuditLogs(filter?: {
    actor?: string;
    action?: string;
    source?: string;
    limit?: number;
  }): Promise<AdminAuditLogEntry[]> {
    const limit = filter?.limit || 50;
    const entries: AdminAuditLogEntry[] = [];

    // 1. Account audit events
    const accountEvents = await customerAccountRepository.getAuditEvents(undefined, limit);
    for (const e of accountEvents) {
      entries.push({
        id: e.id,
        source: 'ACCOUNT',
        actorId: e.actorId,
        action: e.action,
        resource: `Account: ${e.accountId}`,
        reason: e.reason ?? undefined,
        metadata: (e.metadata as any) ?? undefined,
        timestamp: e.timestamp,
      });
    }

    // 2. Transfer audit events
    const transferEvents = await transferRepository.getAuditEvents(undefined, limit);
    for (const e of transferEvents) {
      entries.push({
        id: e.id,
        source: 'TRANSFER',
        actorId: e.actorId,
        action: e.action,
        resource: `Transfer: ${e.transferId}`,
        reason: e.reason ?? undefined,
        metadata: (e.metadata as any) ?? undefined,
        timestamp: e.timestamp,
      });
    }

    // 3. Security events
    const secEvents = authStore.getSecurityEvents(limit);
    for (const s of secEvents) {
      entries.push({
        id: s.id,
        source: 'SECURITY',
        actorId: s.userId || 'ANONYMOUS',
        action: s.eventType,
        resource: s.email || 'unknown',
        reason: (s.details as any)?.reason ? String((s.details as any).reason) : undefined,
        metadata: { ipAddress: s.ipAddress, userAgent: s.userAgent, details: s.details },
        timestamp: s.createdAt ? new Date(s.createdAt).toISOString() : new Date().toISOString(),
      });
    }

    // 4. Ledger & Compliance audit logs
    const ledgerLogs = ledgerService.getAuditHistory({ limit });
    for (const l of ledgerLogs) {
      entries.push({
        id: l.id,
        source: 'LEDGER',
        actorId: l.actorId || 'SYSTEM',
        action: l.action,
        resource: l.resource,
        reason: (l.metadata as any)?.reason ? String((l.metadata as any).reason) : undefined,
        metadata: (l.metadata as any) ?? undefined,
        timestamp: l.createdAt ? new Date(l.createdAt).toISOString() : new Date().toISOString(),
      });
    }

    // Also include persisted database audit logs when PostgreSQL is connected
    if (databaseService.connectionState) {
      try {
        const dbLogs = await databaseService.prisma.auditLog.findMany({
          take: limit,
          orderBy: { createdAt: 'desc' },
        });
        const existingIds = new Set(entries.map((e) => e.id));
        for (const dl of dbLogs) {
          if (!existingIds.has(dl.id)) {
            entries.push({
              id: dl.id,
              source: 'LEDGER',
              actorId: dl.actorId || (dl.metadata as any)?.rawActorId || 'SYSTEM',
              action: dl.action,
              resource: dl.resource,
              reason: (dl.metadata as any)?.reason ? String((dl.metadata as any).reason) : undefined,
              metadata: (dl.metadata as any) ?? undefined,
              timestamp: dl.createdAt.toISOString(),
            });
            existingIds.add(dl.id);
          }
        }
      } catch {
        // Fallback gracefully to in-memory ledger logs if database query fails
      }
    }

    // Sort descending by timestamp
    entries.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    let filtered = entries;
    if (filter?.source && filter.source !== 'ALL') {
      filtered = filtered.filter((e) => e.source === filter.source);
    }
    if (filter?.action) {
      filtered = filtered.filter((e) => e.action.toLowerCase().includes(filter.action!.toLowerCase()));
    }
    if (filter?.actor) {
      filtered = filtered.filter((e) => e.actorId.toLowerCase().includes(filter.actor!.toLowerCase()));
    }

    return filtered.slice(0, limit);
  }

  /**
   * List onboarding applications for compliance workspace
   */
  public async listComplianceApplications(): Promise<any[]> {
    const allApps = await onboardingStore.getAllApplications();
    return allApps.map((app) => {
      const user = authStore.findUserById(app.userId);
      const history = onboardingStore.getHistoryForApplication(app.id);
      const docs = onboardingStore.getSimulatedDocumentsForApplication(app.id);
      const sanitizedDraft = (() => {
        if (!app.profileDraft || typeof app.profileDraft !== 'object') return app.profileDraft;
        const draft = { ...(app.profileDraft as Record<string, any>) };
        if (draft.kycFiles && typeof draft.kycFiles === 'object') {
          const cleanFiles: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(draft.kycFiles)) {
            if (v && typeof v === 'object') {
              const { storedName: _ignored, ...rest } = v as Record<string, unknown>;
              cleanFiles[k] = rest;
            }
          }
          draft.kycFiles = cleanFiles;
        }
        return draft;
      })();
      return {
        ...app,
        profileDraft: sanitizedDraft,
        userEmail: user?.email || 'unknown@novara.dev',
        userMarket: user?.market || app.market,
        history,
        documents: docs,
      };
    });
  }

  /**
   * Review application using existing OnboardingService
   */
  public async reviewApplication(
    applicationId: string,
    actorId: string,
    actorRole: string,
    decision: 'APPROVE' | 'REJECT' | 'REQUEST_ADDITIONAL_INFO',
    reviewNotes: string,
    rejectionReason?: string,
    approvedTier?: 'TIER_1_BASIC' | 'TIER_2_ENHANCED' | 'TIER_3_FULL',
  ): Promise<any> {
    return onboardingService.reviewApplication(applicationId, actorId, actorRole, {
      decision,
      reviewNotes,
      rejectionReason,
      approvedTier,
    });
  }
}

export const adminService = new AdminService();

