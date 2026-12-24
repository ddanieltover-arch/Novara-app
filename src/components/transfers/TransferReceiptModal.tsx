/**
 * Novara Financial — Transfer Confirmation Receipt Modal
 * Stage 2, Prompt 09
 */

import React from 'react';
import {
  CheckCircle2,
  X,
  Copy,
  Check,
  ArrowRightLeft,
  ShieldCheck,
  Download,
} from 'lucide-react';
import { TransferExecutionResult } from '@novara/shared';
import { CurrencyDisplay } from '../common/CurrencyDisplay.tsx';

interface TransferReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  result: TransferExecutionResult | null;
}

export const TransferReceiptModal: React.FC<TransferReceiptModalProps> = ({
  isOpen,
  onClose,
  result,
}) => {
  const [copied, setCopied] = React.useState(false);

  if (!isOpen || !result) return null;

  const copyReference = () => {
    navigator.clipboard.writeText(result.transfer.reference);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
      <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden">
        {/* Success Header */}
        <div className="p-6 bg-gradient-to-br from-emerald-900 to-slate-900 text-white text-center relative">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-white rounded-xl"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="w-14 h-14 rounded-full bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center mx-auto mb-3 text-emerald-300">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h3 className="text-xl font-extrabold text-white">Transfer Settled Successfully</h3>
          <p className="text-xs text-emerald-200/80 mt-1">
            Simulated atomic double-entry journal posting verified
          </p>
        </div>

        {/* Receipt Details */}
        <div className="p-6 space-y-4">
          <div className="text-center py-2 border-b border-slate-100">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
              Amount Transferred
            </span>
            <CurrencyDisplay
              amount={result.transfer.amount}
              currency={result.transfer.currency}
              size="3xl"
              className="text-slate-950"
              showCode
            />
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200/70">
              <span className="font-semibold text-slate-500">Transaction Reference</span>
              <div className="flex items-center gap-1.5">
                <span className="font-mono font-bold text-slate-900">{result.transfer.reference}</span>
                <button
                  onClick={copyReference}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-md transition-colors"
                  title="Copy reference"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200/70">
              <span className="font-semibold text-slate-500">From Account</span>
              <span className="font-mono font-bold text-slate-900">{result.transfer.sourceAccountNumber}</span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200/70">
              <span className="font-semibold text-slate-500">To Account</span>
              <span className="font-mono font-bold text-slate-900">{result.transfer.destinationAccountNumber}</span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200/70">
              <span className="font-semibold text-slate-500">Journal Entry ID</span>
              <span className="font-mono text-slate-700 text-[11px] truncate max-w-[200px]">
                {result.journalEntry.id || 'POSTED'}
              </span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200/70">
              <span className="font-semibold text-slate-500">Updated Source Balance</span>
              <CurrencyDisplay
                amount={result.sourceBalance.netBalance}
                currency={result.sourceBalance.currency}
                size="sm"
                className="text-emerald-700 font-bold"
              />
            </div>
          </div>

          <div className="text-[11px] text-slate-400 text-center pt-2">
            Simulated transfer executed under idempotency key <span className="font-mono">{result.transfer.idempotencyKey.slice(0, 16)}...</span>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end">
          <button
            onClick={onClose}
            className="w-full py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white rounded-xl text-xs font-bold transition-all shadow-sm"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

