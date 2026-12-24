/**
 * Novara Financial — Statements & Ledger Activity Reports
 * Stage 2, Prompt 11 (Persistent Backend Integration)
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  Download,
  Calendar,
  FileCheck2,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Eye,
  RefreshCw,
} from 'lucide-react';
import {
  CustomerAccountWithBalance,
  StatementRecordDto,
  StatementPreviewResult,
  StatementFormat,
} from '@novara/shared';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { useTranslation } from '../../i18n/translations.ts';

export const StatementsView: React.FC = () => {
  const { apiClient } = useCustomerAuth();
  const { t, locale } = useTranslation();
  const [accounts, setAccounts] = useState<CustomerAccountWithBalance[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [endDate, setEndDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [format, setFormat] = useState<StatementFormat>('CSV');

  // Preview & generated state
  const [preview, setPreview] = useState<StatementPreviewResult | null>(null);
  const [statements, setStatements] = useState<StatementRecordDto[]>([]);
  const [isLoadingAccounts, setIsLoadingAccounts] = useState(true);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Load customer accounts
  useEffect(() => {
    async function loadAccounts() {
      setIsLoadingAccounts(true);
      try {
        const res = await apiClient.getAccounts();
        if (res.success && res.data && res.data.length > 0) {
          setAccounts(res.data);
          setSelectedAccountId(res.data[0].id);
        }
      } catch (err: any) {
        setError(err?.message || 'Failed to load accounts.');
      } finally {
        setIsLoadingAccounts(false);
      }
    }
    loadAccounts();
  }, [apiClient]);

  // Load historical statements
  const fetchStatements = useCallback(async () => {
    try {
      const res = await apiClient.listStatements();
      if (res.success && res.data) {
        setStatements(res.data);
      }
    } catch (err) {
      console.error('Failed to load statements list', err);
    }
  }, [apiClient]);

  useEffect(() => {
    fetchStatements();
  }, [fetchStatements]);

  const handlePreview = async () => {
    if (!selectedAccountId) return;
    setIsPreviewing(true);
    setError(null);
    try {
      const res = await apiClient.previewStatement(selectedAccountId, startDate, endDate);
      if (res.success && res.data) {
        setPreview(res.data);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to preview statement.');
    } finally {
      setIsPreviewing(false);
    }
  };

  const handleExport = async () => {
    if (!selectedAccountId) return;
    setIsExporting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await apiClient.exportStatement({
        accountId: selectedAccountId,
        startDate,
        endDate,
        format,
      });

      if (res.success && res.data) {
        setSuccessMsg(`Statement ${res.data.statementReference} generated successfully.`);
        await fetchStatements();

        // Trigger browser download via token URL without window.open
        if (res.data.downloadToken) {
          const downloadUrl = apiClient.getStatementDownloadUrl(res.data.downloadToken);
          const link = document.createElement('a');
          link.href = downloadUrl;
          link.rel = 'noopener noreferrer';
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to export statement.');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row — Light Editorial */}
      <div>
        <p className="text-xs text-slate-500">{t.statements.badge}</p>
        <h2 className="font-display text-2xl sm:text-3xl font-medium text-slate-950 tracking-tight mt-0.5">
          {t.statements.title}
        </h2>
        <p className="text-sm text-slate-500 mt-1">{t.statements.subtitle}</p>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2.5">
          <AlertCircle className="w-5 h-5 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2.5">
          <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Statement Configuration Card */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200/90 shadow-xs space-y-5">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Calendar className="w-4 h-4 text-emerald-800" />
          <span>Configure Statement Parameters</span>
        </h3>

        {isLoadingAccounts ? (
          <div className="flex items-center gap-2 text-xs text-slate-500 py-4">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-800" />
            <span>{t.common.loading}</span>
          </div>
        ) : accounts.length === 0 ? (
          <p className="text-xs text-slate-500">No active accounts available for statement export.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">{t.statements.selectAccount}</label>
              <select
                value={selectedAccountId}
                onChange={(e) => {
                  setSelectedAccountId(e.target.value);
                  setPreview(null);
                }}
                className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-800 text-slate-900"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.accountNumber} ({acc.currency})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">{t.statements.startDate}</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPreview(null);
                }}
                className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-800 text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">{t.statements.endDate}</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPreview(null);
                }}
                className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-800 text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">{t.statements.format}</label>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as StatementFormat)}
                className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-800 text-slate-900"
              >
                <option value="CSV">CSV</option>
                <option value="PDF">PDF</option>
              </select>
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3 flex-wrap">
          <button
            onClick={handlePreview}
            disabled={isPreviewing || !selectedAccountId}
            className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isPreviewing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{t.statements.previewBtn}</span>
          </button>

          <button
            onClick={handleExport}
            disabled={isExporting || !selectedAccountId}
            className="px-5 py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            <span>{t.statements.exportBtn}</span>
          </button>
        </div>
      </div>

      {/* Live Statement Preview Card */}
      {preview && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200/90 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                Activity Preview
              </span>
              <h3 className="text-base font-extrabold text-slate-900 mt-1">
                Account Statement: {preview.account.accountNumber}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Period: {preview.period.startDate} to {preview.period.endDate} • Currency: {preview.summary.currency}
              </p>
            </div>

            <div className="text-right">
              <span className="text-xs text-slate-400">Closing Balance</span>
              <p className="text-lg font-extrabold text-slate-900 font-mono">
                {preview.summary.currency} {preview.summary.closingBalance}
              </p>
            </div>
          </div>

          {/* Metric Summary Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
              <span className="text-[10px] font-bold text-slate-400 uppercase">Opening Bal</span>
              <p className="text-xs font-extrabold text-slate-800 font-mono mt-0.5">{preview.summary.openingBalance}</p>
            </div>
            <div className="p-3 bg-emerald-50/50 rounded-xl border border-emerald-100">
              <span className="text-[10px] font-bold text-emerald-700 uppercase">Total Inflows (+)</span>
              <p className="text-xs font-extrabold text-emerald-800 font-mono mt-0.5">+{preview.summary.totalCredits}</p>
            </div>
            <div className="p-3 bg-rose-50/50 rounded-xl border border-rose-100">
              <span className="text-[10px] font-bold text-rose-700 uppercase">Total Outflows (-)</span>
              <p className="text-xs font-extrabold text-rose-800 font-mono mt-0.5">-{preview.summary.totalDebits}</p>
            </div>
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
              <span className="text-[10px] font-bold text-slate-400 uppercase">Net Movement</span>
              <p className="text-xs font-extrabold text-slate-800 font-mono mt-0.5">{preview.summary.netDelta}</p>
            </div>
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
              <span className="text-[10px] font-bold text-slate-400 uppercase">Entries</span>
              <p className="text-xs font-extrabold text-slate-800 font-mono mt-0.5">{preview.summary.transactionCount}</p>
            </div>
          </div>

          {/* Transactions Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-400 font-bold uppercase text-[10px]">
                  <th className="py-2.5 px-3">{t.common.date}</th>
                  <th className="py-2.5 px-3">{t.common.reference}</th>
                  <th className="py-2.5 px-3">{t.transactions.description}</th>
                  <th className="py-2.5 px-3 text-right">Debit (-)</th>
                  <th className="py-2.5 px-3 text-right">Credit (+)</th>
                  <th className="py-2.5 px-3 text-right">{t.common.availableBalance}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {preview.transactions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400 italic">
                      No posted ledger entries found within this date range.
                    </td>
                  </tr>
                ) : (
                  preview.transactions.map((tx, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 transition-colors">
                      <td className="py-2.5 px-3 text-slate-600 font-medium whitespace-nowrap">{tx.date}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-500 text-[11px] whitespace-nowrap">{tx.reference}</td>
                      <td className="py-2.5 px-3 text-slate-800 max-w-xs truncate">{tx.description}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-rose-600 font-semibold whitespace-nowrap">
                        {tx.debit !== '0.00' ? `-${tx.debit}` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-emerald-600 font-semibold whitespace-nowrap">
                        {tx.credit !== '0.00' ? `+${tx.credit}` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-900 font-bold whitespace-nowrap">
                        {tx.balance}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Previously Generated Statements Archive */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200/90 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 text-emerald-800" />
            <span>{t.statements.historyTitle} ({statements.length})</span>
          </h3>

          <button
            onClick={fetchStatements}
            className="p-2 bg-slate-50 hover:bg-slate-100 text-slate-600 rounded-xl transition-all border border-slate-200 cursor-pointer"
            title={t.common.refresh}
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {statements.length === 0 ? (
          <p className="text-xs text-slate-400 italic py-4">{t.statements.noStatements}</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {statements.map((s) => (
              <div
                key={s.id}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/40 hover:border-emerald-300 transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-mono font-bold text-slate-500">{s.statementReference}</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100/80 text-emerald-800">
                      {s.format}
                    </span>
                  </div>

                  <p className="text-xs font-bold text-slate-900">
                    Account: {s.accountNumber || s.accountId.slice(0, 12)}...
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Period: {s.startDate} to {s.endDate}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Closing Bal: <span className="font-mono font-bold text-slate-700">{s.currency} {s.closingBalance}</span> • {s.transactionCount} txs
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-200/60 flex items-center justify-between">
                  <span className="text-[10px] text-slate-400">
                    {new Date(s.createdAt).toLocaleDateString(locale)}
                  </span>

                  {s.downloadToken && (
                    <a
                      href={apiClient.getStatementDownloadUrl(s.downloadToken)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 bg-emerald-800 hover:bg-emerald-900 text-white rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
