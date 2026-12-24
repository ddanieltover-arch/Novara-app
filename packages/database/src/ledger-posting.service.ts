import crypto from 'node:crypto';
import Decimal from 'decimal.js';
import {
  PostJournalEntryInput,
  JournalEntryWithLines,
  ReverseJournalEntryInput,
  TrialBalanceReport,
  TrialBalanceAccountItem,
  LedgerBalanceSummary,
  DbJournalEntryRecord,
  DbLedgerAccountType,
} from './types.ts';
import {
  validateJournalEntryBalance,
  assertJournalEntryBalances,
  DoubleEntryBalanceError,
  DuplicateIdempotencyKeyError,
  PostedRecordImmutableError,
} from './ledger-validator.ts';
import { LedgerStoreService, ledgerStore } from './ledger-store.service.ts';
import { CURRENCY_REGISTRY, SupportedCurrency } from '@novara/financial-engine';

export class LedgerPostingService {
  constructor(private readonly store: LedgerStoreService = ledgerStore) {}

  private static readonly reversalLocks: Set<string> = new Set();

  /**
   * Posts a balanced, multi-currency double-entry journal entry atomically.
   */
  public async postJournalEntry(input: PostJournalEntryInput): Promise<JournalEntryWithLines> {
    // 1. Idempotency Check
    const existing = this.store.findJournalEntryByIdempotencyKey(input.idempotencyKey);
    if (existing) {
      if (existing.status === 'POSTED' || existing.status === 'REVERSED') {
        const lines = this.store.getLinesByJournalEntryId(existing.id);
        const validation = validateJournalEntryBalance(
          lines.map((l) => ({ ...l, description: l.description ?? undefined })),
        );
        return {
          ...existing,
          lines,
          balancesByCurrency: validation.balancesByCurrency,
        };
      }
      throw new DuplicateIdempotencyKeyError(input.idempotencyKey);
    }

    // 2. Concurrency Lock Guard
    const acquired = this.store.acquirePostingLock(input.idempotencyKey);
    if (!acquired) {
      throw new Error(`Concurrent posting in progress for idempotency key '${input.idempotencyKey}'.`);
    }

    try {
      // 3. Validate line count
      if (!input.lines || input.lines.length < 2) {
        throw new DoubleEntryBalanceError(
          'A valid double-entry journal entry must contain at least 2 lines (at least one debit and one credit).',
          {
            isValid: false,
            balancesByCurrency: {},
            errors: ['Fewer than 2 lines provided.'],
          },
        );
      }

      // 4. Validate accounts, active status, amounts and currency configurations
      for (let i = 0; i < input.lines.length; i++) {
        const line = input.lines[i]!;

        // Validate positive monetary amount
        try {
          const decAmount = new Decimal(line.amount);
          if (decAmount.isNegative() || decAmount.isZero() || decAmount.isNaN()) {
            throw new Error(`Monetary amount on line ${i + 1} must be strictly positive (got: '${line.amount}').`);
          }
        } catch (e: any) {
          throw new DoubleEntryBalanceError(`Invalid monetary amount on line ${i + 1}: ${e.message}`, {
            isValid: false,
            balancesByCurrency: {},
            errors: [`Invalid amount format on line ${i + 1}: ${line.amount}`],
          });
        }

        let account = this.store.findAccountById(line.ledgerAccountId);
        if (!account) {
          await this.store.syncFromDatabase();
          account = this.store.findAccountById(line.ledgerAccountId);
        }
        if (!account) {
          throw new Error(`Ledger account '${line.ledgerAccountId}' on line ${i + 1} does not exist.`);
        }
        if (!account.isActive) {
          throw new Error(`Ledger account '${account.accountNumber}' (${account.name}) is inactive/suspended.`);
        }

        const upperCurrency = line.currency.toUpperCase() as SupportedCurrency;
        if (!CURRENCY_REGISTRY[upperCurrency]) {
          throw new Error(`Unsupported currency '${line.currency}' on line ${i + 1}.`);
        }
        if (account.currency !== upperCurrency) {
          throw new Error(
            `Currency mismatch on line ${i + 1}: Account '${account.accountNumber}' currency is ${account.currency}, but line specifies ${line.currency}.`,
          );
        }
      }

      // 5. Strict Double-Entry Balance Assertion (per-currency)
      const validationResult = validateJournalEntryBalance(input.lines);
      if (!validationResult.isValid) {
        throw new DoubleEntryBalanceError(
          `Double-entry accounting validation failed: ${validationResult.errors.join('; ')}`,
          validationResult,
        );
      }

      // 6. Generate stable entry number if not provided
      const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const entryNumber = input.entryNumber || `JE-${today}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

      // Await any pending account creations in PostgreSQL
      for (const line of input.lines) {
        await this.store.awaitPendingWrites(line.ledgerAccountId);
      }

      // 7. Atomically persist via store
      const { journalEntry, lines } = this.store.savePostedJournalEntry(
        {
          entryNumber,
          idempotencyKey: input.idempotencyKey,
          status: 'POSTED',
          source: input.source,
          description: input.description,
          correlationId: input.correlationId,
        },
        input.lines.map((l) => ({
          ledgerAccountId: l.ledgerAccountId,
          direction: l.direction,
          amount: l.amount,
          currency: l.currency,
          description: l.description || null,
        })),
        input.actorId,
      );

      // Await database write to guarantee durable PostgreSQL persistence
      await this.store.awaitPendingWrites(journalEntry.id);

      return {
        ...journalEntry,
        lines,
        balancesByCurrency: validationResult.balancesByCurrency,
      };
    } finally {
      this.store.releasePostingLock(input.idempotencyKey);
    }
  }

  /**
   * Reverses a posted journal entry by generating an exact inverted counter-entry.
   */
  public async reverseJournalEntry(
    input: ReverseJournalEntryInput,
  ): Promise<{ original: DbJournalEntryRecord; reversal: JournalEntryWithLines }> {
    if (LedgerPostingService.reversalLocks.has(input.journalEntryId)) {
      throw new Error(`Concurrent reversal in progress for journal entry '${input.journalEntryId}'.`);
    }
    LedgerPostingService.reversalLocks.add(input.journalEntryId);

    try {
      const original = this.store.findJournalEntryById(input.journalEntryId);
      if (!original) {
        throw new Error(`Journal entry '${input.journalEntryId}' not found.`);
      }

      if (original.status !== 'POSTED') {
        throw new Error(
          `Cannot reverse journal entry '${original.entryNumber}': Current status is '${original.status}'. Only 'POSTED' entries can be reversed.`,
        );
      }

      const originalLines = this.store.getLinesByJournalEntryId(original.id);
      if (originalLines.length === 0) {
        throw new Error(`Corrupt journal entry '${original.id}': No lines associated with entry.`);
      }

      // Construct reversal lines by inverting direction (DEBIT -> CREDIT, CREDIT -> DEBIT)
      const reversalLines = originalLines.map((l) => ({
        ledgerAccountId: l.ledgerAccountId,
        direction: (l.direction === 'DEBIT' ? 'CREDIT' : 'DEBIT') as 'DEBIT' | 'CREDIT',
        amount: l.amount,
        currency: l.currency,
        description: `Reversal leg: ${l.description || original.description}`,
      }));

      const reversalIdempotencyKey = input.idempotencyKey || `rev-${original.idempotencyKey}-${Date.now()}`;
      const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const reversalEntryNumber = `REV-${today}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

      // Post the reversal entry
      const reversal = await this.postJournalEntry({
        entryNumber: reversalEntryNumber,
        idempotencyKey: reversalIdempotencyKey,
        source: 'REVERSAL',
        description: `Reversal of ${original.entryNumber}: ${input.reason}`,
        correlationId: original.correlationId,
        actorId: input.actorId,
        lines: reversalLines,
      });

      // Mark original as REVERSED
      const updatedOriginal = this.store.updateJournalEntry(original.id, {
        status: 'REVERSED',
        reversedAt: new Date(),
      });
      await this.store.awaitPendingWrites(`update-${original.id}`);

      this.store.recordAuditLog({
        actorId: input.actorId || null,
        targetId: original.id,
        action: 'JOURNAL_ENTRY_REVERSED',
        resource: 'journal_entries',
        metadata: {
          originalEntryNumber: original.entryNumber,
          reversalEntryNumber: reversal.entryNumber,
          reason: input.reason,
        },
      });

      return { original: updatedOriginal, reversal };
    } finally {
      LedgerPostingService.reversalLocks.delete(input.journalEntryId);
    }
  }

