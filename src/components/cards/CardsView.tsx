/**
 * Novara Financial — Interactive Cards Workspace
 * Light editorial interface backed by real ledger-posted card transactions.
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Plus,
  Eye,
  EyeOff,
  Copy,
  Check,
  Snowflake,
  Play,
  Trash2,
  ShoppingBag,
  Globe,
  Wifi,
  CreditCard,
  AlertCircle,
  CheckCircle2,
  XCircle,
  X,
  ShieldAlert,
  RefreshCw,
} from 'lucide-react';
import Decimal from 'decimal.js';
import {
  CardRecordDto,
  CardTransactionDto,
  CustomerAccountWithBalance,
  CardSpendChannel,
  CardType,
} from '@novara/shared';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { useTranslation } from '../../i18n/translations.ts';
import { emitSyncEvent, subscribeSyncEvents } from '../../utils/liveSync.ts';
import { CURRENCY_SYMBOLS } from '../../lib/currencies.ts';

interface MerchantPreset {
  name: string;
  category: string;
  channel: CardSpendChannel;
  suggestedAmount: Record<string, string>;
}

export const CardsView: React.FC = () => {
  const { apiClient, user } = useCustomerAuth();
  const { t, locale } = useTranslation();

  const [cards, setCards] = useState<CardRecordDto[]>([]);
  const [accounts, setAccounts] = useState<CustomerAccountWithBalance[]>([]);
  const [merchants, setMerchants] = useState<MerchantPreset[]>([]);
  const [transactions, setTransactions] = useState<CardTransactionDto[]>([]);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [activityScope, setActivityScope] = useState<'SELECTED' | 'ALL'>('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Reveal secrets state
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, { fullNumber: string; cvv: string }>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Limits draft
  const [monthlyDraft, setMonthlyDraft] = useState('');
  const [dailyDraft, setDailyDraft] = useState('');
  const [isSavingLimits, setIsSavingLimits] = useState(false);
  const [limitsSaved, setLimitsSaved] = useState(false);
  const [busyCardAction, setBusyCardAction] = useState(false);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);

  // Issue Card modal
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [issueAccountId, setIssueAccountId] = useState('');
  const [issueType, setIssueType] = useState<CardType>('VIRTUAL');
  const [issueNickname, setIssueNickname] = useState('');
  const [issueMonthly, setIssueMonthly] = useState('5000');
  const [issueDaily, setIssueDaily] = useState('1500');
  const [isIssuing, setIsIssuing] = useState(false);
  const [issueError, setIssueError] = useState<string | null>(null);

  // Simulate Spend modal
  const [showSpendModal, setShowSpendModal] = useState(false);
  const [spendMerchant, setSpendMerchant] = useState('Cloudflare Pro');
  const [spendCategory, setSpendCategory] = useState('Software & Cloud');
  const [spendChannel, setSpendChannel] = useState<CardSpendChannel>('ONLINE');
  const [spendAmount, setSpendAmount] = useState('20.00');
  const [isCharging, setIsCharging] = useState(false);
  const [spendError, setSpendError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [cardsRes, accRes, txRes] = await Promise.all([
        apiClient.listCards(),
        apiClient.getAccounts(),
        apiClient.listCardTransactions(),
      ]);
      const nextCards = cardsRes.data?.cards || [];
      setCards(nextCards);
      setMerchants(cardsRes.data?.merchants || []);
      setAccounts(accRes.data || []);
      setTransactions(txRes.data?.transactions || []);

      setSelectedCardId((prev) => {
        if (prev && nextCards.some((c) => c.id === prev)) return prev;
        return nextCards[0]?.id || null;
      });
    } catch (err: any) {
      setError(err?.message || 'Unable to load cards right now.');
    } finally {
      setIsLoading(false);
    }
  }, [apiClient]);

  useEffect(() => {
    loadData();
    const unsub = subscribeSyncEvents((evt) => {
      if (!evt.targetCustomerId || !user?.id || evt.targetCustomerId === user.id) {
        if (
          evt.type === 'CARD_UPDATED' ||
          evt.type === 'BALANCE_ADJUSTED' ||
          evt.type === 'ACCOUNT_UPDATED' ||
          evt.type === 'TRANSFER_COMPLETED'
        ) {
          loadData();
        }
      }
    });
    return () => unsub();
  }, [loadData, user?.id]);

  const selectedCard = useMemo(
    () => cards.find((c) => c.id === selectedCardId) || cards[0] || null,
    [cards, selectedCardId],
  );

  const linkedAccount = useMemo(
    () => accounts.find((a) => a.id === selectedCard?.accountId) || null,
    [accounts, selectedCard],
  );

  const activeAccounts = useMemo(
    () => accounts.filter((a) => a.status === 'ACTIVE' && !a.isRestricted),
    [accounts],
  );

  useEffect(() => {
    if (selectedCard) {
      setMonthlyDraft(selectedCard.monthlyLimit);
      setDailyDraft(selectedCard.dailyLimit);
      setLimitsSaved(false);
      setConfirmCancelId(null);
    }
  }, [selectedCard?.id, selectedCard?.monthlyLimit, selectedCard?.dailyLimit]);

  useEffect(() => {
    if (showIssueModal && !issueAccountId && activeAccounts[0]) {
      const first = activeAccounts[0];
      setIssueAccountId(first.id);
      if (first.currency === 'XAF') {
        setIssueMonthly('1500000');
        setIssueDaily('500000');
      } else if (first.currency === 'BRL') {
        setIssueMonthly('15000');
        setIssueDaily('5000');
      } else {
        setIssueMonthly('5000');
        setIssueDaily('1500');
      }
    }
  }, [showIssueModal, issueAccountId, activeAccounts]);

  const formatMoney = (val: string | number, currency: string) => {
    const decimals = currency === 'XAF' ? 0 : 2;
    const num = Number(val || 0);
    if (!Number.isFinite(num)) return String(val);
    return `${CURRENCY_SYMBOLS[currency] || `${currency} `}${num.toLocaleString(locale, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })}`;
  };

  const handleToggleReveal = async (card: CardRecordDto) => {
    if (revealedSecrets[card.id]) {
      setRevealedSecrets((prev) => {
        const next = { ...prev };
        delete next[card.id];
        return next;
      });
      return;
    }
    try {
      const res = await apiClient.getCardDetails(card.id, true);
      if (res.data?.fullNumber && res.data?.cvv) {
        setRevealedSecrets((prev) => ({
          ...prev,
          [card.id]: { fullNumber: res.data!.fullNumber!, cvv: res.data!.cvv! },
        }));
      }
    } catch (err: any) {
      setActionBanner({ type: 'err', text: err?.message || 'Unable to reveal card details.' });
    }
  };

  const handleCopyNumber = async (card: CardRecordDto) => {
    const value = revealedSecrets[card.id]?.fullNumber || card.maskedNumber;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(card.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleToggleFreeze = async (card: CardRecordDto) => {
    setBusyCardAction(true);
    setActionBanner(null);
    try {
      const res =
        card.status === 'FROZEN'
          ? await apiClient.unfreezeCard(card.id)
          : await apiClient.freezeCard(card.id, 'Paused by cardholder');
      if (res.data) {
        setCards((prev) => prev.map((c) => (c.id === card.id ? res.data! : c)));
        emitSyncEvent({
          type: 'CARD_UPDATED',
          targetCustomerId: user?.id,
          summary: `${res.data.nickname} (•••• ${res.data.last4}) is now ${res.data.status.toLowerCase()}.`,
        });
      }
    } catch (err: any) {
      setActionBanner({ type: 'err', text: err?.message || 'Unable to update card status.' });
    } finally {
      setBusyCardAction(false);
    }
  };

  const handleCancelCard = async (card: CardRecordDto) => {
    setBusyCardAction(true);
    setActionBanner(null);
    try {
      const res = await apiClient.cancelCard(card.id, 'Cancelled by cardholder');
      if (res.data) {
        setCards((prev) => prev.map((c) => (c.id === card.id ? res.data! : c)));
        setConfirmCancelId(null);
        emitSyncEvent({
          type: 'CARD_UPDATED',
          targetCustomerId: user?.id,
          summary: `${res.data.nickname} (•••• ${res.data.last4}) cancelled.`,
        });
      }
    } catch (err: any) {
      setActionBanner({ type: 'err', text: err?.message || 'Unable to cancel card.' });
    } finally {
      setBusyCardAction(false);
    }
  };

  const handleToggleChannel = async (
    card: CardRecordDto,
    key: 'onlinePayments' | 'internationalPayments' | 'contactlessPayments',
  ) => {
    setActionBanner(null);
    try {
      const res = await apiClient.updateCardControls(card.id, {
        controls: { [key]: !card.controls[key] },
      });
      if (res.data) {
        setCards((prev) => prev.map((c) => (c.id === card.id ? res.data! : c)));
        emitSyncEvent({ type: 'CARD_UPDATED', targetCustomerId: user?.id });
      }
    } catch (err: any) {
      setActionBanner({ type: 'err', text: err?.message || 'Unable to update payment channel.' });
    }
  };

  const handleSaveLimits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCard) return;
    setIsSavingLimits(true);
    setLimitsSaved(false);
    setActionBanner(null);
    try {
      const res = await apiClient.updateCardControls(selectedCard.id, {
        monthlyLimit: monthlyDraft,
        dailyLimit: dailyDraft,
      });
      if (res.data) {
        setCards((prev) => prev.map((c) => (c.id === selectedCard.id ? res.data! : c)));
        setLimitsSaved(true);
        emitSyncEvent({ type: 'CARD_UPDATED', targetCustomerId: user?.id });
        window.setTimeout(() => setLimitsSaved(false), 2200);
      }
    } catch (err: any) {
      setActionBanner({ type: 'err', text: err?.message || 'Unable to save limits.' });
    } finally {
      setIsSavingLimits(false);
    }
  };

  const handleIssueCard = async (e: React.FormEvent) => {
    e.preventDefault();
    setIssueError(null);
    setIsIssuing(true);
    try {
      const res = await apiClient.issueCard({
        accountId: issueAccountId,
        cardType: issueType,
        nickname: issueNickname.trim() || (issueType === 'METAL' ? 'Metal Card' : 'Virtual Card'),
        monthlyLimit: issueMonthly,
        dailyLimit: issueDaily,
      });
      if (res.data) {
        setCards((prev) => [res.data!, ...prev]);
        setSelectedCardId(res.data.id);
        setShowIssueModal(false);
        setIssueNickname('');
        emitSyncEvent({
          type: 'CARD_UPDATED',
          targetCustomerId: user?.id,
          summary: `Issued ${res.data.nickname} (•••• ${res.data.last4}).`,
        });
      }
    } catch (err: any) {
      setIssueError(err?.message || 'Unable to issue card.');
    } finally {
      setIsIssuing(false);
    }
  };

  const openSpendModal = () => {
    if (!selectedCard) return;
    const preset = merchants[0];
    if (preset) {
      setSpendMerchant(preset.name);
      setSpendCategory(preset.category);
      setSpendChannel(preset.channel);
      setSpendAmount(preset.suggestedAmount[selectedCard.currency] || '20.00');
    }
    setSpendError(null);
    setShowSpendModal(true);
  };

  const handleSimulateSpend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCard) return;
    setSpendError(null);
    setIsCharging(true);
    try {
      const res = await apiClient.simulateCardSpend(selectedCard.id, {
        merchantName: spendMerchant,
        merchantCategory: spendCategory,
        channel: spendChannel,
        amount: spendAmount,
      });
      if (res.data) {
        setShowSpendModal(false);
        setActionBanner({
          type: 'ok',
          text: `${formatMoney(res.data.transaction.amount, res.data.transaction.currency)} · ${res.data.transaction.merchantName} (${res.data.transaction.reference})`,
        });
        await loadData();
        emitSyncEvent({
          type: 'BALANCE_ADJUSTED',
          targetCustomerId: user?.id,
          accountId: selectedCard.accountId,
          summary: `Card spend ${res.data.transaction.currency} ${res.data.transaction.amount} at ${res.data.transaction.merchantName}`,
        });
      }
    } catch (err: any) {
      setSpendError(err?.message || 'Purchase declined.');
      // Refresh activity to show the declined attempt immediately
      apiClient.listCardTransactions().then((txRes) => {
        if (txRes.data?.transactions) setTransactions(txRes.data.transactions);
      });
    } finally {
      setIsCharging(false);
    }
  };

  const filteredTransactions = useMemo(() => {
    if (activityScope === 'SELECTED' && selectedCard) {
      return transactions.filter((tx) => tx.cardId === selectedCard.id);
    }
    return transactions;
  }, [transactions, activityScope, selectedCard]);

  const monthPct = selectedCard
    ? Math.min(100, new Decimal(selectedCard.spentThisMonth).div(new Decimal(selectedCard.monthlyLimit || '1')).mul(100).toNumber())
    : 0;
  const dayPct = selectedCard
    ? Math.min(100, new Decimal(selectedCard.spentToday).div(new Decimal(selectedCard.dailyLimit || '1')).mul(100).toNumber())
    : 0;

  return (
    <div className="space-y-6">
      {/* Header Row — Light Editorial */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            <span>{t.cards.badge}</span>
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            <span>{t.cards.roadmap}</span>
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-medium text-slate-950 tracking-tight mt-0.5">
            {t.cards.title}
          </h2>
          <p className="text-sm text-slate-500 mt-1 max-w-2xl">
            {t.cards.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadData}
            className="p-2.5 text-slate-600 hover:text-slate-950 bg-white border border-slate-200 hover:border-slate-300 rounded-lg transition-colors cursor-pointer"
            aria-label="Refresh cards"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => {
              setIssueError(null);
              setShowIssueModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-emerald-900 hover:bg-emerald-950 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{t.cards.issueNew}</span>
          </button>
        </div>
      </div>

      {/* Inline Banner */}
      {actionBanner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            actionBanner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {actionBanner.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span className="truncate font-medium">{actionBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-pulse">
          <div className="lg:col-span-5 h-72 bg-white border border-slate-200 rounded-2xl" />
          <div className="lg:col-span-7 h-72 bg-white border border-slate-200 rounded-2xl" />
        </div>
      ) : cards.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
          <CreditCard className="w-8 h-8 text-slate-300 mx-auto" />
          <h3 className="text-base font-semibold text-slate-900">{t.cards.noCardsTitle}</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">{t.cards.noCardsDesc}</p>
          <button
            type="button"
            onClick={() => setShowIssueModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-emerald-900 hover:bg-emerald-950 text-white text-xs font-semibold rounded-lg cursor-pointer mt-2"
          >
            <Plus className="w-4 h-4" />
            <span>{t.cards.issueNew}</span>
          </button>
        </div>
      ) : (
        <>
          {/* Main Interactive Workspace */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Card Stack & Quick Actions */}
            <div className="lg:col-span-5 space-y-4">
              {/* Card Selector Tabs (if multiple) */}
              {cards.length > 1 && (
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {cards.map((card) => {
                    const active = selectedCard?.id === card.id;
                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => setSelectedCardId(card.id)}
                        className={`px-3 py-2 rounded-lg border text-left transition-colors shrink-0 cursor-pointer ${
                          active
                            ? 'bg-emerald-50 border-emerald-800 text-emerald-950'
                            : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        <p className="text-xs font-semibold truncate max-w-[140px]">{card.nickname}</p>
                        <p className="text-[10px] font-mono text-slate-500">
                          {card.currency} · •••• {card.last4}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedCard && (
                <div className="bg-white rounded-2xl border border-slate-200/90 p-5 space-y-4">
                  {/* Physical Card Visual */}
                  <div
                    className={`relative h-52 rounded-2xl p-6 text-white flex flex-col justify-between overflow-hidden transition-opacity ${
                      selectedCard.cardType === 'METAL'
                        ? 'bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950'
                        : 'bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-900'
                    } ${selectedCard.status !== 'ACTIVE' ? 'opacity-70 grayscale-[30%]' : ''}`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-[11px] font-mono tracking-widest uppercase text-white/75">
                          {selectedCard.cardType === 'METAL' ? t.cards.blackEdition : t.cards.multiCurrency}
                        </span>
                        <p className="text-sm font-semibold text-white mt-0.5 truncate max-w-[180px]">
                          {selectedCard.nickname}
                        </p>
                      </div>
                      <span className="text-[11px] font-mono font-medium uppercase tracking-wider text-white/90">
                        {selectedCard.status === 'ACTIVE'
                          ? t.cards.statusActive
                          : selectedCard.status === 'FROZEN'
                            ? t.cards.statusFrozen
                            : t.cards.statusCancelled}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <div className="w-9 h-6 rounded-sm bg-amber-300/85 border border-amber-200/40" />
                      <div className="font-mono text-base sm:text-lg tracking-[0.14em] tabular-nums">
                        {revealedSecrets[selectedCard.id]?.fullNumber || selectedCard.maskedNumber}
                      </div>
                      <div className="flex items-center gap-5 text-[11px] font-mono text-white/75 tabular-nums">
                        <span>EXP {selectedCard.expiryMonth}/{selectedCard.expiryYear}</span>
                        <span>CVV {revealedSecrets[selectedCard.id]?.cvv || '•••'}</span>
                        <span>{selectedCard.currency}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] pt-2 border-t border-white/15">
                      <span className="uppercase tracking-wider truncate pr-3 text-white/85">
                        {selectedCard.cardholderName}
                      </span>
                      <span className="font-mono font-semibold tracking-widest text-emerald-200 shrink-0">
                        NOVARA
                      </span>
                    </div>
                  </div>

                  {/* Admin Freeze Notice */}
                  {selectedCard.status === 'FROZEN' && selectedCard.frozenBy === 'ADMIN' && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">{t.cards.frozenByAdmin}</p>
                        {selectedCard.frozenReason && (
                          <p className="text-amber-800 mt-0.5">{selectedCard.frozenReason}</p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Linked Wallet Summary */}
                  <div className="flex items-center justify-between text-xs py-2.5 px-3.5 bg-slate-50 rounded-xl border border-slate-100">
                    <div className="min-w-0">
                      <span className="text-slate-500 block text-[11px]">{t.cards.linkedAccount}</span>
                      <span className="font-mono text-slate-900 truncate block">{selectedCard.accountNumber}</span>
                    </div>
                    <div className="text-right shrink-0 pl-3">
                      <span className="text-slate-500 block text-[11px]">{t.cards.walletAvailable}</span>
                      <span className="font-mono font-semibold text-slate-950 tabular-nums">
                        {formatMoney(linkedAccount?.balance?.netBalance || '0', selectedCard.currency)}
                      </span>
                    </div>
                  </div>

                  {/* Card Actions */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={selectedCard.status !== 'ACTIVE'}
                      onClick={openSpendModal}
                      className="col-span-2 py-2.5 px-4 rounded-lg bg-emerald-900 hover:bg-emerald-950 disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition-colors"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>{t.cards.simulateSpend}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleReveal(selectedCard)}
                      className="py-2 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {revealedSecrets[selectedCard.id] ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {revealedSecrets[selectedCard.id] ? t.cards.hideDetails : t.cards.revealDetails}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyNumber(selectedCard)}
                      className="py-2 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {copiedId === selectedCard.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedId === selectedCard.id ? t.cards.copied : t.cards.copyNumber}</span>
                    </button>

                    {selectedCard.status !== 'CANCELLED' && (
                      <>
                        <button
                          type="button"
                          disabled={
                            busyCardAction ||
                            (selectedCard.status === 'FROZEN' && selectedCard.frozenBy === 'ADMIN')
                          }
                          onClick={() => handleToggleFreeze(selectedCard)}
                          className="py-2 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-45 text-xs font-medium text-slate-800 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                        >
                          {selectedCard.status === 'FROZEN' ? (
                            <Play className="w-3.5 h-3.5 text-emerald-700" />
                          ) : (
                            <Snowflake className="w-3.5 h-3.5 text-sky-700" />
                          )}
                          <span>
                            {selectedCard.status === 'FROZEN'
                              ? t.cards.unfreezeCard
                              : t.cards.freezeCard}
                          </span>
                        </button>

                        {confirmCancelId === selectedCard.id ? (
                          <button
                            type="button"
                            disabled={busyCardAction}
                            onClick={() => handleCancelCard(selectedCard)}
                            className="py-2 px-3 rounded-lg bg-rose-700 hover:bg-rose-800 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{t.cards.cancelConfirm}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmCancelId(selectedCard.id)}
                            className="py-2 px-3 rounded-lg border border-rose-200 hover:bg-rose-50 text-xs font-medium text-rose-700 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{t.cards.cancelCard}</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Limits & Payment Channels */}
            {selectedCard && (
              <div className="lg:col-span-7 space-y-5">
                {/* Spending Limits */}
                <form
                  onSubmit={handleSaveLimits}
                  className="bg-white rounded-2xl border border-slate-200/90 p-6 space-y-5"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <h3 className="text-sm font-semibold text-slate-900">{t.cards.limitsTitle}</h3>
                    <span className="font-mono text-xs text-slate-500">{selectedCard.currency}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <label className="text-slate-600 font-medium">{t.cards.monthlyLimit}</label>
                        <span className="font-mono text-slate-500 tabular-nums">
                          {t.cards.spentMonth}: {formatMoney(selectedCard.spentThisMonth, selectedCard.currency)}
                        </span>
                      </div>
                      <input
                        type="number"
                        step="any"
                        min="1"
                        disabled={selectedCard.status === 'CANCELLED'}
                        value={monthlyDraft}
                        onChange={(e) => setMonthlyDraft(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono text-sm text-slate-900 focus:outline-none focus:border-emerald-800 tabular-nums disabled:opacity-50"
                      />
                      <div className="h-1.5 bg-slate-100 rounded-sm overflow-hidden">
                        <div
                          className="h-full bg-emerald-800 transition-all"
                          style={{ width: `${monthPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <label className="text-slate-600 font-medium">{t.cards.dailyLimit}</label>
                        <span className="font-mono text-slate-500 tabular-nums">
                          {t.cards.spentToday}: {formatMoney(selectedCard.spentToday, selectedCard.currency)}
                        </span>
                      </div>
                      <input
                        type="number"
                        step="any"
                        min="1"
                        disabled={selectedCard.status === 'CANCELLED'}
                        value={dailyDraft}
                        onChange={(e) => setDailyDraft(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono text-sm text-slate-900 focus:outline-none focus:border-emerald-800 tabular-nums disabled:opacity-50"
                      />
                      <div className="h-1.5 bg-slate-100 rounded-sm overflow-hidden">
                        <div
                          className="h-full bg-teal-700 transition-all"
                          style={{ width: `${dayPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {selectedCard.status !== 'CANCELLED' && (
                    <div className="flex items-center justify-end gap-3 pt-1">
                      {limitsSaved && (
                        <span className="text-xs font-medium text-emerald-800 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {t.cards.saved}
                        </span>
                      )}
                      <button
                        type="submit"
                        disabled={isSavingLimits}
                        className="px-4 py-2 bg-emerald-900 hover:bg-emerald-950 disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer transition-colors"
                      >
                        {t.cards.saveLimits}
                      </button>
                    </div>
                  )}
                </form>

                {/* Payment Channels */}
                <div className="bg-white rounded-2xl border border-slate-200/90 p-6 space-y-4">
                  <div className="border-b border-slate-100 pb-3">
                    <h3 className="text-sm font-semibold text-slate-900">{t.cards.channelsTitle}</h3>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {[
                      {
                        key: 'onlinePayments' as const,
                        icon: ShoppingBag,
                        title: t.cards.onlinePayments,
                        desc: t.cards.onlineDesc,
                        enabled: selectedCard.controls.onlinePayments,
                      },
                      {
                        key: 'internationalPayments' as const,
                        icon: Globe,
                        title: t.cards.internationalPayments,
                        desc: t.cards.internationalDesc,
                        enabled: selectedCard.controls.internationalPayments,
                      },
                      {
                        key: 'contactlessPayments' as const,
                        icon: Wifi,
                        title: t.cards.contactlessPayments,
                        desc: t.cards.contactlessDesc,
                        enabled: selectedCard.controls.contactlessPayments,
                      },
                    ].map((row) => {
                      const Icon = row.icon;
                      return (
                        <div key={row.key} className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-center shrink-0">
                              <Icon className="w-4 h-4 text-emerald-900" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900">{row.title}</p>
                              <p className="text-[11px] text-slate-500 truncate">{row.desc}</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={row.enabled}
                            disabled={selectedCard.status === 'CANCELLED'}
                            onClick={() => handleToggleChannel(selectedCard, row.key)}
                            className={`relative w-10 h-6 rounded-md transition-colors shrink-0 cursor-pointer disabled:opacity-45 ${
                              row.enabled ? 'bg-emerald-900' : 'bg-slate-200'
                            }`}
                          >
                            <span
                              className={`block w-4 h-4 rounded-sm bg-white transition-transform absolute top-1 ${
                                row.enabled ? 'translate-x-5' : 'translate-x-1'
                              }`}
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Subtle Simulation Note */}
                <p className="text-[11px] text-slate-500 px-1">{t.cards.noticeBody}</p>
              </div>
            )}
          </div>

          {/* Card Activity Ledger Table */}
          <section className="bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
              <h3 className="text-sm font-semibold text-slate-900">{t.cards.activityTitle}</h3>
              {cards.length > 1 && (
                <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-[11px]">
                  <button
                    type="button"
                    onClick={() => setActivityScope('ALL')}
                    className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                      activityScope === 'ALL' ? 'bg-white text-slate-950 shadow-2xs' : 'text-slate-600'
                    }`}
                  >
                    {t.cards.allCards}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivityScope('SELECTED')}
                    className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                      activityScope === 'SELECTED' ? 'bg-white text-slate-950 shadow-2xs' : 'text-slate-600'
                    }`}
                  >
                    •••• {selectedCard?.last4}
                  </button>
                </div>
              )}
            </div>

            {filteredTransactions.length === 0 ? (
              <div className="px-6 py-10 text-center text-xs text-slate-500">
                {t.cards.noActivity}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50/80 border-b border-slate-100 text-slate-500 text-left">
                    <tr>
                      <th className="py-3 px-6 font-medium">{t.cards.merchantName}</th>
                      <th className="py-3 px-4 font-medium">{t.cards.channel}</th>
                      <th className="py-3 px-4 font-medium">Card</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-6 font-medium text-right">{t.cards.amount}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTransactions.map((tx) => (
                      <tr key={tx.id} className="hover:bg-slate-50/60">
                        <td className="py-3.5 px-6">
                          <p className="font-semibold text-slate-900">{tx.merchantName}</p>
                          <p className="text-[11px] text-slate-500 font-mono">
                            {tx.reference} · {tx.merchantCategory}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-slate-600">{tx.channel}</td>
                        <td className="py-3.5 px-4 font-mono text-slate-700">•••• {tx.cardLast4}</td>
                        <td className="py-3.5 px-4">
                          {tx.status === 'SETTLED' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-800 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {t.cards.settled}
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 text-rose-700 font-medium"
                              title={tx.declineReason || undefined}
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              {t.cards.declined}
                            </span>
                          )}
                          {tx.declineReason && (
                            <p className="text-[10px] text-rose-600 mt-0.5 max-w-[200px] truncate">
                              {tx.declineReason}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-6 text-right font-mono font-semibold tabular-nums text-slate-950 whitespace-nowrap">
                          {tx.status === 'SETTLED' ? '-' : ''}
                          {formatMoney(tx.amount, tx.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* Issue New Card Modal */}
      {showIssueModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-medium text-slate-950">
                  {t.cards.modalIssueTitle}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">{t.cards.modalIssueSubtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowIssueModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleIssueCard} className="p-6 space-y-4">
              {issueError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{issueError}</span>
                </div>
              )}

              {activeAccounts.length === 0 ? (
                <p className="text-xs text-slate-600 py-4">{t.cards.noActiveWallets}</p>
              ) : (
                <>
                  <div>
                    <label className="text-xs font-medium text-slate-700 block mb-1.5">
                      {t.cards.selectWalletLabel}
                    </label>
                    <select
                      value={issueAccountId}
                      onChange={(e) => setIssueAccountId(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-emerald-800"
                    >
                      {activeAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.currency} · {acc.accountNumber} ({formatMoney(acc.balance?.netBalance || '0', acc.currency)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-slate-700 block mb-1.5">
                      {t.cards.cardTypeLabel}
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      {(['VIRTUAL', 'METAL'] as CardType[]).map((ct) => (
                        <button
                          key={ct}
                          type="button"
                          onClick={() => setIssueType(ct)}
                          className={`py-2.5 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                            issueType === ct
                              ? 'border-emerald-900 bg-emerald-50 text-emerald-950'
                              : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {ct === 'VIRTUAL' ? t.cards.multiCurrency : t.cards.blackEdition}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-slate-700 block mb-1.5">
                      {t.cards.nicknameLabel}
                    </label>
                    <input
                      type="text"
                      value={issueNickname}
                      onChange={(e) => setIssueNickname(e.target.value)}
                      placeholder={t.cards.nicknamePlaceholder}
                      maxLength={32}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-emerald-800"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-medium text-slate-700 block mb-1.5">
                        {t.cards.monthlyLimit}
                      </label>
                      <input
                        type="number"
                        min="1"
                        step="any"
                        value={issueMonthly}
                        onChange={(e) => setIssueMonthly(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono text-xs text-slate-900 focus:outline-none focus:border-emerald-800"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-700 block mb-1.5">
                        {t.cards.dailyLimit}
                      </label>
                      <input
                        type="number"
                        min="1"
                        step="any"
                        value={issueDaily}
                        onChange={(e) => setIssueDaily(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono text-xs text-slate-900 focus:outline-none focus:border-emerald-800"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowIssueModal(false)}
                      className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      {t.cards.cancel}
                    </button>
                    <button
                      type="submit"
                      disabled={isIssuing}
                      className="px-4 py-2 rounded-lg bg-emerald-900 hover:bg-emerald-950 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                    >
                      {isIssuing ? t.cards.creating : t.cards.createCardBtn}
                    </button>
                  </div>
                </>
              )}
            </form>
          </div>
        </div>
      )}

      {/* Simulate Card Purchase Modal */}
      {showSpendModal && selectedCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-medium text-slate-950">
                  {t.cards.modalSpendTitle}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  •••• {selectedCard.last4} · {t.cards.walletAvailable}:{' '}
                  <span className="font-mono font-semibold text-slate-800">
                    {formatMoney(linkedAccount?.balance?.netBalance || '0', selectedCard.currency)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSpendModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSimulateSpend} className="p-6 space-y-4">
              {spendError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{spendError}</span>
                </div>
              )}

              {merchants.length > 0 && (
                <div>
                  <span className="text-[11px] font-medium text-slate-500 block mb-1.5">
                    {t.cards.quickMerchants}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {merchants.map((m) => (
                      <button
                        key={m.name}
                        type="button"
                        onClick={() => {
                          setSpendMerchant(m.name);
                          setSpendCategory(m.category);
                          setSpendChannel(m.channel);
                          setSpendAmount(m.suggestedAmount[selectedCard.currency] || '20.00');
                        }}
                        className="px-2.5 py-1 rounded-md border border-slate-200 hover:border-emerald-800 hover:bg-emerald-50 text-[11px] font-medium text-slate-700 cursor-pointer"
                      >
                        {m.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">
                  {t.cards.merchantName}
                </label>
                <input
                  type="text"
                  required
                  value={spendMerchant}
                  onChange={(e) => setSpendMerchant(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-emerald-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">
                    {t.cards.category}
                  </label>
                  <input
                    type="text"
                    value={spendCategory}
                    onChange={(e) => setSpendCategory(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-emerald-800"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">
                    {t.cards.channel}
                  </label>
                  <select
                    value={spendChannel}
                    onChange={(e) => setSpendChannel(e.target.value as CardSpendChannel)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-emerald-800"
                  >
                    <option value="ONLINE">{t.cards.onlinePayments}</option>
                    <option value="INTERNATIONAL">{t.cards.internationalPayments}</option>
                    <option value="IN_STORE">{t.cards.contactlessPayments}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">
                  {t.cards.amount} ({selectedCard.currency})
                </label>
                <input
                  type="number"
                  required
                  step="any"
                  min="0.01"
                  value={spendAmount}
                  onChange={(e) => setSpendAmount(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono text-sm text-slate-900 focus:outline-none focus:border-emerald-800 tabular-nums"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSpendModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {t.cards.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isCharging}
                  className="px-4 py-2 rounded-lg bg-emerald-900 hover:bg-emerald-950 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                  {isCharging ? t.cards.charging : t.cards.chargeBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
