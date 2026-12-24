/**
 * Novara Financial — Interactive Cards Service (In-Memory Simulation)
 *
 * Manages virtual & metal cards tied directly to real customer ledger accounts.
 * Every card purchase validates card status, channel controls, daily/monthly
 * limits, and derived account balance, then posts a balanced double-entry
 * journal entry so trial balances stay at 0.0000 delta across all currencies.
 */

import crypto from 'node:crypto';
import Decimal from 'decimal.js';
import { ledgerPostingService } from '@novara/database';
import {
  CardRecordDto,
  CardTransactionDto,
  CardType,
  CardStatus,
  CardSpendChannel,
  IssueCardInput,
  UpdateCardControlsInput,
  SimulateCardSpendInput,
  CardSpendResult,
  AdminCardsOverview,
} from '@novara/shared';
import {
  customerAccountRepository,
  CustomerAccountRepository,
} from '../accounts/customer-account.repository.ts';
import {
  ledgerProvisioningService,
  LedgerProvisioningService,
} from '../accounts/ledger-provisioning.service.ts';
import { notificationsService } from '../notifications/notifications.service.ts';
import { authStore } from '../auth/auth-store.service.ts';

type SupportedCurrency = 'USD' | 'BRL' | 'XAF';

interface InternalCardRecord {
  id: string;
  customerId: string;
  accountId: string;
  accountNumber: string;
  currency: SupportedCurrency;
  cardType: CardType;
  nickname: string;
  cardholderName: string;
  brand: 'NOVARA PAY';
  fullNumber: string;
  last4: string;
  expiryMonth: string;
  expiryYear: string;
  cvv: string;
  status: CardStatus;
  monthlyLimit: string;
  dailyLimit: string;
  controls: {
    onlinePayments: boolean;
    internationalPayments: boolean;
    contactlessPayments: boolean;
  };
  frozenReason: string | null;
  frozenBy: string | null;
  createdAt: string;
  updatedAt: string;
}

const CLEARING_ACCOUNTS: Record<SupportedCurrency, string> = {
  USD: 'asset-clearing-usd',
  BRL: 'asset-clearing-brl',
  XAF: 'asset-clearing-xaf',
};

const CURRENCY_DECIMALS: Record<SupportedCurrency, number> = {
  USD: 2,
  BRL: 2,
  XAF: 0,
};

