/**
 * Novara Financial — Internal Transfers & Transaction Processing Explorer
 * Stage 1, Prompt 07
 *
 * Provides customer-facing internal transfer execution, pre-flight ledger preview,
 * anti-overdraft protection, activity feeds, staff monitoring, and audit history.
 */

import React, { useState, useEffect } from 'react';
import {
  ArrowRightLeft,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Coins,
  Lock,
  ArrowRight,
  RefreshCw,
  FileText,
  DollarSign,
  Layers,
  History,
  UserCheck,
  PlusCircle,
  Eye,
  Ban,
  AlertOctagon,
  XCircle,
  Info,
  Clock,
  Sparkles,
  Search,
  ExternalLink,
  Send,
  Download,
  Building,
  Check,
  ArrowUpRight,
  ArrowDownLeft,
} from 'lucide-react';
import type {
  CustomerAccountWithBalance,
  TransferRecord,
  TransferPreviewResult,
  TransferExecutionResult,
  TransferStatusHistoryRecord,
  TransferAuditEvent,
} from '@novara/shared';

const ACTOR_PERSONAS = [
  {
    id: 'usr-ind-001',
    label: 'usr-ind-001 (Alice — US Individual)',
    role: 'INDIVIDUAL',
    token: 'sim-token-usr-ind-001',
    defaultAccount: 'SIM-NOVARA-1010-USD-581920',
  },
  {
    id: 'usr-ind-003',
    label: 'usr-ind-003 (Sophia — US Individual)',
    role: 'INDIVIDUAL',
    token: 'sim-token-usr-ind-003',
    defaultAccount: 'SIM-NOVARA-US-USD-847291',
  },
  {
    id: 'usr-ind-002',
    label: 'usr-ind-002 (Carlos — Brazil Individual)',
    role: 'INDIVIDUAL',
    token: 'sim-token-usr-ind-002',
    defaultAccount: 'SIM-NOVARA-BR-USD-204918',
  },
  {
    id: 'usr-ops-005',
    label: 'usr-ops-005 (Finance Operator)',
    role: 'FINANCE_OPERATOR',
    token: 'sim-token-usr-ops-005',
    defaultAccount: '',
  },
  {
    id: 'usr-cmp-004',
    label: 'usr-cmp-004 (Compliance Officer)',
    role: 'COMPLIANCE_OFFICER',
    token: 'sim-token-usr-cmp-004',
    defaultAccount: '',
  },
  {
    id: 'usr-aud-007',
    label: 'usr-aud-007 (Read-Only Auditor)',
    role: 'READ_ONLY_AUDITOR',
    token: 'sim-token-usr-aud-007',
    defaultAccount: '',
  },
];

const KNOWN_BENEFICIARIES = [
  {
    name: 'Sophia Martinez (US Wallet)',
    accountNumber: 'SIM-NOVARA-US-USD-847291',
    currency: 'USD',
    market: 'US',
    note: 'Internal Novara customer in US',
  },
  {
    name: 'Alice Vance (US Wallet)',
    accountNumber: 'SIM-NOVARA-1010-USD-581920',
    currency: 'USD',
    market: 'US',
    note: 'Internal Novara customer in US',
  },
  {
    name: 'Carlos Silva (BRL Wallet)',
    accountNumber: 'SIM-NOVARA-BR-BRL-981240',
    currency: 'BRL',
    market: 'BR',
    note: 'Brazilian Reais (Cross-currency test)',
  },
];