  /**
   * Posts an adjustment journal entry.
   */
  public async postAdjustmentEntry(
    input: Omit<PostJournalEntryInput, 'source'> & { reason: string },
  ): Promise<JournalEntryWithLines> {
    return this.postJournalEntry({
      ...input,
      source: 'ADJUSTMENT',
      description: `Adjustment: ${input.description} (Reason: ${input.reason})`,
    });
  }

  /**
   * Asynchronously computes the balance directly from PostgreSQL or in-memory store.
   */
  public async getAccountBalanceAsync(accountId: string): Promise<LedgerBalanceSummary> {
    return this.getAccountBalance(accountId);
  }

  /**
   * Computes the balance for a single ledger account based on its accounting classification.
   */
  public getAccountBalance(accountId: string): LedgerBalanceSummary {
    const account = this.store.findAccountById(accountId);
    if (!account) {
      throw new Error(`Ledger account '${accountId}' not found.`);
    }

    const lines = this.store.getLinesByAccountId(accountId);
    let totalDebits = new Decimal(0);
    let totalCredits = new Decimal(0);

    for (const line of lines) {
      const parentEntry = this.store.findJournalEntryById(line.journalEntryId);
      // Only include lines from POSTED or REVERSED entries (reversals carry their own counter-lines)
      if (parentEntry && ['POSTED', 'REVERSED'].includes(parentEntry.status)) {
        const amt = new Decimal(line.amount);
        if (line.direction === 'DEBIT') {
          totalDebits = totalDebits.plus(amt);
        } else if (line.direction === 'CREDIT') {
          totalCredits = totalCredits.plus(amt);
        }
      }
    }

    // Normal balance calculation by account classification
    let netBalance: Decimal;
    switch (account.type) {
      case 'ASSET':
      case 'EXPENSE':
        netBalance = totalDebits.minus(totalCredits);
        break;
      case 'LIABILITY':
      case 'EQUITY':
      case 'REVENUE':
        netBalance = totalCredits.minus(totalDebits);
        break;
      default:
        netBalance = totalDebits.minus(totalCredits);
    }

    return {
      ledgerAccountId: account.id,
      accountNumber: account.accountNumber,
      currency: account.currency,
      totalDebits: totalDebits.toFixed(4),
      totalCredits: totalCredits.toFixed(4),
      netBalance: netBalance.toFixed(4),
    };
  }

