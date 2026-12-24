/**
 * Novara Financial — Internal Transfers & Transaction Processing Service
 * Stage 1, Prompt 07
 *
 * Implements business logic for:
 * - Same-currency internal transfers between verified customer accounts
 * - Pre-flight eligibility, sufficiency, and invariant validation
 * - Anti-overdraft derived balance enforcement (zero mutable balances)
 * - Atomic double-entry General Ledger posting (debit sender liability, credit receiver liability)
 * - Strict customer ownership isolation and role-based permissions
 * - Idempotency key replay protection
 * - Audit logging and status history tracking
 */

import crypto from 'node:crypto';
import Decimal from 'decimal.js';
import {
  TransferRecord,
  TransferPreviewResult,
  TransferExecutionResult,
  TransferStatusHistoryRecord,
  TransferAuditEvent,
  CustomerAccount,
  PlatformCurrencyCode,
} from '@novara/shared';
import {
  TransferRepository,
  transferRepository,
  TransferListFilter,
} from './transfer.repository.ts';
import {
  CustomerAccountRepository,
  customerAccountRepository,
} from '../accounts/customer-account.repository.ts';
import {
  LedgerProvisioningService,
  ledgerProvisioningService,
} from '../accounts/ledger-provisioning.service.ts';
import {
  LedgerPostingService,
  ledgerPostingService,
  ledgerStore,
} from '@novara/database';
import {
  TransferDomainError,
  InsufficientFundsError,
  CrossCurrencyTransferNotSupportedError,
  SelfTransferProhibitedError,
  SourceAccountInactiveError,
  DestinationAccountInactiveError,
  TransferAccountNotFoundError,
  UnauthorizedTransferError,
  TransferLimitExceededError,
  InvalidTransferAmountError,
} from './transfers.types.ts';
import { StructuredLogger } from '../common/logger/structured-logger.service.ts';
import { notificationsService } from '../notifications/notifications.service.ts';
import { notificationOutboxService } from '../notifications/outbox.service.ts';

const MAX_SINGLE_TRANSFER_LIMIT = '50000.0000';

export interface InitiateTransferParams {
  sourceAccountId: string;
  destinationAccountNumber?: string;
  destinationAccountId?: string;
  amount: string;
  currency: PlatformCurrencyCode;
  description?: string;
  idempotencyKey?: string;
}

export interface PreviewTransferParams {
  sourceAccountId: string;
  destinationAccountNumber?: string;
  destinationAccountId?: string;
  amount: string;
  currency: PlatformCurrencyCode;
}

export class TransfersService {
  private readonly logger = new StructuredLogger('TransfersService');

  constructor(
    private readonly repository: TransferRepository = transferRepository,
    private readonly accountRepo: CustomerAccountRepository = customerAccountRepository,
    private readonly ledgerService: LedgerProvisioningService = ledgerProvisioningService,
    private readonly postingService: LedgerPostingService = ledgerPostingService,
  ) {}

  /**
   * Helper to verify staff permissions
   */
  private isStaffRole(role: string): boolean {
    return [
      'SUPER_ADMIN',
      'COMPLIANCE_OFFICER',
      'FINANCE_OPERATOR',
      'READ_ONLY_AUDITOR',
      'SUPPORT',
    ].includes(role);
  }

  /**
   * Resolve and validate destination account
   */
  private async resolveDestinationAccount(
    destinationAccountId?: string,
    destinationAccountNumber?: string,
  ): Promise<CustomerAccount> {
    let dest: CustomerAccount | null = null;
    if (destinationAccountId) {
      dest = await this.accountRepo.findById(destinationAccountId);
    } else if (destinationAccountNumber) {
      dest = await this.accountRepo.findByAccountNumber(destinationAccountNumber);
    }

    if (!dest) {
      throw new TransferAccountNotFoundError(
        destinationAccountNumber || destinationAccountId || 'Destination Account',
      );
    }
    return dest;
  }

