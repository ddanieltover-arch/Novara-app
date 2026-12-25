/**
 * Novara Financial — Enterprise Administration Service
 * Stage 2, Prompt 10
 *
 * Implements administrative data aggregation, executive metrics,
 * customer and staff inspection, compliance reviews, and multi-source
 * forensic audit log querying with strict role separation.
 */

import crypto from 'node:crypto';
import { authStore } from '../auth/auth-store.service.ts';
import {
  customerAccountRepository,
  inMemoryCustomerAccountRepository,
} from '../accounts/customer-account.repository.ts';
import { transferRepository } from '../transfers/transfer.repository.ts';
import { ledgerService } from '../ledger/ledger.service.ts';
import { ledgerProvisioningService } from '../accounts/ledger-provisioning.service.ts';
import { onboardingStore } from '../onboarding/onboarding-store.service.ts';
import { onboardingService } from '../onboarding/onboarding.service.ts';
import { databaseService } from '@novara/database';
import { UserRole } from '@novara/shared';
import Decimal from 'decimal.js';

export class AdminCustomerError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, message: string, code = 'ADMIN_CUSTOMER_ERROR') {
    super(message);
    this.name = 'AdminCustomerError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface UpdateAdminCustomerInput {
  email?: string;
  role?: 'INDIVIDUAL' | 'BUSINESS';
  market?: 'US' | 'BR' | 'CM';
  status?: 'ACTIVE' | 'PENDING_VERIFICATION' | 'SUSPENDED' | 'DEACTIVATED';
  isEmailVerified?: boolean;
}

