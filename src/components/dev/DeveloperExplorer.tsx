/**
 * Novara Financial — Stage 1 Developer & Architecture Explorer
 * Preserves all Stage 1 verification, ledger inspection, and RBAC tools.
 */

import React, { useState, useEffect } from 'react';
import {
  Database,
  Scale,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Coins,
  Lock,
  ArrowRight,
  Terminal,
  Activity,
  FileCode,
  FileCheck2,
  RefreshCw,
  GitBranch,
  UserPlus,
  CreditCard,
  ArrowRightLeft,
  X,
} from 'lucide-react';
import {
  validateJournalEntryBalance,
  assertJournalEntryBalances,
  DoubleEntryBalanceError,
  type JournalLineCandidate,
  type JournalValidationResult,
} from '../../../packages/database/src/ledger-validator.ts';
import {
  MonetaryAmount,
  type SupportedCurrencies,
  CURRENCY_REGISTRY,
} from '@novara/financial-engine';
import { AuthRbacExplorer } from '../AuthRbacExplorer.tsx';
import { OnboardingFlow } from '../OnboardingFlow.tsx';
import { LedgerPostingExplorer } from '../LedgerPostingExplorer.tsx';
import { AccountProvisioningExplorer } from '../AccountProvisioningExplorer.tsx';
import { InternalTransfersExplorer } from '../InternalTransfersExplorer.tsx';

interface DeveloperExplorerProps {
  onClose: () => void;
}