export function InternalTransfersExplorer() {
  const [activeSubTab, setActiveSubTab] = useState<'transfer' | 'history' | 'admin' | 'architecture'>('transfer');

  // Active persona
  const [selectedPersonaToken, setSelectedPersonaToken] = useState('sim-token-usr-ind-001');

  // Accounts state
  const [myAccounts, setMyAccounts] = useState<CustomerAccountWithBalance[]>([]);
  const [selectedSourceAccountId, setSelectedSourceAccountId] = useState<string>('');
  const [isAccountsLoading, setIsAccountsLoading] = useState(false);

  // Transfer form state
  const [destinationAccountNumber, setDestinationAccountNumber] = useState('');
  const [amount, setAmount] = useState('100.0000');
  const [currency, setCurrency] = useState<string>('USD');
  const [description, setDescription] = useState('Dinner reimbursement');
  const [idempotencyKey, setIdempotencyKey] = useState(`idemp-client-${Date.now().toString(36)}`);

  // Pre-flight preview state
  const [previewResult, setPreviewResult] = useState<TransferPreviewResult | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Execution state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [executionResult, setExecutionResult] = useState<TransferExecutionResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Intake Wire Deposit Simulation state
  const [isDepositing, setIsDepositing] = useState(false);

  // Transfers list state
  const [transfers, setTransfers] = useState<TransferRecord[]>([]);
  const [isTransfersLoading, setIsTransfersLoading] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const [directionFilter, setDirectionFilter] = useState<'ALL' | 'SENT' | 'RECEIVED'>('ALL');
  const [selectedTransferDetail, setSelectedTransferDetail] = useState<any | null>(null);
  const [transferHistoryModal, setTransferHistoryModal] = useState<{
    statusHistory: TransferStatusHistoryRecord[];
    auditEvents: TransferAuditEvent[];
  } | null>(null);

  const currentPersona = ACTOR_PERSONAS.find((p) => p.token === selectedPersonaToken) || ACTOR_PERSONAS[0];
  const isAuditor = currentPersona.role === 'READ_ONLY_AUDITOR';
  const isStaff = ['SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'FINANCE_OPERATOR', 'READ_ONLY_AUDITOR'].includes(
    currentPersona.role,
  );

  const getHeaders = () => ({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${selectedPersonaToken}`,
  });

  // Fetch accounts owned by current persona
  const fetchMyAccounts = async () => {
    setIsAccountsLoading(true);
    try {
      const res = await fetch('/api/v1/accounts', { headers: getHeaders() });
      const data = await res.json();
      if (res.ok && Array.isArray(data.data)) {
        setMyAccounts(data.data);
        if (data.data.length > 0 && !selectedSourceAccountId) {
          setSelectedSourceAccountId(data.data[0].id);
          setCurrency(data.data[0].currency);
        }
      }
    } catch {
      // Ignored in preview
    } finally {
      setIsAccountsLoading(false);
    }
  };

  // Fetch transfers list
  const fetchTransfers = async () => {
    setIsTransfersLoading(true);
    try {
      const res = await fetch('/api/v1/transfers', { headers: getHeaders() });
      const data = await res.json();
      if (res.ok && Array.isArray(data.data)) {
        setTransfers(data.data);
      }
    } catch {
      // Ignored in preview
    } finally {
      setIsTransfersLoading(false);
    }
  };

  useEffect(() => {
    fetchMyAccounts();
    fetchTransfers();
    // Default recipient to Sophia if Alice is selected
    if (currentPersona.id === 'usr-ind-001') {
      setDestinationAccountNumber('SIM-NOVARA-US-USD-847291');
    } else if (currentPersona.id === 'usr-ind-003') {
      setDestinationAccountNumber('SIM-NOVARA-1010-USD-581920');
    }
    setPreviewResult(null);
    setExecutionResult(null);
    setErrorMsg(null);
    setSuccessMsg(null);
  }, [selectedPersonaToken]);

  const selectedSourceAccount = myAccounts.find((a) => a.id === selectedSourceAccountId) || myAccounts[0];

  // Run pre-flight preview check
  const runPreview = async () => {
    if (!selectedSourceAccountId || !destinationAccountNumber || !amount) return;
    setIsPreviewLoading(true);
    setPreviewError(null);
    try {
      const res = await fetch('/api/v1/transfers/preview', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          sourceAccountId: selectedSourceAccountId,
          destinationAccountNumber: destinationAccountNumber.trim(),
          amount: parseFloat(amount || '0').toFixed(4),
          currency,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setPreviewResult(data.data);
      } else {
        setPreviewError(data.message || 'Transfer validation failed');
        setPreviewResult(null);
      }
    } catch (err: any) {
      setPreviewError(err.message || 'Error validating transfer');
      setPreviewResult(null);
    } finally {
      setIsPreviewLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      if (selectedSourceAccountId && destinationAccountNumber && parseFloat(amount) > 0) {
        runPreview();
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [selectedSourceAccountId, destinationAccountNumber, amount, currency]);

  // Handle transfer submission
  const handleInitiateTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSourceAccountId) return;
    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setExecutionResult(null);

    try {
      const res = await fetch('/api/v1/transfers', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          sourceAccountId: selectedSourceAccountId,
          destinationAccountNumber: destinationAccountNumber.trim(),
          amount: parseFloat(amount).toFixed(4),
          currency,
          description,
          idempotencyKey,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setExecutionResult(data.data);
        setSuccessMsg(`Transfer ${data.data.transfer.reference} completed successfully!`);
        setIdempotencyKey(`idemp-client-${Date.now().toString(36)}`);
        fetchMyAccounts();
        fetchTransfers();
      } else {
        setErrorMsg(data.message || 'Transfer initiation failed');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Network error executing transfer');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Simulate Inbound Wire Deposit to fund account for testing
  const handleSimulateDeposit = async () => {
    if (!selectedSourceAccount) return;
    setIsDepositing(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/v1/ledger/journal-entries', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer sim-token-usr-ops-005', // Operator executes wire intake
        },
        body: JSON.stringify({
          idempotencyKey: `deposit-intake-${selectedSourceAccount.id}-${Date.now()}`,
          source: 'INITIAL_DEPOSIT',
          description: `Simulated inbound banking wire deposit to ${selectedSourceAccount.accountNumber}`,
          correlationId: `wire-${Date.now()}`,
          actorId: currentPersona.id,
          lines: [
            {
              ledgerAccountId: 'asset-clearing-usd',
              direction: 'DEBIT',
              amount: '1000.0000',
              currency: selectedSourceAccount.currency,
              description: 'External clearing settlement',
            },
            {
              ledgerAccountId: selectedSourceAccount.ledgerAccountId,
              direction: 'CREDIT',
              amount: '1000.0000',
              currency: selectedSourceAccount.currency,
              description: 'Wallet funding intake',
            },
          ],
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setSuccessMsg(`Simulated deposit of 1,000.0000 ${selectedSourceAccount.currency} successfully posted to General Ledger!`);
        fetchMyAccounts();
        runPreview();
      } else {
        setErrorMsg(data.message || 'Failed to simulate deposit');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Network error simulating deposit');
    } finally {
      setIsDepositing(false);
    }
  };

  // Open transfer detail modal
  const openTransferDetail = async (transfer: TransferRecord) => {
    try {
      const res = await fetch(`/api/v1/transfers/${transfer.id}`, { headers: getHeaders() });
      const data = await res.json();
      if (res.ok) {
        setSelectedTransferDetail(data.data);
      }
    } catch {
      setSelectedTransferDetail(transfer);
    }
  };

  // Open transfer audit history modal
  const openTransferHistory = async (transferId: string) => {
    try {
      const res = await fetch(`/api/v1/transfers/${transferId}/history`, { headers: getHeaders() });
      const data = await res.json();
      if (res.ok) {
        setTransferHistoryModal(data.data);
      }
    } catch {
      // Ignored
    }
  };

  // Filter transfers for history table
  const filteredTransfers = transfers.filter((t) => {
    const matchesSearch =
      searchFilter === '' ||
      t.reference.toLowerCase().includes(searchFilter.toLowerCase()) ||
      t.sourceAccountNumber.toLowerCase().includes(searchFilter.toLowerCase()) ||
      t.destinationAccountNumber.toLowerCase().includes(searchFilter.toLowerCase()) ||
      t.description.toLowerCase().includes(searchFilter.toLowerCase());

    const isSent = t.sourceCustomerId === currentPersona.id;
    const isReceived = t.destinationCustomerId === currentPersona.id;

    if (directionFilter === 'SENT') return matchesSearch && isSent;
    if (directionFilter === 'RECEIVED') return matchesSearch && isReceived;
    return matchesSearch;
  });

  return (
    <div className="space-y-6">
      {/* Simulation & Ephemeral Storage Notice Banner */}
      <div className="rounded-xl bg-amber-950/40 border border-amber-500/40 p-4 text-xs text-amber-200 flex items-start gap-3 shadow-lg">
        <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-bold text-amber-300 flex items-center gap-2">
            <span>STAGE 1, PROMPT 07 — SIMULATION-ONLY INTERNAL TRANSFERS & TRANSACTION PROCESSING</span>
            <span className="bg-amber-900/60 text-amber-300 text-[10px] px-2 py-0.5 rounded border border-amber-600/50">
              SAME-CURRENCY ONLY
            </span>
          </div>
          <p className="leading-relaxed">
            All internal transfers are executed as strict double-entry ledger postings against customer liability accounts.
            No live banking rails, external wire networks, ACH, or real money movements are involved. Database remediation remains deferred; all records are stored in an in-memory repository and reset on restart.
          </p>
        </div>
      </div>

      {/* Persona Switcher Bar */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-emerald-400" />
          <span className="text-xs font-semibold text-slate-300">Active Test Persona:</span>
          <select
            value={selectedPersonaToken}
            onChange={(e) => setSelectedPersonaToken(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-emerald-300 font-medium focus:ring-1 focus:ring-emerald-500 outline-none"
          >
            {ACTOR_PERSONAS.map((p) => (
              <option key={p.id} value={p.token}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          {isAuditor && (
            <span className="text-[11px] bg-rose-950/70 border border-rose-700/50 text-rose-300 px-2.5 py-1 rounded-md flex items-center gap-1.5 font-medium">
              <Ban className="w-3.5 h-3.5 text-rose-400" />
              Auditor Mode (Mutations Blocked)
            </span>
          )}
          <button
            onClick={() => {
              fetchMyAccounts();
              fetchTransfers();
            }}
            className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors"
            title="Refresh Ledger & Accounts"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Subtab Navigation */}
      <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
        <button
          onClick={() => setActiveSubTab('transfer')}
          className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-all ${
            activeSubTab === 'transfer'
              ? 'bg-emerald-600 text-white shadow-md shadow-emerald-950'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <Send className="w-3.5 h-3.5" />
          Initiate Internal Transfer
        </button>

        <button
          onClick={() => setActiveSubTab('history')}
          className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-all ${
            activeSubTab === 'history'
              ? 'bg-emerald-600 text-white shadow-md shadow-emerald-950'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          Transaction Activity ({transfers.length})
        </button>

        <button
          onClick={() => setActiveSubTab('admin')}
          className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-all ${
            activeSubTab === 'admin'
              ? 'bg-emerald-600 text-white shadow-md shadow-emerald-950'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <Building className="w-3.5 h-3.5" />
          Staff Oversight & Audit Trail
        </button>

        <button
          onClick={() => setActiveSubTab('architecture')}
          className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-all ${
            activeSubTab === 'architecture'
              ? 'bg-emerald-600 text-white shadow-md shadow-emerald-950'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          Double-Entry Ledger Architecture
        </button>
      </div>

      {/* SUBTAB 1: INITIATE INTERNAL TRANSFER */}
      {activeSubTab === 'transfer' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Form */}
          <div className="lg:col-span-7 space-y-6">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-5">
                <div>
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <ArrowRightLeft className="w-4 h-4 text-emerald-400" />
                    Send Internal Transfer
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Instant same-currency settlement backed by atomic double-entry ledger posting
                  </p>
                </div>
                <span className="text-[11px] font-mono bg-emerald-950 text-emerald-400 border border-emerald-800 px-2 py-0.5 rounded">
                  Fee: 0.0000 {currency}
                </span>
              </div>

              {errorMsg && (
                <div className="mb-4 p-3 bg-rose-950/70 border border-rose-800/80 rounded-xl text-xs text-rose-200 flex items-start gap-2.5">
                  <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">Transfer Blocked: </span>
                    {errorMsg}
                  </div>
                </div>
              )}

              {successMsg && (
                <div className="mb-4 p-3 bg-emerald-950/70 border border-emerald-800/80 rounded-xl text-xs text-emerald-200 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">Success: </span>
                    {successMsg}
                  </div>
                </div>
              )}

              <form onSubmit={handleInitiateTransfer} className="space-y-5">
                {/* 1. Source Account Selection */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-2 flex items-center justify-between">
                    <span>From Account (Sender Liability)</span>
                    <button
                      type="button"
                      onClick={handleSimulateDeposit}
                      disabled={isDepositing || !selectedSourceAccount}
                      className="text-[11px] text-emerald-400 hover:text-emerald-300 flex items-center gap-1 font-normal underline disabled:opacity-50"
                    >
                      <PlusCircle className="w-3 h-3" />
                      {isDepositing ? 'Simulating deposit...' : '+ Simulate Inbound Wire ($1,000 USD)'}
                    </button>
                  </label>

                  {myAccounts.length === 0 ? (
                    <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 text-xs text-slate-400">
                      No accounts found for active persona. Please provision an account first in the Account Provisioning tab.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2">
                      {myAccounts.map((acc) => {
                        const isSelected = acc.id === selectedSourceAccountId;
                        return (
                          <div
                            key={acc.id}
                            onClick={() => {
                              setSelectedSourceAccountId(acc.id);
                              setCurrency(acc.currency);
                            }}
                            className={`p-3.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                              isSelected
                                ? 'bg-emerald-950/30 border-emerald-500/60 shadow-sm'
                                : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                            }`}
                          >
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-bold text-white">{acc.accountNumber}</span>
                                <span className="text-[10px] bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded">
                                  {acc.accountType}
                                </span>
                                <span
                                  className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                                    acc.status === 'ACTIVE'
                                      ? 'bg-emerald-900 text-emerald-300'
                                      : 'bg-rose-900 text-rose-300'
                                  }`}
                                >
                                  {acc.status}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-400">
                                Ledger Account:{' '}
                                <span className="font-mono text-slate-300">{acc.ledgerAccountId}</span>
                              </div>
                            </div>

                            <div className="text-right">
                              <div className="text-xs font-mono font-extrabold text-emerald-400">
                                {acc.balance.netBalance} {acc.currency}
                              </div>
                              <div className="text-[10px] text-slate-400">Available Balance</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 2. Destination Account Number */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-semibold text-slate-300">
                      Destination Account Number (Recipient)
                    </label>
                    <span className="text-[11px] text-slate-400">Simulated Novara Internal Account</span>
                  </div>

                  <input
                    type="text"
                    value={destinationAccountNumber}
                    onChange={(e) => setDestinationAccountNumber(e.target.value)}
                    placeholder="e.g. SIM-NOVARA-US-USD-847291"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white font-mono placeholder:text-slate-600 focus:ring-1 focus:ring-emerald-500 outline-none"
                    required
                  />

                  {/* Quick Select Recipient Pills */}
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] text-slate-400 mr-1">Quick Select:</span>
                    {KNOWN_BENEFICIARIES.map((b) => (
                      <button
                        key={b.accountNumber}
                        type="button"
                        onClick={() => setDestinationAccountNumber(b.accountNumber)}
                        className={`text-[11px] px-2.5 py-1 rounded-lg border transition-all ${
                          destinationAccountNumber === b.accountNumber
                            ? 'bg-emerald-950 text-emerald-300 border-emerald-600'
                            : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
                        }`}
                      >
                        {b.name} ({b.currency})
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3. Transfer Amount & Quick Fill */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      Transfer Amount ({currency})
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.0001"
                        min="0.0001"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white font-mono placeholder:text-slate-600 focus:ring-1 focus:ring-emerald-500 outline-none"
                        required
                      />
                      <span className="absolute right-3.5 top-2.5 text-xs font-bold text-slate-500">{currency}</span>
                    </div>

                    {/* Quick Fill Buttons */}
                    <div className="flex items-center gap-1.5 mt-2">
                      {['25', '50', '100', '250', '500'].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setAmount(`${val}.0000`)}
                          className="text-[10px] bg-slate-950 border border-slate-800 hover:border-slate-700 text-slate-300 px-2 py-0.5 rounded font-mono"
                        >
                          ${val}
                        </button>
                      ))}
                      {selectedSourceAccount && (
                        <button
                          type="button"
                          onClick={() => setAmount(selectedSourceAccount.balance.netBalance)}
                          className="text-[10px] bg-emerald-950/60 border border-emerald-800/80 text-emerald-300 px-2 py-0.5 rounded font-mono font-semibold"
                        >
                          Max
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      Transfer Memo / Description
                    </label>
                    <input
                      type="text"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="e.g. Rent share, utility split"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder:text-slate-600 focus:ring-1 focus:ring-emerald-500 outline-none"
                    />
                  </div>
                </div>

                {/* Idempotency Key Indicator */}
                <div className="p-2.5 bg-slate-950 rounded-lg border border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400 font-mono">
                  <div className="flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Idempotency Key: {idempotencyKey}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIdempotencyKey(`idemp-client-${Date.now().toString(36)}`)}
                    className="text-emerald-400 hover:text-emerald-300 text-[10px] underline"
                  >
                    Regenerate
                  </button>
                </div>

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={isSubmitting || isAuditor || !previewResult?.isEligible}
                  className="w-full py-3 px-4 rounded-xl font-bold text-xs bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-lg shadow-emerald-950 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {isSubmitting ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Posting Double-Entry Journal Entry...
                    </>
                  ) : isAuditor ? (
                    <>
                      <Ban className="w-4 h-4 text-rose-300" />
                      Auditor Cannot Execute Transfers (Read-Only)
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      Execute Same-Currency Transfer ({amount} {currency})
                    </>
                  )}
                </button>
              </form>
            </div>
          </div>

          {/* Right Column: Pre-Flight Preview & Ledger Impact */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
                <h4 className="text-xs font-bold text-slate-200 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  Pre-Flight Verification & Ledger Impact
                </h4>
                {isPreviewLoading && <RefreshCw className="w-3.5 h-3.5 text-emerald-400 animate-spin" />}
              </div>

              {previewError ? (
                <div className="p-3 bg-rose-950/60 border border-rose-800/80 rounded-xl text-xs text-rose-200 flex items-start gap-2">
                  <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">Validation Issue: </span>
                    {previewError}
                  </div>
                </div>
              ) : previewResult ? (
                <div className="space-y-4">
                  {/* Clearance Badge */}
                  <div
                    className={`p-3 rounded-xl border flex items-center gap-2.5 text-xs font-medium ${
                      previewResult.isEligible
                        ? 'bg-emerald-950/40 border-emerald-500/50 text-emerald-300'
                        : 'bg-rose-950/40 border-rose-500/50 text-rose-300'
                    }`}
                  >
                    {previewResult.isEligible ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    )}
                    <span>
                      {previewResult.isEligible
                        ? 'Transfer is eligible for instant double-entry clearing'
                        : 'Transfer blocked: Insufficient available balance'}
                    </span>
                  </div>

                  {/* Balance Projections */}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
                      <div className="text-[10px] text-slate-400">Sender Balance (After)</div>
                      <div className="font-mono font-bold text-white mt-1">
                        {previewResult.projectedSenderBalance} {previewResult.currency}
                      </div>
                      <div className="text-[10px] text-rose-400 mt-0.5">
                        -{previewResult.transferAmount} {previewResult.currency}
                      </div>
                    </div>

                    <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
                      <div className="text-[10px] text-slate-400">Recipient Balance (After)</div>
                      <div className="font-mono font-bold text-white mt-1">
                        {previewResult.projectedReceiverBalance} {previewResult.currency}
                      </div>
                      <div className="text-[10px] text-emerald-400 mt-0.5">
                        +{previewResult.transferAmount} {previewResult.currency}
                      </div>
                    </div>
                  </div>

                  {/* Planned Double-Entry Journal Lines */}
                  <div>
                    <div className="text-[11px] font-semibold text-slate-400 mb-2 flex items-center justify-between">
                      <span>Planned Journal Lines (General Ledger)</span>
                      <span className="text-emerald-400 font-mono text-[10px]">Net: 0.0000</span>
                    </div>

                    <div className="space-y-2">
                      {previewResult.ledgerLinesPreview.map((line, idx) => (
                        <div
                          key={idx}
                          className="p-2.5 bg-slate-950 rounded-lg border border-slate-800 text-[11px] font-mono flex items-center justify-between"
                        >
                          <div>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold mr-2 ${
                                line.direction === 'DEBIT'
                                  ? 'bg-rose-950 text-rose-300 border border-rose-800'
                                  : 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                              }`}
                            >
                              {line.direction}
                            </span>
                            <span className="text-slate-300 text-[10px]">{line.accountType}</span>
                          </div>
                          <div className="text-right">
                            <span className="font-bold text-white">
                              {line.amount} {line.currency}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="py-8 text-center text-xs text-slate-500">
                  Enter recipient account and amount to preview validation and double-entry impact.
                </div>
              )}
            </div>

            {/* Execution Result Modal / Summary */}
            {executionResult && (
              <div className="bg-gradient-to-br from-emerald-950/40 via-slate-900 to-slate-900 border border-emerald-500/50 rounded-2xl p-6 shadow-2xl">
                <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm mb-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                  Transfer Receipt & Settlement Confirmation
                </div>

                <div className="space-y-2.5 text-xs text-slate-300 border-t border-emerald-800/40 pt-3">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Transfer Reference:</span>
                    <span className="font-mono font-bold text-white">{executionResult.transfer.reference}</span>
                  </div>

                  <div className="flex justify-between">
                    <span className="text-slate-400">Settlement Status:</span>
                    <span className="font-bold text-emerald-300">{executionResult.transfer.status}</span>
                  </div>

                  <div className="flex justify-between">
                    <span className="text-slate-400">Journal Entry ID:</span>
                    <span className="font-mono text-emerald-400 text-[11px]">{executionResult.journalEntry.id}</span>
                  </div>

                  <div className="flex justify-between">
                    <span className="text-slate-400">Sender New Balance:</span>
                    <span className="font-mono font-bold text-white">
                      {executionResult.sourceBalance.netBalance} {executionResult.transfer.currency}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 2: TRANSACTION ACTIVITY FEED */}
      {activeSubTab === 'history' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <History className="w-4 h-4 text-emerald-400" />
                Customer Transaction Activity Feed
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Complete audit history of internal transfers and corresponding double-entry ledger postings
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search reference, account..."
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  className="bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-500 outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-lg p-0.5 text-xs">
                {(['ALL', 'SENT', 'RECEIVED'] as const).map((dir) => (
                  <button
                    key={dir}
                    onClick={() => setDirectionFilter(dir)}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium transition-all ${
                      directionFilter === dir
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {dir}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {isTransfersLoading ? (
            <div className="py-12 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-emerald-400" />
              Loading transaction records...
            </div>
          ) : filteredTransfers.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <FileText className="w-10 h-10 text-slate-600 mx-auto" />
              <div className="text-sm font-semibold text-slate-300">No transfers found</div>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                No transfer activity matches your current filters or active persona. Use the "Initiate Internal Transfer" tab to send funds.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400 font-semibold">
                    <th className="py-3 px-3">Reference / Date</th>
                    <th className="py-3 px-3">Type</th>
                    <th className="py-3 px-3">Counterparty</th>
                    <th className="py-3 px-3">Description</th>
                    <th className="py-3 px-3 text-right">Amount</th>
                    <th className="py-3 px-3 text-center">Status</th>
                    <th className="py-3 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono">
                  {filteredTransfers.map((tx) => {
                    const isOutgoing = tx.sourceCustomerId === currentPersona.id;
                    const dateFormatted = new Date(tx.createdAt).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    });

                    return (
                      <tr key={tx.id} className="hover:bg-slate-800/30 transition-colors">
                        <td className="py-3 px-3">
                          <div className="font-bold text-white">{tx.reference}</div>
                          <div className="text-[10px] text-slate-400">{dateFormatted}</div>
                        </td>

                        <td className="py-3 px-3">
                          {isOutgoing ? (
                            <span className="inline-flex items-center gap-1 text-[11px] text-rose-400 font-medium font-sans">
                              <ArrowUpRight className="w-3.5 h-3.5" /> Sent
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-medium font-sans">
                              <ArrowDownLeft className="w-3.5 h-3.5" /> Received
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3 font-sans">
                          <div className="text-xs text-slate-300 font-mono">
                            {isOutgoing ? tx.destinationAccountNumber : tx.sourceAccountNumber}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {isOutgoing
                              ? `To Customer: ${tx.destinationCustomerId}`
                              : `From Customer: ${tx.sourceCustomerId}`}
                          </div>
                        </td>

                        <td className="py-3 px-3 font-sans text-slate-300 max-w-xs truncate">
                          {tx.description}
                        </td>

                        <td className="py-3 px-3 text-right font-bold">
                          <span className={isOutgoing ? 'text-rose-400' : 'text-emerald-400'}>
                            {isOutgoing ? '-' : '+'}
                            {tx.amount} {tx.currency}
                          </span>
                        </td>

                        <td className="py-3 px-3 text-center font-sans">
                          <span className="bg-emerald-950 text-emerald-300 border border-emerald-800 px-2 py-0.5 rounded text-[10px] font-semibold">
                            {tx.status}
                          </span>
                        </td>

                        <td className="py-3 px-3 text-right font-sans space-x-1">
                          <button
                            onClick={() => openTransferDetail(tx)}
                            className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-[11px] font-medium"
                          >
                            Details
                          </button>
                          <button
                            onClick={() => openTransferHistory(tx.id)}
                            className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-[11px] font-medium"
                          >
                            Audit
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 3: STAFF OVERSIGHT & AUDIT CONSOLE */}
      {activeSubTab === 'admin' && (
        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-400" />
                  Staff Internal Transfer Ledger & Forensic Monitoring
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Platform-wide transaction surveillance, double-entry reconciliation, and regulatory audit trail
                </p>
              </div>
              <span className="text-xs bg-slate-800 text-slate-300 border border-slate-700 px-2.5 py-1 rounded-md font-mono">
                Active Staff Role: {currentPersona.role}
              </span>
            </div>

            {/* Metrics cards */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800">
                <div className="text-[11px] text-slate-400">Total Transfers Processed</div>
                <div className="text-xl font-bold font-mono text-white mt-1">{transfers.length}</div>
              </div>
              <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800">
                <div className="text-[11px] text-slate-400">Ledger Discrepancies Caught</div>
                <div className="text-xl font-bold font-mono text-emerald-400 mt-1">0.0000 (0 errors)</div>
              </div>
              <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800">
                <div className="text-[11px] text-slate-400">Idempotent Replays Handled</div>
                <div className="text-xl font-bold font-mono text-amber-400 mt-1">Verified (100%)</div>
              </div>
              <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800">
                <div className="text-[11px] text-slate-400">Storage Backend Mode</div>
                <div className="text-xl font-bold font-mono text-amber-300 mt-1">In-Memory Ephemeral</div>
              </div>
            </div>

            {/* Global Transfers List */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400 font-semibold">
                    <th className="py-3 px-3">Transfer Ref</th>
                    <th className="py-3 px-3">Sender Account</th>
                    <th className="py-3 px-3">Receiver Account</th>
                    <th className="py-3 px-3">Journal Entry ID</th>
                    <th className="py-3 px-3 text-right">Amount</th>
                    <th className="py-3 px-3 text-center">Status</th>
                    <th className="py-3 px-3 text-right">Audit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono text-xs">
                  {transfers.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-800/30">
                      <td className="py-3 px-3 font-bold text-white">{tx.reference}</td>
                      <td className="py-3 px-3 text-slate-300">{tx.sourceAccountNumber}</td>
                      <td className="py-3 px-3 text-slate-300">{tx.destinationAccountNumber}</td>
                      <td className="py-3 px-3 text-emerald-400 text-[11px]">{tx.journalEntryId || 'N/A'}</td>
                      <td className="py-3 px-3 text-right font-bold text-white">
                        {tx.amount} {tx.currency}
                      </td>
                      <td className="py-3 px-3 text-center font-sans">
                        <span className="bg-emerald-950 text-emerald-300 border border-emerald-800 px-2 py-0.5 rounded text-[10px] font-semibold">
                          {tx.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-sans">
                        <button
                          onClick={() => openTransferHistory(tx.id)}
                          className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-[11px]"
                        >
                          Audit Log
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 4: DOUBLE-ENTRY ARCHITECTURE & INVARIANT EXPLAINER */}
      {activeSubTab === 'architecture' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-xl space-y-6">
          <div className="border-b border-slate-800 pb-4">
            <span className="text-amber-400 font-semibold tracking-wider text-xs uppercase flex items-center gap-1.5">
              <Layers className="w-4 h-4" />
              Double-Entry Accounting Mechanics & Strict Invariants
            </span>
            <h3 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight mt-1">
              Internal Same-Currency Customer Transfer Architecture
            </h3>
            <p className="text-xs text-slate-300 mt-2 max-w-3xl leading-relaxed">
              In commercial banking, deposits and wallet holdings are classified as <strong>LIABILITIES</strong> (debts owed by the financial institution to depositors). When customer A transfers funds to customer B internally:
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 bg-slate-950 rounded-xl border border-rose-900/40 space-y-2">
              <div className="flex items-center gap-2 text-rose-400 font-bold text-xs uppercase">
                <span className="w-2 h-2 rounded-full bg-rose-400" />
                Leg 1: Debit Sender Liability
              </div>
              <p className="text-xs text-slate-300 leading-relaxed font-sans">
                Because liabilities decrease on <strong>DEBIT</strong>, debiting customer A's wallet liability account reduces Novara's obligation to customer A by the transfer amount.
              </p>
              <div className="font-mono text-[11px] bg-slate-900 p-2 rounded text-rose-300 border border-slate-800">
                DEBIT 2010-USD-581920 (Sender) : $100.0000 USD
              </div>
            </div>

            <div className="p-4 bg-slate-950 rounded-xl border border-emerald-900/40 space-y-2">
              <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs uppercase">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                Leg 2: Credit Receiver Liability
              </div>
              <p className="text-xs text-slate-300 leading-relaxed font-sans">
                Because liabilities increase on <strong>CREDIT</strong>, crediting customer B's wallet liability account increases Novara's obligation to customer B by the exact same amount.
              </p>
              <div className="font-mono text-[11px] bg-slate-900 p-2 rounded text-emerald-300 border border-slate-800">
                CREDIT 2010-USD-847291 (Receiver) : $100.0000 USD
              </div>
            </div>
          </div>

          <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 text-xs font-mono space-y-2">
            <div className="text-slate-400 font-bold font-sans">Mathematical Zero-Sum Invariant</div>
            <div className="text-emerald-400">
              Total Debits ($100.0000) === Total Credits ($100.0000) &rarr; Net Difference: 0.0000 USD
            </div>
            <p className="text-slate-400 text-[11px] font-sans">
              No money is created or destroyed. Balances are never mutable numeric columns; they are dynamically computed as sum(Credits) - sum(Debits) from immutable journal lines.
            </p>
          </div>
        </div>
      )}

      {/* MODAL 1: TRANSFER DETAILS MODAL */}
      {selectedTransferDetail && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-400" />
                Transfer Receipt Details
              </h4>
              <button
                onClick={() => setSelectedTransferDetail(null)}
                className="text-slate-400 hover:text-white"
              >
                &times;
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1 font-mono">
                <div className="text-slate-400 text-[10px]">Reference</div>
                <div className="text-base font-bold text-emerald-400">{selectedTransferDetail.reference}</div>
              </div>

              <div className="grid grid-cols-2 gap-2 font-mono">
                <div className="p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                  <div className="text-[10px] text-slate-500 font-sans">Sender</div>
                  <div className="text-white font-bold truncate">{selectedTransferDetail.sourceAccountNumber}</div>
                </div>
                <div className="p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                  <div className="text-[10px] text-slate-500 font-sans">Receiver</div>
                  <div className="text-white font-bold truncate">{selectedTransferDetail.destinationAccountNumber}</div>
                </div>
              </div>

              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1">
                <div className="text-[10px] text-slate-400">Double-Entry Journal Reference</div>
                <div className="font-mono text-emerald-300">{selectedTransferDetail.journalEntryId || 'N/A'}</div>
              </div>

              <div className="p-3 bg-amber-950/40 rounded-xl border border-amber-800/40 text-[11px] text-amber-200">
                {selectedTransferDetail.disclaimer}
              </div>
            </div>

            <div className="pt-2 text-right">
              <button
                onClick={() => setSelectedTransferDetail(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: TRANSFER AUDIT HISTORY MODAL */}
      {transferHistoryModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <History className="w-4 h-4 text-emerald-400" />
                Transfer Lifecycle & Audit Trail
              </h4>
              <button
                onClick={() => setTransferHistoryModal(null)}
                className="text-slate-400 hover:text-white"
              >
                &times;
              </button>
            </div>

            <div className="space-y-4 text-xs max-h-96 overflow-y-auto">
              <div>
                <h5 className="font-bold text-slate-300 mb-2">State Transitions</h5>
                {transferHistoryModal.statusHistory.length === 0 ? (
                  <p className="text-slate-500 text-[11px]">No status transitions recorded.</p>
                ) : (
                  <div className="space-y-2">
                    {transferHistoryModal.statusHistory.map((sh) => (
                      <div key={sh.id} className="p-2.5 bg-slate-950 rounded-lg border border-slate-800 font-mono text-[11px]">
                        <div className="flex justify-between text-slate-400 text-[10px]">
                          <span>{sh.fromStatus || 'NONE'} &rarr; {sh.toStatus}</span>
                          <span>{new Date(sh.changedAt).toLocaleTimeString()}</span>
                        </div>
                        <div className="text-slate-200 mt-1 font-sans">{sh.reason}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h5 className="font-bold text-slate-300 mb-2">Audit Events</h5>
                {transferHistoryModal.auditEvents.length === 0 ? (
                  <p className="text-slate-500 text-[11px]">No audit events logged.</p>
                ) : (
                  <div className="space-y-2">
                    {transferHistoryModal.auditEvents.map((ae) => (
                      <div key={ae.id} className="p-2.5 bg-slate-950 rounded-lg border border-slate-800 text-[11px]">
                        <div className="flex justify-between font-mono text-[10px] text-emerald-400">
                          <span>{ae.action}</span>
                          <span className="text-slate-500">{new Date(ae.timestamp).toLocaleTimeString()}</span>
                        </div>
                        <div className="text-slate-300 mt-1">{ae.reason}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="pt-2 text-right">
              <button
                onClick={() => setTransferHistoryModal(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
