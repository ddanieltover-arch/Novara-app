import React, { useState, useEffect } from 'react';
import {
  Scale,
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
} from 'lucide-react';
import type {
  TrialBalanceReport,
  JournalEntryWithLines,
  DbLedgerAccountRecord,
  DbJournalEntryRecord,
  DbAuditLogRecord,
} from '@novara/database';

interface EnrichedAccount extends DbLedgerAccountRecord {
  balance?: {
    totalDebits: string;
    totalCredits: string;
    netBalance: string;
  };
}

const ACTOR_PERSONAS = [
  { id: 'usr-ops-005', label: 'usr-ops-005 (Finance Operator)', role: 'FINANCE_OPERATOR', token: 'sim-token-usr-ops-005' },
  { id: 'usr-adm-003', label: 'usr-adm-003 (Super Admin)', role: 'SUPER_ADMIN', token: 'sim-token-usr-adm-003' },
  { id: 'usr-aud-007', label: 'usr-aud-007 (Read-Only Auditor)', role: 'READ_ONLY_AUDITOR', token: 'sim-token-usr-aud-007' },
  { id: 'usr-ind-001', label: 'usr-ind-001 (Individual Customer)', role: 'INDIVIDUAL', token: 'sim-token-usr-ind-001' },
];

export function LedgerPostingExplorer() {
  const [activeSubTab, setActiveSubTab] = useState<'posting' | 'trial_balance' | 'accounts' | 'reversals' | 'audit_trail'>('posting');

  // Active persona for API calls
  const [selectedPersonaToken, setSelectedPersonaToken] = useState('sim-token-usr-ops-005');

  // Ledger state fetched from HTTP API
  const [accounts, setAccounts] = useState<EnrichedAccount[]>([]);
  const [selectedCurrency, setSelectedCurrency] = useState<string>('USD');
  const [trialBalance, setTrialBalance] = useState<TrialBalanceReport | null>(null);
  const [journalEntries, setJournalEntries] = useState<DbJournalEntryRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<DbAuditLogRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Posting form state
  const [source, setSource] = useState<string>('INITIAL_DEPOSIT');
  const [description, setDescription] = useState('Customer initial wallet capitalization');
  const [correlationId, setCorrelationId] = useState(`corr-${Date.now().toString(36)}`);
  const [lines, setLines] = useState<Array<{ ledgerAccountId: string; direction: 'DEBIT' | 'CREDIT'; amount: string; currency: string; description: string }>>([
    {
      ledgerAccountId: 'asset-clearing-usd',
      direction: 'DEBIT',
      amount: '1250.0000',
      currency: 'USD',
      description: 'Partner bank intake wire',
    },
    {
      ledgerAccountId: 'liability-cust-usd',
      direction: 'CREDIT',
      amount: '1250.0000',
      currency: 'USD',
      description: 'Customer wallet allocation',
    },
  ]);

  // Posting result / error
  const [postResult, setPostResult] = useState<JournalEntryWithLines | null>(null);
  const [postError, setPostError] = useState<string | null>(null);
  const [isPosting, setIsPosting] = useState(false);

  // Reversal state
  const [selectedEntryToReverse, setSelectedEntryToReverse] = useState<string>('');
  const [reversalReason, setReversalReason] = useState('Customer requested transaction cancellation before settlement');
  const [reversalResult, setReversalResult] = useState<any | null>(null);
  const [reversalError, setReversalError] = useState<string | null>(null);

  // Direct balance edit attempt state
  const [directEditResult, setDirectEditResult] = useState<any | null>(null);

  const getHeaders = () => {
    const customToken = localStorage.getItem('novara_token');
    const token = customToken || selectedPersonaToken;
    return {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    };
  };

  const refreshData = async () => {
    setIsLoading(true);
    try {
      const headers = getHeaders();
      const [accRes, tbRes, jeRes, auditRes] = await Promise.all([
        fetch('/api/v1/ledger/accounts', { headers }),
        fetch(`/api/v1/ledger/reports/trial-balance?currency=${selectedCurrency}`, { headers }),
        fetch('/api/v1/ledger/journal-entries?limit=20', { headers }),
        fetch('/api/v1/ledger/reports/audit-history?limit=20', { headers }),
      ]);

      if (accRes.ok) {
        const json = await accRes.json();
        setAccounts(json.data || []);
      }
      if (tbRes.ok) {
        const json = await tbRes.json();
        setTrialBalance(json.data || null);
      }
      if (jeRes.ok) {
        const json = await jeRes.json();
        setJournalEntries(json.data || []);
      }
      if (auditRes.ok) {
        const json = await auditRes.json();
        setAuditLogs(json.data || []);
      }
    } catch (err: any) {
      console.error('Error refreshing ledger data via HTTP API:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshData();
  }, [selectedCurrency, selectedPersonaToken]);

  const loadPreset = (presetKey: 'wire' | 'fx' | 'fee' | 'unbalanced') => {
    setPostError(null);
    setPostResult(null);
    if (presetKey === 'wire') {
      setSource('INITIAL_DEPOSIT');
      setDescription('Customer wire settlement into wallet');
      setLines([
        { ledgerAccountId: 'asset-clearing-usd', direction: 'DEBIT', amount: '2500.0000', currency: 'USD', description: 'Omnibus intake' },
        { ledgerAccountId: 'liability-cust-usd', direction: 'CREDIT', amount: '2500.0000', currency: 'USD', description: 'Customer holding balance' },
      ]);
    } else if (presetKey === 'fx') {
      setSource('INTERNATIONAL_TRANSFER');
      setDescription('Cross-border remittance with balanced currency legs');
      setLines([
        { ledgerAccountId: 'liability-cust-usd', direction: 'DEBIT', amount: '200.0000', currency: 'USD', description: 'Debit sender wallet USD' },
        { ledgerAccountId: 'asset-fx-clearing-usd', direction: 'CREDIT', amount: '200.0000', currency: 'USD', description: 'Credit internal FX USD pool' },
        { ledgerAccountId: 'asset-fx-clearing-brl', direction: 'DEBIT', amount: '1080.0000', currency: 'BRL', description: 'Debit internal FX BRL pool' },
        { ledgerAccountId: 'liability-cust-brl', direction: 'CREDIT', amount: '1080.0000', currency: 'BRL', description: 'Credit recipient wallet BRL' },
      ]);
    } else if (presetKey === 'fee') {
      setSource('FEE_ASSESSMENT');
      setDescription('Transfer service fee deduction');
      setLines([
        { ledgerAccountId: 'liability-cust-usd', direction: 'DEBIT', amount: '7.5000', currency: 'USD', description: 'Customer fee debit' },
        { ledgerAccountId: 'revenue-fee-usd', direction: 'CREDIT', amount: '7.5000', currency: 'USD', description: 'Platform fee income' },
      ]);
    } else if (presetKey === 'unbalanced') {
      setSource('DOMESTIC_TRANSFER');
      setDescription('Flawed unbalanced entry (Intentional rejection test)');
      setLines([
        { ledgerAccountId: 'asset-clearing-usd', direction: 'DEBIT', amount: '500.0000', currency: 'USD', description: 'Debit' },
        { ledgerAccountId: 'liability-cust-usd', direction: 'CREDIT', amount: '480.0000', currency: 'USD', description: 'Missing $20' },
      ]);
    }
  };

  const handlePost = async () => {
    setIsPosting(true);
    setPostError(null);
    setPostResult(null);
    try {
      const idempotencyKey = `ui-post-${Date.now()}`;
      const res = await fetch('/api/v1/ledger/journal-entries', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          idempotencyKey,
          source,
          description,
          correlationId,
          lines,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || json.error || `HTTP ${res.status}: Failed to post journal entry`);
      }
      setPostResult(json.data);
      refreshData();
    } catch (err: any) {
      setPostError(err.message || 'Journal posting rejected');
    } finally {
      setIsPosting(false);
    }
  };

  const handleReverse = async (entryId: string) => {
    setReversalError(null);
    setReversalResult(null);
    try {
      const res = await fetch(`/api/v1/ledger/journal-entries/${entryId}/reverse`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          reason: reversalReason,
          idempotencyKey: `ui-rev-${Date.now()}`,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || json.error || `HTTP ${res.status}: Reversal failed`);
      }
      setReversalResult(json.data);
      refreshData();
    } catch (err: any) {
      setReversalError(err.message || 'Reversal failed');
    }
  };

  const handleAttemptDirectEdit = async () => {
    try {
      const res = await fetch('/api/v1/ledger/accounts/asset-clearing-usd/balance', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ balance: '99999999.00' }),
      });
      const data = await res.json();
      setDirectEditResult({ status: res.status, data });
    } catch (err: any) {
      setDirectEditResult({ error: err.message });
    }
  };

  return (
    <div className="space-y-6">
      {/* Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-slate-900 to-emerald-950/40 border border-emerald-500/30 p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="text-emerald-400 font-semibold tracking-wider text-xs uppercase flex items-center gap-1.5">
              <Scale className="w-4 h-4" />
              Stage 1, Prompt 05 — Persistent Double-Entry Ledger Posting Foundation
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight mt-2">
              Financial Integrity & Double-Entry Ledger Service
            </h2>
            <p className="text-sm text-slate-300 mt-2 max-w-3xl leading-relaxed">
              Full double-entry general ledger powered by PostgreSQL, Prisma and Decimal.js.
              Enforces per-currency balancing, immutable posted records, idempotent transaction deduplication,
              concurrency safety, and zero arbitrary balance mutations.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-end sm:items-center gap-2">
            {/* Persona Switcher for Live Testing */}
            <div className="flex items-center gap-2 bg-slate-950/80 px-3 py-1.5 rounded-xl border border-slate-800">
              <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-[11px] text-slate-400 font-medium">Acting Persona:</span>
              <select
                value={selectedPersonaToken}
                onChange={(e) => setSelectedPersonaToken(e.target.value)}
                className="bg-transparent text-xs text-white font-mono focus:outline-none cursor-pointer"
              >
                {ACTOR_PERSONAS.map((p) => (
                  <option key={p.token} value={p.token} className="bg-slate-900 text-slate-200">
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              onClick={refreshData}
              disabled={isLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-lg transition-colors border border-slate-700 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-emerald-400' : ''}`} />
              Refresh via API
            </button>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-slate-800">
          <div className="p-3 bg-slate-950/70 rounded-xl border border-slate-800">
            <div className="text-[11px] text-slate-400">Total Chart Accounts</div>
            <div className="text-base font-bold text-white mt-0.5">{accounts.length} Accounts</div>
          </div>
          <div className="p-3 bg-slate-950/70 rounded-xl border border-slate-800">
            <div className="text-[11px] text-slate-400">Posted Journal Entries</div>
            <div className="text-base font-bold text-emerald-400 mt-0.5">{journalEntries.length} Records</div>
          </div>
          <div className="p-3 bg-slate-950/70 rounded-xl border border-slate-800">
            <div className="text-[11px] text-slate-400">Trial Balance Status ({selectedCurrency})</div>
            <div className="text-base font-bold text-amber-300 mt-0.5">
              {trialBalance?.isBalanced ? 'Balanced (Δ 0.0000)' : 'Out of Balance'}
            </div>
          </div>
          <div className="p-3 bg-slate-950/70 rounded-xl border border-slate-800">
            <div className="text-[11px] text-slate-400">Mathematical Precision</div>
            <div className="text-base font-bold text-cyan-300 mt-0.5">Decimal.js (28, 4)</div>
          </div>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex gap-2 overflow-x-auto border-b border-slate-800 pb-2">
        {[
          { id: 'posting', label: '1. Post Journal Entry', icon: Scale },
          { id: 'trial_balance', label: '2. Trial Balance Report', icon: Coins },
          { id: 'accounts', label: '3. Chart of Accounts & Balances', icon: Layers },
          { id: 'reversals', label: '4. Reversal & Adjustments', icon: RotateCcw },
          { id: 'audit_trail', label: '5. Forensic Audit & Invariants', icon: ShieldCheck },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveSubTab(tab.id as any)}
              className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                active
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* SUB-TAB 1: POSTING WORKFLOW */}
      {activeSubTab === 'posting' && (
        <div className="space-y-6">
          <div className="p-6 bg-slate-900/60 rounded-2xl border border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
              <div>
                <h3 className="font-bold text-white text-sm flex items-center gap-2">
                  <Scale className="w-4 h-4 text-emerald-400" />
                  Atomic Double-Entry Journal Posting Engine (POST /api/v1/ledger/journal-entries)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Select a preset or customize line amounts. Every post executes within an atomic database transaction.
                </p>
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                <button
                  onClick={() => loadPreset('wire')}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium rounded-lg border border-slate-700"
                >
                  Deposit Wire ($2,500)
                </button>
                <button
                  onClick={() => loadPreset('fx')}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium rounded-lg border border-slate-700"
                >
                  USD/BRL Remittance FX
                </button>
                <button
                  onClick={() => loadPreset('fee')}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium rounded-lg border border-slate-700"
                >
                  Fee Assessment ($7.50)
                </button>
                <button
                  onClick={() => loadPreset('unbalanced')}
                  className="px-2.5 py-1.5 bg-rose-950/40 hover:bg-rose-900/50 text-rose-300 font-medium rounded-lg border border-rose-800/50"
                >
                  Unbalanced Violation Test
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-400">Journal Source</label>
                <select
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  className="w-full mt-1 px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200 font-mono"
                >
                  <option value="INITIAL_DEPOSIT">INITIAL_DEPOSIT</option>
                  <option value="DOMESTIC_TRANSFER">DOMESTIC_TRANSFER</option>
                  <option value="INTERNATIONAL_TRANSFER">INTERNATIONAL_TRANSFER</option>
                  <option value="FEE_ASSESSMENT">FEE_ASSESSMENT</option>
                  <option value="SYSTEM_SETTLEMENT">SYSTEM_SETTLEMENT</option>
                  <option value="ADJUSTMENT">ADJUSTMENT</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400">Correlation ID</label>
                <input
                  type="text"
                  value={correlationId}
                  onChange={(e) => setCorrelationId(e.target.value)}
                  className="w-full mt-1 px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200 font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400">Memo Description</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full mt-1 px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200"
                />
              </div>
            </div>

            {/* Lines Table */}
            <div className="overflow-x-auto border border-slate-800 rounded-xl bg-slate-950/60 p-4">
              <div className="text-xs font-bold text-slate-300 mb-3 flex items-center justify-between">
                <span>Journal Lines (Minimum 2 Lines Required)</span>
                <span className="text-[11px] font-mono text-slate-400">{lines.length} Lines Configured</span>
              </div>
              <table className="w-full text-left text-xs font-mono">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="pb-2">Account ID</th>
                    <th className="pb-2">Direction</th>
                    <th className="pb-2">Amount (NUMERIC 28,4)</th>
                    <th className="pb-2">Currency</th>
                    <th className="pb-2">Line Memo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {lines.map((l, idx) => (
                    <tr key={idx} className="hover:bg-slate-800/20">
                      <td className="py-2.5 font-bold text-amber-300">{l.ledgerAccountId}</td>
                      <td className="py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            l.direction === 'DEBIT'
                              ? 'bg-cyan-950 text-cyan-300 border border-cyan-800/60'
                              : 'bg-emerald-950 text-emerald-300 border border-emerald-800/60'
                          }`}
                        >
                          {l.direction}
                        </span>
                      </td>
                      <td className="py-2.5 text-white font-bold">{l.amount}</td>
                      <td className="py-2.5 text-slate-200">{l.currency}</td>
                      <td className="py-2.5 font-sans text-slate-400">{l.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between pt-2">
              <div className="text-xs text-slate-400">
                Authorized Role: <span className="font-mono text-emerald-400">FINANCE_OPERATOR</span> or{' '}
                <span className="font-mono text-amber-400">SUPER_ADMIN</span>
              </div>
              <button
                onClick={handlePost}
                disabled={isPosting}
                className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 font-bold text-xs rounded-xl shadow-lg shadow-emerald-500/10 transition-all disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                {isPosting ? 'Posting Atomic Transaction...' : 'Commit Balanced Journal Entry'}
              </button>
            </div>

            {/* Error Display */}
            {postError && (
              <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-800/70 text-rose-300 text-xs font-mono space-y-1">
                <div className="font-bold flex items-center gap-1.5 text-rose-400">
                  <AlertTriangle className="w-4 h-4" />
                  Posting Validation Exception Caught:
                </div>
                <p className="whitespace-pre-wrap">{postError}</p>
              </div>
            )}

            {/* Success Display */}
            {postResult && (
              <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-800/70 text-emerald-300 text-xs font-mono space-y-2">
                <div className="font-bold flex items-center gap-1.5 text-emerald-400 text-sm">
                  <CheckCircle2 className="w-4 h-4" />
                  Journal Entry Posted Successfully & Immutably Sealed!
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-emerald-800/40 text-[11px]">
                  <div>
                    <span className="text-slate-400">Entry Number:</span>
                    <div className="font-bold text-white">{postResult.entryNumber}</div>
                  </div>
                  <div>
                    <span className="text-slate-400">Status:</span>
                    <div className="font-bold text-emerald-400">{postResult.status}</div>
                  </div>
                  <div>
                    <span className="text-slate-400">Lines Persisted:</span>
                    <div className="font-bold text-white">{postResult.lines?.length || 0} lines</div>
                  </div>
                  <div>
                    <span className="text-slate-400">Posted Timestamp:</span>
                    <div className="font-bold text-white">{postResult.postedAt?.toString()}</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: TRIAL BALANCE */}
      {activeSubTab === 'trial_balance' && (
        <div className="space-y-6">
          <div className="p-6 bg-slate-900/60 rounded-2xl border border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-800">
              <div>
                <h3 className="font-bold text-white text-sm flex items-center gap-2">
                  <Coins className="w-4 h-4 text-amber-400" />
                  Multi-Currency General Ledger Trial Balance (GET /api/v1/ledger/reports/trial-balance)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Calculates total debits and credits across all accounts in the selected currency. Delta must strictly equal 0.0000.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400 font-semibold">Currency:</span>
                {['USD', 'BRL', 'XAF'].map((curr) => (
                  <button
                    key={curr}
                    onClick={() => setSelectedCurrency(curr)}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                      selectedCurrency === curr
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {curr}
                  </button>
                ))}
              </div>
            </div>

            {trialBalance && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 font-mono text-xs">
                  <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
                    <span className="text-slate-400 text-[11px]">Total Debits ({trialBalance.currency})</span>
                    <div className="text-base font-bold text-cyan-300 mt-0.5">{trialBalance.totalDebits}</div>
                  </div>
                  <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
                    <span className="text-slate-400 text-[11px]">Total Credits ({trialBalance.currency})</span>
                    <div className="text-base font-bold text-emerald-300 mt-0.5">{trialBalance.totalCredits}</div>
                  </div>
                  <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
                    <span className="text-slate-400 text-[11px]">Net Discrepancy (Delta)</span>
                    <div className={`text-base font-bold mt-0.5 ${trialBalance.isBalanced ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {trialBalance.netDelta} {trialBalance.currency}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
                    <span className="text-slate-400 text-[11px]">Ledger Status</span>
                    <div className="text-base font-bold text-emerald-400 mt-0.5 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      {trialBalance.isBalanced ? 'BALANCED' : 'IMBALANCED'}
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-800 rounded-xl bg-slate-950/60 p-4">
                  <table className="w-full text-left text-xs font-mono">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="pb-2">Account Number</th>
                        <th className="pb-2">Account Name</th>
                        <th className="pb-2">Type</th>
                        <th className="pb-2 text-right">Debits</th>
                        <th className="pb-2 text-right">Credits</th>
                        <th className="pb-2 text-right">Normal Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {trialBalance.accounts.map((acc) => (
                        <tr key={acc.ledgerAccountId} className="hover:bg-slate-800/20">
                          <td className="py-2.5 font-bold text-amber-300">{acc.accountNumber}</td>
                          <td className="py-2.5 font-sans text-slate-200">{acc.name}</td>
                          <td className="py-2.5">
                            <span className="px-2 py-0.5 bg-slate-800 text-slate-300 rounded text-[10px]">
                              {acc.type}
                            </span>
                          </td>
                          <td className="py-2.5 text-right text-cyan-300">{acc.totalDebits}</td>
                          <td className="py-2.5 text-right text-emerald-300">{acc.totalCredits}</td>
                          <td className="py-2.5 text-right font-bold text-white">{acc.normalBalance}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: CHART OF ACCOUNTS */}
      {activeSubTab === 'accounts' && (
        <div className="space-y-6">
          <div className="p-6 bg-slate-900/60 rounded-2xl border border-slate-800 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h3 className="font-bold text-white text-sm flex items-center gap-2">
                  <Layers className="w-4 h-4 text-emerald-400" />
                  General Ledger Chart of Accounts (COA)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Classified into ASSET, LIABILITY, EQUITY, REVENUE, and EXPENSE hierarchies with real-time balance aggregation.
                </p>
              </div>

              <div className="text-xs text-slate-400 font-mono">
                {accounts.length} Total Accounts Provisioned
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {accounts.map((acc) => {
                const bal = acc.balance?.netBalance ?? '0.0000';
                return (
                  <div key={acc.id} className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-2 font-mono text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-amber-300 text-sm">{acc.accountNumber}</span>
                      <span className="px-2 py-0.5 bg-slate-800 text-slate-300 rounded text-[10px] font-bold">
                        {acc.type}
                      </span>
                    </div>
                    <div className="font-sans font-bold text-white text-xs">{acc.name}</div>
                    <div className="text-[11px] text-slate-400 font-sans">{acc.description}</div>
                    <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">Normal Net Balance:</span>
                      <span className="font-bold text-emerald-400 text-sm">
                        {bal} {acc.currency}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 4: REVERSAL & ADJUSTMENT WORKFLOW */}
      {activeSubTab === 'reversals' && (
        <div className="space-y-6">
          <div className="p-6 bg-slate-900/60 rounded-2xl border border-slate-800 space-y-4">
            <div className="pb-3 border-b border-slate-800">
              <h3 className="font-bold text-white text-sm flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-amber-400" />
                Accounting Reversal & Correction Engine (POST /api/v1/ledger/journal-entries/:id/reverse)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Financial records cannot be modified or deleted. To correct an errant posted entry, an exact inverted counter-entry is created, and the original is marked REVERSED.
              </p>
            </div>

            <div className="space-y-3">
              <div className="text-xs font-semibold text-slate-300">Select Posted Journal Entry to Reverse:</div>
              <div className="space-y-2">
                {journalEntries
                  .filter((e) => e.status === 'POSTED')
                  .slice(0, 5)
                  .map((e) => (
                    <div
                      key={e.id}
                      className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs font-mono"
                    >
                      <div>
                        <div className="font-bold text-white flex items-center gap-2">
                          <span className="text-amber-300">{e.entryNumber}</span>
                          <span className="px-2 py-0.5 bg-emerald-950 text-emerald-400 text-[10px] rounded border border-emerald-800/50">
                            {e.status}
                          </span>
                          <span className="text-slate-400 text-[11px]">Source: {e.source}</span>
                        </div>
                        <p className="text-slate-300 font-sans text-xs mt-1">{e.description}</p>
                      </div>

                      <button
                        onClick={() => handleReverse(e.id)}
                        className="px-3.5 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 font-bold rounded-lg transition-colors flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Execute Reversal Entry
                      </button>
                    </div>
                  ))}
                {journalEntries.filter((e) => e.status === 'POSTED').length === 0 && (
                  <div className="p-4 text-center text-xs text-slate-500">
                    No active POSTED journal entries available to reverse. Post one in Tab 1 first.
                  </div>
                )}
              </div>
            </div>

            {reversalResult && (
              <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-800/70 text-emerald-300 text-xs font-mono space-y-1">
                <div className="font-bold flex items-center gap-1.5 text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  Reversal Entry Posted Successfully!
                </div>
                <p>Original Entry '{reversalResult.original?.entryNumber}' status updated to REVERSED.</p>
                <p>Counter-entry '{reversalResult.reversal?.entryNumber}' committed with inverted debit/credit lines.</p>
              </div>
            )}

            {reversalError && (
              <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-800/70 text-rose-300 text-xs font-mono">
                {reversalError}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 5: AUDIT TRAIL & INVARIANT TESTS */}
      {activeSubTab === 'audit_trail' && (
        <div className="space-y-6">
          <div className="p-6 bg-slate-900/60 rounded-2xl border border-slate-800 space-y-4">
            <div className="pb-3 border-b border-slate-800">
              <h3 className="font-bold text-white text-sm flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-purple-400" />
                Forensic Audit Trail & Anti-Tamper Verification
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Every financial posting, reversal, and administrative action writes an append-only audit record. Direct balance edits are strictly blocked.
              </p>
            </div>

            {/* Test Direct Balance Edit Block */}
            <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-white text-xs flex items-center gap-2">
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                    Prohibition of Direct Balance Editing Test
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Verify that POST /api/v1/ledger/accounts/:id/balance is intercepted and rejected with HTTP 403 Forbidden.
                  </p>
                </div>
                <button
                  onClick={handleAttemptDirectEdit}
                  className="px-3 py-1.5 bg-rose-950/60 hover:bg-rose-900/60 text-rose-300 border border-rose-800/60 text-xs font-bold rounded-lg transition-colors"
                >
                  Attempt Direct Balance Mutation
                </button>
              </div>

              {directEditResult && (
                <div className="mt-2 p-3 bg-slate-900 rounded-lg border border-slate-800 text-xs font-mono">
                  <span className="text-amber-300 font-bold">Response: </span>
                  <span className="text-rose-400 font-bold">HTTP {directEditResult.status || 'OK'} </span>
                  <pre className="mt-1 text-slate-300 text-[11px] whitespace-pre-wrap">
                    {JSON.stringify(directEditResult.data || directEditResult, null, 2)}
                  </pre>
                </div>
              )}
            </div>

            {/* Audit Log Table */}
            <div className="overflow-x-auto border border-slate-800 rounded-xl bg-slate-950/60 p-4">
              <h4 className="text-xs font-bold text-slate-300 mb-3 flex items-center gap-2">
                <History className="w-4 h-4 text-emerald-400" />
                Immutable Financial Audit Trail ({auditLogs.length} Events)
              </h4>
              <table className="w-full text-left text-xs font-mono">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="pb-2">Timestamp</th>
                    <th className="pb-2">Action</th>
                    <th className="pb-2">Target ID</th>
                    <th className="pb-2">Actor ID</th>
                    <th className="pb-2">Resource</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-800/20">
                      <td className="py-2 text-slate-400 text-[11px]">
                        {new Date(log.createdAt).toISOString().slice(11, 19)}
                      </td>
                      <td className="py-2 font-bold text-emerald-400">{log.action}</td>
                      <td className="py-2 text-amber-300">{log.targetId || '—'}</td>
                      <td className="py-2 text-slate-300">{log.actorId || 'SYSTEM'}</td>
                      <td className="py-2 text-slate-400">{log.resource}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