  /**
   * Pre-flight preview of a transfer without executing transactions
   */
  public async previewTransfer(
    params: PreviewTransferParams,
    actorId: string,
    actorRole: string,
  ): Promise<TransferPreviewResult> {
    // 1. Source Account Validation
    const sourceAccount = await this.accountRepo.findById(params.sourceAccountId);
    if (!sourceAccount) {
      throw new TransferAccountNotFoundError(params.sourceAccountId);
    }

    // Ownership check
    if (!this.isStaffRole(actorRole) && sourceAccount.customerId !== actorId) {
      throw new UnauthorizedTransferError('Access denied: You may only preview transfers from your own accounts.');
    }

    if (sourceAccount.status !== 'ACTIVE') {
      throw new SourceAccountInactiveError(
        sourceAccount.id,
        sourceAccount.status,
        sourceAccount.restrictionReason || sourceAccount.suspendedReason,
      );
    }

    // 2. Destination Account Validation
    const destinationAccount = await this.resolveDestinationAccount(
      params.destinationAccountId,
      params.destinationAccountNumber,
    );

    if (destinationAccount.id === sourceAccount.id) {
      throw new SelfTransferProhibitedError(sourceAccount.accountNumber);
    }

    if (destinationAccount.status === 'CLOSED' || destinationAccount.status === 'SUSPENDED') {
      throw new DestinationAccountInactiveError(
        destinationAccount.accountNumber,
        destinationAccount.status,
        destinationAccount.closedReason || destinationAccount.suspendedReason,
      );
    }

    // 3. Currency Match Validation
    if (sourceAccount.currency !== destinationAccount.currency) {
      throw new CrossCurrencyTransferNotSupportedError(
        sourceAccount.currency,
        destinationAccount.currency,
      );
    }

    // 4. Amount Validation
    let decAmount: Decimal;
    try {
      decAmount = new Decimal(params.amount);
      if (decAmount.isNegative() || decAmount.isZero() || decAmount.isNaN()) {
        throw new InvalidTransferAmountError('Transfer amount must be strictly greater than 0.0000.');
      }
    } catch (e: any) {
      throw new InvalidTransferAmountError(e.message || 'Invalid transfer amount format.');
    }

    // 5. Query derived balances
    const sourceBal = await this.ledgerService.getDerivedBalance(sourceAccount.ledgerAccountId);
    const destBal = await this.ledgerService.getDerivedBalance(destinationAccount.ledgerAccountId);

    const available = new Decimal(sourceBal.netBalance);
    const isSufficient = available.greaterThanOrEqualTo(decAmount);

    const totalDebited = decAmount.toFixed(4);
    const projectedSender = available.minus(decAmount).toFixed(4);
    const projectedReceiver = new Decimal(destBal.netBalance).plus(decAmount).toFixed(4);

    return {
      isEligible: isSufficient,
      sourceAccount: {
        id: sourceAccount.id,
        accountNumber: sourceAccount.accountNumber,
        currency: sourceAccount.currency,
        currentBalance: sourceBal.netBalance,
        availableBalance: sourceBal.netBalance,
        isSufficient,
      },
      destinationAccount: {
        id: destinationAccount.id,
        accountNumber: destinationAccount.accountNumber,
        currency: destinationAccount.currency,
        customerMaskedName: `Customer ${destinationAccount.customerId.slice(-6)}`,
      },
      transferAmount: decAmount.toFixed(4),
      currency: sourceAccount.currency,
      feeAmount: '0.0000',
      totalDebited,
      projectedSenderBalance: projectedSender,
      projectedReceiverBalance: projectedReceiver,
      ledgerLinesPreview: [
        {
          accountType: 'LIABILITY (Sender)',
          accountName: `Customer Liability: ${sourceAccount.accountNumber}`,
          direction: 'DEBIT',
          amount: decAmount.toFixed(4),
          currency: sourceAccount.currency,
        },
        {
          accountType: 'LIABILITY (Receiver)',
          accountName: `Customer Liability: ${destinationAccount.accountNumber}`,
          direction: 'CREDIT',
          amount: decAmount.toFixed(4),
          currency: destinationAccount.currency,
        },
      ],
    };
  }

  private static readonly accountLocks: Map<string, Promise<void>> = new Map();

  private async acquireAccountLock<T>(lockKey: string, action: () => Promise<T>): Promise<T> {
    while (TransfersService.accountLocks.has(lockKey)) {
      await TransfersService.accountLocks.get(lockKey);
    }
    let resolveLock!: () => void;
    const lockPromise = new Promise<void>((resolve) => {
      resolveLock = resolve;
    });
    TransfersService.accountLocks.set(lockKey, lockPromise);
    try {
      return await action();
    } finally {
      TransfersService.accountLocks.delete(lockKey);
      resolveLock();
    }
  }

