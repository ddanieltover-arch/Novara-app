import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Decimal from 'decimal.js';
import {
  LedgerPostingService,
  LedgerStoreService,
  DoubleEntryBalanceError,
  DuplicateIdempotencyKeyError,
  PostedRecordImmutableError,
} from './index.ts';

describe('Novara Financial — Persistent Double-Entry Ledger Posting Tests (Stage 1, Prompt 05)', () => {
  let store: LedgerStoreService;
  let postingService: LedgerPostingService;

  beforeEach(() => {
    store = new LedgerStoreService();
    postingService = new LedgerPostingService(store);
  });

  it('1. Balanced Journal Posting > posts valid balanced multi-line journal entry atomically', async () => {
    const idempotencyKey = `idem-${Date.now()}-1`;
    const result = await postingService.postJournalEntry({
      idempotencyKey,
      source: 'INITIAL_DEPOSIT',
      description: 'Initial customer capitalization',
      correlationId: 'corr-001',
      actorId: 'usr-ops-005',
      lines: [
        {
          ledgerAccountId: 'asset-clearing-usd',
          direction: 'DEBIT',
          amount: '1500.0000',
          currency: 'USD',
          description: 'Cash deposit clearing',
        },
        {
          ledgerAccountId: 'liability-cust-usd',
          direction: 'CREDIT',
          amount: '1500.0000',
          currency: 'USD',
          description: 'Customer wallet allocation',
        },
      ],
    });

    assert.ok(result.id);
    assert.equal(result.status, 'POSTED');
    assert.ok(result.entryNumber.startsWith('JE-'));
    assert.equal(result.lines.length, 2);
    assert.equal(result.balancesByCurrency['USD']?.isBalanced, true);
    assert.equal(result.balancesByCurrency['USD']?.totalDebit, '1500.0000');
    assert.equal(result.balancesByCurrency['USD']?.totalCredit, '1500.0000');
    assert.equal(result.balancesByCurrency['USD']?.netDifference, '0.0000');

    // Confirm persisted in store
    const persisted = store.findJournalEntryById(result.id);
    assert.ok(persisted);
    assert.equal(persisted?.status, 'POSTED');
  });

  it('2. Unbalanced Journal Rejection > rejects entry when debits != credits', async () => {
    const idempotencyKey = `idem-${Date.now()}-2`;
    await assert.rejects(
      async () => {
        await postingService.postJournalEntry({
          idempotencyKey,
          source: 'DOMESTIC_TRANSFER',
          description: 'Flawed unbalancing transfer',
          correlationId: 'corr-002',
          lines: [
            {
              ledgerAccountId: 'asset-clearing-usd',
              direction: 'DEBIT',
              amount: '100.0000',
              currency: 'USD',
            },
            {
              ledgerAccountId: 'liability-cust-usd',
              direction: 'CREDIT',
              amount: '90.0000',
              currency: 'USD',
            },
          ],
        });
      },
      (err: any) => {
        assert.ok(err instanceof DoubleEntryBalanceError);
        assert.equal(err.validationResult.balancesByCurrency['USD']?.isBalanced, false);
        assert.equal(err.validationResult.balancesByCurrency['USD']?.netDifference, '10.0000');
        return true;
      },
    );

    // Verify nothing was persisted
    const existing = store.findJournalEntryByIdempotencyKey(idempotencyKey);
    assert.equal(existing, null);
  });

  it('3. Multi-Currency Isolation > validates currency clearing legs without cross-currency offset', async () => {
    // Valid multi-currency entry: USD/BRL remittance using internal FX clearing accounts
    const idempotencyKey = `idem-fx-${Date.now()}`;
    const result = await postingService.postJournalEntry({
      idempotencyKey,
      source: 'INTERNATIONAL_TRANSFER',
      description: 'US to Brazil cross-border remittance',
      correlationId: 'corr-fx-001',
      lines: [
        // USD leg (balanced: net USD = 0)
        {
          ledgerAccountId: 'liability-cust-usd',
          direction: 'DEBIT',
          amount: '200.0000',
          currency: 'USD',
          description: 'Debit US sender wallet',
        },
        {
          ledgerAccountId: 'asset-fx-clearing-usd',
          direction: 'CREDIT',
          amount: '200.0000',
          currency: 'USD',
          description: 'Credit USD FX clearing',
        },
        // BRL leg (balanced: net BRL = 0)
        {
          ledgerAccountId: 'asset-fx-clearing-brl',
          direction: 'DEBIT',
          amount: '1080.0000',
          currency: 'BRL',
          description: 'Debit BRL FX clearing',
        },
        {
          ledgerAccountId: 'liability-cust-brl',
          direction: 'CREDIT',
          amount: '1080.0000',
          currency: 'BRL',
          description: 'Credit Brazil recipient wallet',
        },
      ],
    });

    assert.equal(result.status, 'POSTED');
    assert.equal(result.balancesByCurrency['USD']?.isBalanced, true);
    assert.equal(result.balancesByCurrency['BRL']?.isBalanced, true);
  });

  it('4. Duplicate Idempotency Replay > returns cached journal entry on identical replay', async () => {
    const idempotencyKey = `idem-replay-${Date.now()}`;
    const entryInput = {
      idempotencyKey,
      source: 'FEE_ASSESSMENT' as const,
      description: 'Platform service fee',
      correlationId: 'corr-fee-01',
      lines: [
        {
          ledgerAccountId: 'liability-cust-usd',
          direction: 'DEBIT' as const,
          amount: '5.0000',
          currency: 'USD',
        },
        {
          ledgerAccountId: 'revenue-fee-usd',
          direction: 'CREDIT' as const,
          amount: '5.0000',
          currency: 'USD',
        },
      ],
    };

    const firstPost = await postingService.postJournalEntry(entryInput);
    const secondPost = await postingService.postJournalEntry(entryInput);

    // Exact same entry returned idempotently
    assert.equal(firstPost.id, secondPost.id);
    assert.equal(firstPost.entryNumber, secondPost.entryNumber);
  });

  it('5. Posted Record Immutability > blocks update and delete of POSTED records', async () => {
    const entry = await postingService.postJournalEntry({
      idempotencyKey: `idem-immut-${Date.now()}`,
      source: 'SYSTEM_SETTLEMENT',
      description: 'Settlement batch',
      correlationId: 'corr-immut-01',
      lines: [
        {
          ledgerAccountId: 'asset-clearing-usd',
          direction: 'DEBIT',
          amount: '100.0000',
          currency: 'USD',
        },
        {
          ledgerAccountId: 'liability-cust-usd',
          direction: 'CREDIT',
          amount: '100.0000',
          currency: 'USD',
        },
      ],
    });

    // Attempting to modify description or amounts of POSTED entry
    assert.throws(() => {
      store.updateJournalEntry(entry.id, { description: 'Tampered description' });
    }, PostedRecordImmutableError);

    // Attempting to delete POSTED entry
    assert.throws(() => {
      store.deleteJournalEntry(entry.id);
    }, PostedRecordImmutableError);
  });

  it('6. Reversal Correctness > inverts all lines and updates original status to REVERSED', async () => {
    const original = await postingService.postJournalEntry({
      idempotencyKey: `idem-orig-${Date.now()}`,
      source: 'DOMESTIC_TRANSFER',
      description: 'Erronous domestic payment',
      correlationId: 'corr-rev-01',
      lines: [
        {
          ledgerAccountId: 'liability-cust-usd',
          direction: 'DEBIT',
          amount: '250.0000',
          currency: 'USD',
          description: 'Sender debit',
        },
        {
          ledgerAccountId: 'asset-clearing-usd',
          direction: 'CREDIT',
          amount: '250.0000',
          currency: 'USD',
          description: 'Clearing credit',
        },
      ],
    });

    const { original: updatedOriginal, reversal } = await postingService.reverseJournalEntry({
      journalEntryId: original.id,
      reason: 'Customer initiated duplicate payment in error',
      actorId: 'usr-ops-005',
    });

    assert.equal(updatedOriginal.status, 'REVERSED');
    assert.ok(updatedOriginal.reversedAt);

    assert.equal(reversal.status, 'POSTED');
    assert.equal(reversal.source, 'REVERSAL');
    assert.ok(reversal.description.includes('Reversal of'));

    // Check lines were inverted
    const reversalCustLine = reversal.lines.find((l) => l.ledgerAccountId === 'liability-cust-usd');
    const reversalClearingLine = reversal.lines.find((l) => l.ledgerAccountId === 'asset-clearing-usd');

    assert.equal(reversalCustLine?.direction, 'CREDIT'); // Original was DEBIT
    assert.equal(reversalClearingLine?.direction, 'DEBIT'); // Original was CREDIT
    assert.equal(reversalCustLine?.amount, '250.0000');
    assert.equal(reversalClearingLine?.amount, '250.0000');
  });

  it('7. Ledger Balance & Classification > computes correct normal balances per account type', async () => {
    // Post initial deposit: Debit Asset $1000, Credit Liability $1000
    await postingService.postJournalEntry({
      idempotencyKey: `idem-bal-${Date.now()}-1`,
      source: 'INITIAL_DEPOSIT',
      description: 'Customer deposit',
      correlationId: 'corr-bal-1',
      lines: [
        {
          ledgerAccountId: 'asset-clearing-usd',
          direction: 'DEBIT',
          amount: '1000.0000',
          currency: 'USD',
        },
        {
          ledgerAccountId: 'liability-cust-usd',
          direction: 'CREDIT',
          amount: '1000.0000',
          currency: 'USD',
        },
      ],
    });

    // Post fee assessment: Debit Liability $15, Credit Revenue $15
    await postingService.postJournalEntry({
      idempotencyKey: `idem-bal-${Date.now()}-2`,
      source: 'FEE_ASSESSMENT',
      description: 'Account maintenance fee',
      correlationId: 'corr-bal-2',
      lines: [
        {
          ledgerAccountId: 'liability-cust-usd',
          direction: 'DEBIT',
          amount: '15.0000',
          currency: 'USD',
        },
        {
          ledgerAccountId: 'revenue-fee-usd',
          direction: 'CREDIT',
          amount: '15.0000',
          currency: 'USD',
        },
      ],
    });

    // Check ASSET account balance: Normal balance = Debits - Credits = 1000 - 0 = 1000
    const assetBalance = postingService.getAccountBalance('asset-clearing-usd');
    assert.equal(assetBalance.netBalance, '1000.0000');
    assert.equal(assetBalance.totalDebits, '1000.0000');
    assert.equal(assetBalance.totalCredits, '0.0000');

    // Check LIABILITY account balance: Normal balance = Credits - Debits = 1000 - 15 = 985
    const liabilityBalance = postingService.getAccountBalance('liability-cust-usd');
    assert.equal(liabilityBalance.netBalance, '985.0000');
    assert.equal(liabilityBalance.totalCredits, '1000.0000');
    assert.equal(liabilityBalance.totalDebits, '15.0000');

    // Check REVENUE account balance: Normal balance = Credits - Debits = 15 - 0 = 15
    const revenueBalance = postingService.getAccountBalance('revenue-fee-usd');
    assert.equal(revenueBalance.netBalance, '15.0000');
  });

  it('8. Trial Balance Report > aggregates debits and credits and asserts zero delta', async () => {
    // Post multi-split entry:
    // Debit Asset 500
    // Credit Liability 490
    // Credit Revenue 10
    await postingService.postJournalEntry({
      idempotencyKey: `idem-tb-${Date.now()}`,
      source: 'DOMESTIC_TRANSFER',
      description: 'Wire with fee deduction',
      correlationId: 'corr-tb-1',
      lines: [
        {
          ledgerAccountId: 'asset-clearing-usd',
          direction: 'DEBIT',
          amount: '500.0000',
          currency: 'USD',
        },
        {
          ledgerAccountId: 'liability-cust-usd',
          direction: 'CREDIT',
          amount: '490.0000',
          currency: 'USD',
        },
        {
          ledgerAccountId: 'revenue-fee-usd',
          direction: 'CREDIT',
          amount: '10.0000',
          currency: 'USD',
        },
      ],
    });

    const report = postingService.getTrialBalance('USD');
    assert.equal(report.isBalanced, true);
    assert.equal(report.netDelta, '0.0000');
    assert.equal(new Decimal(report.totalDebits).equals(report.totalCredits), true);
  });
});
