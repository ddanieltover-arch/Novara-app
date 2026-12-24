/**
 * Novara Financial — Statements & Activity Reports Service
 * Stage 2, Prompt 11
 */

import crypto from 'node:crypto';
import Decimal from 'decimal.js';
import { databaseService, ledgerStore } from '@novara/database';
import {
  StatementRecordDto,
  StatementPreviewResult,
  StatementTransactionLine,
  StatementFormat,
} from '@novara/shared';
import { ExportStatementInput } from '@novara/validation';
import { customerAccountRepository } from '../accounts/customer-account.repository.ts';
import { authStore } from '../auth/auth-store.service.ts';
import { StructuredLogger } from '../common/logger/structured-logger.service.ts';
import { pdfGeneratorService } from './pdf-generator.service.ts';

export const SIMULATION_DISCLAIMER =
  'SIMULATED ACCOUNT ACTIVITY REPORT — NOT AN OFFICIAL BANK STATEMENT. FOR DEMONSTRATION PURPOSES ONLY.';

export class StatementNotFoundError extends Error {
  public statusCode = 404;
  constructor(message = 'Statement record not found or access token expired.') {
    super(message);
    this.name = 'StatementNotFoundError';
    if (message.includes('already been consumed')) {
      this.statusCode = 410;
    }
  }
}

export class AccountAccessDeniedError extends Error {
  constructor(message = 'Account not found or access denied.') {
    super(message);
    this.name = 'AccountAccessDeniedError';
  }
}

interface StoredStatement {
  record: StatementRecordDto;
  content: string | Buffer;
  downloadTokenHash: string;
  downloadExpiresAt: Date;
  isConsumed: boolean;
  consumedAt: Date | null;
}

export class StatementsService {
  private readonly logger = new StructuredLogger('StatementsService');
  private readonly statementStore = new Map<string, StoredStatement>();
  private readonly tokenHashMap = new Map<string, string>(); // tokenHash -> statementId
  private readonly consumptionLocks = new Set<string>(); // Lock for in-memory single-use concurrency

  private generateReference(): string {
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `STM-${today}-${rand}`;
  }

