export class FinancialEngineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FinancialEngineError';
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class CurrencyMismatchError extends FinancialEngineError {
  constructor(public readonly expectedCurrency: string, public readonly receivedCurrency: string) {
    super(
      `Currency mismatch in financial operation: expected '${expectedCurrency}', but received '${receivedCurrency}'. Cross-currency operations require explicit conversion.`,
    );
    this.name = 'CurrencyMismatchError';
  }
}

export class InvalidMonetaryValueError extends FinancialEngineError {
  constructor(public readonly rawValue: unknown, details?: string) {
    super(`Invalid monetary value provided: ${JSON.stringify(rawValue)}.${details ? ` ${details}` : ''}`);
    this.name = 'InvalidMonetaryValueError';
  }
}

export class UnsupportedCurrencyError extends FinancialEngineError {
  constructor(public readonly invalidCurrency: unknown) {
    super(`Unsupported currency: ${String(invalidCurrency)}. Currency must be ISO 4217 compliant.`);
    this.name = 'UnsupportedCurrencyError';
  }
}

export class PrecisionExceededError extends FinancialEngineError {
  constructor(public readonly currency: string, public readonly maxDecimals: number, public readonly receivedDecimals: number) {
    super(
      `Monetary amount exceeds allowed decimal scale for currency ${currency}. Allowed: ${maxDecimals}, received: ${receivedDecimals}.`,
    );
    this.name = 'PrecisionExceededError';
  }
}
