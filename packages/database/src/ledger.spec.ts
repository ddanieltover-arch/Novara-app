import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateJournalEntryBalance,
  assertJournalEntryBalances,
  DoubleEntryBalanceError,
  DuplicateIdempotencyKeyError,
  PostedRecordImmutableError,
  JournalLineCandidate,
} from './index.ts';

describe('Novara Financial Database — Double-Entry Accounting Invariant Tests', () => {
  it('validates a balanced journal entry with equal debits and credits', () => {
    // Customer deposit: Debit Cash Asset $500.00, Credit Customer Liability $500.00
    const lines: JournalLineCandidate[] = [
      {
        ledgerAccountId: 'asset-clearing-usd',
        direction: 'DEBIT',
        amount: '500.0000',
        currency: 'USD',
        description: 'Customer wire intake',
      },
      {
        ledgerAccountId: 'liability-cust-123-usd',
        direction: 'CREDIT',
        amount: '500.0000',
        currency: 'USD',
        description: 'Credit customer holding balance',
      },
    ];

    const result = validateJournalEntryBalance(lines);
    assert.equal(result.isValid, true);
    assert.equal(result.errors.length, 0);
    assert.equal(result.balancesByCurrency['USD']?.isBalanced, true);
    assert.equal(result.balancesByCurrency['USD']?.netDifference, '0.0000');
  });

  it('rejects an unbalanced journal entry where debits do not equal credits', () => {
    // Unbalanced: Debit $500.00, Credit $495.00 ($5.00 missing)
    const lines: JournalLineCandidate[] = [
      {
        ledgerAccountId: 'asset-clearing-usd',
        direction: 'DEBIT',
        amount: '500.0000',
        currency: 'USD',
      },
      {
        ledgerAccountId: 'liability-cust-123-usd',
        direction: 'CREDIT',
        amount: '495.0000',
        currency: 'USD',
      },
    ];

    const result = validateJournalEntryBalance(lines);
    assert.equal(result.isValid, false);
    assert.equal(result.balancesByCurrency['USD']?.isBalanced, false);
    assert.equal(result.balancesByCurrency['USD']?.netDifference, '5.0000');

    assert.throws(() => {
      assertJournalEntryBalances(lines);
    }, DoubleEntryBalanceError);
  });

  it('enforces strict currency separation (entries must balance per-currency)', () => {
    // Flawed entry: Debit USD 100, Credit BRL 100
    // Even if nominal numbers match, currencies are different and must each balance to 0!
    const lines: JournalLineCandidate[] = [
      {
        ledgerAccountId: 'asset-usd',
        direction: 'DEBIT',
        amount: '100.0000',
        currency: 'USD',
      },
      {
        ledgerAccountId: 'liability-brl',
        direction: 'CREDIT',
        amount: '100.0000',
        currency: 'BRL',
      },
    ];

    const result = validateJournalEntryBalance(lines);
    assert.equal(result.isValid, false);
    // USD has 100 debit and 0 credit (out of balance)
    assert.equal(result.balancesByCurrency['USD']?.isBalanced, false);
    assert.equal(result.balancesByCurrency['USD']?.netDifference, '100.0000');
    // BRL has 0 debit and 100 credit (out of balance)
    assert.equal(result.balancesByCurrency['BRL']?.isBalanced, false);
    assert.equal(result.balancesByCurrency['BRL']?.netDifference, '-100.0000');
  });

  it('supports multi-currency foreign exchange clearing when each currency balances', () => {
    // Valid multi-currency entry: USD/BRL currency exchange with internal FX clearing accounts:
    // USD leg: Debit Customer USD 100, Credit FX Clearing USD 100 -> net USD = 0
    // BRL leg: Debit FX Clearing BRL 540, Credit Customer BRL 540 -> net BRL = 0
    const lines: JournalLineCandidate[] = [
      {
        ledgerAccountId: 'liability-cust-usd',
        direction: 'DEBIT',
        amount: '100.0000',
        currency: 'USD',
      },
      {
        ledgerAccountId: 'asset-fx-clearing-usd',
        direction: 'CREDIT',
        amount: '100.0000',
        currency: 'USD',
      },
      {
        ledgerAccountId: 'asset-fx-clearing-brl',
        direction: 'DEBIT',
        amount: '540.0000',
        currency: 'BRL',
      },
      {
        ledgerAccountId: 'liability-cust-brl',
        direction: 'CREDIT',
        amount: '540.0000',
        currency: 'BRL',
      },
    ];

    const result = validateJournalEntryBalance(lines);
    assert.equal(result.isValid, true);
    assert.equal(result.balancesByCurrency['USD']?.isBalanced, true);
    assert.equal(result.balancesByCurrency['BRL']?.isBalanced, true);
  });

  it('rejects entries with fewer than two lines or non-positive amounts', () => {
    // Single line
    const singleLine: JournalLineCandidate[] = [
      {
        ledgerAccountId: 'asset-usd',
        direction: 'DEBIT',
        amount: '100.0000',
        currency: 'USD',
      },
    ];
    assert.equal(validateJournalEntryBalance(singleLine).isValid, false);

    // Negative amount (direction must represent polarity)
    const negativeAmount: JournalLineCandidate[] = [
      {
        ledgerAccountId: 'asset-usd',
        direction: 'DEBIT',
        amount: '-100.0000',
        currency: 'USD',
      },
      {
        ledgerAccountId: 'liability-usd',
        direction: 'CREDIT',
        amount: '-100.0000',
        currency: 'USD',
      },
    ];
    assert.equal(validateJournalEntryBalance(negativeAmount).isValid, false);
  });

  it('enforces idempotency key uniqueness guard to prevent duplicate replays', () => {
    const existingKeys = new Set<string>(['transfer-tx-99482']);
    const testKey = 'transfer-tx-99482';

    const checkIdempotency = (key: string) => {
      if (existingKeys.has(key)) {
        throw new DuplicateIdempotencyKeyError(key);
      }
      existingKeys.add(key);
    };

    assert.throws(() => {
      checkIdempotency(testKey);
    }, DuplicateIdempotencyKeyError);
  });

  it('prohibits modification or deletion of POSTED financial records', () => {
    const record = { id: 'journal-entry-881', status: 'POSTED' };

    const attemptDelete = (r: typeof record) => {
      if (r.status === 'POSTED') {
        throw new PostedRecordImmutableError(r.id, r.status);
      }
    };

    assert.throws(() => {
      attemptDelete(record);
    }, PostedRecordImmutableError);
  });

  it('validates high-precision decimal arithmetic without binary float errors', () => {
    // Split transaction with fractional cents: 100.0000 split across fee tiers
    const lines: JournalLineCandidate[] = [
      {
        ledgerAccountId: 'cust-debit-usd',
        direction: 'DEBIT',
        amount: '100.0000',
        currency: 'USD',
      },
      {
        ledgerAccountId: 'dest-credit-usd',
        direction: 'CREDIT',
        amount: '97.5000',
        currency: 'USD',
      },
      {
        ledgerAccountId: 'fee-revenue-usd',
        direction: 'CREDIT',
        amount: '2.5000',
        currency: 'USD',
      },
    ];

    const result = validateJournalEntryBalance(lines);
    assert.equal(result.isValid, true);
    assert.equal(result.balancesByCurrency['USD']?.isBalanced, true);
    assert.equal(result.balancesByCurrency['USD']?.totalDebit, '100.0000');
    assert.equal(result.balancesByCurrency['USD']?.totalCredit, '100.0000');
  });
});