function formatCardNumber(raw16: string): string {
  return raw16.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function generateCardDigits(cardType: CardType): { fullNumber: string; last4: string; cvv: string } {
  const prefix = cardType === 'METAL' ? '453289' : '453241';
  let body = '';
  for (let i = 0; i < 10; i++) {
    body += crypto.randomInt(0, 10).toString();
  }
  const raw = prefix + body;
  const cvv = crypto.randomInt(100, 999).toString();
  return {
    fullNumber: formatCardNumber(raw),
    last4: raw.slice(-4),
    cvv,
  };
}

function createHttpError(message: string, status: number, error = 'BadRequest') {
  const err: any = new Error(message);
  err.status = status;
  err.error = error;
  return err;
}

export interface MerchantPreset {
  name: string;
  category: string;
  channel: CardSpendChannel;
  suggestedAmount: Record<SupportedCurrency, string>;
}

export const MERCHANT_PRESETS: MerchantPreset[] = [
  {
    name: 'Cloudflare Pro',
    category: 'Software & Cloud',
    channel: 'ONLINE',
    suggestedAmount: { USD: '20.00', BRL: '115.00', XAF: '12300' },
  },
  {
    name: 'Blue Bottle Coffee',
    category: 'Dining & Coffee',
    channel: 'IN_STORE',
    suggestedAmount: { USD: '8.50', BRL: '42.00', XAF: '4500' },
  },
  {
    name: 'Delta Air Lines',
    category: 'Travel & Transit',
    channel: 'INTERNATIONAL',
    suggestedAmount: { USD: '145.00', BRL: '850.00', XAF: '89000' },
  },
  {
    name: 'Amazon Marketplace',
    category: 'Retail & Supplies',
    channel: 'ONLINE',
    suggestedAmount: { USD: '54.00', BRL: '310.00', XAF: '33000' },
  },
  {
    name: 'Uber City Ride',
    category: 'Transport',
    channel: 'IN_STORE',
    suggestedAmount: { USD: '18.75', BRL: '68.00', XAF: '6500' },
  },
];

export class CardsService {
  private readonly cards = new Map<string, InternalCardRecord>();
  private readonly transactions: CardTransactionDto[] = [];

  constructor(
    private readonly accountRepo: CustomerAccountRepository = customerAccountRepository,
    private readonly ledgerService: LedgerProvisioningService = ledgerProvisioningService,
  ) {
    this.seedDefaults();
  }

  private seedDefaults(): void {
    if (this.cards.size > 0) return;

    const now = '2026-01-12T09:00:00.000Z';
    const virtualUsd: InternalCardRecord = {
      id: 'card-ind-001-usd-virt',
      customerId: 'usr-ind-001',
      accountId: 'acc-cust-ind-001-usd',
      accountNumber: 'SIM-NOVARA-1010-USD-581920',
      currency: 'USD',
      cardType: 'VIRTUAL',
      nickname: 'Everyday Virtual',
      cardholderName: 'INDIVIDUAL',
      brand: 'NOVARA PAY',
      fullNumber: '4532 4190 8821 9024',
      last4: '9024',
      expiryMonth: '11',
      expiryYear: '29',
      cvv: '482',
      status: 'ACTIVE',
      monthlyLimit: '5000.00',
      dailyLimit: '1500.00',
      controls: {
        onlinePayments: true,
        internationalPayments: true,
        contactlessPayments: true,
      },
      frozenReason: null,
      frozenBy: null,
      createdAt: now,
      updatedAt: now,
    };

    const sophiaCard: InternalCardRecord = {
      id: 'card-ind-003-usd-metal',
      customerId: 'usr-ind-003',
      accountId: 'acc-cust-ind-003-usd',
      accountNumber: 'SIM-NOVARA-US-USD-847291',
      currency: 'USD',
      cardType: 'METAL',
      nickname: 'Travel Metal',
      cardholderName: 'SOPHIA MARTINEZ',
      brand: 'NOVARA PAY',
      fullNumber: '4532 8941 6610 1842',
      last4: '1842',
      expiryMonth: '08',
      expiryYear: '30',
      cvv: '719',
      status: 'ACTIVE',
      monthlyLimit: '10000.00',
      dailyLimit: '2500.00',
      controls: {
        onlinePayments: true,
        internationalPayments: true,
        contactlessPayments: true,
      },
      frozenReason: null,
      frozenBy: null,
      createdAt: now,
      updatedAt: now,
    };

    this.cards.set(virtualUsd.id, virtualUsd);
    this.cards.set(sophiaCard.id, sophiaCard);
  }

  private getSpendTotals(cardId: string, currency: SupportedCurrency): { month: Decimal; today: Decimal } {
    const now = new Date();
    const monthPrefix = now.toISOString().slice(0, 7); // YYYY-MM
    const dayPrefix = now.toISOString().slice(0, 10); // YYYY-MM-DD

    let month = new Decimal(0);
    let today = new Decimal(0);

    for (const tx of this.transactions) {
      if (tx.cardId !== cardId || tx.status !== 'SETTLED' || tx.currency !== currency) continue;
      const amt = new Decimal(tx.amount);
      if (tx.createdAt.startsWith(monthPrefix)) {
        month = month.plus(amt);
      }
      if (tx.createdAt.startsWith(dayPrefix)) {
        today = today.plus(amt);
      }
    }

    return { month, today };
  }

  private toDto(card: InternalCardRecord, includeSecrets = false): CardRecordDto {
    const decimals = CURRENCY_DECIMALS[card.currency];
    const totals = this.getSpendTotals(card.id, card.currency);
    const owner = authStore.findUserById(card.customerId);
    const derivedName = owner?.email
      ? owner.email.split('@')[0].replace(/[._-]/g, ' ').toUpperCase()
      : card.cardholderName;

    return {
      id: card.id,
      customerId: card.customerId,
      customerEmail: owner?.email,
      accountId: card.accountId,
      accountNumber: card.accountNumber,
      currency: card.currency,
      cardType: card.cardType,
      nickname: card.nickname,
      cardholderName: derivedName,
      brand: card.brand,
      maskedNumber: `•••• •••• •••• ${card.last4}`,
      last4: card.last4,
      ...(includeSecrets ? { fullNumber: card.fullNumber, cvv: card.cvv } : {}),
      expiryMonth: card.expiryMonth,
      expiryYear: card.expiryYear,
      status: card.status,
      monthlyLimit: new Decimal(card.monthlyLimit).toFixed(decimals),
      dailyLimit: new Decimal(card.dailyLimit).toFixed(decimals),
      spentThisMonth: totals.month.toFixed(decimals),
      spentToday: totals.today.toFixed(decimals),
      controls: { ...card.controls },
      frozenReason: card.frozenReason,
      frozenBy: card.frozenBy,
      createdAt: card.createdAt,
      updatedAt: card.updatedAt,
    };
  }

  public getMerchantPresets(): MerchantPreset[] {
    return MERCHANT_PRESETS;
  }

  public listCustomerCards(customerId: string): CardRecordDto[] {
    return Array.from(this.cards.values())
      .filter((c) => c.customerId === customerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((c) => this.toDto(c, false));
  }

  public getCardDetails(cardId: string, actorId: string, actorRole: string, revealSecrets = false): CardRecordDto {
    const card = this.cards.get(cardId);
    if (!card) throw createHttpError('Card not found.', 404, 'NotFound');

    const isStaff = ['SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'FINANCE_OPERATOR', 'SUPPORT', 'READ_ONLY_AUDITOR'].includes(actorRole);
    if (card.customerId !== actorId && !isStaff) {
      throw createHttpError('You do not have access to this card.', 403, 'Forbidden');
    }

    // Only the card owner can reveal simulated PAN/CVV
    const allowSecrets = revealSecrets && card.customerId === actorId;
    return this.toDto(card, allowSecrets);
  }

  public listCustomerTransactions(customerId: string, cardId?: string): CardTransactionDto[] {
    return this.transactions
      .filter((tx) => tx.customerId === customerId && (!cardId || tx.cardId === cardId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public async issueCard(input: IssueCardInput, actorId: string): Promise<CardRecordDto> {
    if (!input.accountId) {
      throw createHttpError('Select an active account to link this card to.', 400, 'ValidationError');
    }
    const account = await this.accountRepo.findById(input.accountId);
    if (!account) {
      throw createHttpError('Selected account could not be found.', 404, 'AccountNotFound');
    }
    if (account.customerId !== actorId) {
      throw createHttpError('You can only issue cards linked to your own accounts.', 403, 'Forbidden');
    }
    if (account.status !== 'ACTIVE' || account.isRestricted) {
      throw createHttpError('The linked account must be active and unrestricted.', 400, 'AccountNotActive');
    }

    const currency = account.currency as SupportedCurrency;
    const decimals = CURRENCY_DECIMALS[currency] ?? 2;

    const cardType: CardType = input.cardType === 'METAL' ? 'METAL' : 'VIRTUAL';
    const nickname = (input.nickname || '').trim().slice(0, 32) || (cardType === 'METAL' ? 'Metal Card' : 'Virtual Card');

    let monthlyLimit: Decimal;
    let dailyLimit: Decimal;
    try {
      monthlyLimit = new Decimal(String(input.monthlyLimit || (currency === 'XAF' ? '1500000' : currency === 'BRL' ? '15000' : '5000')));
      dailyLimit = new Decimal(String(input.dailyLimit || (currency === 'XAF' ? '500000' : currency === 'BRL' ? '5000' : '1500')));
    } catch {
      throw createHttpError('Spending limits must be valid numbers.', 400, 'ValidationError');
    }

    if (monthlyLimit.lte(0) || dailyLimit.lte(0)) {
      throw createHttpError('Spending limits must be greater than zero.', 400, 'ValidationError');
    }
    if (dailyLimit.gt(monthlyLimit)) {
      throw createHttpError('Daily limit cannot exceed the monthly limit.', 400, 'ValidationError');
    }

    const ownerCards = Array.from(this.cards.values()).filter(
      (c) => c.customerId === actorId && c.status !== 'CANCELLED',
    );
    if (ownerCards.length >= 6) {
      throw createHttpError('Maximum of 6 active or frozen cards reached.', 400, 'LimitExceeded');
    }

    const digits = generateCardDigits(cardType);
    const nowIso = new Date().toISOString();
    const expiryYear = String((new Date().getFullYear() + 4) % 100).padStart(2, '0');
    const expiryMonth = String(new Date().getMonth() + 1).padStart(2, '0');
    const owner = authStore.findUserById(actorId);
    const cardholderName = (owner?.email ? owner.email.split('@')[0] : 'MEMBER')
      .replace(/[._-]/g, ' ')
      .toUpperCase();

    const record: InternalCardRecord = {
      id: `card-${crypto.randomBytes(6).toString('hex')}`,
      customerId: actorId,
      accountId: account.id,
      accountNumber: account.accountNumber,
      currency,
      cardType,
      nickname,
      cardholderName,
      brand: 'NOVARA PAY',
      fullNumber: digits.fullNumber,
      last4: digits.last4,
      expiryMonth,
      expiryYear,
      cvv: digits.cvv,
      status: 'ACTIVE',
      monthlyLimit: monthlyLimit.toFixed(decimals),
      dailyLimit: dailyLimit.toFixed(decimals),
      controls: {
        onlinePayments: true,
        internationalPayments: true,
        contactlessPayments: true,
      },
      frozenReason: null,
      frozenBy: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.cards.set(record.id, record);

    notificationsService
      .create({
        userId: actorId,
        category: 'ACCOUNT',
        title: 'New Card Issued',
        message: `${record.nickname} (•••• ${record.last4}) is now active and linked to ${record.accountNumber}.`,
        referenceId: record.id,
        referenceType: 'ACCOUNT',
      })
      .catch(() => {});

    return this.toDto(record, false);
  }

  public updateControls(
    cardId: string,
    input: UpdateCardControlsInput,
    actorId: string,
    actorRole: string,
  ): CardRecordDto {
    const card = this.cards.get(cardId);
    if (!card) throw createHttpError('Card not found.', 404, 'NotFound');

    const isAdmin = actorRole === 'SUPER_ADMIN';
    if (card.customerId !== actorId && !isAdmin) {
      throw createHttpError('You cannot modify this card.', 403, 'Forbidden');
    }
    if (card.status === 'CANCELLED') {
      throw createHttpError('Cancelled cards cannot be updated.', 400, 'CardCancelled');
    }

    const decimals = CURRENCY_DECIMALS[card.currency];
    let nextMonthly = new Decimal(card.monthlyLimit);
    let nextDaily = new Decimal(card.dailyLimit);

    if (input.monthlyLimit !== undefined) {
      try {
        nextMonthly = new Decimal(String(input.monthlyLimit));
      } catch {
        throw createHttpError('Invalid monthly limit.', 400, 'ValidationError');
      }
      if (nextMonthly.lte(0)) throw createHttpError('Monthly limit must be positive.', 400, 'ValidationError');
    }

    if (input.dailyLimit !== undefined) {
      try {
        nextDaily = new Decimal(String(input.dailyLimit));
      } catch {
        throw createHttpError('Invalid daily limit.', 400, 'ValidationError');
      }
      if (nextDaily.lte(0)) throw createHttpError('Daily limit must be positive.', 400, 'ValidationError');
    }

    if (nextDaily.gt(nextMonthly)) {
      throw createHttpError('Daily limit cannot exceed monthly limit.', 400, 'ValidationError');
    }

    if (typeof input.nickname === 'string' && input.nickname.trim()) {
      card.nickname = input.nickname.trim().slice(0, 32);
    }
    card.monthlyLimit = nextMonthly.toFixed(decimals);
    card.dailyLimit = nextDaily.toFixed(decimals);

    if (input.controls) {
      if (typeof input.controls.onlinePayments === 'boolean') {
        card.controls.onlinePayments = input.controls.onlinePayments;
      }
      if (typeof input.controls.internationalPayments === 'boolean') {
        card.controls.internationalPayments = input.controls.internationalPayments;
      }
      if (typeof input.controls.contactlessPayments === 'boolean') {
        card.controls.contactlessPayments = input.controls.contactlessPayments;
      }
    }

    card.updatedAt = new Date().toISOString();
    return this.toDto(card, false);
  }

  public setCardStatus(
    cardId: string,
    status: CardStatus,
    actorId: string,
    actorRole: string,
    reason?: string,
  ): CardRecordDto {
    const card = this.cards.get(cardId);
    if (!card) throw createHttpError('Card not found.', 404, 'NotFound');

    const isStaffAdmin = ['SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'SUPPORT'].includes(actorRole);
    if (card.customerId !== actorId && !isStaffAdmin) {
      throw createHttpError('You do not have permission to change this card status.', 403, 'Forbidden');
    }

    if (card.status === 'CANCELLED') {
      throw createHttpError('Cancelled cards cannot be reactivated.', 400, 'CardCancelled');
    }

    if (status === 'ACTIVE' && card.frozenBy === 'ADMIN' && !isStaffAdmin) {
      throw createHttpError(
        'This card was frozen by Novara Operations. Contact support to restore access.',
        403,
        'AdminFrozenCard',
      );
    }

    card.status = status;
    if (status === 'FROZEN') {
      card.frozenReason = (reason || '').trim() || (isStaffAdmin && card.customerId !== actorId ? 'Frozen by operations review' : 'Frozen by cardholder');
      card.frozenBy = isStaffAdmin && card.customerId !== actorId ? 'ADMIN' : 'CUSTOMER';
    } else {
      card.frozenReason = null;
      card.frozenBy = null;
    }
    card.updatedAt = new Date().toISOString();

    const isExternalAdminAction = isStaffAdmin && card.customerId !== actorId;
    const title =
      status === 'FROZEN'
        ? isExternalAdminAction
          ? 'Card Frozen by Operations'
          : 'Card Frozen'
        : status === 'CANCELLED'
          ? 'Card Cancelled'
          : 'Card Unfrozen';

    notificationsService
      .create({
        userId: card.customerId,
        category: 'SECURITY',
        title,
        message: `${card.nickname} (•••• ${card.last4}) is now ${status.toLowerCase()}.${card.frozenReason ? ` Reason: ${card.frozenReason}` : ''}`,
        referenceId: card.id,
        referenceType: 'ACCOUNT',
      })
      .catch(() => {});

    return this.toDto(card, false);
  }

  public async simulateSpend(
    cardId: string,
    input: SimulateCardSpendInput,
    actorId: string,
  ): Promise<CardSpendResult> {
    const card = this.cards.get(cardId);
    if (!card) throw createHttpError('Card not found.', 404, 'NotFound');
    if (card.customerId !== actorId) {
      throw createHttpError('You can only simulate purchases on your own cards.', 403, 'Forbidden');
    }

    const merchantName = (input.merchantName || '').trim().slice(0, 48);
    const merchantCategory = (input.merchantCategory || 'General Retail').trim().slice(0, 32);
    const channel: CardSpendChannel =
      input.channel === 'INTERNATIONAL' || input.channel === 'IN_STORE' ? input.channel : 'ONLINE';

    if (!merchantName) {
      throw createHttpError('Enter a merchant name.', 400, 'ValidationError');
    }

    let parsedAmount: Decimal;
    try {
      parsedAmount = new Decimal(String(input.amount || '').trim());
    } catch {
      throw createHttpError('Enter a valid purchase amount.', 400, 'ValidationError');
    }
    if (!parsedAmount.isFinite() || parsedAmount.lte(0)) {
      throw createHttpError('Purchase amount must be greater than zero.', 400, 'ValidationError');
    }

    const currency = card.currency;
    const decimals = CURRENCY_DECIMALS[currency];
    const displayAmt = parsedAmount.toFixed(decimals);
    const ledgerAmt = parsedAmount.toFixed(currency === 'XAF' ? 0 : 4);
    const reference = `CRD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const recordDecline = (reason: string): never => {
      const declinedTx: CardTransactionDto = {
        id: `ctx-${crypto.randomUUID()}`,
        cardId: card.id,
        cardLast4: card.last4,
        cardNickname: card.nickname,
        customerId: card.customerId,
        accountId: card.accountId,
        accountNumber: card.accountNumber,
        merchantName,
        merchantCategory,
        channel,
        amount: displayAmt,
        currency,
        status: 'DECLINED',
        declineReason: reason,
        reference,
        journalEntryId: null,
        createdAt: new Date().toISOString(),
      };
      this.transactions.unshift(declinedTx);
      const err: any = createHttpError(reason, 400, 'CardSpendDeclined');
      err.declinedTransaction = declinedTx;
      throw err;
    };

    if (card.status === 'FROZEN') recordDecline('Card is currently frozen.');
    if (card.status === 'CANCELLED') recordDecline('Card has been cancelled.');

    if (channel === 'ONLINE' && !card.controls.onlinePayments) {
      recordDecline('Online payments are disabled for this card.');
    }
    if (channel === 'INTERNATIONAL' && !card.controls.internationalPayments) {
      recordDecline('International payments are disabled for this card.');
    }
    if (channel === 'IN_STORE' && !card.controls.contactlessPayments) {
      recordDecline('Contactless / in-store payments are disabled for this card.');
    }

    const totals = this.getSpendTotals(card.id, currency);
    if (totals.today.plus(parsedAmount).gt(new Decimal(card.dailyLimit))) {
      recordDecline(`Exceeds daily card limit (${currency} ${card.dailyLimit}).`);
    }
    if (totals.month.plus(parsedAmount).gt(new Decimal(card.monthlyLimit))) {
      recordDecline(`Exceeds monthly card limit (${currency} ${card.monthlyLimit}).`);
    }

    const account = await this.accountRepo.findById(card.accountId);
    if (!account || account.status !== 'ACTIVE' || account.isRestricted) {
      recordDecline('Linked wallet is inactive or restricted.');
    }

    const derived = await this.ledgerService.getDerivedBalance(account!.ledgerAccountId);
    if (new Decimal(derived.netBalance).lt(parsedAmount)) {
      recordDecline(
        `Insufficient balance in ${currency} wallet (available: ${currency} ${new Decimal(derived.netBalance).toFixed(decimals)}).`,
      );
    }

    const entry = await ledgerPostingService.postAdjustmentEntry({
      idempotencyKey: `card-spend-${reference}`,
      correlationId: `corr-${reference}`,
      actorId,
      reason: `Card purchase at ${merchantName} (•••• ${card.last4})`,
      description: `Card spend ${currency} ${displayAmt} at ${merchantName} (${reference})`,
      lines: [
        {
          ledgerAccountId: account!.ledgerAccountId,
          direction: 'DEBIT',
          amount: ledgerAmt,
          currency,
          description: `${merchantName} · Card •••• ${card.last4}`,
        },
        {
          ledgerAccountId: CLEARING_ACCOUNTS[currency],
          direction: 'CREDIT',
          amount: ledgerAmt,
          currency,
          description: `Card settlement clearing (${reference})`,
        },
      ],
    });

    const nowIso = new Date().toISOString();
    await this.accountRepo.recordAuditEvent({
      id: `aud-${crypto.randomUUID()}`,
      accountId: account!.id,
      actorId,
      action: 'ACCOUNT_BALANCE_DEBITED',
      reason: `Card purchase at ${merchantName} (•••• ${card.last4})`,
      metadata: {
        reference,
        merchantName,
        channel,
        amount: ledgerAmt,
        cardId: card.id,
        journalEntryId: entry.id,
      },
      timestamp: nowIso,
    });

    const settledTx: CardTransactionDto = {
      id: `ctx-${crypto.randomUUID()}`,
      cardId: card.id,
      cardLast4: card.last4,
      cardNickname: card.nickname,
      customerId: card.customerId,
      accountId: card.accountId,
      accountNumber: card.accountNumber,
      merchantName,
      merchantCategory,
      channel,
      amount: displayAmt,
      currency,
      status: 'SETTLED',
      declineReason: null,
      reference,
      journalEntryId: entry.id,
      createdAt: nowIso,
    };
    this.transactions.unshift(settledTx);

    const updatedBalance = await this.ledgerService.getDerivedBalance(account!.ledgerAccountId);
    const updatedBalStr = new Decimal(updatedBalance.netBalance).toFixed(decimals);

    notificationsService
      .create({
        userId: card.customerId,
        category: 'TRANSFER',
        title: 'Card Purchase Settled',
        message: `${currency} ${displayAmt} spent at ${merchantName} on •••• ${card.last4}. New balance: ${currency} ${updatedBalStr}.`,
        referenceId: entry.id,
        referenceType: 'ACCOUNT',
      })
      .catch(() => {});

    return {
      transaction: settledTx,
      card: this.toDto(card, false),
      updatedAccountBalance: updatedBalStr,
    };
  }

  public getAdminOverview(): AdminCardsOverview {
    const allCards = Array.from(this.cards.values())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((c) => this.toDto(c, false));

    const volume: Record<string, Decimal> = {
      USD: new Decimal(0),
      BRL: new Decimal(0),
      XAF: new Decimal(0),
    };
    for (const tx of this.transactions) {
      if (tx.status !== 'SETTLED') continue;
      volume[tx.currency] = (volume[tx.currency] || new Decimal(0)).plus(new Decimal(tx.amount));
    }

    const totalSettledVolumeByCurrency: Record<string, string> = {
      USD: volume.USD.toFixed(2),
      BRL: volume.BRL.toFixed(2),
      XAF: volume.XAF.toFixed(0),
    };

    return {
      totalCards: allCards.length,
      activeCards: allCards.filter((c) => c.status === 'ACTIVE').length,
      frozenCards: allCards.filter((c) => c.status === 'FROZEN').length,
      cancelledCards: allCards.filter((c) => c.status === 'CANCELLED').length,
      totalSettledVolumeByCurrency,
      cards: allCards,
      recentTransactions: this.transactions.slice(0, 50),
    };
  }
}

export const cardsService = new CardsService();
