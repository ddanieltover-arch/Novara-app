import React, { useState, useEffect } from 'react';
import {
  CreditCard,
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
} from 'lucide-react';
import type {
  CustomerAccountWithBalance,
  CustomerAccountStatus,
  AccountStatusHistoryRecord,
  AccountAuditEvent,
} from '@novara/shared';

const ACTOR_PERSONAS = [
  { id: 'usr-ind-001', label: 'usr-ind-001 (Customer — US Individual)', role: 'INDIVIDUAL', token: 'sim-token-usr-ind-001' },
  { id: 'usr-ind-002', label: 'usr-ind-002 (Customer — Brazil Individual)', role: 'INDIVIDUAL', token: 'sim-token-usr-ind-002' },
  { id: 'usr-ops-005', label: 'usr-ops-005 (Finance Operator)', role: 'FINANCE_OPERATOR', token: 'sim-token-usr-ops-005' },
  { id: 'usr-cmp-004', label: 'usr-cmp-004 (Compliance Officer)', role: 'COMPLIANCE_OFFICER', token: 'sim-token-usr-cmp-004' },
  { id: 'usr-aud-007', label: 'usr-aud-007 (Read-Only Auditor)', role: 'READ_ONLY_AUDITOR', token: 'sim-token-usr-aud-007' },
];

