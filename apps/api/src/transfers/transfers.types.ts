/**
 * Novara Financial — Internal Transfers & Transaction Processing Types
 * Stage 1, Prompt 07
 *
 * Defines domain errors, invariants, and contract interfaces for simulation-only
 * internal same-currency transfers.
 */

export class TransferDomainError extends Error {
  public readonly status: number;
  public readonly error: string;

  constructor(message: string, status = 400, error = 'TransferDomainError') {
    super(message);
    this.name = error;
    this.status = status;
    this.error = error;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class InsufficientFundsError extends TransferDomainError {
  constructor(available: string, requested: string, currency: string) {
    super(
      `Insufficient available funds. Available balance is ${available} ${currency}, but transfer request requires ${requested} ${currency}. Overdrafts are strictly prohibited.`,
      400,
      'InsufficientFundsError',
    );
  }
}

export class CrossCurrencyTransferNotSupportedError extends TransferDomainError {
  constructor(sourceCurrency: string, destCurrency: string) {
    super(
      `Cross-currency transfer from ${sourceCurrency} to ${destCurrency} is not supported in this milestone. Internal transfers are restricted to same-currency transactions only.`,
      400,
      'CrossCurrencyTransferNotSupportedError',
    );
  }
}

export class SelfTransferProhibitedError extends TransferDomainError {
  constructor(accountNumber: string) {
    super(
      `Self-transfer to the same account (${accountNumber}) is prohibited. Source and destination accounts must be distinct.`,
      400,
      'SelfTransferProhibitedError',
    );
  }
}

export class SourceAccountInactiveError extends TransferDomainError {
  constructor(accountId: string, status: string, reason?: string | null) {
    super(
      `Cannot initiate transfer from account '${accountId}' because it is in status '${status}'.${
        reason ? ` Reason: ${reason}.` : ''
      } Only ACTIVE accounts can initiate outbound transfers.`,
      400,
      'SourceAccountInactiveError',
    );
  }
}

export class DestinationAccountInactiveError extends TransferDomainError {
  constructor(accountNumber: string, status: string, reason?: string | null) {
    super(
      `Cannot execute transfer to destination account '${accountNumber}' because it is in status '${status}'.${
        reason ? ` Reason: ${reason}.` : ''
      } Inactive or suspended accounts cannot receive inbound transfers.`,
      400,
      'DestinationAccountInactiveError',
    );
  }
}

export class TransferAccountNotFoundError extends TransferDomainError {
  constructor(identifier: string) {
    super(`Account '${identifier}' was not found.`, 404, 'TransferAccountNotFoundError');
  }
}

export class UnauthorizedTransferError extends TransferDomainError {
  constructor(message = 'Access denied: You may only initiate transfers from accounts that you own.') {
    super(message, 403, 'UnauthorizedTransferError');
  }
}

export class TransferLimitExceededError extends TransferDomainError {
  constructor(amount: string, limit: string, currency: string) {
    super(
      `Single transfer amount of ${amount} ${currency} exceeds the maximum single-transaction limit of ${limit} ${currency}.`,
      400,
      'TransferLimitExceededError',
    );
  }
}

export class InvalidTransferAmountError extends TransferDomainError {
  constructor(message: string) {
    super(message, 400, 'InvalidTransferAmountError');
  }
}
