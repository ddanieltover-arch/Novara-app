/**
 * Novara Financial — Customer Account Provisioning Service
 * Stage 1, Prompt 06
 *
 * Implements business logic for:
 * - Customer account provisioning for approved individual onboarding applications
 * - Duplicate provisioning prevention
 * - Market and currency validation (USD, BRL, XAF)
 * - Strict lifecycle state transitions (Activate, Restrict, Suspend, Close)
 * - Derived ledger balance integration (no mutable balance columns)
 * - Ownership isolation and audit trail recording
 */

import crypto from 'node:crypto';
import Decimal from 'decimal.js';
import {
  CustomerAccount,
  CustomerAccountWithBalance,
  CustomerAccountStatus,
  AccountStatusHistoryRecord,
  AccountAuditEvent,
  PLATFORM_CURRENCIES,
  PlatformCurrencyCode,
} from '@novara/shared';
import {
  CustomerAccountRepository,
  customerAccountRepository,
  AccountListFilter,
} from './customer-account.repository.ts';
import {
  LedgerProvisioningService,
  ledgerProvisioningService,
} from './ledger-provisioning.service.ts';
import {
  AccountLifecycleManager,
} from './accounts-lifecycle.ts';
import {
  AccountNotFoundError,
  DuplicateAccountError,
  UnsupportedAccountCurrencyError,
  UnapprovedCustomerError,
  BusinessAccountProhibitedError,
  AccountOwnershipError,
} from './accounts.types.ts';
import { authStore } from '../auth/auth-store.service.ts';
import { onboardingStore } from '../onboarding/onboarding-store.service.ts';
import { getMarketConfig } from '../onboarding/market-registry.ts';
import { databaseService, ledgerStore, ledgerPostingService } from '@novara/database';
import { StructuredLogger } from '../common/logger/structured-logger.service.ts';
import { notificationsService } from '../notifications/notifications.service.ts';

export interface ProvisionAccountParams {
  customerId?: string;
  currency: PlatformCurrencyCode;
  accountType?: 'WALLET' | 'CHECKING' | 'SAVINGS';
  applicationId?: string;
}

export class AccountsService {
  private readonly logger = new StructuredLogger('AccountsService');

  constructor(
    private readonly repository: CustomerAccountRepository = customerAccountRepository,
    private readonly ledgerService: LedgerProvisioningService = ledgerProvisioningService,
  ) {}

  /**
   * Helper to verify ownership or staff privileges
   */
  private verifyAccess(account: CustomerAccount, requestingUserId: string, requestingRole: string): void {
    const isOwner = account.customerId === requestingUserId;
    const isStaff = [
      'SUPER_ADMIN',
      'COMPLIANCE_OFFICER',
      'FINANCE_OPERATOR',
      'SUPPORT',
      'READ_ONLY_AUDITOR',
    ].includes(requestingRole);

    if (!isOwner && !isStaff) {
      throw new AccountOwnershipError(
        'Access denied: Customer accounts are strictly isolated to the authorized customer.',
      );
    }
  }