  /**
   * Preview activity report for a date range without generating download records
   */
  public async previewStatement(
    customerId: string,
    accountId: string,
    startDateStr: string,
    endDateStr: string,
  ): Promise<StatementPreviewResult> {
    // 1. Verify account ownership
    const account = await customerAccountRepository.findById(accountId);
    if (!account || account.customerId !== customerId) {
      throw new AccountAccessDeniedError();
    }

    const customer = await authStore.findUserById(customerId);
    const customerName = customer ? customer.email.split('@')[0].toUpperCase() : 'VALUED CUSTOMER';

    const startDate = new Date(startDateStr);
    startDate.setUTCHours(0, 0, 0, 0);

    const endDate = new Date(endDateStr);
    endDate.setUTCHours(23, 59, 59, 999);

    // 2. Fetch ledger transactions
    // Determine ledgerAccountId
    let ledgerAccountId = account.ledgerAccountId;
    if (!ledgerAccountId) {
      const ledgerAcc = ledgerStore.findAccountByCustomerAccountId(account.id);
      if (ledgerAcc) ledgerAccountId = ledgerAcc.id;
    }

    const lines = ledgerAccountId ? ledgerStore.getLinesByAccountId(ledgerAccountId) : [];

    // Separate prior entries (for opening balance) and period entries
    let openingBal = new Decimal(0);
    const periodEntries: Array<{
      date: Date;
      entryNumber: string;
      description: string;
      direction: 'DEBIT' | 'CREDIT';
      amount: Decimal;
      status: string;
    }> = [];

    for (const line of lines) {
      const entry = ledgerStore.findJournalEntryById(line.journalEntryId);
      // Double-entry reconciliation invariant: Include POSTED and REVERSED entries
      // (Reversals carry their own counter-lines, so both must be included to reflect net ledger position)
      if (!entry || !['POSTED', 'REVERSED'].includes(entry.status) || !entry.postedAt) continue;

      const entryDate = entry.postedAt;
      const lineAmt = new Decimal(line.amount);

      // Customer account perspective:
      // CREDIT increases customer available balance (deposit / inward transfer)
      // DEBIT decreases customer available balance (withdrawal / outward transfer / fee)
      if (entryDate < startDate) {
        if (line.direction === 'CREDIT') {
          openingBal = openingBal.plus(lineAmt);
        } else {
          openingBal = openingBal.minus(lineAmt);
        }
      } else if (entryDate <= endDate) {
        periodEntries.push({
          date: entryDate,
          entryNumber: entry.entryNumber,
          description: line.description || entry.description,
          direction: line.direction,
          amount: lineAmt,
          status: entry.status,
        });
      }
    }

    // Sort period entries chronologically
    periodEntries.sort((a, b) => a.date.getTime() - b.date.getTime());

    let runningBal = new Decimal(openingBal);
    let totalDebits = new Decimal(0);
    let totalCredits = new Decimal(0);

    const transactionLines: StatementTransactionLine[] = [];

    for (const pe of periodEntries) {
      let debit = '0.00';
      let credit = '0.00';

      if (pe.direction === 'CREDIT') {
        credit = pe.amount.toFixed(2);
        runningBal = runningBal.plus(pe.amount);
        totalCredits = totalCredits.plus(pe.amount);
      } else {
        debit = pe.amount.toFixed(2);
        runningBal = runningBal.minus(pe.amount);
        totalDebits = totalDebits.plus(pe.amount);
      }

      transactionLines.push({
        date: pe.date.toISOString().slice(0, 10),
        reference: pe.entryNumber,
        description: pe.description,
        type: pe.direction === 'CREDIT' ? 'DEPOSIT/INWARD' : 'PAYMENT/OUTWARD',
        debit,
        credit,
        balance: runningBal.toFixed(2),
        currency: account.currency,
        status: pe.status as 'POSTED' | 'REVERSED',
      });
    }

    const closingBal = runningBal;
    const netDelta = totalCredits.minus(totalDebits);

    return {
      account: {
        id: account.id,
        accountNumber: account.accountNumber,
        maskedAccountNumber: `•••• ${account.accountNumber.slice(-4)}`,
        currency: account.currency,
        market: account.market,
        customerName,
      },
      period: {
        startDate: startDateStr,
        endDate: endDateStr,
      },
      summary: {
        openingBalance: openingBal.toFixed(2),
        closingBalance: closingBal.toFixed(2),
        totalDebits: totalDebits.toFixed(2),
        totalCredits: totalCredits.toFixed(2),
        netDelta: netDelta.toFixed(2),
        transactionCount: transactionLines.length,
        currency: account.currency,
      },
      transactions: transactionLines,
      disclaimer: SIMULATION_DISCLAIMER,
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Export statement as CSV or formatted document, generating persistent record & secure token
   */
  public async exportStatement(
    customerId: string,
    input: ExportStatementInput,
  ): Promise<{ record: StatementRecordDto; content: string | Buffer }> {
    const preview = await this.previewStatement(
      customerId,
      input.accountId,
      input.startDate,
      input.endDate,
    );

    const statementId = crypto.randomUUID();
    const reference = this.generateReference();
    // Cryptographically secure 256-bit download token
    const downloadToken = crypto.randomBytes(32).toString('hex');
    const downloadTokenHash = crypto.createHash('sha256').update(downloadToken).digest('hex');
    const downloadExpiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes expiration
    const now = new Date();

    let content: string | Buffer = '';
    if (input.format === 'CSV') {
      content = this.generateCsvContent(preview, reference);
    } else {
      // Generate genuine binary PDF buffer
      content = pdfGeneratorService.generateStatementPdf(preview, reference);
    }

    const record: StatementRecordDto = {
      id: statementId,
      statementReference: reference,
      customerId,
      accountId: input.accountId,
      accountNumber: preview.account.accountNumber,
      currency: preview.account.currency as any,
      format: input.format,
      startDate: input.startDate,
      endDate: input.endDate,
      openingBalance: preview.summary.openingBalance,
      closingBalance: preview.summary.closingBalance,
      transactionCount: preview.summary.transactionCount,
      downloadToken,
      createdAt: now.toISOString(),
      disclaimer: SIMULATION_DISCLAIMER,
    };

    if (databaseService.connectionState) {
      try {
        await databaseService.prisma.statementRecord.create({
          data: {
            id: statementId,
            statementReference: reference,
            customerId,
            accountId: input.accountId,
            currency: preview.account.currency as any,
            format: input.format,
            startDate: new Date(input.startDate),
            endDate: new Date(input.endDate),
            openingBalance: new Decimal(preview.summary.openingBalance),
            closingBalance: new Decimal(preview.summary.closingBalance),
            transactionCount: preview.summary.transactionCount,
            downloadToken: null, // Zero plaintext token in persistent DB storage
            downloadTokenHash,
            downloadExpiresAt,
            isConsumed: false,
          },
        });
      } catch (err: any) {
        this.logger.warn('Prisma statement record create failed, saving to memory', { error: err.message });
      }
    }

    this.statementStore.set(statementId, {
      record,
      content,
      downloadTokenHash,
      downloadExpiresAt,
      isConsumed: false,
      consumedAt: null,
    });
    this.tokenHashMap.set(downloadTokenHash, statementId);
    this.tokenHashMap.set(downloadToken, statementId);

    // Audit log
    ledgerStore.recordAuditLog({
      actorId: customerId,
      targetId: statementId,
      action: 'STATEMENT_GENERATED',
      resource: 'STATEMENT',
      metadata: {
        statementReference: reference,
        accountId: input.accountId,
        currency: preview.account.currency,
        format: input.format,
      },
    });

    return { record, content };
  }

  /**
   * List previously generated statements for customer
   */
  public async listStatements(customerId: string): Promise<StatementRecordDto[]> {
    if (databaseService.connectionState) {
      try {
        const items = await databaseService.prisma.statementRecord.findMany({
          where: { customerId },
          include: { account: { select: { accountNumber: true } } },
          orderBy: { createdAt: 'desc' },
        });

        return items.map((s) => ({
          id: s.id,
          statementReference: s.statementReference,
          customerId: s.customerId,
          accountId: s.accountId,
          accountNumber: s.account?.accountNumber,
          currency: s.currency as any,
          format: s.format as StatementFormat,
          startDate: s.startDate.toISOString().slice(0, 10),
          endDate: s.endDate.toISOString().slice(0, 10),
          openingBalance: s.openingBalance.toString(),
          closingBalance: s.closingBalance.toString(),
          transactionCount: s.transactionCount,
          downloadToken: s.downloadToken,
          createdAt: s.createdAt.toISOString(),
          disclaimer: SIMULATION_DISCLAIMER,
        }));
      } catch (err: any) {
        this.logger.warn('Prisma listStatements failed, checking memory', { error: err.message });
      }
    }

    return Array.from(this.statementStore.values())
      .filter((s) => s.record.customerId === customerId)
      .map((s) => s.record)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  /**
   * Get single statement by ID with customer ownership validation
   */
  public async getStatementById(customerId: string, id: string): Promise<StatementRecordDto> {
    if (databaseService.connectionState) {
      try {
        const s = await databaseService.prisma.statementRecord.findFirst({
          where: { id, customerId },
          include: { account: { select: { accountNumber: true } } },
        });
        if (s) {
          return {
            id: s.id,
            statementReference: s.statementReference,
            customerId: s.customerId,
            accountId: s.accountId,
            accountNumber: s.account?.accountNumber,
            currency: s.currency as any,
            format: s.format as StatementFormat,
            startDate: s.startDate.toISOString().slice(0, 10),
            endDate: s.endDate.toISOString().slice(0, 10),
            openingBalance: s.openingBalance.toString(),
            closingBalance: s.closingBalance.toString(),
            transactionCount: s.transactionCount,
            downloadToken: s.downloadToken,
            createdAt: s.createdAt.toISOString(),
            disclaimer: SIMULATION_DISCLAIMER,
          };
        }
      } catch (err: any) {
        this.logger.warn('Prisma getStatementById failed, checking memory', { error: err.message });
      }
    }

    const item = this.statementStore.get(id);
    if (!item || item.record.customerId !== customerId) {
      throw new StatementNotFoundError();
    }
    return item.record;
  }

  /**
   * Fetch statement content via secure single-use download token.
   * Atomically consumes the token to prevent replay attacks.
   */
  public async getStatementByToken(token: string): Promise<{ record: StatementRecordDto; content: string | Buffer }> {
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

    // 1. Atomic consumption in PostgreSQL if connected
    if (databaseService.connectionState) {
      try {
        const updatedRows = await databaseService.prisma.$queryRaw<any[]>`
          UPDATE statement_records
          SET is_consumed = true, consumed_at = NOW()
          WHERE (download_token_hash = ${tokenHash} OR download_token = ${token})
            AND is_consumed = false
            AND (download_expires_at IS NULL OR download_expires_at > NOW())
          RETURNING *;
        `;

        if (updatedRows && updatedRows.length > 0) {
          const s = updatedRows[0];
          const preview = await this.previewStatement(
            s.customer_id || s.customerId,
            s.account_id || s.accountId,
            s.start_date instanceof Date ? s.start_date.toISOString().slice(0, 10) : String(s.start_date).slice(0, 10),
            s.end_date instanceof Date ? s.end_date.toISOString().slice(0, 10) : String(s.end_date).slice(0, 10),
          );

          const content =
            s.format === 'CSV'
              ? this.generateCsvContent(preview, s.statement_reference || s.statementReference)
              : pdfGeneratorService.generateStatementPdf(preview, s.statement_reference || s.statementReference);

          const record: StatementRecordDto = {
            id: s.id,
            statementReference: s.statement_reference || s.statementReference,
            customerId: s.customer_id || s.customerId,
            accountId: s.account_id || s.accountId,
            accountNumber: preview.account.accountNumber,
            currency: s.currency as any,
            format: s.format as StatementFormat,
            startDate: preview.period.startDate,
            endDate: preview.period.endDate,
            openingBalance: preview.summary.openingBalance,
            closingBalance: preview.summary.closingBalance,
            transactionCount: preview.summary.transactionCount,
            downloadToken: token,
            createdAt: s.created_at instanceof Date ? s.created_at.toISOString() : String(s.created_at),
            disclaimer: SIMULATION_DISCLAIMER,
          };

          return { record, content };
        }

        // Row was not updated: inspect why for precise security error message
        const check = await databaseService.prisma.statementRecord.findFirst({
          where: {
            OR: [
              { downloadTokenHash: tokenHash },
              { downloadToken: token },
            ],
          },
        });

        if (check) {
          if (check.isConsumed) {
            throw new StatementNotFoundError('Download token has already been consumed (single-use only).');
          }
          if (check.downloadExpiresAt && check.downloadExpiresAt < new Date()) {
            throw new StatementNotFoundError('Download token has expired.');
          }
        }
      } catch (err: any) {
        if (err instanceof StatementNotFoundError) throw err;
        this.logger.warn('Prisma atomic download consumption failed, falling back to memory', { error: err.message });
      }
    }

    // 2. In-memory atomic single-use consumption
    const statementId = this.tokenHashMap.get(tokenHash) || this.tokenHashMap.get(token);
    if (statementId) {
      // Replay prevention concurrency check
      if (this.consumptionLocks.has(statementId)) {
        throw new StatementNotFoundError('Download token has already been consumed (single-use only).');
      }

      const stored = this.statementStore.get(statementId);
      if (stored) {
        if (stored.isConsumed) {
          throw new StatementNotFoundError('Download token has already been consumed (single-use only).');
        }
        if (stored.downloadExpiresAt && stored.downloadExpiresAt < new Date()) {
          throw new StatementNotFoundError('Download token has expired.');
        }

        // Atomically lock and consume
        this.consumptionLocks.add(statementId);
        stored.isConsumed = true;
        stored.consumedAt = new Date();

        return { record: stored.record, content: stored.content };
      }
    }

    throw new StatementNotFoundError('Invalid or expired download token.');
  }

  private generateCsvContent(preview: StatementPreviewResult, ref: string): string {
    const lines: string[] = [];
    lines.push(`NOVARA FINANCIAL - ACCOUNT ACTIVITY REPORT (SIMULATION)`);
    lines.push(`Reference,${ref}`);
    lines.push(`Account Number,${preview.account.accountNumber}`);
    lines.push(`Currency,${preview.account.currency}`);
    lines.push(`Period,${preview.period.startDate} to ${preview.period.endDate}`);
    lines.push(`Opening Balance,${preview.summary.openingBalance}`);
    lines.push(`Closing Balance,${preview.summary.closingBalance}`);
    lines.push(`Total Debits,${preview.summary.totalDebits}`);
    lines.push(`Total Credits,${preview.summary.totalCredits}`);
    lines.push(`Net Delta,${preview.summary.netDelta}`);
    lines.push(`Disclaimer,"${SIMULATION_DISCLAIMER}"`);
    lines.push('');
    lines.push('Date,Reference,Description,Type,Debit,Credit,Balance,Currency,Status');

    for (const tx of preview.transactions) {
      lines.push(
        `"${tx.date}","${tx.reference}","${tx.description.replace(/"/g, '""')}","${tx.type}",${tx.debit},${tx.credit},${tx.balance},${tx.currency},${tx.status}`,
      );
    }

    return lines.join('\n');
  }

  private generatePdfTextContent(preview: StatementPreviewResult, ref: string): string {
    const sep = '='.repeat(78);
    const lineSep = '-'.repeat(78);

    const rows = preview.transactions.map((tx) => {
      const d = tx.date.padEnd(10);
      const r = tx.reference.padEnd(18);
      const desc = (tx.description.length > 20 ? tx.description.slice(0, 17) + '...' : tx.description).padEnd(20);
      const dr = tx.debit.padStart(9);
      const cr = tx.credit.padStart(9);
      const bal = tx.balance.padStart(10);
      return `${d} ${r} ${desc} ${dr} ${cr} ${bal}`;
    });

    return [
      sep,
      '                      NOVARA FINANCIAL SERVICES                       ',
      '             SIMULATED ACCOUNT ACTIVITY STATEMENT REPORT              ',
      sep,
      ` Statement Reference : ${ref}`,
      ` Customer            : ${preview.account.customerName}`,
      ` Account Number      : ${preview.account.accountNumber} (${preview.account.maskedAccountNumber})`,
      ` Currency            : ${preview.account.currency}`,
      ` Statement Period    : ${preview.period.startDate} to ${preview.period.endDate}`,
      ` Generated At        : ${preview.generatedAt}`,
      lineSep,
      ' FINANCIAL SUMMARY',
      ` Opening Balance     : ${preview.summary.currency} ${preview.summary.openingBalance}`,
      ` Total Inflows (+)   : ${preview.summary.currency} ${preview.summary.totalCredits}`,
      ` Total Outflows (-)  : ${preview.summary.currency} ${preview.summary.totalDebits}`,
      ` Net Movement        : ${preview.summary.currency} ${preview.summary.netDelta}`,
      ` Closing Balance     : ${preview.summary.currency} ${preview.summary.closingBalance}`,
      ` Transaction Count   : ${preview.summary.transactionCount}`,
      lineSep,
      ' DATE       REFERENCE          DESCRIPTION          DEBIT     CREDIT    BALANCE   ',
      lineSep,
      rows.length > 0 ? rows.join('\n') : ' No transactions posted during this period.',
      lineSep,
      ' IMPORTANT NOTICE:',
      ` ${SIMULATION_DISCLAIMER}`,
      sep,
    ].join('\n');
  }

  public clearForTesting() {
    this.statementStore.clear();
    this.tokenHashMap.clear();
    this.consumptionLocks.clear();
  }
}

export const statementsService = new StatementsService();