  /**
   * Execute a same-currency internal transfer atomically
   */
  public async initiateTransfer(
    params: InitiateTransferParams,
    actorId: string,
    actorRole: string,
  ): Promise<TransferExecutionResult> {
    const idempotencyKey = params.idempotencyKey || `idemp-${crypto.randomUUID()}`;

    // Acquire account-level lock on source account to ensure strict concurrency serialization and prevent overspending
    return this.acquireAccountLock(params.sourceAccountId, async () => {
      // 1. Idempotency Check
      const existingTransfer = await this.repository.findByIdempotencyKey(idempotencyKey);
      if (existingTransfer) {
        this.logger.info(`Idempotent replay detected for key '${idempotencyKey}'`, {
          transferId: existingTransfer.id,
          reference: existingTransfer.reference,
        });

        const sourceAccount = await this.accountRepo.findById(existingTransfer.sourceAccountId);
        const sourceBal = sourceAccount
          ? await this.ledgerService.getDerivedBalance(sourceAccount.ledgerAccountId)
          : { totalDebits: '0', totalCredits: '0', netBalance: '0.0000', currency: existingTransfer.currency };

        const lines = existingTransfer.journalEntryId
          ? ledgerStore.getLinesByJournalEntryId(existingTransfer.journalEntryId)
          : [];

        return {
          transfer: existingTransfer,
          sourceBalance: sourceBal,
          journalEntry: {
            id: existingTransfer.journalEntryId || '',
            entryNumber: existingTransfer.reference,
            status: 'POSTED',
            lines: lines.map((l) => ({
              ledgerAccountId: l.ledgerAccountId,
              direction: l.direction,
              amount: l.amount,
              currency: l.currency,
              description: l.description ?? undefined,
            })),
          },
        };
      }

    // 2. Validate Source Account
    const sourceAccount = await this.accountRepo.findById(params.sourceAccountId);
    if (!sourceAccount) {
      throw new TransferAccountNotFoundError(params.sourceAccountId);
    }

    // Ownership check: If actor is not staff, they MUST own the source account
    const isStaff = ['SUPER_ADMIN', 'FINANCE_OPERATOR'].includes(actorRole);
    if (!isStaff && sourceAccount.customerId !== actorId) {
      throw new UnauthorizedTransferError('Access denied: You may only initiate transfers from accounts that you own.');
    }

    if (sourceAccount.status !== 'ACTIVE') {
      throw new SourceAccountInactiveError(
        sourceAccount.id,
        sourceAccount.status,
        sourceAccount.restrictionReason || sourceAccount.suspendedReason,
      );
    }

    // 3. Validate Destination Account
    const destinationAccount = await this.resolveDestinationAccount(
      params.destinationAccountId,
      params.destinationAccountNumber,
    );

    if (destinationAccount.id === sourceAccount.id) {
      throw new SelfTransferProhibitedError(sourceAccount.accountNumber);
    }

    if (destinationAccount.status === 'CLOSED' || destinationAccount.status === 'SUSPENDED') {
      throw new DestinationAccountInactiveError(
        destinationAccount.accountNumber,
        destinationAccount.status,
        destinationAccount.closedReason || destinationAccount.suspendedReason,
      );
    }

    // 4. Same-Currency Rule Enforcement
    if (sourceAccount.currency !== destinationAccount.currency) {
      throw new CrossCurrencyTransferNotSupportedError(
        sourceAccount.currency,
        destinationAccount.currency,
      );
    }

    if (sourceAccount.currency !== params.currency) {
      throw new InvalidTransferAmountError(
        `Transfer currency '${params.currency}' does not match source account currency '${sourceAccount.currency}'.`,
      );
    }

    // 5. Amount & Limit Validation
    let decAmount: Decimal;
    try {
      decAmount = new Decimal(params.amount);
      if (decAmount.isNegative() || decAmount.isZero() || decAmount.isNaN()) {
        throw new InvalidTransferAmountError('Transfer amount must be strictly greater than 0.0000.');
      }
      if (decAmount.greaterThan(new Decimal(MAX_SINGLE_TRANSFER_LIMIT))) {
        throw new TransferLimitExceededError(
          decAmount.toFixed(4),
          MAX_SINGLE_TRANSFER_LIMIT,
          sourceAccount.currency,
        );
      }
    } catch (e: any) {
      if (e instanceof TransferDomainError) throw e;
      throw new InvalidTransferAmountError(e.message || 'Invalid transfer amount.');
    }

    const formattedAmount = decAmount.toFixed(4);

    // Resolve linked ledger account if ledgerAccountId is not set directly on customer account
    if (!sourceAccount.ledgerAccountId && this.ledgerService.getLinkedLedgerAccount) {
      const linked = this.ledgerService.getLinkedLedgerAccount(sourceAccount.id);
      if (linked) {
        sourceAccount.ledgerAccountId = linked.ledgerAccountId;
      }
    }
    if (!destinationAccount.ledgerAccountId && this.ledgerService.getLinkedLedgerAccount) {
      const linked = this.ledgerService.getLinkedLedgerAccount(destinationAccount.id);
      if (linked) {
        destinationAccount.ledgerAccountId = linked.ledgerAccountId;
      }
    }

    // 6. Anti-Overdraft Derived Balance Check
    const currentSourceBal = await this.ledgerService.getDerivedBalance(sourceAccount.ledgerAccountId);
    const available = new Decimal(currentSourceBal.netBalance);
    if (available.lessThan(decAmount)) {
      throw new InsufficientFundsError(
        available.toFixed(4),
        formattedAmount,
        sourceAccount.currency,
      );
    }

    // 7. Generate Identifiers
    const transferId = `trf-${crypto.randomUUID()}`;
    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randHex = crypto.randomBytes(3).toString('hex').toUpperCase();
    const reference = `TRF-${todayStr}-${randHex}`;
    const nowIso = new Date().toISOString();

    // 8. Post Atomic Double-Entry Journal Entry
    // Double-entry banking rule for internal customer transfers:
    // Debit sender liability account (reduces bank obligation to sender)
    // Credit receiver liability account (increases bank obligation to receiver)
    // Total Debits == Total Credits == formattedAmount. Net = 0.0000.
    const memo = params.description || `Internal transfer to ${destinationAccount.accountNumber}`;
    const journalResult = await this.postingService.postJournalEntry({
      idempotencyKey: `ledger-${idempotencyKey}`,
      source: 'DOMESTIC_TRANSFER',
      description: `Internal Transfer [${reference}]: ${sourceAccount.accountNumber} -> ${destinationAccount.accountNumber}`,
      correlationId: transferId,
      actorId,
      lines: [
        {
          ledgerAccountId: sourceAccount.ledgerAccountId,
          direction: 'DEBIT',
          amount: formattedAmount,
          currency: sourceAccount.currency,
          description: `Internal transfer debit to ${destinationAccount.accountNumber} (${memo})`,
        },
        {
          ledgerAccountId: destinationAccount.ledgerAccountId,
          direction: 'CREDIT',
          amount: formattedAmount,
          currency: destinationAccount.currency,
          description: `Internal transfer credit from ${sourceAccount.accountNumber} (${memo})`,
        },
      ],
    });

    // 9. Persist Transfer Record
    const newTransfer: TransferRecord = {
      id: transferId,
      reference,
      idempotencyKey,
      sourceAccountId: sourceAccount.id,
      sourceAccountNumber: sourceAccount.accountNumber,
      sourceCustomerId: sourceAccount.customerId,
      destinationAccountId: destinationAccount.id,
      destinationAccountNumber: destinationAccount.accountNumber,
      destinationCustomerId: destinationAccount.customerId,
      amount: formattedAmount,
      currency: sourceAccount.currency,
      feeAmount: '0.0000',
      status: 'COMPLETED',
      journalEntryId: journalResult.id,
      description: memo,
      failureReason: null,
      createdAt: nowIso,
      completedAt: nowIso,
      disclaimer:
        'Simulated internal transfer for testing and demonstration. No real banking network or fund transfer occurred.',
    };

    await this.repository.save(newTransfer);

    // 10. Record Status History & Audit Log
    await this.repository.recordStatusHistory({
      id: `tsh-${crypto.randomUUID()}`,
      transferId,
      fromStatus: 'INITIATED',
      toStatus: 'COMPLETED',
      reason: 'Atomic double-entry ledger posting successful',
      changedBy: actorId,
      changedAt: nowIso,
    });

    await this.repository.recordAuditEvent({
      id: `taud-${crypto.randomUUID()}`,
      transferId,
      actorId,
      action: 'TRANSFER_COMPLETED',
      reason: `Transferred ${formattedAmount} ${sourceAccount.currency} from ${sourceAccount.accountNumber} to ${destinationAccount.accountNumber}`,
      metadata: {
        reference,
        journalEntryId: journalResult.id,
        entryNumber: journalResult.entryNumber,
        sourceAccountId: sourceAccount.id,
        destinationAccountId: destinationAccount.id,
      },
      timestamp: nowIso,
    });

    this.logger.info(`Transfer ${transferId} [${reference}] completed successfully`, {
      transferId,
      reference,
      amount: formattedAmount,
      currency: sourceAccount.currency,
      journalEntryId: journalResult.id,
    });

    // In-app notifications dispatched via Transactional Outbox
    await notificationOutboxService.queueEvent({
      eventId: `evt-trf-sent-${transferId}`,
      eventType: 'TRANSFER_COMPLETED',
      userId: sourceAccount.customerId,
      category: 'TRANSFER',
      title: 'Transfer Completed',
      message: `Successfully transferred ${formattedAmount} ${sourceAccount.currency} to ${destinationAccount.accountNumber}.`,
      referenceId: transferId,
      referenceType: 'TRANSFER',
    }).catch(() => null);

    if (destinationAccount.customerId && destinationAccount.customerId !== sourceAccount.customerId) {
      await notificationOutboxService.queueEvent({
        eventId: `evt-trf-recv-${transferId}`,
        eventType: 'FUNDS_RECEIVED',
        userId: destinationAccount.customerId,
        category: 'TRANSFER',
        title: 'Funds Received',
        message: `Received ${formattedAmount} ${sourceAccount.currency} from ${sourceAccount.accountNumber}.`,
        referenceId: transferId,
        referenceType: 'TRANSFER',
      }).catch(() => null);
    }

    // Process pending outbox events asynchronously
    notificationOutboxService.processPending().catch(() => {});

    // 11. Fetch live derived balances
    const updatedSourceBal = await this.ledgerService.getDerivedBalance(sourceAccount.ledgerAccountId);
    const updatedDestBal = await this.ledgerService.getDerivedBalance(destinationAccount.ledgerAccountId);

      return {
        transfer: newTransfer,
        sourceBalance: updatedSourceBal,
        destinationBalance: updatedDestBal,
        journalEntry: {
          id: journalResult.id,
          entryNumber: journalResult.entryNumber,
          status: journalResult.status,
          lines: journalResult.lines.map((l) => ({
            ledgerAccountId: l.ledgerAccountId,
            direction: l.direction,
            amount: l.amount,
            currency: l.currency,
            description: l.description ?? undefined,
          })),
        },
      };
    });
  }

