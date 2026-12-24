/**
 * Novara Financial — Simulation Environment Banner
 * Stage 2, Prompt 09
 */

import React from 'react';
import { ShieldAlert, Info } from 'lucide-react';

export const SimulationBanner: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  if (compact) {
    return (
      <div className="flex items-center gap-2 bg-emerald-950/80 border border-emerald-500/30 text-emerald-200 text-xs px-3 py-1.5 rounded-full font-medium shadow-sm backdrop-blur-sm">
        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
        <span>SIMULATED PLATFORM</span>
      </div>
    );
  }

  return (
    <div className="bg-gradient-to-r from-emerald-950 via-slate-900 to-emerald-950 border-b border-emerald-500/20 text-slate-300 text-xs py-2 px-4 shadow-inner">
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-center sm:text-left">
          <ShieldAlert className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            <strong className="text-emerald-300 font-semibold uppercase tracking-wider">Simulation Environment:</strong>{' '}
            Novara Financial is currently in Stage 2 simulation-only demonstration. All accounts, balances, and transfers are backed by our double-entry ledger without real banking connections or actual monetary value.
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0 text-slate-400 text-[11px]">
          <span className="flex items-center gap-1 font-mono">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            PostgreSQL 16 Verified
          </span>
          <span className="text-slate-600">•</span>
          <span>Zero Mutable Balances</span>
        </div>
      </div>
    </div>
  );
};

