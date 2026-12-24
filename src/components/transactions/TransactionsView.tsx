/**
 * Novara Financial — Customer Transactions & Ledger View
 */

import React, { useState, useEffect } from 'react';
import {
  Receipt,
  Search,
  CheckCircle2,
  Clock,
  XCircle,
  RotateCcw,
  Download,
} from 'lucide-react';
import { TransferRecord } from '@novara/shared';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { useTranslation } from '../../i18n/translations.ts';
import { CurrencyDisplay } from '../common/CurrencyDisplay.tsx';
import { TransactionDetailsModal } from './TransactionDetailsModal.tsx';
import { EmptyState } from '../common/EmptyState.tsx';

interface TransactionsViewProps {
  initialSearchQuery?: string;
}

export const TransactionsView: React.FC<TransactionsViewProps> = ({ initialSearchQuery = '' }) => {
  const { user, apiClient } = useCustomerAuth();
  const { t, locale } = useTranslation();
  const [transactions, setTransactions] = useState<TransferRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [currencyFilter, setCurrencyFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedTx, setSelectedTx] = useState<TransferRecord | null>(null);

  useEffect(() => {
    setSearchQuery(initialSearchQuery);
  }, [initialSearchQuery]);

  const loadTransactions = async () => {
    setIsLoading(true);
    try {
      const res = await apiClient.listTransfers({ limit: 100 });
      if (res.data) {
        setTransactions(res.data);
      }
    } catch (err) {
      console.warn('Failed to load customer transactions:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadTransactions();
  }, [user]);

  const filtered = transactions.filter((tr) => {
    if (currencyFilter !== 'ALL' && tr.currency !== currencyFilter) return false;
    if (statusFilter !== 'ALL' && tr.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchRef = tr.reference.toLowerCase().includes(q);
      const matchDesc = tr.description?.toLowerCase().includes(q);
      const matchSrc = tr.sourceAccountNumber?.toLowerCase().includes(q);
      const matchDst = tr.destinationAccountNumber?.toLowerCase().includes(q);
      if (!matchRef && !matchDesc && !matchSrc && !matchDst) return false;
    }
    return true;
  });

  const handleExportCsv = () => {
    if (filtered.length === 0) return;
    const headers = ['Reference', 'Date', 'Type', 'Source Account', 'Destination Account', 'Amount', 'Currency', 'Status', 'Memo'];
    const rows = filtered.map((tr) => [
      tr.reference,
      new Date(tr.createdAt).toISOString(),
      'INTERNAL_TRANSFER',
      tr.sourceAccountNumber,
      tr.destinationAccountNumber,
      tr.amount,
      tr.currency,
      tr.status,
      `"${tr.description || ''}"`,
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `novara-transactions-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const renderStatus = (status: string) => {
    switch (status) {
      case 'COMPLETED':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            {t.common.settled}
          </span>
        );
      case 'PROCESSING':
      case 'INITIATED':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200">
            <Clock className="w-3 h-3 text-blue-600" />
            {t.common.processing}
          </span>
        );
      case 'REJECTED':
      case 'FAILED':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-red-50 text-red-800 border border-red-200">
            <XCircle className="w-3 h-3 text-red-600" />
            {t.common.failed}
          </span>
        );
      case 'REVERSED':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-purple-50 text-purple-800 border border-purple-200">
            <RotateCcw className="w-3 h-3 text-purple-600" />
            {t.common.reversed}
          </span>
        );
      default:
        return (
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row — Light Editorial */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            <span>{t.transactions.badge}</span>
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            <span>{t.transactions.subtitleTag}</span>
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-medium text-slate-950 tracking-tight mt-0.5">
            {t.transactions.title}
          </h2>
          <p className="text-sm text-slate-500 mt-1">{t.transactions.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filtered.length === 0}
          className="px-4 py-2.5 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto shrink-0"
        >
          <Download className="w-4 h-4 text-slate-600" />
          <span>{t.transactions.exportCsv}</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={t.transactions.searchPlaceholder}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 focus:bg-white"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto pb-1 md:pb-0">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
            {(['ALL', 'USD', 'BRL', 'XAF'] as const).map((curr) => (
              <button
                key={curr}
                onClick={() => setCurrencyFilter(curr)}
                className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                  currencyFilter === curr
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {curr === 'ALL' ? t.common.all : curr}
              </button>
            ))}
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-slate-50 border border-slate-200 text-slate-700 text-xs font-medium rounded-xl px-3 py-2 outline-hidden cursor-pointer"
          >
            <option value="ALL">{t.common.allStatuses}</option>
            <option value="COMPLETED">{t.transactions.settledCompleted}</option>
            <option value="PROCESSING">{t.common.processing}</option>
            <option value="REJECTED">{t.transactions.failedRejected}</option>
            <option value="REVERSED">{t.common.reversed}</option>
          </select>
        </div>
      </div>

      {/* Transactions Table */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-xs overflow-hidden">
        {isLoading ? (
          <div className="py-16 text-center text-xs text-slate-400">{t.transactions.loadingText}</div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title={t.transactions.noResultsTitle}
            description={
              searchQuery || currencyFilter !== 'ALL' || statusFilter !== 'ALL'
                ? t.transactions.noResultsFiltered
                : t.transactions.noResultsEmpty
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 font-semibold uppercase text-[10px] tracking-wider">
                  <th className="pb-3.5 pl-2">{t.common.reference}</th>
                  <th className="pb-3.5">{t.transactions.dateTime}</th>
                  <th className="pb-3.5">{t.transactions.routing}</th>
                  <th className="pb-3.5">{t.transactions.description}</th>
                  <th className="pb-3.5">{t.common.amount}</th>
                  <th className="pb-3.5 text-center">{t.common.status}</th>
                  <th className="pb-3.5 text-right pr-2">{t.common.action}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((tr) => {
                  const isSender = tr.sourceCustomerId === user?.id;
                  const dateStr = new Date(tr.createdAt).toLocaleDateString(locale, {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  });

                  return (
                    <tr
                      key={tr.id}
                      onClick={() => setSelectedTx(tr)}
                      className="hover:bg-slate-50/70 transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 pl-2 font-mono font-bold text-slate-900 whitespace-nowrap">
                        {tr.reference}
                      </td>
                      <td className="py-3.5 text-slate-500 whitespace-nowrap">{dateStr}</td>
                      <td className="py-3.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        <div>{tr.sourceAccountNumber.slice(-6)} → {tr.destinationAccountNumber.slice(-6)}</div>
                      </td>
                      <td className="py-3.5 text-slate-700 max-w-xs truncate">
                        {tr.description || t.nav.transfers}
                      </td>
                      <td className="py-3.5 whitespace-nowrap">
                        <CurrencyDisplay
                          amount={tr.amount}
                          currency={tr.currency}
                          size="sm"
                          prefixSign={isSender ? '-' : '+'}
                          className={isSender ? 'text-slate-900 font-bold' : 'text-emerald-700 font-bold'}
                          showCode
                        />
                      </td>
                      <td className="py-3.5 text-center whitespace-nowrap">
                        {renderStatus(tr.status)}
                      </td>
                      <td className="py-3.5 text-right pr-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedTx(tr);
                          }}
                          className="text-emerald-800 hover:text-emerald-950 font-semibold text-xs hover:underline cursor-pointer"
                        >
                          {t.transactions.details}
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

      {/* Details Modal */}
      {selectedTx && (
        <TransactionDetailsModal
          transaction={selectedTx}
          onClose={() => setSelectedTx(null)}
        />
      )}
    </div>
  );
};
