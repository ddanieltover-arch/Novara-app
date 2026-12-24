import {
  ledgerPostingService,
  ledgerStore,
  LedgerPostingService,
  LedgerStoreService,
  PostJournalEntryInput,
  ReverseJournalEntryInput,
  DbJournalEntryStatus,
  DbJournalSource,
} from '@novara/database';
import { StructuredLogger } from '../common/logger/structured-logger.service.ts';

export class LedgerService {
  private readonly logger: StructuredLogger;

  constructor(
    private readonly postingService: LedgerPostingService = ledgerPostingService,
    private readonly store: LedgerStoreService = ledgerStore,
  ) {
    this.logger = new StructuredLogger('LedgerService');
  }

  public async postJournalEntry(input: PostJournalEntryInput, actorId?: string) {
    this.logger.info(`Received journal posting request: idempotencyKey=${input.idempotencyKey}`, {
      source: input.source,
      correlationId: input.correlationId,
      linesCount: input.lines?.length,
      actorId,
    });

    const result = await this.postingService.postJournalEntry({
      ...input,
      actorId,
    });

    return result;
  }

  public async reverseJournalEntry(
    journalEntryId: string,
    reason: string,
    actorId?: string,
    idempotencyKey?: string,
  ) {
    this.logger.info(`Received journal reversal request: journalEntryId=${journalEntryId}`, {
      reason,
      actorId,
    });

    const result = await this.postingService.reverseJournalEntry({
      journalEntryId,
      reason,
      actorId,
      idempotencyKey,
    });

    return result;
  }

  public getJournalEntryById(idOrNumber: string) {
    const details = this.postingService.getJournalEntryDetails(idOrNumber);
    if (!details) {
      const err: any = new Error(`Journal entry '${idOrNumber}' not found.`);
      err.status = 404;
      throw err;
    }
    return details;
  }

  public listJournalEntries(filter?: {
    status?: DbJournalEntryStatus;
    source?: DbJournalSource;
    correlationId?: string;
    limit?: number;
    offset?: number;
  }) {
    return this.store.listJournalEntries(filter);
  }

  public getAccountEntries(accountId: string, requestingUserId?: string, requestingRole?: string) {
    const account = this.store.findAccountById(accountId);
    if (!account) {
      const err: any = new Error(`Ledger account '${accountId}' not found.`);
      err.status = 404;
      throw err;
    }

    // Ownership enforcement for customer-linked accounts
    if (account.customerAccountId && requestingRole && ['INDIVIDUAL', 'BUSINESS'].includes(requestingRole)) {
      if (!account.customerAccountId.includes(requestingUserId || '')) {
        const err: any = new Error('Access denied: You may only view entries for your own accounts.');
        err.status = 403;
        throw err;
      }
    }

    const lines = this.store.getLinesByAccountId(accountId);
    const enriched = lines.map((l) => {
      const entry = this.store.findJournalEntryById(l.journalEntryId);
      return {
        ...l,
        entryNumber: entry?.entryNumber,
        source: entry?.source,
        status: entry?.status,
        postedAt: entry?.postedAt,
      };
    });

    return {
      account,
      entries: enriched,
    };
  }

  public getAccountBalance(accountId: string, requestingUserId?: string, requestingRole?: string) {
    const account = this.store.findAccountById(accountId);
    if (!account) {
      const err: any = new Error(`Ledger account '${accountId}' not found.`);
      err.status = 404;
      throw err;
    }

    // Ownership enforcement for customer-linked accounts
    if (account.customerAccountId && requestingRole && ['INDIVIDUAL', 'BUSINESS'].includes(requestingRole)) {
      if (!account.customerAccountId.includes(requestingUserId || '')) {
        const err: any = new Error('Access denied: You may only view balance for your own accounts.');
        err.status = 403;
        throw err;
      }
    }

    const summary = this.postingService.getAccountBalance(accountId);
    return {
      account,
      balance: summary,
    };
  }

  public getTrialBalance(currency = 'USD') {
    return this.postingService.getTrialBalance(currency);
  }

  public listAccounts(filter?: { currency?: string; type?: any }) {
    const accounts = this.store.listAccounts(filter);
    return accounts.map((acc) => {
      const bal = this.postingService.getAccountBalance(acc.id);
      return {
        ...acc,
        balance: bal,
      };
    });
  }

  public getAuditHistory(filter?: { resource?: string; targetId?: string; limit?: number }) {
    return this.store.getAuditLogs(filter);
  }

  public getReversalHistory(journalEntryId: string) {
    const original = this.store.findJournalEntryById(journalEntryId);
    if (!original) {
      const err: any = new Error(`Journal entry '${journalEntryId}' not found.`);
      err.status = 404;
      throw err;
    }

    // Search for reversals that reference this entry's correlationId or entryNumber in description
    const reversals = this.store.listJournalEntries({
      source: 'REVERSAL',
      correlationId: original.correlationId,
    });

    return {
      original,
      reversals: reversals.items,
    };
  }
}

export const ledgerService = new LedgerService();
