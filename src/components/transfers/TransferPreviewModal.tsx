/**
 * Novara Financial — Pre-Flight Transfer Confirmation Modal
 * Stage 2, Prompt 09
 */

import React from 'react';
import {
  X,
  ArrowRight,
  ShieldAlert,
  CheckCircle2,
  Lock,
  Layers,
  Info,
  Clock,
} from 'lucide-react';
import { TransferPreviewResult } from '@novara/shared';
import { CurrencyDisplay } from '../common/CurrencyDisplay.tsx';

interface TransferPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  previewData: TransferPreviewResult | null;
  description: string;
  onConfirm: () => void;
  isSubmitting: boolean;
}

export const TransferPreviewModal: React.FC<TransferPreviewModalProps> = ({
  isOpen,
  onClose,
  previewData,
  description,
  onConfirm,
  isSubmitting,
}) => {
  if (!isOpen || !previewData) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-xl border border-slate-200 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-medium text-emerald-800">
              Double-Entry Pre-Flight · Simulation
            </p>
            <h3 className="font-display text-lg font-medium text-slate-950">
              Confirm Internal Transfer
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-5">
          {/* Main Amount Callout */}
          <div className="bg-emerald-50/60 rounded-2xl p-5 border border-emerald-100 text-center">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-900/80 block mb-1">
              Transfer Amount
            </span>
            <CurrencyDisplay
              amount={previewData.transferAmount}
              currency={previewData.currency}
              size="3xl"
              className="text-emerald-950"
              showCode
            />
            <div className="mt-2 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100/80 text-emerald-800 text-[11px] font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
              <span>Simulated Fee: $0.00 (Zero Transaction Fee)</span>
            </div>
          </div>

          {/* Accounts Flow Routing */}
          <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 space-y-3">
            {/* Sender */}
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-400">From Account</span>
              <div className="text-right">
                <span className="font-mono font-bold text-slate-900 block">
                  {previewData.sourceAccount.accountNumber}
                </span>
                <span className="text-[11px] text-slate-500">
                  Projected balance:{' '}
                  <CurrencyDisplay
                    amount={previewData.projectedSenderBalance}
                    currency={previewData.currency}
                    size="sm"
                  />
                </span>
              </div>
            </div>

            <div className="border-t border-slate-200/80 flex items-center justify-center -my-1 py-1">
              <div className="w-6 h-6 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-400 shadow-2xs">
                <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </div>

            {/* Recipient */}
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-400">To Destination</span>
              <div className="text-right">
                <span className="font-mono font-bold text-slate-900 block">
                  {previewData.destinationAccount.accountNumber}
                </span>
                <span className="text-[11px] text-slate-500">
                  {previewData.destinationAccount.customerMaskedName || 'Verified Novara Customer'}
                </span>
              </div>
            </div>
          </div>

          {/* Transfer Memo */}
          {description && (
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 text-xs">
              <span className="font-bold text-slate-400 block text-[10px] uppercase mb-0.5">Reference Memo</span>
              <span className="text-slate-800">{description}</span>
            </div>
          )}

          {/* Double-entry Ledger Preview */}
          <div className="p-3 bg-slate-950 rounded-xl text-slate-300 font-mono text-[11px] space-y-1">
            <div className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider mb-1 flex items-center gap-1 font-sans">
              <Layers className="w-3 h-3" />
              <span>Simulated General Ledger Posting:</span>
            </div>
            {previewData.ledgerLinesPreview?.map((line, idx) => (
              <div key={idx} className="flex justify-between text-slate-300">
                <span className={line.direction === 'DEBIT' ? 'text-amber-300' : 'text-emerald-300'}>
                  {line.direction} {line.accountName}
                </span>
                <span>
                  {line.amount} {line.currency}
                </span>
              </div>
            ))}
          </div>

          {/* Regulatory & Simulation Notice */}
          <div className="text-[11px] text-slate-500 bg-amber-50/80 border border-amber-200/80 p-3 rounded-xl flex items-start gap-2">
            <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              This is a simulated internal ledger transfer. It does not initiate external banking transfers (ACH, SWIFT, PIX, or Fedwire). All transfers are atomic and irreversible once committed.
            </span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className="px-5 py-2.5 bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-2 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Clock className="w-3.5 h-3.5 animate-spin" />
                <span>Posting to Ledger...</span>
              </>
            ) : (
              <span>Authorize & Settle Transfer</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