export function AccountProvisioningExplorer() {
  const [activeSubTab, setActiveSubTab] = useState<'portal' | 'admin' | 'architecture'>('portal');

  // Active persona
  const [selectedPersonaToken, setSelectedPersonaToken] = useState('sim-token-usr-ind-001');

  // Accounts state
  const [accounts, setAccounts] = useState<CustomerAccountWithBalance[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Filters for Admin view
  const [currencyFilter, setCurrencyFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Modal / Provisioning state
  const [isProvisionModalOpen, setIsProvisionModalOpen] = useState(false);
  const [newAccountCurrency, setNewAccountCurrency] = useState<'USD' | 'BRL' | 'XAF'>('USD');
  const [newAccountType, setNewAccountType] = useState<'WALLET' | 'CHECKING' | 'SAVINGS'>('WALLET');
  const [isProvisioning, setIsProvisioning] = useState(false);

  // Detail / History modal state
  const [selectedAccount, setSelectedAccount] = useState<CustomerAccountWithBalance | null>(null);
  const [accountHistory, setAccountHistory] = useState<{
    statusHistory: AccountStatusHistoryRecord[];
    auditEvents: AccountAuditEvent[];
  } | null>(null);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);

  // Action modals (Restrict / Suspend / Close)
  const [actionModal, setActionModal] = useState<{
    type: 'RESTRICT' | 'SUSPEND' | 'CLOSE' | null;
    account: CustomerAccountWithBalance | null;
    reason: string;
    restrictionCode: string;
  }>({
    type: null,
    account: null,
    reason: '',
    restrictionCode: 'COMPLIANCE_REVIEW',
  });

  const getHeaders = () => {
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${selectedPersonaToken}`,
    };
  };

  const currentPersona = ACTOR_PERSONAS.find((p) => p.token === selectedPersonaToken) || ACTOR_PERSONAS[0];
  const isStaff = ['SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'FINANCE_OPERATOR', 'READ_ONLY_AUDITOR'].includes(
    currentPersona.role,
  );

  const fetchAccounts = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      let url = '/api/v1/accounts';
      const params = new URLSearchParams();
      if (currencyFilter !== 'ALL') params.append('currency', currencyFilter);
      if (statusFilter !== 'ALL') params.append('status', statusFilter);
      if (params.toString()) url += `?${params.toString()}`;

      const res = await fetch(url, { headers: getHeaders() });
      const data = await res.json();
      if (res.ok) {
        setAccounts(data.data || []);
      } else {
        setErrorMsg(data.message || 'Failed to fetch customer accounts');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Network error fetching accounts');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAccounts();
  }, [selectedPersonaToken, currencyFilter, statusFilter]);

  const handleOpenProvisionModal = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsProvisionModalOpen(true);
  };

  const handleProvisionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsProvisioning(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch('/api/v1/accounts', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          currency: newAccountCurrency,
          accountType: newAccountType,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setSuccessMsg(
          `Simulated account ${data.data.accountNumber} successfully provisioned in currency ${data.data.currency}!`,
        );
        setIsProvisionModalOpen(false);
        fetchAccounts();
      } else {
        setErrorMsg(data.message || 'Failed to provision account');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Provisioning error');
    } finally {
      setIsProvisioning(false);
    }
  };

  const handleViewDetails = async (account: CustomerAccountWithBalance) => {
    setSelectedAccount(account);
    setIsHistoryLoading(true);
    try {
      const res = await fetch(`/api/v1/accounts/${account.id}/history`, {
        headers: getHeaders(),
      });
      const data = await res.json();
      if (res.ok) {
        setAccountHistory(data.data);
      }
    } catch {
      // Ignore
    } finally {
      setIsHistoryLoading(false);
    }
  };

  const handleExecuteLifecycleAction = async () => {
    if (!actionModal.type || !actionModal.account) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    const accountId = actionModal.account.id;
    let endpoint = '';
    let body: any = {};

    if (actionModal.type === 'RESTRICT') {
      endpoint = `/api/v1/accounts/${accountId}/restrict`;
      body = { reason: actionModal.reason, restrictionCode: actionModal.restrictionCode };
    } else if (actionModal.type === 'SUSPEND') {
      endpoint = `/api/v1/accounts/${accountId}/suspend`;
      body = { reason: actionModal.reason };
    } else if (actionModal.type === 'CLOSE') {
      endpoint = `/api/v1/accounts/${accountId}/close`;
      body = { reason: actionModal.reason };
    }

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (res.ok) {
        setSuccessMsg(`Account status successfully transitioned to ${data.data.status}!`);
        setActionModal({ type: null, account: null, reason: '', restrictionCode: 'COMPLIANCE_REVIEW' });
        fetchAccounts();
        if (selectedAccount?.id === accountId) {
          handleViewDetails(data.data);
        }
      } else {
        setErrorMsg(data.message || `Failed to execute ${actionModal.type}`);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Action error');
    }
  };

  const handleSimpleTransition = async (accountId: string, action: 'activate' | 'lift-restriction' | 'unsuspend') => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/v1/accounts/${accountId}/${action}`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ reason: `Administrative ${action} executed by ${currentPersona.id}` }),
      });
      const data = await res.json();
      if (res.ok) {
        setSuccessMsg(`Account status updated to ${data.data.status}!`);
        fetchAccounts();
      } else {
        setErrorMsg(data.message || `Action failed`);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Request failed');
    }
  };

  const formatCurrency = (amount: string, currency: string) => {
    const num = parseFloat(amount || '0');
    if (currency === 'USD') return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
    if (currency === 'BRL') return `R$ ${num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
    if (currency === 'XAF') return `${num.toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} FCFA`;
    return `${amount} ${currency}`;
  };

  const getStatusBadge = (status: CustomerAccountStatus) => {
    switch (status) {
      case 'ACTIVE':
        return <span className="text-[11px] font-semibold text-emerald-400 bg-emerald-950/80 border border-emerald-800/60 px-2 py-0.5 rounded">Active</span>;
      case 'RESTRICTED':
        return <span className="text-[11px] font-semibold text-amber-400 bg-amber-950/80 border border-amber-800/60 px-2 py-0.5 rounded">Restricted</span>;
      case 'SUSPENDED':
        return <span className="text-[11px] font-semibold text-rose-400 bg-rose-950/80 border border-rose-800/60 px-2 py-0.5 rounded">Suspended</span>;
      case 'CLOSED':
        return <span className="text-[11px] font-semibold text-slate-400 bg-slate-900 border border-slate-800 px-2 py-0.5 rounded">Closed</span>;
      default:
        return <span className="text-[11px] font-semibold text-cyan-400 bg-cyan-950 px-2 py-0.5 rounded">{status}</span>;
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-slate-900 to-emerald-950/40 border border-emerald-500/30 p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="text-emerald-400 font-semibold tracking-wider text-xs uppercase flex items-center gap-1.5">
              <CreditCard className="w-4 h-4" />
              Stage 1, Prompt 06 — Customer Account Provisioning Module
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight mt-2">
              Customer Accounts & Multi-Currency Simulated Digital Wallets
            </h2>
            <p className="text-sm text-slate-300 mt-2 max-w-3xl leading-relaxed">
              Provisions internal simulated accounts for verified individual customers across supported launch markets
              (USD, BRL, and XAF). Balances are derived strictly from the double-entry general ledger with immutable
              audit logging, state machine lifecycle controls, and customer ownership isolation.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-end sm:items-center gap-2">
            {/* Persona Switcher */}
            <div className="flex items-center gap-2 bg-slate-950/80 px-3 py-1.5 rounded-xl border border-slate-800">
              <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-[11px] text-slate-400 font-medium">Acting User:</span>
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
              onClick={fetchAccounts}
              disabled={isLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-lg transition-colors border border-slate-700 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-emerald-400' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Notice Disclaimer Banner */}
        <div className="mt-4 p-3 bg-slate-950/70 border border-emerald-900/40 rounded-xl flex items-start gap-2 text-xs text-slate-300">
          <Info className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold text-white">Simulation Disclaimer: </span>
            All provisioned accounts, identifiers (<code className="text-emerald-300 font-mono">SIM-NOVARA-...</code>),
            and balances are internal simulated representations. Novara Financial does not issue real bank accounts,
            execute live deposits, or connect to clearing houses in this phase.
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-slate-800">
          <div className="p-3 bg-slate-950/70 rounded-xl border border-slate-800">
            <div className="text-[11px] text-slate-400">Total Accounts Visible</div>
            <div className="text-base font-bold text-white mt-0.5">{accounts.length} Accounts</div>
          </div>
          <div className="p-3 bg-slate-950/70 rounded-xl border border-slate-800">
            <div className="text-[11px] text-slate-400">Launch Currencies</div>
            <div className="text-base font-bold text-emerald-400 mt-0.5">USD • BRL • XAF</div>
          </div>
          <div className="p-3 bg-slate-950/70 rounded-xl border border-slate-800">
            <div className="text-[11px] text-slate-400">Balance Derivation</div>
            <div className="text-base font-bold text-amber-300 mt-0.5">Double-Entry Ledger</div>
          </div>
          <div className="p-3 bg-slate-950/70 rounded-xl border border-slate-800">
            <div className="text-[11px] text-slate-400">Database Persistence</div>
            <div className="text-base font-bold text-cyan-300 mt-0.5">In-Memory (Deferred)</div>
          </div>
        </div>
      </div>

      {/* Global Alerts */}
      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-800/70 text-rose-300 text-xs font-mono flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button onClick={() => setErrorMsg(null)} className="text-slate-400 hover:text-white">✕</button>
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-800/70 text-emerald-300 text-xs font-mono flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button onClick={() => setSuccessMsg(null)} className="text-slate-400 hover:text-white">✕</button>
        </div>
      )}

      {/* Navigation Sub-Tabs */}
      <div className="flex gap-2 overflow-x-auto border-b border-slate-800 pb-2">
        <button
          onClick={() => setActiveSubTab('portal')}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            activeSubTab === 'portal'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <CreditCard className="w-4 h-4" />
          1. Customer Digital Wallet Portal
        </button>

        <button
          onClick={() => setActiveSubTab('admin')}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            activeSubTab === 'admin'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          2. Administration & Account Lifecycle Controls
        </button>

        <button
          onClick={() => setActiveSubTab('architecture')}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
            activeSubTab === 'architecture'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <Layers className="w-4 h-4" />
          3. Storage Limitations & Deferred DB Notice
        </button>
      </div>

      {/* SUB-TAB 1: CUSTOMER DIGITAL WALLET PORTAL */}
      {activeSubTab === 'portal' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Coins className="w-4 h-4 text-emerald-400" />
                Customer Multi-Currency Accounts ({currentPersona.id})
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Overview of digital wallets provisioned for this customer. Balances update in real time from double-entry postings.
              </p>
            </div>

            <button
              onClick={handleOpenProvisionModal}
              className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 font-bold text-xs rounded-xl shadow-lg shadow-emerald-500/10 transition-all"
            >
              <PlusCircle className="w-4 h-4" />
              Provision New Digital Wallet
            </button>
          </div>

          {/* Account Cards Grid */}
          {accounts.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {accounts.map((acc) => (
                <div
                  key={acc.id}
                  className="rounded-2xl bg-slate-900/70 border border-slate-800 hover:border-slate-700 transition-all p-5 flex flex-col justify-between space-y-4"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-lg bg-emerald-950 text-emerald-400 font-bold flex items-center justify-center text-xs">
                          {acc.currency}
                        </span>
                        <div>
                          <div className="text-xs font-bold text-white">{acc.accountType} Account</div>
                          <div className="text-[10px] text-slate-400 font-mono">Market: {acc.market}</div>
                        </div>
                      </div>
                      {getStatusBadge(acc.status)}
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-800">
                      <div className="text-[11px] text-slate-400">Derived Available Balance</div>
                      <div className="text-2xl font-extrabold text-white mt-0.5">
                        {formatCurrency(acc.balance.netBalance, acc.currency)}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1 font-mono flex items-center gap-2">
                        <span className="text-cyan-400">Dr: {acc.balance.totalDebits}</span>
                        <span>•</span>
                        <span className="text-emerald-400">Cr: {acc.balance.totalCredits}</span>
                      </div>
                    </div>

                    <div className="mt-3 p-2 bg-slate-950/80 rounded-lg border border-slate-800/80 font-mono text-[11px]">
                      <div className="text-slate-400 text-[10px]">Simulated Account Number</div>
                      <div className="text-amber-300 font-bold truncate">{acc.accountNumber}</div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
                    <button
                      onClick={() => handleViewDetails(acc)}
                      className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      View Details & Audit
                    </button>

                    {acc.status !== 'CLOSED' && (
                      <button
                        onClick={() => setActionModal({ type: 'CLOSE', account: acc, reason: '', restrictionCode: 'OTHER' })}
                        className="text-[11px] text-slate-400 hover:text-rose-400 transition-colors"
                      >
                        Close Wallet
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 rounded-2xl bg-slate-900/40 border border-slate-800 text-center space-y-3">
              <CreditCard className="w-10 h-10 text-slate-500 mx-auto" />
              <h4 className="text-sm font-bold text-white">No Digital Accounts Provisioned</h4>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Customer '{currentPersona.id}' does not have any active simulated digital accounts yet.
                Click below to provision an account for this verified customer.
              </p>
              <button
                onClick={handleOpenProvisionModal}
                className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-xl shadow-lg shadow-emerald-500/10 transition-all inline-flex items-center gap-2"
              >
                <PlusCircle className="w-4 h-4" />
                Provision First Wallet
              </button>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: ADMINISTRATION & LIFECYCLE CONTROLS */}
      {activeSubTab === 'admin' && (
        <div className="space-y-6">
          <div className="p-6 bg-slate-900/60 rounded-2xl border border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-800">
              <div>
                <h3 className="font-bold text-white text-sm flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  Administrative Customer Account Directory & Controls
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Super Admins, Compliance Officers, and Finance Operators can inspect customer accounts, enforce restrictions,
                  or suspend compromised wallets.
                </p>
              </div>

              {/* Filters */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="flex items-center gap-1.5 bg-slate-950 px-2.5 py-1.5 rounded-lg border border-slate-800">
                  <span className="text-slate-400">Currency:</span>
                  <select
                    value={currencyFilter}
                    onChange={(e) => setCurrencyFilter(e.target.value)}
                    className="bg-transparent text-white focus:outline-none"
                  >
                    <option value="ALL">All Currencies</option>
                    <option value="USD">USD</option>
                    <option value="BRL">BRL</option>
                    <option value="XAF">XAF</option>
                  </select>
                </div>

                <div className="flex items-center gap-1.5 bg-slate-950 px-2.5 py-1.5 rounded-lg border border-slate-800">
                  <span className="text-slate-400">Status:</span>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="bg-transparent text-white focus:outline-none"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="RESTRICTED">RESTRICTED</option>
                    <option value="SUSPENDED">SUSPENDED</option>
                    <option value="CLOSED">CLOSED</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Account Management Table */}
            <div className="overflow-x-auto border border-slate-800 rounded-xl bg-slate-950/60 p-4">
              <table className="w-full text-left text-xs font-mono">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="pb-2">Account Number</th>
                    <th className="pb-2">Customer ID</th>
                    <th className="pb-2">Type</th>
                    <th className="pb-2">Currency</th>
                    <th className="pb-2 text-right">Derived Balance</th>
                    <th className="pb-2 text-center">Status</th>
                    <th className="pb-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {accounts.map((acc) => (
                    <tr key={acc.id} className="hover:bg-slate-800/20">
                      <td className="py-2.5 font-bold text-amber-300">{acc.accountNumber}</td>
                      <td className="py-2.5 text-slate-300 font-sans">{acc.customerId}</td>
                      <td className="py-2.5 text-slate-400">{acc.accountType}</td>
                      <td className="py-2.5 font-bold text-white">{acc.currency}</td>
                      <td className="py-2.5 text-right font-bold text-emerald-400 font-mono">
                        {acc.balance?.netBalance || '0.0000'}
                      </td>
                      <td className="py-2.5 text-center">{getStatusBadge(acc.status)}</td>
                      <td className="py-2.5 text-right space-x-1">
                        <button
                          onClick={() => handleViewDetails(acc)}
                          className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded text-[11px]"
                          title="View Details"
                        >
                          Details
                        </button>

                        {/* Restrict / Lift */}
                        {acc.status === 'ACTIVE' && (
                          <button
                            onClick={() => setActionModal({ type: 'RESTRICT', account: acc, reason: '', restrictionCode: 'COMPLIANCE_REVIEW' })}
                            className="px-2 py-1 bg-amber-950/60 hover:bg-amber-900/60 text-amber-300 border border-amber-800/60 rounded text-[11px]"
                          >
                            Restrict
                          </button>
                        )}
                        {acc.status === 'RESTRICTED' && (
                          <button
                            onClick={() => handleSimpleTransition(acc.id, 'lift-restriction')}
                            className="px-2 py-1 bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-300 border border-emerald-800/60 rounded text-[11px]"
                          >
                            Lift Restriction
                          </button>
                        )}

                        {/* Suspend / Unsuspend */}
                        {['ACTIVE', 'RESTRICTED'].includes(acc.status) && (
                          <button
                            onClick={() => setActionModal({ type: 'SUSPEND', account: acc, reason: '', restrictionCode: 'OTHER' })}
                            className="px-2 py-1 bg-rose-950/60 hover:bg-rose-900/60 text-rose-300 border border-rose-800/60 rounded text-[11px]"
                          >
                            Suspend
                          </button>
                        )}
                        {acc.status === 'SUSPENDED' && (
                          <button
                            onClick={() => handleSimpleTransition(acc.id, 'unsuspend')}
                            className="px-2 py-1 bg-cyan-950/60 hover:bg-cyan-900/60 text-cyan-300 border border-cyan-800/60 rounded text-[11px]"
                          >
                            Unsuspend
                          </button>
                        )}

                        {/* Close */}
                        {acc.status !== 'CLOSED' && (
                          <button
                            onClick={() => setActionModal({ type: 'CLOSE', account: acc, reason: '', restrictionCode: 'OTHER' })}
                            className="px-2 py-1 bg-slate-900 hover:bg-slate-800 text-slate-400 border border-slate-800 rounded text-[11px]"
                          >
                            Close
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {accounts.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-500">
                        No customer accounts match the selected filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: ARCHITECTURE & DEFERRED STORAGE NOTICE */}
      {activeSubTab === 'architecture' && (
        <div className="space-y-6">
          <div className="p-6 bg-slate-900/60 rounded-2xl border border-slate-800 space-y-4">
            <div className="pb-3 border-b border-slate-800">
              <h3 className="font-bold text-white text-sm flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-400" />
                Customer Account Architecture & Storage Notice (Prompt 06 Milestone)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Full documentation of the account provisioning module, ledger binding, and explicit deferred database remediation boundaries.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs leading-relaxed">
              <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                <h4 className="font-bold text-emerald-400 text-sm">1. Double-Entry General Ledger Binding</h4>
                <p className="text-slate-300">
                  Unlike traditional software systems where accounts have a mutable column <code className="text-amber-300 font-mono">balance: float</code>,
                  Novara Financial customer accounts contain <strong>zero mutable balance columns</strong>.
                </p>
                <p className="text-slate-400">
                  Every account points to an underlying liability ledger record (<code className="text-emerald-300 font-mono">ledgerAccountId</code>).
                  Account balances are computed on demand by summing all immutable posted journal lines for that account.
                </p>
              </div>

              <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                <h4 className="font-bold text-amber-400 text-sm">2. Explicit Storage Limitations & Deferred DB</h4>
                <p className="text-slate-300">
                  Per Prompt 06 specifications, PostgreSQL database remediation is deliberately deferred.
                  The customer accounts module is isolated behind the clean <code className="text-cyan-300 font-mono">CustomerAccountRepository</code> interface.
                </p>
                <p className="text-rose-300 bg-rose-950/30 p-2 rounded border border-rose-900/50">
                  <strong>Data Loss Warning:</strong> State is held in <code className="font-mono">InMemoryCustomerAccountRepository</code> and resets upon server restart.
                  Durable PostgreSQL persistence will be connected in future database remediation phases without modifying service interfaces.
                </p>
              </div>

              <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                <h4 className="font-bold text-cyan-400 text-sm">3. Lifecycle State Machine Enforcement</h4>
                <p className="text-slate-300">
                  Strictly validates all status transitions. Permitted transitions:
                </p>
                <ul className="list-disc pl-4 space-y-1 text-slate-400 font-mono text-[11px]">
                  <li>PENDING_ACTIVATION ➔ ACTIVE, CLOSED</li>
                  <li>ACTIVE ➔ RESTRICTED, SUSPENDED, CLOSED</li>
                  <li>RESTRICTED ➔ ACTIVE (lifted), SUSPENDED, CLOSED</li>
                  <li>SUSPENDED ➔ ACTIVE (reinstated), CLOSED</li>
                  <li>CLOSED ➔ None (Terminal state)</li>
                </ul>
              </div>

              <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                <h4 className="font-bold text-purple-400 text-sm">4. Supported Launch Currencies & Markets</h4>
                <p className="text-slate-300">
                  Only launch markets configured in the Market Registry are permitted to provision accounts:
                </p>
                <ul className="list-disc pl-4 space-y-1 text-slate-400 font-mono text-[11px]">
                  <li>United States (US): USD</li>
                  <li>Brazil (BR): BRL, USD</li>
                  <li>Cameroon (CM): XAF, USD</li>
                  <li>Non-launch currencies (EUR, GBP, CAD, etc.) are strictly rejected.</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: PROVISION NEW WALLET */}
      {isProvisionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4 font-sans">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <PlusCircle className="w-4 h-4 text-emerald-400" />
                Provision Simulated Digital Wallet
              </h3>
              <button onClick={() => setIsProvisionModalOpen(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>

            <form onSubmit={handleProvisionSubmit} className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-300">Select Launch Currency</label>
                <select
                  value={newAccountCurrency}
                  onChange={(e) => setNewAccountCurrency(e.target.value as any)}
                  className="w-full mt-1 px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white font-mono"
                >
                  <option value="USD">USD — United States Dollar (US & Global)</option>
                  <option value="BRL">BRL — Brazilian Real (Brazil Expansion)</option>
                  <option value="XAF">XAF — Central African CFA Franc (Cameroon)</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300">Account Type</label>
                <select
                  value={newAccountType}
                  onChange={(e) => setNewAccountType(e.target.value as any)}
                  className="w-full mt-1 px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white font-mono"
                >
                  <option value="WALLET">WALLET (Default Digital Transaction Wallet)</option>
                  <option value="CHECKING">CHECKING (Simulated Checking Account)</option>
                  <option value="SAVINGS">SAVINGS (Simulated Savings Vault)</option>
                </select>
              </div>

              <div className="p-3 bg-slate-950 rounded-lg border border-slate-800 text-[11px] text-slate-400">
                Customer account will be linked to Customer ID <code className="text-emerald-300 font-mono">{currentPersona.id}</code>.
                Verification requires an APPROVED onboarding application in the selected market.
              </div>

              <div className="pt-3 border-t border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsProvisionModalOpen(false)}
                  className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isProvisioning}
                  className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold rounded-lg shadow disabled:opacity-50"
                >
                  {isProvisioning ? 'Provisioning...' : 'Confirm Provisioning'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: VIEW DETAILS & AUDIT HISTORY */}
      {selectedAccount && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <span className="text-[10px] text-emerald-400 uppercase font-mono font-bold">Account Inspection</span>
                <h3 className="text-base font-bold text-white mt-0.5">{selectedAccount.accountNumber}</h3>
              </div>
              <button onClick={() => setSelectedAccount(null)} className="text-slate-400 hover:text-white">✕</button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400">Customer ID</div>
                <div className="font-bold text-white mt-0.5">{selectedAccount.customerId}</div>
              </div>
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400">Currency</div>
                <div className="font-bold text-emerald-400 mt-0.5">{selectedAccount.currency}</div>
              </div>
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400">Derived Balance</div>
                <div className="font-bold text-amber-300 mt-0.5">{selectedAccount.balance.netBalance}</div>
              </div>
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400">Status</div>
                <div className="mt-0.5">{getStatusBadge(selectedAccount.status)}</div>
              </div>
            </div>

            <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 font-mono text-[11px] space-y-1">
              <div className="text-slate-400">Underlying General Ledger Account:</div>
              <div className="font-bold text-emerald-300">{selectedAccount.ledgerAccountId} (LIABILITY)</div>
              <div className="text-slate-400 pt-1 text-[10px]">
                Created: {new Date(selectedAccount.createdAt).toLocaleString()} • Activated: {selectedAccount.activatedAt ? new Date(selectedAccount.activatedAt).toLocaleString() : 'Pending'}
              </div>
            </div>

            {/* Status History Timeline */}
            <div className="space-y-2 pt-2">
              <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-emerald-400" />
                Lifecycle Transition History
              </h4>
              <div className="overflow-x-auto border border-slate-800 rounded-xl bg-slate-950/60 p-3">
                {isHistoryLoading ? (
                  <div className="py-4 text-center text-xs text-slate-500">Loading history...</div>
                ) : accountHistory?.statusHistory && accountHistory.statusHistory.length > 0 ? (
                  <table className="w-full text-left text-xs font-mono">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400 text-[10px]">
                        <th className="pb-1.5">Timestamp</th>
                        <th className="pb-1.5">Transition</th>
                        <th className="pb-1.5">Changed By</th>
                        <th className="pb-1.5">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-[11px]">
                      {accountHistory.statusHistory.map((h) => (
                        <tr key={h.id}>
                          <td className="py-1.5 text-slate-400">{new Date(h.changedAt).toLocaleTimeString()}</td>
                          <td className="py-1.5">
                            <span className="text-slate-400">{h.fromStatus}</span> ➔ <span className="text-emerald-400 font-bold">{h.toStatus}</span>
                          </td>
                          <td className="py-1.5 text-slate-300">{h.changedBy}</td>
                          <td className="py-1.5 text-slate-400 font-sans">{h.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="py-4 text-center text-xs text-slate-500">No transition records found.</div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: RESTRICT / SUSPEND / CLOSE ACTION */}
      {actionModal.type && actionModal.account && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <AlertOctagon className="w-4 h-4 text-amber-400" />
                Confirm {actionModal.type} Account
              </h3>
              <button
                onClick={() => setActionModal({ type: null, account: null, reason: '', restrictionCode: 'COMPLIANCE_REVIEW' })}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="text-xs text-slate-300">
              Account: <span className="font-mono text-amber-300">{actionModal.account.accountNumber}</span>
            </div>

            {actionModal.type === 'RESTRICT' && (
              <div>
                <label className="text-xs font-semibold text-slate-300">Restriction Code</label>
                <select
                  value={actionModal.restrictionCode}
                  onChange={(e) => setActionModal({ ...actionModal, restrictionCode: e.target.value })}
                  className="w-full mt-1 px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white font-mono"
                >
                  <option value="COMPLIANCE_REVIEW">COMPLIANCE_REVIEW</option>
                  <option value="SUSPICIOUS_ACTIVITY">SUSPICIOUS_ACTIVITY</option>
                  <option value="OVERDRAFT_RISK">OVERDRAFT_RISK</option>
                  <option value="REGULATORY_HOLD">REGULATORY_HOLD</option>
                  <option value="CUSTOMER_REQUEST">CUSTOMER_REQUEST</option>
                </select>
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-slate-300">Detailed Justification / Reason</label>
              <textarea
                value={actionModal.reason}
                onChange={(e) => setActionModal({ ...actionModal, reason: e.target.value })}
                placeholder="Enter mandatory reason for audit trail..."
                rows={3}
                className="w-full mt-1 px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white"
              />
            </div>

            <div className="pt-3 border-t border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActionModal({ type: null, account: null, reason: '', restrictionCode: 'COMPLIANCE_REVIEW' })}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExecuteLifecycleAction}
                disabled={!actionModal.reason.trim()}
                className="px-4 py-2 bg-rose-500 hover:bg-rose-400 text-slate-950 text-xs font-bold rounded-lg shadow disabled:opacity-50"
              >
                Confirm {actionModal.type}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