  /**
   * Generates a Trial Balance Report across accounts for a specific currency.
   */
  public getTrialBalance(currency = 'USD'): TrialBalanceReport {
    const upperCurr = currency.toUpperCase();
    const accounts = this.store.listAccounts({ currency: upperCurr });

    let grandTotalDebits = new Decimal(0);
    let grandTotalCredits = new Decimal(0);

    const accountItems: TrialBalanceAccountItem[] = [];

    for (const acc of accounts) {
      const balanceSummary = this.getAccountBalance(acc.id);
      const debits = new Decimal(balanceSummary.totalDebits);
      const credits = new Decimal(balanceSummary.totalCredits);

      grandTotalDebits = grandTotalDebits.plus(debits);
      grandTotalCredits = grandTotalCredits.plus(credits);

      accountItems.push({
        ledgerAccountId: acc.id,
        accountNumber: acc.accountNumber,
        name: acc.name,
        type: acc.type,
        currency: acc.currency,
        totalDebits: balanceSummary.totalDebits,
        totalCredits: balanceSummary.totalCredits,
        normalBalance: balanceSummary.netBalance,
      });
    }

    const netDelta = grandTotalDebits.minus(grandTotalCredits);
    const isBalanced = netDelta.isZero();

    return {
      currency: upperCurr,
      generatedAt: new Date().toISOString(),
      accounts: accountItems,
      totalDebits: grandTotalDebits.toFixed(4),
      totalCredits: grandTotalCredits.toFixed(4),
      netDelta: netDelta.toFixed(4),
      isBalanced,
    };
  }

  /**
   * Retrieves full details for a journal entry, including lines and currency balances.
   */
  public getJournalEntryDetails(idOrNumber: string): JournalEntryWithLines | null {
    const entry =
      this.store.findJournalEntryById(idOrNumber) || this.store.findJournalEntryByNumber(idOrNumber);
    if (!entry) return null;

    const lines = this.store.getLinesByJournalEntryId(entry.id);
    const validation = validateJournalEntryBalance(
      lines.map((l) => ({ ...l, description: l.description ?? undefined })),
    );

    return {
      ...entry,
      lines,
      balancesByCurrency: validation.balancesByCurrency,
    };
  }
}

export const ledgerPostingService = new LedgerPostingService();