const ALLOWED_CUSTOMER_ROLES = new Set(['INDIVIDUAL', 'BUSINESS']);
const ALLOWED_CUSTOMER_MARKETS = new Set(['US', 'BR', 'CM']);
const ALLOWED_CUSTOMER_STATUSES = new Set([
  'ACTIVE',
  'PENDING_VERIFICATION',
  'SUSPENDED',
  'DEACTIVATED',
]);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
    let totalSecurityEvents = securityEvents.length;
    let activeSessions = authStore.getTotalActiveSessions();

    if (databaseService.connectionState) {
      try {
        const [dbSecurityEventCount, dbActiveSessionCount] = await Promise.all([
          databaseService.prisma.loginSecurityEvent.count(),
          databaseService.prisma.session.count({
            where: {
              isRevoked: false,
              expiresAt: { gt: new Date() },
            },
          }),
        ]);
        totalSecurityEvents = Math.max(dbSecurityEventCount, totalSecurityEvents);
        activeSessions = dbActiveSessionCount;
      } catch {
        // Fallback gracefully to in-memory security telemetry
      }
    }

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
        totalSecurityEvents,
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
    await onboardingStore.getAllApplications();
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
    await authStore.getAllUsers();
    await onboardingStore.getAllApplications();
    const user = authStore.findUserById(customerId);
    if (!user) {
      throw new AdminCustomerError(
        404,
        `Customer '${customerId}' was not found.`,
        'CUSTOMER_NOT_FOUND',
      );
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
   * Update a customer's profile fields (email, type, market, status, verification state).
   * Strictly limited to INDIVIDUAL/BUSINESS customer records; blocks staff/self edits and role escalation.
   */
  public async updateCustomer(
    customerId: string,
    updates: UpdateAdminCustomerInput,
    actorId: string,
  ): Promise<AdminCustomerSummary> {
    await authStore.getAllUsers();
    const existing = authStore.findUserById(customerId);
    if (!existing) {
      throw new AdminCustomerError(404, `Customer '${customerId}' was not found.`, 'CUSTOMER_NOT_FOUND');
    }

    if (customerId === actorId) {
      throw new AdminCustomerError(
        403,
        'You cannot modify your own account from the customer directory.',
        'SELF_EDIT_FORBIDDEN',
      );
    }

    if (!ALLOWED_CUSTOMER_ROLES.has(existing.role)) {
      throw new AdminCustomerError(
        403,
        'Staff accounts cannot be edited through the customer directory.',
        'STAFF_EDIT_FORBIDDEN',
      );
    }

    const sanitized: Partial<{
      email: string;
      role: 'INDIVIDUAL' | 'BUSINESS';
      market: string;
      status: 'ACTIVE' | 'PENDING_VERIFICATION' | 'SUSPENDED' | 'DEACTIVATED';
      isEmailVerified: boolean;
    }> = {};
    const changedFields: Record<string, { from: unknown; to: unknown }> = {};

    if (updates.email !== undefined) {
      if (typeof updates.email !== 'string') {
        throw new AdminCustomerError(400, 'Email must be a valid string.', 'VALIDATION_ERROR');
      }
      const normalizedEmail = updates.email.trim().toLowerCase();
      if (!normalizedEmail || normalizedEmail.length > 254 || !EMAIL_PATTERN.test(normalizedEmail)) {
        throw new AdminCustomerError(400, 'Please enter a valid email address.', 'VALIDATION_ERROR');
      }
      if (normalizedEmail !== existing.email.toLowerCase()) {
        const conflict = await authStore.findUserByEmailAsync(normalizedEmail);
        if (conflict && conflict.id !== customerId) {
          throw new AdminCustomerError(
            409,
            `Another account is already registered with '${normalizedEmail}'.`,
            'EMAIL_ALREADY_EXISTS',
          );
        }
        changedFields.email = { from: existing.email, to: normalizedEmail };
        sanitized.email = normalizedEmail;
      }
    }

    if (updates.role !== undefined) {
      if (typeof updates.role !== 'string' || !ALLOWED_CUSTOMER_ROLES.has(updates.role)) {
        throw new AdminCustomerError(
          400,
          'Customer type must be INDIVIDUAL or BUSINESS.',
          'VALIDATION_ERROR',
        );
      }
      if (updates.role !== existing.role) {
        changedFields.role = { from: existing.role, to: updates.role };
        sanitized.role = updates.role as 'INDIVIDUAL' | 'BUSINESS';
      }
    }

    if (updates.market !== undefined) {
      const market = typeof updates.market === 'string' ? updates.market.trim().toUpperCase() : '';
      if (!ALLOWED_CUSTOMER_MARKETS.has(market)) {
        throw new AdminCustomerError(400, 'Market must be US, BR, or CM.', 'VALIDATION_ERROR');
      }
      if (market !== existing.market) {
        changedFields.market = { from: existing.market, to: market };
        sanitized.market = market;
      }
    }

    if (updates.status !== undefined) {
      const status = typeof updates.status === 'string' ? updates.status.trim().toUpperCase() : '';
      if (!ALLOWED_CUSTOMER_STATUSES.has(status)) {
        throw new AdminCustomerError(
          400,
          'Status must be ACTIVE, PENDING_VERIFICATION, SUSPENDED, or DEACTIVATED.',
          'VALIDATION_ERROR',
        );
      }
      if (status !== existing.status) {
        changedFields.status = { from: existing.status, to: status };
        sanitized.status = status as 'ACTIVE' | 'PENDING_VERIFICATION' | 'SUSPENDED' | 'DEACTIVATED';
      }
    }

    if (updates.isEmailVerified !== undefined) {
      if (typeof updates.isEmailVerified !== 'boolean') {
        throw new AdminCustomerError(
          400,
          'Email verification flag must be a boolean.',
          'VALIDATION_ERROR',
        );
      }
      if (updates.isEmailVerified !== existing.isEmailVerified) {
        changedFields.isEmailVerified = {
          from: existing.isEmailVerified,
          to: updates.isEmailVerified,
        };
        sanitized.isEmailVerified = updates.isEmailVerified;
      }
    }

    if (Object.keys(sanitized).length === 0) {
      throw new AdminCustomerError(400, 'No changes were provided.', 'NO_CHANGES');
    }

    let updated;
    try {
      updated = await authStore.updateUserAsync(customerId, sanitized as any);
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new AdminCustomerError(
          409,
          'That email address is already in use by another account.',
          'EMAIL_ALREADY_EXISTS',
        );
      }
      throw err;
    }

    if (sanitized.status === 'SUSPENDED' || sanitized.status === 'DEACTIVATED') {
      authStore.revokeAllUserSessions(customerId, 'ADMIN_STATUS_CHANGE');
    }

    if (databaseService.connectionState) {
      try {
        const actorRecord = await databaseService.prisma.user.findUnique({
          where: { id: actorId },
          select: { id: true },
        });
        await databaseService.prisma.auditLog.create({
          data: {
            id: `aud-${crypto.randomUUID()}`,
            actorId: actorRecord ? actorId : null,
            targetId: customerId,
            action: 'CUSTOMER_UPDATED',
            resource: `Customer: ${customerId}`,
            metadata: {
              rawActorId: actorId,
              changedFields,
            } as any,
          },
        });
      } catch {
        // Non-fatal audit persistence failure
      }
    }

    const userAccounts = await customerAccountRepository.findByCustomerId(customerId);
    const app = onboardingStore.findActiveApplicationByUserId(customerId);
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

    return {
      id: updated.id,
      email: updated.email,
      role: updated.role as 'INDIVIDUAL' | 'BUSINESS',
      status: updated.status,
      market: updated.market,
      isEmailVerified: updated.isEmailVerified,
      registeredAt: updated.createdAt ? new Date(updated.createdAt).toISOString() : new Date().toISOString(),
      accountsCount: userAccounts.length,
      kycStatus: (app?.status as any) || 'NOT_STARTED',
      kycTier: app?.targetTier || undefined,
      accounts: accountsSummary,
    };
  }

  /**
   * Permanently delete a customer account and dependent records when no immutable
   * financial ledger history (posted journal entry lines, transactions, or transfers) exists.
   * Strictly limited to SUPER_ADMIN at the route layer.
   */
  public async deleteCustomer(
    customerId: string,
    actorId: string,
  ): Promise<{ deleted: true; id: string; email: string; accountsDeleted: number }> {
    await authStore.getAllUsers();
    const existing = authStore.findUserById(customerId);
    if (!existing) {
      throw new AdminCustomerError(404, `Customer '${customerId}' was not found.`, 'CUSTOMER_NOT_FOUND');
    }

    if (customerId === actorId) {
      throw new AdminCustomerError(
        403,
        'You cannot delete your own administrator account.',
        'SELF_DELETE_FORBIDDEN',
      );
    }

    if (!ALLOWED_CUSTOMER_ROLES.has(existing.role)) {
      throw new AdminCustomerError(
        403,
        'Staff accounts cannot be deleted through the customer directory.',
        'STAFF_DELETE_FORBIDDEN',
      );
    }

    let accountsDeleted = 0;

    if (databaseService.connectionState) {
      const dbUser = await databaseService.prisma.user.findUnique({
        where: { id: customerId },
        select: {
          id: true,
          email: true,
          role: true,
          market: true,
          accounts: {
            select: {
              id: true,
              ledgerAccount: { select: { id: true } },
            },
          },
        },
      });

      if (dbUser) {
        const accountIds = dbUser.accounts.map((a) => a.id);
        const ledgerAccountIds = dbUser.accounts
          .map((a) => a.ledgerAccount?.id)
          .filter((id): id is string => Boolean(id));
        accountsDeleted = accountIds.length;

        const [journalLineCount, txCount, transferCount] = await Promise.all([
          ledgerAccountIds.length > 0
            ? databaseService.prisma.journalEntryLine.count({
                where: { ledgerAccountId: { in: ledgerAccountIds } },
              })
            : Promise.resolve(0),
          accountIds.length > 0
            ? databaseService.prisma.transaction.count({
                where: { accountId: { in: accountIds } },
              })
            : Promise.resolve(0),
          accountIds.length > 0
            ? databaseService.prisma.transfer.count({
                where: {
                  OR: [
                    { sourceAccountId: { in: accountIds } },
                    { destinationAccountId: { in: accountIds } },
                  ],
                },
              })
            : Promise.resolve(0),
        ]);

        if (journalLineCount > 0 || txCount > 0 || transferCount > 0) {
          throw new AdminCustomerError(
            409,
            'This customer has posted transactions or ledger history and cannot be permanently deleted. Deactivate their account instead to preserve the financial audit trail.',
            'FINANCIAL_HISTORY_EXISTS',
          );
        }

        await databaseService.prisma.$transaction(async (tx) => {
          const customerTickets = await tx.supportTicket.findMany({
            where: { customerId },
            select: { id: true },
          });
          const ticketIds = customerTickets.map((t) => t.id);

          await tx.supportMessage.deleteMany({
            where: {
              OR: [
                { senderId: customerId },
                ...(ticketIds.length > 0 ? [{ ticketId: { in: ticketIds } }] : []),
              ],
            },
          });
          await tx.supportTicketHistory.deleteMany({
            where: {
              OR: [
                { actorId: customerId },
                ...(ticketIds.length > 0 ? [{ ticketId: { in: ticketIds } }] : []),
              ],
            },
          });
          await tx.supportTicket.deleteMany({ where: { customerId } });

          await tx.statementRecord.deleteMany({
            where: {
              OR: [
                { customerId },
                ...(accountIds.length > 0 ? [{ accountId: { in: accountIds } }] : []),
              ],
            },
          });

          await tx.accountRestriction.deleteMany({
            where: {
              OR: [
                { appliedByUserId: customerId },
                ...(accountIds.length > 0 ? [{ accountId: { in: accountIds } }] : []),
              ],
            },
          });

          await tx.accountClosure.deleteMany({
            where: {
              OR: [
                { closedByUserId: customerId },
                ...(accountIds.length > 0 ? [{ accountId: { in: accountIds } }] : []),
              ],
            },
          });

          if (accountIds.length > 0) {
            await tx.accountStatusHistory.deleteMany({ where: { accountId: { in: accountIds } } });
            await tx.accountAuditEvent.deleteMany({ where: { accountId: { in: accountIds } } });
          }

          if (ledgerAccountIds.length > 0) {
            await tx.ledgerAccount.updateMany({
              where: { parentAccountId: { in: ledgerAccountIds } },
              data: { parentAccountId: null },
            });
            await tx.ledgerAccount.deleteMany({
              where: { id: { in: ledgerAccountIds } },
            });
          }

          if (accountIds.length > 0) {
            await tx.account.deleteMany({ where: { id: { in: accountIds } } });
          }

          await tx.beneficiary.deleteMany({ where: { userId: customerId } });
          await tx.verificationRecord.deleteMany({ where: { userId: customerId } });
          await tx.complianceCheck.deleteMany({ where: { userId: customerId } });
          await tx.individualProfile.deleteMany({ where: { userId: customerId } });
          await tx.businessProfile.deleteMany({ where: { userId: customerId } });
          await tx.adminRoleAssignment.deleteMany({ where: { userId: customerId } });
          await tx.notification.deleteMany({ where: { userId: customerId } });
          await tx.notificationOutbox.deleteMany({ where: { userId: customerId } });

          const actorRecord = await tx.user.findUnique({
            where: { id: actorId },
            select: { id: true },
          });

          await tx.auditLog.create({
            data: {
              id: `aud-${crypto.randomUUID()}`,
              actorId: actorRecord ? actorId : null,
              targetId: null,
              action: 'CUSTOMER_DELETED',
              resource: `Customer: ${customerId}`,
              metadata: {
                rawActorId: actorId,
                deletedEmail: dbUser.email,
                deletedRole: dbUser.role,
                deletedMarket: dbUser.market,
                accountsDeleted: accountIds.length,
              } as any,
            },
          });

          await tx.user.delete({ where: { id: customerId } });
        });
      }
    } else {
      const transfers = await transferRepository.list({ customerId });
      if (transfers.length > 0) {
        throw new AdminCustomerError(
          409,
          'This customer has posted transactions or ledger history and cannot be permanently deleted. Deactivate their account instead to preserve the financial audit trail.',
          'FINANCIAL_HISTORY_EXISTS',
        );
      }
      if (customerAccountRepository.isEphemeral()) {
        accountsDeleted = inMemoryCustomerAccountRepository.deleteByCustomerId(customerId);
      }
    }

    if (customerAccountRepository.isEphemeral() && accountsDeleted === 0) {
      inMemoryCustomerAccountRepository.deleteByCustomerId(customerId);
    }

    authStore.deleteUserFromCache(customerId);
    onboardingStore.deleteApplicationsForUser(customerId);

    return {
      deleted: true,
      id: customerId,
      email: existing.email,
      accountsDeleted,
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
    const requestedLimit = Number.isFinite(filter?.limit) && (filter?.limit as number) > 0
      ? Math.min(Math.floor(filter!.limit!), 500)
      : 50;
    const hasNarrowingFilter = Boolean(
      (filter?.source && filter.source !== 'ALL') ||
        (filter?.action && filter.action.trim().length > 0) ||
        (filter?.actor && filter.actor.trim().length > 0),
    );
    const fetchLimit = hasNarrowingFilter ? Math.min(Math.max(requestedLimit * 4, 200), 500) : requestedLimit;
    const entries: AdminAuditLogEntry[] = [];
    const seenIds = new Set<string>();
    const pushUnique = (entry: AdminAuditLogEntry) => {
      if (!seenIds.has(entry.id)) {
        seenIds.add(entry.id);
        entries.push(entry);
      }
    };

    // 1. Account audit events
    const accountEvents = await customerAccountRepository.getAuditEvents(undefined, fetchLimit);
    for (const e of accountEvents) {
      pushUnique({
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
    const transferEvents = await transferRepository.getAuditEvents(undefined, fetchLimit);
    for (const e of transferEvents) {
      pushUnique({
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

    // 3. Security events (in-memory cache + persisted database records)
    const secEvents = authStore.getSecurityEvents(fetchLimit);
    for (const s of secEvents) {
      pushUnique({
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

    if (databaseService.connectionState) {
      try {
        const dbSecEvents = await databaseService.prisma.loginSecurityEvent.findMany({
          take: fetchLimit,
          orderBy: { createdAt: 'desc' },
        });
        for (const s of dbSecEvents) {
          pushUnique({
            id: s.id,
            source: 'SECURITY',
            actorId: s.userId || 'ANONYMOUS',
            action: s.eventType,
            resource: s.email || 'unknown',
            reason: (s.details as any)?.reason ? String((s.details as any).reason) : undefined,
            metadata: { ipAddress: s.ipAddress, userAgent: s.userAgent, details: s.details },
            timestamp: s.createdAt.toISOString(),
          });
        }
      } catch {
        // Fallback gracefully to in-memory security events if database query fails
      }
    }

    // 4. Ledger & Compliance audit logs
    const ledgerLogs = ledgerService.getAuditHistory({ limit: fetchLimit });
    for (const l of ledgerLogs) {
      pushUnique({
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
          take: fetchLimit,
          orderBy: { createdAt: 'desc' },
        });
        for (const dl of dbLogs) {
          pushUnique({
            id: dl.id,
            source: 'LEDGER',
            actorId: dl.actorId || (dl.metadata as any)?.rawActorId || 'SYSTEM',
            action: dl.action,
            resource: dl.resource,
            reason: (dl.metadata as any)?.reason ? String((dl.metadata as any).reason) : undefined,
            metadata: (dl.metadata as any) ?? undefined,
            timestamp: dl.createdAt.toISOString(),
          });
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
    if (filter?.action && filter.action.trim()) {
      const q = filter.action.trim().toLowerCase();
      filtered = filtered.filter((e) => e.action.toLowerCase().includes(q));
    }
    if (filter?.actor && filter.actor.trim()) {
      const q = filter.actor.trim().toLowerCase();
      filtered = filtered.filter((e) => e.actorId.toLowerCase().includes(q));
    }

    return filtered.slice(0, requestedLimit);
  }

  /**
   * List onboarding applications for compliance workspace
   */
  public async listComplianceApplications(): Promise<any[]> {
    await authStore.getAllUsers();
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

