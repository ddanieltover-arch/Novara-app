/**
 * Novara Financial — Customer Account Provisioning & Lifecycle Types
 * Stage 1, Prompt 06
 *
 * Defines domain errors, lifecycle transition matrices, and internal contract interfaces.
 */

import { CustomerAccountStatus, CustomerAccountType } from '@novara/shared';

export class AccountDomainError extends Error {
  public readonly status: number;
  public readonly error: string;

  constructor(message: string, status = 400, error = 'AccountDomainError') {
    super(message);
    this.name = error;
    this.status = status;
    this.error = error;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class AccountNotFoundError extends AccountDomainError {
  constructor(accountId: string) {
    super(`Customer account '${accountId}' was not found.`, 404, 'AccountNotFoundError');
  }
}

export class DuplicateAccountError extends AccountDomainError {
  constructor(customerId: string, currency: string) {
    super(
      `An account in currency '${currency}' already exists for customer '${customerId}'. Duplicate account provisioning is strictly prohibited.`,
      409,
      'DuplicateAccountError',
    );
  }
}

export class UnsupportedAccountCurrencyError extends AccountDomainError {
  constructor(currency: string, market?: string) {
    super(
      `Currency '${currency}' is not a supported ISO-4217 currency code${market ? ` in market '${market}'` : ''}.`,
      400,
      'UnsupportedAccountCurrencyError',
    );
  }
}

export class UnapprovedCustomerError extends AccountDomainError {
  constructor(customerId: string, currentStatus?: string) {
    super(
      `Customer '${customerId}' does not have an APPROVED onboarding application (current status: ${currentStatus || 'NOT_STARTED'}). Customer accounts can only be provisioned after verified onboarding approval.`,
      403,
      'UnapprovedCustomerError',
    );
  }
}

export class BusinessAccountProhibitedError extends AccountDomainError {
  constructor(customerId: string) {
    super(
      `Customer '${customerId}' is registered as a BUSINESS account. Business account provisioning is deferred and prohibited in this development milestone.`,
      403,
      'BusinessAccountProhibitedError',
    );
  }
}

export class InvalidStateTransitionError extends AccountDomainError {
  constructor(fromStatus: CustomerAccountStatus, toStatus: CustomerAccountStatus, reason?: string) {
    super(
      `Illegal account lifecycle transition from '${fromStatus}' to '${toStatus}'. ${reason || 'This state transition is strictly disallowed by banking accounting controls.'}`,
      400,
      'InvalidStateTransitionError',
    );
  }
}

export class TerminalAccountStateError extends AccountDomainError {
  constructor(accountId: string, operation: string) {
    super(
      `Cannot execute operation '${operation}' on account '${accountId}' because it is in terminal state 'CLOSED'. Closed accounts cannot be modified or reactivated.`,
      400,
      'TerminalAccountStateError',
    );
  }
}

export class AccountOwnershipError extends AccountDomainError {
  constructor(message = 'Access denied: You may only view or manage your own accounts.') {
    super(message, 403, 'AccountOwnershipError');
  }
}

/**
 * State Transition Rule Matrix
 * Defines permitted lifecycle transitions and whether they are allowed.
 */
export const PERMITTED_STATE_TRANSITIONS: Record<CustomerAccountStatus, readonly CustomerAccountStatus[]> = {
  PENDING_ACTIVATION: ['ACTIVE', 'CLOSED'],
  ACTIVE: ['RESTRICTED', 'SUSPENDED', 'CLOSED'],
  RESTRICTED: ['ACTIVE', 'SUSPENDED', 'CLOSED'],
  SUSPENDED: ['ACTIVE', 'CLOSED'],
  CLOSED: [], // Terminal state: zero transitions permitted
};