export const DeveloperExplorer: React.FC<DeveloperExplorerProps> = ({ onClose }) => {
  const [activeTab, setActiveTab] = useState<'transfers' | 'accounts' | 'ledger' | 'onboarding' | 'auth_rbac' | 'database' | 'double_entry' | 'precision' | 'models' | 'security' | 'powershell'>('transfers');

  // Double-entry simulator state
  const [selectedPreset, setSelectedPreset] = useState<'balanced_deposit' | 'unbalanced_wire' | 'fx_clearing' | 'currency_mixing'>('balanced_deposit');
  const [customLines, setCustomLines] = useState<JournalLineCandidate[]>([]);
  const [validationResult, setValidationResult] = useState<JournalValidationResult | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Health check state
  const [healthData, setHealthData] = useState<any>(null);
  const [healthLoading, setHealthLoading] = useState(false);

  const presets: Record<string, { name: string; desc: string; lines: JournalLineCandidate[] }> = {
    balanced_deposit: {
      name: '1. Balanced Customer Deposit (USD)',
      desc: 'Standard wire intake: Debits Cash Asset $500.00, Credits Customer Liability $500.00. Net difference = 0.0000.',
      lines: [
        {
          ledgerAccountId: 'asset-bank-clearing-usd',
          direction: 'DEBIT',
          amount: '500.0000',
          currency: 'USD',
          description: 'Wire settlement from central partner bank',
        },
        {
          ledgerAccountId: 'liability-cust-usd-001',
          direction: 'CREDIT',
          amount: '500.0000',
          currency: 'USD',
          description: 'Customer wallet balance credit',
        },
      ],
    },
    unbalanced_wire: {
      name: '2. Unbalanced Wire (Illegal State — Rejection Guaranteed)',
      desc: 'Violation of fundamental accounting equation: Debits $1000.00 != Credits $950.00. Strictly blocked.',
      lines: [
        {
          ledgerAccountId: 'asset-bank-clearing-usd',
          direction: 'DEBIT',
          amount: '1000.0000',
          currency: 'USD',
          description: 'Inbound incoming funds',
        },
        {
          ledgerAccountId: 'liability-cust-usd-001',
          direction: 'CREDIT',
          amount: '950.0000',
          currency: 'USD',
          description: 'Missing $50 fee offset line',
        },
      ],
    },
    fx_clearing: {
      name: '3. Multi-Currency FX Clearing Leg (USD to BRL)',
      desc: 'Two balanced currency legs: USD leg balances ($100), BRL leg balances (R$ 550). Mathematical net zero per currency.',
      lines: [
        { ledgerAccountId: 'liability-cust-usd-001', direction: 'DEBIT', amount: '100.0000', currency: 'USD', description: 'Debit USD customer balance' },
        { ledgerAccountId: 'asset-fx-clearing-usd', direction: 'CREDIT', amount: '100.0000', currency: 'USD', description: 'Credit USD FX clearing pool' },
        { ledgerAccountId: 'asset-fx-clearing-brl', direction: 'DEBIT', amount: '550.0000', currency: 'BRL', description: 'Debit BRL FX clearing pool' },
        { ledgerAccountId: 'liability-cust-brl-002', direction: 'CREDIT', amount: '550.0000', currency: 'BRL', description: 'Credit BRL recipient balance' },
      ],
    },
    currency_mixing: {
      name: '4. Illegal Currency Mixing (Cross-Currency Offset Attempt)',
      desc: 'Attempting to balance 500 USD debit against 500 BRL credit without clearing leg. Blocked by per-currency isolation.',
      lines: [
        { ledgerAccountId: 'asset-bank-clearing-usd', direction: 'DEBIT', amount: '500.0000', currency: 'USD' },
        { ledgerAccountId: 'liability-cust-brl-002', direction: 'CREDIT', amount: '500.0000', currency: 'BRL' },
      ],
    },
  };

  useEffect(() => {
    setCustomLines(presets[selectedPreset].lines);
  }, [selectedPreset]);

  useEffect(() => {
    if (customLines.length === 0) return;
    try {
      const res = validateJournalEntryBalance(customLines);
      setValidationResult(res);
      setValidationError(null);
    } catch (err: any) {
      setValidationResult(null);
      setValidationError(err?.message || 'Validation error');
    }
  }, [customLines]);

  const fetchHealth = async () => {
    setHealthLoading(true);
    try {
      const res = await fetch('/api/v1/health');
      const data = await res.json();
      setHealthData(data);
    } catch (err: any) {
      setHealthData({ status: 'error', error: err.message });
    } finally {
      setHealthLoading(false);
    }
  };

  useEffect(() => {
    fetchHealth();
  }, []);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Bar */}
      <div className="bg-slate-900 border-b border-slate-800 p-4 flex items-center justify-between sticky top-0 z-50">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center font-bold">
            <Terminal className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <span>Novara Stage 1 Architecture & Ledger Tools</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                Developer Console
              </span>
            </h2>
            <p className="text-[11px] text-slate-400">PostgreSQL 16 persistence, double-entry simulator & RBAC explorer</p>
          </div>
        </div>

        <button
          onClick={onClose}
          className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
          <span>Return to Customer Platform</span>
        </button>
      </div>

      {/* Tabs Bar */}
      <div className="bg-slate-900/60 border-b border-slate-800 px-4 flex gap-1 overflow-x-auto text-xs font-semibold">
        {[
          { id: 'transfers', label: 'Internal Transfers Explorer', icon: ArrowRightLeft },
          { id: 'accounts', label: 'Account Lifecycle & Balances', icon: CreditCard },
          { id: 'ledger', label: 'Persistent Ledger Posting', icon: FileCheck2 },
          { id: 'onboarding', label: 'Onboarding Flow', icon: UserPlus },
          { id: 'auth_rbac', label: 'Auth & RBAC', icon: Lock },
          { id: 'double_entry', label: 'Ledger Invariant Simulator', icon: Scale },
          { id: 'powershell', label: 'PowerShell Scripts', icon: Terminal },
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`py-3 px-3.5 border-b-2 flex items-center gap-2 cursor-pointer whitespace-nowrap transition-all ${
                activeTab === tab.id
                  ? 'border-emerald-500 text-emerald-400 bg-emerald-500/10'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Explorer Content */}
      <div className="flex-1 p-6 max-w-7xl w-full mx-auto">
        {activeTab === 'transfers' && <InternalTransfersExplorer />}
        {activeTab === 'accounts' && <AccountProvisioningExplorer />}
        {activeTab === 'ledger' && <LedgerPostingExplorer />}
        {activeTab === 'onboarding' && <OnboardingFlow />}
        {activeTab === 'auth_rbac' && <AuthRbacExplorer />}
        {activeTab === 'double_entry' && (
          <div className="space-y-6">
            <div className="bg-slate-900 rounded-2xl p-6 border border-slate-800">
              <h3 className="text-base font-bold text-white mb-2">Double-Entry Balancing Simulator</h3>
              <p className="text-xs text-slate-400 mb-4">
                Simulates real-time mathematical validation against multi-currency debit/credit lines.
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
                {Object.entries(presets).map(([key, p]) => (
                  <button
                    key={key}
                    onClick={() => setSelectedPreset(key as any)}
                    className={`p-3 rounded-xl text-left border text-xs font-semibold cursor-pointer ${
                      selectedPreset === key
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-300'
                        : 'border-slate-800 bg-slate-950 text-slate-400 hover:bg-slate-800'
                    }`}
                  >
                    {p.name}
                  </button>
                ))}
              </div>

              <div className="p-4 bg-slate-950 rounded-xl font-mono text-xs space-y-2">
                <div className="text-slate-400 font-bold mb-1">Journal Lines:</div>
                {customLines.map((l, i) => (
                  <div key={i} className="flex justify-between">
                    <span className={l.direction === 'DEBIT' ? 'text-amber-400' : 'text-emerald-400'}>
                      {l.direction} {l.ledgerAccountId}
                    </span>
                    <span className="text-white font-bold">
                      {l.amount.toString()} {l.currency}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-4 p-4 rounded-xl border flex items-center justify-between text-xs font-bold">
                <span>Validation Result:</span>
                {validationResult?.isValid ? (
                  <span className="text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" /> Balanced & Valid
                  </span>
                ) : (
                  <span className="text-red-400 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" /> {validationError || 'Unbalanced Journal Entry'}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
        {activeTab === 'powershell' && (
          <div className="bg-slate-900 rounded-2xl p-6 border border-slate-800">
            <h3 className="text-base font-bold text-white mb-2">PowerShell CLI Verification</h3>
            <p className="text-xs text-slate-400 mb-4">Execute tests directly from terminal using Bun:</p>
            <pre className="p-4 rounded-xl bg-slate-950 text-emerald-400 font-mono text-xs select-all">
              bun test packages/database/src/real-postgres.integration.spec.ts
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};

