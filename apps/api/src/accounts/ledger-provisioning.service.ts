/**
 * Novara Financial — Ledger Provisioning Service Interface & Implementation
 * Stage 1, Prompt 06
 *
 * Links customer account provisioning to the double-entry General Ledger.
 * Strictly enforces that customer balances are never mutable fields, but are
 * derived entirely from verified double-entry ledger lines.
 */

import { ledgerStore, ledgerPostingService, LedgerStoreService, LedgerPostingService } from '@novara/database';
import { CustomerAccountBalanceSummary, PlatformCurrencyCode } from '@novara/shared';
import { StructuredLogger } from '../common/logger/structured-logger.service.ts';

export interface ProvisionLedgerAccountParams {
  customerAccountId: string;
  customerId: string;
  currency: PlatformCurrencyCode;
  accountType: string;
  simulatedAccountNumber: string;
}

export interface LedgerProvisioningResult {
  ledgerAccountId: string;
  ledgerAccountNumber: string;
  isExisting: boolean;
}

export interface LedgerProvisioningService {
  provisionCustomerLedgerAccount(params: ProvisionLedgerAccountParams): Promise<LedgerProvisioningResult>;
  getDerivedBalance(ledgerAccountId: string): Promise<CustomerAccountBalanceSummary>;
  getLinkedLedgerAccount?(customerAccountId: string): { ledgerAccountId: string; ledgerAccountNumber: string } | null;
}

export class DefaultLedgerProvisioningService implements LedgerProvisioningService {
  private readonly logger = new StructuredLogger('LedgerProvisioningService');

  constructor(
    private readonly store: LedgerStoreService = ledgerStore,
    private readonly posting: LedgerPostingService = ledgerPostingService,
  ) {}

  /**
   * Idempotently provisions or locates a customer liability ledger account in the General Ledger.
   * In double-entry banking accounting, customer deposits and wallet balances are classified
   * as LIABILITIES (funds owed to customers by the institution).
   */
  public async provisionCustomerLedgerAccount(
    params: ProvisionLedgerAccountParams,
  ): Promise<LedgerProvisioningResult> {
    const { customerAccountId, customerId, currency, accountType, simulatedAccountNumber } = params;

    // Check if a ledger account is already linked to this customer account ID
    const existing = this.store.findAccountByCustomerAccountId(customerAccountId);
    if (existing) {
      this.logger.info('Customer ledger account already provisioned. Reusing existing link.', {
        customerAccountId,
        ledgerAccountId: existing.id,
        ledgerAccountNumber: existing.accountNumber,
      });
      return {
        ledgerAccountId: existing.id,
        ledgerAccountNumber: existing.accountNumber,
        isExisting: true,
      };
    }

    // Generate unique ledger account number: 2010-<CURRENCY>-<RANDOM6>
    const randomSuffix = Math.floor(100000 + Math.random() * 900000);
    const ledgerAccountNumber = `2010-${currency}-${randomSuffix}`;

    try {
      const created = this.store.createAccount({
        accountNumber: ledgerAccountNumber,
        name: `Customer ${accountType} (${customerId.slice(-6)} - ${currency})`,
        type: 'LIABILITY',
        currency,
        description: `Simulated customer ${accountType.toLowerCase()} liability account for user ${customerId} [${simulatedAccountNumber}]`,
        customerAccountId,
        isSystemAccount: false,
      });

      this.logger.info('Created customer liability ledger account', {
        customerAccountId,
        customerId,
        currency,
        ledgerAccountId: created.id,
        ledgerAccountNumber: created.accountNumber,
      });

      this.store.recordAuditLog({
        actorId: 'SYSTEM_ACCOUNT_PROVISIONER',
        targetId: created.id,
        action: 'CUSTOMER_LEDGER_ACCOUNT_PROVISIONED',
        resource: 'ledger_accounts',
        metadata: {
          customerAccountId,
          customerId,
          currency,
          ledgerAccountNumber: created.accountNumber,
          accountType,
          simulatedAccountNumber,
        },
      });

      return {
        ledgerAccountId: created.id,
        ledgerAccountNumber: created.accountNumber,
        isExisting: false,
      };
    } catch (err: any) {
      this.logger.error('Failed to provision ledger liability account', {
        customerAccountId,
        customerId,
        currency,
        error: err.message,
      });
      throw new Error(`Failed to create ledger liability account: ${err.message}`);
    }
  }

  /**
   * Resolves the linked ledger account for a given customer account ID.
   */
  public getLinkedLedgerAccount(customerAccountId: string): { ledgerAccountId: string; ledgerAccountNumber: string } | null {
    const acc = this.store.findAccountByCustomerAccountId(customerAccountId);
    if (!acc) return null;
    return {
      ledgerAccountId: acc.id,
      ledgerAccountNumber: acc.accountNumber,
    };
  }

  /**
   * Derives real-time balance directly from the double-entry general ledger.
   * There are NO mutable balance fields on customer accounts!
   */
  public async getDerivedBalance(ledgerAccountId: string): Promise<CustomerAccountBalanceSummary> {
    const acc = this.store.findAccountById(ledgerAccountId);
    if (!acc) {
      return {
        totalDebits: '0.0000',
        totalCredits: '0.0000',
        netBalance: '0.0000',
        currency: 'USD',
      };
    }

    const summary = this.posting.getAccountBalance(ledgerAccountId);
    return {
      totalDebits: summary.totalDebits,
      totalCredits: summary.totalCredits,
      netBalance: summary.netBalance,
      currency: summary.currency,
    };
  }
}

export const ledgerProvisioningService: LedgerProvisioningService = new DefaultLedgerProvisioningService();
