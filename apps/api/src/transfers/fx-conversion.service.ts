/**
 * Novara Financial — Instant Currency Conversion Service
 *
 * Performs ledger-backed currency conversions strictly between active accounts
 * owned by the same customer. Uses canonical server-side indicative FX rates
 * and posts balanced double-entry journal entries in each currency so every
 * currency trial balance stays at 0.0000 delta.
 */

import crypto from 'node:crypto';
import Decimal from 'decimal.js';
import { ledgerPostingService } from '@novara/database';
import {
  customerAccountRepository,
  CustomerAccountRepository,
} from '../accounts/customer-account.repository.ts';
import {
  ledgerProvisioningService,
  LedgerProvisioningService,
} from '../accounts/ledger-provisioning.service.ts';
import { notificationsService } from '../notifications/notifications.service.ts';

export type SupportedFxCurrency = 'USD' | 'BRL' | 'XAF';

// Indicative mid-market rates per 1 USD (simulated demo environment)
const RATES_PER_USD: Record<SupportedFxCurrency, string> = {
  USD: '1',
  BRL: '5.85',
  XAF: '615',
};

const CLEARING_ACCOUNTS: Record<SupportedFxCurrency, string> = {
  USD: 'asset-fx-clearing-usd',
  BRL: 'asset-fx-clearing-brl',
  XAF: 'asset-fx-clearing-xaf',
};

const CURRENCY_DECIMALS: Record<SupportedFxCurrency, number> = {
  USD: 2,
  BRL: 2,
  XAF: 0,
};

export interface FxRatesResponse {
  baseCurrency: 'USD';
  rates: Record<SupportedFxCurrency, string>;
  asOf: string;
  disclaimer: string;
}

export interface ConvertCurrencyInput {
  sourceAccountId: string;
  destinationAccountId: string;
  amount: string;
  idempotencyKey?: string;
}

export interface ConvertCurrencyResult {
  reference: string;
  rate: string;
  sourceCurrency: SupportedFxCurrency;
  targetCurrency: SupportedFxCurrency;
  sourceAmount: string;
  targetAmount: string;
  sourceAccountNumber: string;
  destinationAccountNumber: string;
  updatedSourceBalance: string;
  updatedDestinationBalance: string;
  debitJournalEntryId: string;
  creditJournalEntryId: string;
  timestamp: string;
}

export function getIndicativeRate(
  from: SupportedFxCurrency,
  to: SupportedFxCurrency,
): Decimal {
  return new Decimal(RATES_PER_USD[to]).div(new Decimal(RATES_PER_USD[from]));
}

export class FxConversionService {
  constructor(
    private readonly accountRepo: CustomerAccountRepository = customerAccountRepository,
    private readonly ledgerService: LedgerProvisioningService = ledgerProvisioningService,
  ) {}

  public getRates(): FxRatesResponse {
    return {
      baseCurrency: 'USD',
      rates: { ...RATES_PER_USD },
      asOf: new Date().toISOString(),
      disclaimer: 'Indicative simulated FX rates for demo use.',
    };
  }