  /**
   * Provision a simulated internal customer account
   */
  public async provisionAccount(
    params: ProvisionAccountParams,
    actorId: string,
    actorRole: string,
  ): Promise<CustomerAccountWithBalance> {
    const targetCustomerId = params.customerId || actorId;

    // Ownership check: If actor is not staff, they can only provision for themselves
    const isStaff = ['SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'FINANCE_OPERATOR'].includes(actorRole);
    if (!isStaff && targetCustomerId !== actorId) {
      throw new AccountOwnershipError('Customers cannot provision accounts on behalf of other users.');
    }

    // 1. Verify User exists and check Role
    const user = authStore.findUserById(targetCustomerId);
    if (!user) {
      throw new AccountNotFoundError(targetCustomerId);
    }

    if (user.role === 'BUSINESS') {
      throw new BusinessAccountProhibitedError(targetCustomerId);
    }

    // 2. Verify Onboarding Application is APPROVED (refresh from PostgreSQL if missing/stale in memory)
    let application = params.applicationId
      ? onboardingStore.findApplicationById(params.applicationId)
      : onboardingStore.findApplicationByUserId(targetCustomerId);

    if ((!application || application.status !== 'APPROVED') && databaseService.connectionState) {
      await onboardingStore.syncApplicationsFromDatabase();
      application = params.applicationId
        ? onboardingStore.findApplicationById(params.applicationId)
        : onboardingStore.findApplicationByUserId(targetCustomerId);
    }

    if (!application || application.status !== 'APPROVED') {
      throw new UnapprovedCustomerError(targetCustomerId, application?.status);
    }

    // 3. Currency and Market Validation
    const currency = params.currency.toUpperCase() as PlatformCurrencyCode;
    if (!(PLATFORM_CURRENCIES as readonly string[]).includes(currency)) {
      throw new UnsupportedAccountCurrencyError(currency, application.market);
    }

    const marketRule = getMarketConfig(application.market);
    if (!marketRule.supportedCurrencies.includes(currency)) {
      throw new UnsupportedAccountCurrencyError(currency, application.market);
    }

    // 4. Duplicate Account Prevention
    const existingAccount = await this.repository.findByCustomerAndCurrency(targetCustomerId, currency);
    if (existingAccount && existingAccount.status !== 'CLOSED') {
      throw new DuplicateAccountError(targetCustomerId, currency);
    }

    // 5. Generate identifiers
    const accountId = `acc-${crypto.randomUUID()}`;
    const accountType = params.accountType || 'WALLET';
    const randomSuffix = Math.floor(100000 + Math.random() * 900000);
    const simulatedAccountNumber = `SIM-NOVARA-${marketRule.marketCode}-${currency}-${randomSuffix}`;
    const nowIso = new Date().toISOString();

    // 6. Persist Account Record first so PostgreSQL FK checks in ledger provisioning succeed
    const newAccount: CustomerAccount = {
      id: accountId,
      accountNumber: simulatedAccountNumber,
      customerId: targetCustomerId,
      currency,
      accountType,
      status: 'ACTIVE',
      market: marketRule.marketCode,
      ledgerAccountId: '',
      isRestricted: false,
      restrictionReason: null,
      restrictedAt: null,
      suspendedReason: null,
      suspendedAt: null,
      closedReason: null,
      closedAt: null,
      activatedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
      disclaimer:
        'Simulated internal digital account for development and demonstration purposes only. Not a live bank deposit account.',
    };

    await this.repository.save(newAccount);

    // 7. Provision General Ledger Liability Account (now that Account exists in DB)
    const ledgerResult = await this.ledgerService.provisionCustomerLedgerAccount({
      customerAccountId: accountId,
      customerId: targetCustomerId,
      currency,
      accountType,
      simulatedAccountNumber,
    });
    await ledgerStore.awaitPendingWrites(ledgerResult.ledgerAccountId);

    newAccount.ledgerAccountId = ledgerResult.ledgerAccountId;
    if (this.repository.isEphemeral()) {
      await this.repository.save(newAccount);
    }

    // 8. Record Status History & Audit Event
    await this.repository.recordStatusHistory({
      id: `sh-${crypto.randomUUID()}`,
      accountId,
      fromStatus: 'PENDING_ACTIVATION',
      toStatus: 'ACTIVE',
      reason: 'Initial account provisioning for verified customer',
      changedBy: actorId,
      changedAt: nowIso,
      metadata: {
        applicationId: application.id,
        market: marketRule.marketCode,
        currency,
        accountType,
      },
    });

    await this.repository.recordAuditEvent({
      id: `aud-${crypto.randomUUID()}`,
      accountId,
      actorId,
      action: 'ACCOUNT_PROVISIONED',
      reason: `Provisioned ${currency} ${accountType} for customer ${targetCustomerId}`,
      metadata: {
        simulatedAccountNumber,
        ledgerAccountId: ledgerResult.ledgerAccountId,
        ledgerAccountNumber: ledgerResult.ledgerAccountNumber,
      },
      timestamp: nowIso,
    });

    this.logger.info(`Customer account successfully provisioned: ${accountId}`, {
      accountId,
      customerId: targetCustomerId,
      currency,
      ledgerAccountId: ledgerResult.ledgerAccountId,
    });

    const balance = await this.ledgerService.getDerivedBalance(newAccount.ledgerAccountId);
    return {
      ...newAccount,
      balance,
    };
  }

  /**
   * Get single account details with derived balance
   */
  public async getAccountById(
    accountId: string,
    requestingUserId: string,
    requestingRole: string,
  ): Promise<CustomerAccountWithBalance> {
    const account = await this.repository.findById(accountId);
    if (!account) {
      throw new AccountNotFoundError(accountId);
    }

    this.verifyAccess(account, requestingUserId, requestingRole);
    const balance = await this.ledgerService.getDerivedBalance(account.ledgerAccountId);

    return {
      ...account,
      balance,
    };
  }

  /**
   * List accounts with ownership filtering and derived balances
   */
  public async listAccounts(
    filter: AccountListFilter,
    requestingUserId: string,
    requestingRole: string,
  ): Promise<CustomerAccountWithBalance[]> {
    const isStaff = [
      'SUPER_ADMIN',
      'COMPLIANCE_OFFICER',
      'FINANCE_OPERATOR',
      'SUPPORT',
      'READ_ONLY_AUDITOR',
    ].includes(requestingRole);

    const effectiveFilter: AccountListFilter = { ...filter };
    if (!isStaff) {
      // Individual customer can strictly view only their own accounts
      effectiveFilter.customerId = requestingUserId;
    }

    const accounts = await this.repository.list(effectiveFilter);
    const results: CustomerAccountWithBalance[] = [];

    for (const acc of accounts) {
      const balance = await this.ledgerService.getDerivedBalance(acc.ledgerAccountId);
      results.push({
        ...acc,
        balance,
      });
    }

    return results;
  }

  /**
   * Activate account
   */
  public async activateAccount(
    accountId: string,
    actorId: string,
    actorRole: string,
  ): Promise<CustomerAccountWithBalance> {
    const account = await this.repository.findById(accountId);
    if (!account) throw new AccountNotFoundError(accountId);

    AccountLifecycleManager.validateTransition(accountId, account.status, 'ACTIVE');

    const nowIso = new Date().toISOString();
    const updated = await this.repository.update(accountId, {
      status: 'ACTIVE',
      activatedAt: account.activatedAt || nowIso,
      isRestricted: false,
      restrictionReason: null,
      restrictedAt: null,
      suspendedReason: null,
      suspendedAt: null,
    });

    await this.repository.recordStatusHistory({
      id: `sh-${crypto.randomUUID()}`,
      accountId,
      fromStatus: account.status,
      toStatus: 'ACTIVE',
      reason: 'Administrative activation / reinstatement',
      changedBy: actorId,
      changedAt: nowIso,
    });

    await this.repository.recordAuditEvent({
      id: `aud-${crypto.randomUUID()}`,
      accountId,
      actorId,
      action: 'ACCOUNT_ACTIVATED',
      timestamp: nowIso,
    });

    notificationsService
      .create({
        userId: account.customerId,
        category: 'ACCOUNT',
        title: 'Account Activated',
        message: `Your account ${account.accountNumber} (${account.currency}) has been activated.`,
        referenceId: accountId,
        referenceType: 'ACCOUNT',
      })
      .catch(() => {});

    const balance = await this.ledgerService.getDerivedBalance(updated.ledgerAccountId);
    return { ...updated, balance };
  }

  /**
   * Apply restriction to account
   */
  public async restrictAccount(
    accountId: string,
    reason: string,
    restrictionCode: string,
    actorId: string,
    actorRole: string,
  ): Promise<CustomerAccountWithBalance> {
    const account = await this.repository.findById(accountId);
    if (!account) throw new AccountNotFoundError(accountId);

    AccountLifecycleManager.validateTransition(accountId, account.status, 'RESTRICTED');

    const nowIso = new Date().toISOString();
    const updated = await this.repository.update(accountId, {
      status: 'RESTRICTED',
      isRestricted: true,
      restrictionReason: reason,
      restrictedAt: nowIso,
    });

    await this.repository.recordStatusHistory({
      id: `sh-${crypto.randomUUID()}`,
      accountId,
      fromStatus: account.status,
      toStatus: 'RESTRICTED',
      reason,
      changedBy: actorId,
      changedAt: nowIso,
      metadata: { restrictionCode },
    });

    await this.repository.recordAuditEvent({
      id: `aud-${crypto.randomUUID()}`,
      accountId,
      actorId,
      action: 'ACCOUNT_RESTRICTED',
      reason,
      metadata: { restrictionCode },
      timestamp: nowIso,
    });

    notificationsService
      .create({
        userId: account.customerId,
        category: 'ACCOUNT',
        title: 'Account Restricted',
        message: `Your account ${account.accountNumber} has been placed under temporary restriction. Reason: ${reason}`,
        referenceId: accountId,
        referenceType: 'ACCOUNT',
      })
      .catch(() => {});

    const balance = await this.ledgerService.getDerivedBalance(updated.ledgerAccountId);
    return { ...updated, balance };
  }

  /**
   * Lift restriction on account
   */
  public async liftRestriction(
    accountId: string,
    reason: string,
    actorId: string,
    actorRole: string,
  ): Promise<CustomerAccountWithBalance> {
    const account = await this.repository.findById(accountId);
    if (!account) throw new AccountNotFoundError(accountId);

    AccountLifecycleManager.validateTransition(accountId, account.status, 'ACTIVE');

    const nowIso = new Date().toISOString();
    const updated = await this.repository.update(accountId, {
      status: 'ACTIVE',
      isRestricted: false,
      restrictionReason: null,
      restrictedAt: null,
    });

    await this.repository.recordStatusHistory({
      id: `sh-${crypto.randomUUID()}`,
      accountId,
      fromStatus: 'RESTRICTED',
      toStatus: 'ACTIVE',
      reason: reason || 'Compliance restriction lifted',
      changedBy: actorId,
      changedAt: nowIso,
    });

    await this.repository.recordAuditEvent({
      id: `aud-${crypto.randomUUID()}`,
      accountId,
      actorId,
      action: 'ACCOUNT_RESTRICTION_LIFTED',
      reason,
      timestamp: nowIso,
    });

    notificationsService
      .create({
        userId: account.customerId,
        category: 'ACCOUNT',
        title: 'Account Restriction Lifted',
        message: `Restriction on your account ${account.accountNumber} has been lifted.`,
        referenceId: accountId,
        referenceType: 'ACCOUNT',
      })
      .catch(() => {});

    const balance = await this.ledgerService.getDerivedBalance(updated.ledgerAccountId);
    return { ...updated, balance };
  }

  /**
   * Suspend account
   */
  public async suspendAccount(
    accountId: string,
    reason: string,
    actorId: string,
    actorRole: string,
  ): Promise<CustomerAccountWithBalance> {
    const account = await this.repository.findById(accountId);
    if (!account) throw new AccountNotFoundError(accountId);

    AccountLifecycleManager.validateTransition(accountId, account.status, 'SUSPENDED');

    const nowIso = new Date().toISOString();
    const updated = await this.repository.update(accountId, {
      status: 'SUSPENDED',
      suspendedReason: reason,
      suspendedAt: nowIso,
    });

    await this.repository.recordStatusHistory({
      id: `sh-${crypto.randomUUID()}`,
      accountId,
      fromStatus: account.status,
      toStatus: 'SUSPENDED',
      reason,
      changedBy: actorId,
      changedAt: nowIso,
    });

    await this.repository.recordAuditEvent({
      id: `aud-${crypto.randomUUID()}`,
      accountId,
      actorId,
      action: 'ACCOUNT_SUSPENDED',
      reason,
      timestamp: nowIso,
    });

    notificationsService
      .create({
        userId: account.customerId,
        category: 'ACCOUNT',
        title: 'Account Suspended',
        message: `Your account ${account.accountNumber} has been suspended. Reason: ${reason}`,
        referenceId: accountId,
        referenceType: 'ACCOUNT',
      })
      .catch(() => {});

    const balance = await this.ledgerService.getDerivedBalance(updated.ledgerAccountId);
    return { ...updated, balance };
  }

  /**
   * Re-instate (unsuspend) account
   */
  public async unsuspendAccount(
    accountId: string,
    reason: string,
    actorId: string,
    actorRole: string,
  ): Promise<CustomerAccountWithBalance> {
    const account = await this.repository.findById(accountId);
    if (!account) throw new AccountNotFoundError(accountId);

    AccountLifecycleManager.validateTransition(accountId, account.status, 'ACTIVE');

    const nowIso = new Date().toISOString();
    const updated = await this.repository.update(accountId, {
      status: 'ACTIVE',
      suspendedReason: null,
      suspendedAt: null,
    });

    await this.repository.recordStatusHistory({
      id: `sh-${crypto.randomUUID()}`,
      accountId,
      fromStatus: 'SUSPENDED',
      toStatus: 'ACTIVE',
      reason: reason || 'Administrative suspension reinstated',
      changedBy: actorId,
      changedAt: nowIso,
    });

    await this.repository.recordAuditEvent({
      id: `aud-${crypto.randomUUID()}`,
      accountId,
      actorId,
      action: 'ACCOUNT_REINSTATED',
      reason,
      timestamp: nowIso,
    });

    notificationsService
      .create({
        userId: account.customerId,
        category: 'ACCOUNT',
        title: 'Account Unsuspended',
        message: `Your account ${account.accountNumber} has been unsuspended and is now active.`,
        referenceId: accountId,
        referenceType: 'ACCOUNT',
      })
      .catch(() => {});

    const balance = await this.ledgerService.getDerivedBalance(updated.ledgerAccountId);
    return { ...updated, balance };
  }

  /**
   * Close account permanently (Terminal state)
   */
  public async closeAccount(
    accountId: string,
    reason: string,
    actorId: string,
    actorRole: string,
  ): Promise<CustomerAccountWithBalance> {
    const account = await this.repository.findById(accountId);
    if (!account) throw new AccountNotFoundError(accountId);

    // Ownership or staff verification
    this.verifyAccess(account, actorId, actorRole);

    AccountLifecycleManager.validateTransition(accountId, account.status, 'CLOSED');

    const nowIso = new Date().toISOString();
    const updated = await this.repository.update(accountId, {
      status: 'CLOSED',
      closedReason: reason,
      closedAt: nowIso,
    });

    // Deactivate linked ledger liability account so it rejects future active postings
    try {
      ledgerStore.updateAccount(account.ledgerAccountId, { isActive: false });
    } catch {
      // In-memory safe ignore if already closed
    }

    await this.repository.recordStatusHistory({
      id: `sh-${crypto.randomUUID()}`,
      accountId,
      fromStatus: account.status,
      toStatus: 'CLOSED',
      reason,
      changedBy: actorId,
      changedAt: nowIso,
    });

    await this.repository.recordAuditEvent({
      id: `aud-${crypto.randomUUID()}`,
      accountId,
      actorId,
      action: 'ACCOUNT_CLOSED',
      reason,
      timestamp: nowIso,
    });

    notificationsService
      .create({
        userId: account.customerId,
        category: 'ACCOUNT',
        title: 'Account Closed',
        message: `Your account ${account.accountNumber} has been closed. Reason: ${reason}`,
        referenceId: accountId,
        referenceType: 'ACCOUNT',
      })
      .catch(() => {});

    const balance = await this.ledgerService.getDerivedBalance(updated.ledgerAccountId);
    return { ...updated, balance };
  }

  /**
   * Post an administrative credit or debit adjustment through the double-entry General Ledger.
   * Balances are never mutated directly; every adjustment creates a balanced journal entry
   * against the currency's settlement clearing asset account.
   */
  public async adjustAccountBalance(
    accountId: string,
    params: {
      direction: 'CREDIT' | 'DEBIT';
      amount: string;
      reason: string;
      idempotencyKey?: string;
    },
    actorId: string,
    actorRole: string,
  ): Promise<{ account: CustomerAccountWithBalance; journalEntryId: string; entryNumber: string }> {
    if (!['SUPER_ADMIN', 'FINANCE_OPERATOR'].includes(actorRole)) {
      const err: any = new Error(`Forbidden: Role '${actorRole}' cannot post balance adjustments.`);
      err.status = 403;
      err.error = 'ForbiddenRole';
      throw err;
    }

    const account = await this.repository.findById(accountId);
    if (!account) throw new AccountNotFoundError(accountId);

    if (account.status === 'CLOSED') {
      const err: any = new Error('Cannot adjust balance on a permanently closed account.');
      err.status = 400;
      err.error = 'AccountClosed';
      throw err;
    }

    const direction = params.direction;
    if (direction !== 'CREDIT' && direction !== 'DEBIT') {
      const err: any = new Error("Adjustment direction must be 'CREDIT' or 'DEBIT'.");
      err.status = 400;
      err.error = 'ValidationError';
      throw err;
    }

    let parsedAmount: Decimal;
    try {
      parsedAmount = new Decimal(params.amount);
    } catch {
      const err: any = new Error('Invalid monetary amount.');
      err.status = 400;
      err.error = 'ValidationError';
      throw err;
    }

    if (!parsedAmount.isFinite() || parsedAmount.isNegative() || parsedAmount.isZero()) {
      const err: any = new Error('Adjustment amount must be greater than zero.');
      err.status = 400;
      err.error = 'ValidationError';
      throw err;
    }

    if (parsedAmount.gt(new Decimal('1000000'))) {
      const err: any = new Error('Single administrative adjustment cannot exceed 1,000,000 units.');
      err.status = 400;
      err.error = 'LimitExceeded';
      throw err;
    }

    const cleanReason = String(params.reason || '').trim();
    if (cleanReason.length < 3) {
      const err: any = new Error('A descriptive reason (at least 3 characters) is required for audit compliance.');
      err.status = 400;
      err.error = 'ValidationError';
      throw err;
    }

    const decimals = account.currency === 'XAF' ? 0 : 2;
    if (parsedAmount.decimalPlaces() > (account.currency === 'XAF' ? 0 : 4)) {
      const err: any = new Error(`Too many decimal places for ${account.currency}.`);
      err.status = 400;
      err.error = 'ValidationError';
      throw err;
    }

    const formattedAmount = parsedAmount.toFixed(account.currency === 'XAF' ? 0 : 4);
    const displayAmount = parsedAmount.toFixed(decimals);

    const clearingAccountMap: Record<string, string> = {
      USD: 'asset-clearing-usd',
      BRL: 'asset-clearing-brl',
      XAF: 'asset-clearing-xaf',
    };
    const clearingAccountId = clearingAccountMap[account.currency];
    if (!clearingAccountId) {
      throw new UnsupportedAccountCurrencyError(account.currency, account.market);
    }

    // Self-heal accounts that are missing a linked ledger account (e.g. from pre-fix ordering)
    if (!account.ledgerAccountId) {
      const provisioned = await this.ledgerService.provisionCustomerLedgerAccount({
        customerAccountId: account.id,
        customerId: account.customerId,
        currency: account.currency,
        accountType: account.accountType,
        simulatedAccountNumber: account.accountNumber,
      });
      await ledgerStore.awaitPendingWrites(provisioned.ledgerAccountId);
      account.ledgerAccountId = provisioned.ledgerAccountId;
      if (this.repository.isEphemeral()) {
        await this.repository.save(account);
      }
    }

    // Prevent negative liability balance on debit adjustments
    const currentBalance = await this.ledgerService.getDerivedBalance(account.ledgerAccountId);
    if (direction === 'DEBIT' && new Decimal(currentBalance.netBalance).lt(parsedAmount)) {
      const err: any = new Error(
        `Insufficient funds for debit adjustment. Available balance: ${account.currency} ${currentBalance.netBalance}.`,
      );
      err.status = 400;
      err.error = 'InsufficientFunds';
      throw err;
    }

    const idempotencyKey = params.idempotencyKey || `adm-adj-${accountId}-${crypto.randomUUID()}`;
    const correlationId = `corr-adj-${crypto.randomUUID()}`;

    const lines =
      direction === 'CREDIT'
        ? [
            {
              ledgerAccountId: clearingAccountId,
              direction: 'DEBIT' as const,
              amount: formattedAmount,
              currency: account.currency,
              description: `Settlement clearing debit for admin credit (${account.accountNumber})`,
            },
            {
              ledgerAccountId: account.ledgerAccountId,
              direction: 'CREDIT' as const,
              amount: formattedAmount,
              currency: account.currency,
              description: `Customer account credit: ${cleanReason}`,
            },
          ]
        : [
            {
              ledgerAccountId: account.ledgerAccountId,
              direction: 'DEBIT' as const,
              amount: formattedAmount,
              currency: account.currency,
              description: `Customer account debit: ${cleanReason}`,
            },
            {
              ledgerAccountId: clearingAccountId,
              direction: 'CREDIT' as const,
              amount: formattedAmount,
              currency: account.currency,
              description: `Settlement clearing credit for admin debit (${account.accountNumber})`,
            },
          ];

    const journalEntry = await ledgerPostingService.postAdjustmentEntry({
      idempotencyKey,
      correlationId,
      actorId,
      reason: cleanReason,
      description: `Admin ${direction.toLowerCase()} on ${account.accountNumber} (${account.currency} ${displayAmount})`,
      lines,
    });

    const nowIso = new Date().toISOString();
    await this.repository.recordAuditEvent({
      id: `aud-${crypto.randomUUID()}`,
      accountId,
      actorId,
      action: direction === 'CREDIT' ? 'ACCOUNT_BALANCE_CREDITED' : 'ACCOUNT_BALANCE_DEBITED',
      reason: cleanReason,
      metadata: {
        direction,
        amount: formattedAmount,
        currency: account.currency,
        journalEntryId: journalEntry.id,
        entryNumber: journalEntry.entryNumber,
      },
      timestamp: nowIso,
    });

    const updatedBalance = await this.ledgerService.getDerivedBalance(account.ledgerAccountId);
    const updatedDisplayBalance = new Decimal(updatedBalance.netBalance).toFixed(decimals);

    notificationsService
      .create({
        userId: account.customerId,
        category: 'ACCOUNT',
        title: direction === 'CREDIT' ? 'Account Credited' : 'Account Debited',
        message: `${direction === 'CREDIT' ? '+' : '-'}${account.currency} ${displayAmount} applied to ${account.accountNumber}. Reason: ${cleanReason}. Updated balance: ${account.currency} ${updatedDisplayBalance}.`,
        referenceId: journalEntry.id,
        referenceType: 'ACCOUNT',
      })
      .catch(() => {});

    return {
      account: { ...account, balance: updatedBalance },
      journalEntryId: journalEntry.id,
      entryNumber: journalEntry.entryNumber,
    };
  }

  /**
   * Get account status transition history and audit events
   */
  public async getAccountHistory(
    accountId: string,
    requestingUserId: string,
    requestingRole: string,
  ): Promise<{ statusHistory: AccountStatusHistoryRecord[]; auditEvents: AccountAuditEvent[] }> {
    const account = await this.repository.findById(accountId);
    if (!account) throw new AccountNotFoundError(accountId);

    this.verifyAccess(account, requestingUserId, requestingRole);

    const [statusHistory, auditEvents] = await Promise.all([
      this.repository.getStatusHistory(accountId),
      this.repository.getAuditEvents(accountId),
    ]);

    return {
      statusHistory,
      auditEvents,
    };
  }
}

export const accountsService: AccountsService = new AccountsService();