  /**
   * Get single transfer details with ownership check
   */
  public async getTransferById(
    transferId: string,
    actorId: string,
    actorRole: string,
  ): Promise<TransferRecord & { journalLines?: any[] }> {
    const transfer = await this.repository.findById(transferId);
    if (!transfer) {
      throw new TransferDomainError(`Transfer '${transferId}' was not found.`, 404, 'TransferNotFoundError');
    }

    // Ownership check
    if (!this.isStaffRole(actorRole)) {
      const isParty = transfer.sourceCustomerId === actorId || transfer.destinationCustomerId === actorId;
      if (!isParty) {
        throw new UnauthorizedTransferError('Access denied: You may only view transfers for your own accounts.');
      }
    }

    const journalLines = transfer.journalEntryId
      ? ledgerStore.getLinesByJournalEntryId(transfer.journalEntryId)
      : [];

    return {
      ...transfer,
      journalLines,
    };
  }

  /**
   * List transfers with customer ownership filtering
   */
  public async listTransfers(
    filter: TransferListFilter,
    actorId: string,
    actorRole: string,
  ): Promise<TransferRecord[]> {
    const effectiveFilter: TransferListFilter = { ...filter };
    if (!this.isStaffRole(actorRole)) {
      effectiveFilter.customerId = actorId;
    }

    return this.repository.list(effectiveFilter);
  }

  /**
   * Get transfer history and audit trail
   */
  public async getTransferHistory(
    transferId: string,
    actorId: string,
    actorRole: string,
  ): Promise<{ statusHistory: TransferStatusHistoryRecord[]; auditEvents: TransferAuditEvent[] }> {
    const transfer = await this.repository.findById(transferId);
    if (!transfer) {
      throw new TransferDomainError(`Transfer '${transferId}' was not found.`, 404, 'TransferNotFoundError');
    }

    if (!this.isStaffRole(actorRole)) {
      const isParty = transfer.sourceCustomerId === actorId || transfer.destinationCustomerId === actorId;
      if (!isParty) {
        throw new UnauthorizedTransferError('Access denied: You may only view history for your own transfers.');
      }
    }

    const [statusHistory, auditEvents] = await Promise.all([
      this.repository.getStatusHistory(transferId),
      this.repository.getAuditEvents(transferId),
    ]);

    return { statusHistory, auditEvents };
  }
}

export const transfersService: TransfersService = new TransfersService();
