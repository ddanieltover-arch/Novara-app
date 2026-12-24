/**
 * Novara Financial — Transaction Details Inspector Modal
 * Stage 2, Prompt 09
 */

import React from 'react';
import {
  X,
  Receipt,
  CheckCircle2,
  Calendar,
  Layers,
  ArrowRight,
  ShieldCheck,
  Hash,
  ExternalLink,
} from 'lucide-react';
import { TransferRecord } from '@novara/shared';
import { CurrencyDisplay } from '../common/CurrencyDisplay.tsx';

interface TransactionDetailsModalProps {
  transaction: TransferRecord | null;
  onClose: () => void;
}

export const TransactionDetailsModal: React.FC<TransactionDetailsModalProps> = ({
  transaction,
  onClose,
}) => {
  if (!transaction) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-xl border border-slate-200 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-900">
              <Receipt className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display text-lg font-medium text-slate-950">Transaction Details</h3>
              <p className="text-xs font-mono text-slate-500">{transaction.reference}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          <div className="text-center p-4 rounded-2xl bg-slate-50 border border-slate-100">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
              Settlement Amount
            </span>
            <CurrencyDisplay
              amount={transaction.amount}
              currency={transaction.currency}
              size="3xl"
              className="text-slate-900"
              showCode
            />
            <div className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Double-entry balanced & posted</span>
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200/70">
              <span className="font-semibold text-slate-500">Status</span>
              <span className="font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                {transaction.status}
              </span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200/70">
              <span className="font-semibold text-slate-500">Description / Memo</span>
              <span className="font-medium text-slate-900">{transaction.description || 'Internal transfer'}</span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200/70">
              <span className="font-semibold text-slate-500">Source Account</span>
              <span className="font-mono text-slate-900">{transaction.sourceAccountNumber}</span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200/70">
              <span className="font-semibold text-slate-500">Destination Account</span>
              <span className="font-mono text-slate-900">{transaction.destinationAccountNumber}</span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200/70">
              <span className="font-semibold text-slate-500">Journal Entry ID</span>
              <span className="font-mono text-[11px] text-slate-600 truncate max-w-[200px]">
                {transaction.journalEntryId || 'N/A'}
              </span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200/70">
              <span className="font-semibold text-slate-500">Timestamp</span>
              <span className="text-slate-700">
                {new Date(transaction.createdAt).toLocaleString()}
              </span>
            </div>
          </div>

          <div className="p-3 bg-slate-100 rounded-xl text-[11px] text-slate-500">
            <strong>Audit Invariant:</strong> This transaction record was written with strict append-only immutability. No updates or deletions are permitted on posted transactions.
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-xl text-xs font-bold transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

