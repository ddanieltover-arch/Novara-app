/**
 * Novara Financial — Double-Entry Accounting Invariant Enforcement & Validation Engine
 * Strictly guarantees that no journal entry can be posted unless debits equal credits per currency.
 */

import Decimal from 'decimal.js';

export type LedgerDirection = 'DEBIT' | 'CREDIT';

export interface JournalLineCandidate {
  readonly id?: string;
  readonly ledgerAccountId: string;
  readonly direction: LedgerDirection;
  readonly amount: string | Decimal;
  readonly currency: string;
  readonly description?: string;
}

export interface JournalValidationResult {
  readonly isValid: boolean;
  readonly balancesByCurrency: Record<
    string,
    {
      totalDebit: string;
      totalCredit: string;
      netDifference: string;
      isBalanced: boolean;
    }
  >;
  readonly errors: string[];
}

export class DoubleEntryBalanceError extends Error {
  constructor(message: string, public readonly validationResult: JournalValidationResult) {
    super(message);
    this.name = 'DoubleEntryBalanceError';
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class DuplicateIdempotencyKeyError extends Error {
  constructor(public readonly idempotencyKey: string) {
    super(`Duplicate idempotency key '${idempotencyKey}' detected. Transaction replay prevented.`);
    this.name = 'DuplicateIdempotencyKeyError';
  }
}

export class PostedRecordImmutableError extends Error {
  constructor(public readonly recordId: string, public readonly status: string) {
    super(
      `Violation of immutable accounting policy: Journal record '${recordId}' is in status '${status}' and cannot be updated or deleted. You must post a reversal or adjustment entry.`,
    );
    this.name = 'PostedRecordImmutableError';
  }
}

/**
 * Validates the strict double-entry balancing invariant for a candidate Journal Entry.
 * 
 * Rules:
 * 1. Must contain at least two lines.
 * 2. Every line must have a strictly positive amount (> 0).
 * 3. Total Debits must EXACTLY EQUAL Total Credits for each distinct currency in the entry.
 * 4. Net difference per currency must equal zero with arbitrary precision.
 */
export function validateJournalEntryBalance(lines: readonly JournalLineCandidate[]): JournalValidationResult {
  const errors: string[] = [];

  if (!lines || lines.length < 2) {
    errors.push('A valid double-entry journal entry must contain at least 2 lines (at least one debit and one credit).');
  }

  // Accumulate debits and credits grouped by currency using Decimal.js
  const currencyTotals: Record<string, { debits: Decimal; credits: Decimal }> = {};

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const currency = line.currency.toUpperCase();

    if (!currencyTotals[currency]) {
      currencyTotals[currency] = { debits: new Decimal(0), credits: new Decimal(0) };
    }

    let parsedAmount: Decimal;
    try {
      parsedAmount = line.amount instanceof Decimal ? line.amount : new Decimal(line.amount);
    } catch {
      errors.push(`Line ${i + 1}: Amount '${line.amount}' cannot be parsed as a valid decimal.`);
      continue;
    }

    if (!parsedAmount.isPositive() || parsedAmount.isZero()) {
      errors.push(`Line ${i + 1}: Financial journal line amount must be strictly positive (> 0). Direction determines sign.`);
      continue;
    }

    if (line.direction === 'DEBIT') {
      currencyTotals[currency].debits = currencyTotals[currency].debits.plus(parsedAmount);
    } else if (line.direction === 'CREDIT') {
      currencyTotals[currency].credits = currencyTotals[currency].credits.plus(parsedAmount);
    } else {
      errors.push(`Line ${i + 1}: Invalid direction '${line.direction}'. Must be DEBIT or CREDIT.`);
    }
  }

  const balancesByCurrency: JournalValidationResult['balancesByCurrency'] = {};

  for (const [curr, totals] of Object.entries(currencyTotals)) {
    const diff = totals.debits.minus(totals.credits);
    const isBalanced = diff.isZero();

    balancesByCurrency[curr] = {
      totalDebit: totals.debits.toFixed(4),
      totalCredit: totals.credits.toFixed(4),
      netDifference: diff.toFixed(4),
      isBalanced,
    };

    if (!isBalanced) {
      errors.push(
        `Journal entry is out of balance for currency ${curr}: Debits (${totals.debits.toFixed(4)}) != Credits (${totals.credits.toFixed(4)}), delta = ${diff.toFixed(4)}.`,
      );
    }
  }

  const isValid = errors.length === 0;

  return {
    isValid,
    balancesByCurrency,
    errors,
  };
}

/**
 * Asserts that a journal entry candidate balances. Throws DoubleEntryBalanceError if unbalanced.
 */
export function assertJournalEntryBalances(lines: readonly JournalLineCandidate[]): void {
  const result = validateJournalEntryBalance(lines);
  if (!result.isValid) {
    throw new DoubleEntryBalanceError(
      `Double-entry accounting validation failed: ${result.errors.join('; ')}`,
      result,
    );
  }
}