  public async convertCurrency(
    input: ConvertCurrencyInput,
    actorId: string,
    actorRole: string,
  ): Promise<ConvertCurrencyResult> {
    if (!input.sourceAccountId || !input.destinationAccountId) {
      const err: any = new Error('Both source and destination accounts are required.');
      err.status = 400;
      err.error = 'ValidationError';
      throw err;
    }

    if (input.sourceAccountId === input.destinationAccountId) {
      const err: any = new Error('Choose two different currency accounts to convert.');
      err.status = 400;
      err.error = 'ValidationError';
      throw err;
    }

    const sourceAccount = await this.accountRepo.findById(input.sourceAccountId);
    const destAccount = await this.accountRepo.findById(input.destinationAccountId);

    if (!sourceAccount || !destAccount) {
      const err: any = new Error('One or both selected accounts could not be found.');
      err.status = 404;
      err.error = 'AccountNotFound';
      throw err;
    }

    const isAdmin = actorRole === 'SUPER_ADMIN';
    if (!isAdmin && (sourceAccount.customerId !== actorId || destAccount.customerId !== actorId)) {
      const err: any = new Error('You can only convert funds between your own accounts.');
      err.status = 403;
      err.error = 'Forbidden';
      throw err;
    }

    if (sourceAccount.customerId !== destAccount.customerId) {
      const err: any = new Error('Currency conversion is restricted to accounts owned by the same customer.');
      err.status = 400;
      err.error = 'CrossCustomerConversionNotAllowed';
      throw err;
    }

    if (sourceAccount.status !== 'ACTIVE' || destAccount.status !== 'ACTIVE') {
      const err: any = new Error('Both accounts must be active to complete a conversion.');
      err.status = 400;
      err.error = 'AccountNotActive';
      throw err;
    }

    const srcCurrency = sourceAccount.currency as SupportedFxCurrency;
    const dstCurrency = destAccount.currency as SupportedFxCurrency;

    if (!RATES_PER_USD[srcCurrency] || !RATES_PER_USD[dstCurrency]) {
      const err: any = new Error('Unsupported currency pair for conversion.');
      err.status = 400;
      err.error = 'UnsupportedCurrency';
      throw err;
    }

    if (srcCurrency === dstCurrency) {
      const err: any = new Error('Select accounts in different currencies. Use Swift Transfer for same-currency moves.');
      err.status = 400;
      err.error = 'SameCurrencyError';
      throw err;
    }

    let parsedAmount: Decimal;
    try {
      parsedAmount = new Decimal(String(input.amount || '').trim());
    } catch {
      const err: any = new Error('Enter a valid numeric conversion amount.');
      err.status = 400;
      err.error = 'ValidationError';
      throw err;
    }

    if (!parsedAmount.isFinite() || parsedAmount.lte(0)) {
      const err: any = new Error('Conversion amount must be greater than zero.');
      err.status = 400;
      err.error = 'ValidationError';
      throw err;
    }

    if (parsedAmount.gt(1_000_000)) {
      const err: any = new Error('Maximum single conversion amount is 1,000,000.');
      err.status = 400;
      err.error = 'LimitExceeded';
      throw err;
    }

    const srcDecimals = CURRENCY_DECIMALS[srcCurrency];
    const dstDecimals = CURRENCY_DECIMALS[dstCurrency];
    if (parsedAmount.decimalPlaces() > (srcCurrency === 'XAF' ? 0 : 4)) {
      const err: any = new Error(`Too many decimal places for ${srcCurrency}.`);
      err.status = 400;
      err.error = 'ValidationError';
      throw err;
    }

    const currentSourceBalance = await this.ledgerService.getDerivedBalance(sourceAccount.ledgerAccountId);
    if (new Decimal(currentSourceBalance.netBalance).lt(parsedAmount)) {
      const err: any = new Error(
        `Insufficient funds. Available balance: ${srcCurrency} ${new Decimal(currentSourceBalance.netBalance).toFixed(srcDecimals)}.`,
      );
      err.status = 400;
      err.error = 'InsufficientFunds';
      throw err;
    }

    const rate = getIndicativeRate(srcCurrency, dstCurrency);
    const rawTarget = parsedAmount.mul(rate);
    const roundedTarget = new Decimal(rawTarget.toFixed(dstDecimals, Decimal.ROUND_HALF_UP));

    if (roundedTarget.lte(0)) {
      const err: any = new Error(`Amount is too small to convert into ${dstCurrency}.`);
      err.status = 400;
      err.error = 'ValidationError';
      throw err;
    }

    const srcLedgerAmount = parsedAmount.toFixed(srcCurrency === 'XAF' ? 0 : 4);
    const dstLedgerAmount = roundedTarget.toFixed(dstCurrency === 'XAF' ? 0 : 4);
    const srcDisplay = parsedAmount.toFixed(srcDecimals);
    const dstDisplay = roundedTarget.toFixed(dstDecimals);
    const rateDisplay = rate.toFixed(dstCurrency === 'XAF' ? 2 : 4);

    const reference = `FX-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const baseKey = input.idempotencyKey?.trim() || `fx-${crypto.randomUUID()}`;
    const correlationId = `corr-fx-${reference}`;

    // Post balanced debit leg in source currency
    const debitEntry = await ledgerPostingService.postAdjustmentEntry({
      idempotencyKey: `${baseKey}-debit`,
      correlationId,
      actorId,
      reason: `FX conversion ${reference} (${srcCurrency} to ${dstCurrency})`,
      description: `FX debit ${srcCurrency} ${srcDisplay} from ${sourceAccount.accountNumber} (${reference})`,
      lines: [
        {
          ledgerAccountId: sourceAccount.ledgerAccountId,
          direction: 'DEBIT',
          amount: srcLedgerAmount,
          currency: srcCurrency,
          description: `Converted ${srcCurrency} ${srcDisplay} to ${dstCurrency} ${dstDisplay}`,
        },
        {
          ledgerAccountId: CLEARING_ACCOUNTS[srcCurrency],
          direction: 'CREDIT',
          amount: srcLedgerAmount,
          currency: srcCurrency,
          description: `FX clearing credit (${reference})`,
        },
      ],
    });

    // Post balanced credit leg in destination currency
    const creditEntry = await ledgerPostingService.postAdjustmentEntry({
      idempotencyKey: `${baseKey}-credit`,
      correlationId,
      actorId,
      reason: `FX conversion ${reference} (${srcCurrency} to ${dstCurrency})`,
      description: `FX credit ${dstCurrency} ${dstDisplay} to ${destAccount.accountNumber} (${reference})`,
      lines: [
        {
          ledgerAccountId: CLEARING_ACCOUNTS[dstCurrency],
          direction: 'DEBIT',
          amount: dstLedgerAmount,
          currency: dstCurrency,
          description: `FX clearing debit (${reference})`,
        },
        {
          ledgerAccountId: destAccount.ledgerAccountId,
          direction: 'CREDIT',
          amount: dstLedgerAmount,
          currency: dstCurrency,
          description: `Received ${dstCurrency} ${dstDisplay} from ${srcCurrency} ${srcDisplay}`,
        },
      ],
    });

    const nowIso = new Date().toISOString();
    await Promise.all([
      this.accountRepo.recordAuditEvent({
        id: `aud-${crypto.randomUUID()}`,
        accountId: sourceAccount.id,
        actorId,
        action: 'ACCOUNT_BALANCE_DEBITED',
        reason: `FX conversion ${reference} to ${dstCurrency}`,
        metadata: {
          reference,
          rate: rateDisplay,
          pair: `${srcCurrency}/${dstCurrency}`,
          amount: srcLedgerAmount,
          journalEntryId: debitEntry.id,
        },
        timestamp: nowIso,
      }),
      this.accountRepo.recordAuditEvent({
        id: `aud-${crypto.randomUUID()}`,
        accountId: destAccount.id,
        actorId,
        action: 'ACCOUNT_BALANCE_CREDITED',
        reason: `FX conversion ${reference} from ${srcCurrency}`,
        metadata: {
          reference,
          rate: rateDisplay,
          pair: `${srcCurrency}/${dstCurrency}`,
          amount: dstLedgerAmount,
          journalEntryId: creditEntry.id,
        },
        timestamp: nowIso,
      }),
    ]);

    const updatedSource = await this.ledgerService.getDerivedBalance(sourceAccount.ledgerAccountId);
    const updatedDest = await this.ledgerService.getDerivedBalance(destAccount.ledgerAccountId);

    notificationsService
      .create({
        userId: sourceAccount.customerId,
        category: 'TRANSFER',
        title: 'Currency Converted',
        message: `Converted ${srcCurrency} ${srcDisplay} to ${dstCurrency} ${dstDisplay} at 1 ${srcCurrency} = ${rateDisplay} ${dstCurrency} (${reference}).`,
        referenceId: debitEntry.id,
        referenceType: 'ACCOUNT',
      })
      .catch(() => {});

    return {
      reference,
      rate: rateDisplay,
      sourceCurrency: srcCurrency,
      targetCurrency: dstCurrency,
      sourceAmount: srcDisplay,
      targetAmount: dstDisplay,
      sourceAccountNumber: sourceAccount.accountNumber,
      destinationAccountNumber: destAccount.accountNumber,
      updatedSourceBalance: new Decimal(updatedSource.netBalance).toFixed(srcDecimals),
      updatedDestinationBalance: new Decimal(updatedDest.netBalance).toFixed(dstDecimals),
      debitJournalEntryId: debitEntry.id,
      creditJournalEntryId: creditEntry.id,
      timestamp: nowIso,
    };
  }
}

export const fxConversionService = new FxConversionService();
