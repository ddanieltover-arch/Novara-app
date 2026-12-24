/**
 * Novara Financial — Beneficiaries Directory View
 * Pre-fills TransfersView directly when initiating a transfer to a saved beneficiary.
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  Plus,
  Search,
  Trash2,
  AlertCircle,
  CheckCircle2,
  ArrowRightLeft,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { BeneficiaryRecord } from '@novara/shared';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { useTranslation } from '../../i18n/translations.ts';
import { EmptyState } from '../common/EmptyState.tsx';

interface BeneficiariesViewProps {
  onTransferToBeneficiary?: (accountNumber: string, currency?: string, name?: string) => void;
}

export const BeneficiariesView: React.FC<BeneficiariesViewProps> = ({ onTransferToBeneficiary }) => {
  const { apiClient } = useCustomerAuth();
  const { t } = useTranslation();
  const [beneficiaries, setBeneficiaries] = useState<BeneficiaryRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [currencyFilter, setCurrencyFilter] = useState<string>('ALL');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Form states
  const [newName, setNewName] = useState('');
  const [newAccountNum, setNewAccountNum] = useState('');
  const [newCurrency, setNewCurrency] = useState<'USD' | 'BRL' | 'XAF'>('USD');
  const [newType, setNewType] = useState<'INDIVIDUAL' | 'BUSINESS'>('INDIVIDUAL');
  const [newDescription, setNewDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const fetchBeneficiaries = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiClient.getBeneficiaries({
        currency: currencyFilter !== 'ALL' ? currencyFilter : undefined,
        search: searchQuery.trim() || undefined,
      });
      if (res.success && res.data) {
        setBeneficiaries(res.data.filter((b) => b.status === 'ACTIVE'));
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load beneficiaries.');
    } finally {
      setIsLoading(false);
    }
  }, [apiClient, currencyFilter, searchQuery]);

  useEffect(() => {
    fetchBeneficiaries();
  }, [fetchBeneficiaries]);

  const handleAddBeneficiary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newAccountNum.trim()) {
      setFormError(t.beneficiaries.formRequired);
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    const countryCode = newCurrency === 'BRL' ? 'BR' : newCurrency === 'XAF' ? 'CM' : 'US';

    try {
      const res = await apiClient.createBeneficiary({
        beneficiaryName: newName.trim(),
        beneficiaryType: newType,
        accountIdentifier: newAccountNum.trim(),
        currency: newCurrency,
        countryCode,
        routingType: 'LOCAL',
        description: newDescription.trim() || undefined,
      });

      if (res.success) {
        setIsAddModalOpen(false);
        setNewName('');
        setNewAccountNum('');
        setNewDescription('');
        fetchBeneficiaries();
      }
    } catch (err: any) {
      setFormError(err?.message || 'Failed to create beneficiary.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRemove = async (id: string) => {
    setDeletingId(id);
    setConfirmDeleteId(null);
    try {
      await apiClient.deleteBeneficiary(id);
      setBeneficiaries((prev) => prev.filter((b) => b.id !== id));
    } catch (err: any) {
      setError(err?.message || 'Failed to delete beneficiary.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row — Light Editorial */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">{t.beneficiaries.badge}</p>
          <h2 className="font-display text-2xl sm:text-3xl font-medium text-slate-950 tracking-tight mt-0.5">
            {t.beneficiaries.title}
          </h2>
          <p className="text-sm text-slate-500 mt-1">{t.beneficiaries.subtitle}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={fetchBeneficiaries}
            className="p-2.5 bg-white hover:bg-slate-50 text-slate-600 rounded-lg transition-colors border border-slate-200 cursor-pointer"
            title={t.common.refresh}
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="px-4 py-2.5 bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{t.beneficiaries.addBeneficiary}</span>
          </button>
        </div>
      </div>

      {/* Ownership & Pre-fill Note */}
      <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200/80 flex items-start gap-3 text-xs text-emerald-900">
        <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
        <div>
          <strong className="font-bold">{t.beneficiaries.infoTitle}</strong>
          <p className="mt-0.5 leading-relaxed text-emerald-800">
            {t.beneficiaries.infoBody}
          </p>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative w-full sm:max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={t.beneficiaries.searchPlaceholder}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800 focus:bg-white transition-all text-slate-900 placeholder:text-slate-400"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <span className="text-xs text-slate-400 font-semibold">{t.common.currency}:</span>
          <select
            value={currencyFilter}
            onChange={(e) => setCurrencyFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-700 focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 cursor-pointer"
          >
            <option value="ALL">{t.common.allCurrencies}</option>
            <option value="USD">USD ($)</option>
            <option value="BRL">BRL (R$)</option>
            <option value="XAF">XAF (FCFA)</option>
          </select>
        </div>
      </div>

      {/* Directory Content */}
      {isLoading ? (
        <div className="bg-white p-12 rounded-2xl border border-slate-200/90 shadow-xs flex flex-col items-center justify-center text-center">
          <Loader2 className="w-8 h-8 text-emerald-800 animate-spin mb-3" />
          <p className="text-sm font-semibold text-slate-700">{t.beneficiaries.loadingText}</p>
          <p className="text-xs text-slate-400 mt-1">{t.beneficiaries.loadingSubtext}</p>
        </div>
      ) : error ? (
        <div className="bg-white p-8 rounded-2xl border border-rose-200 shadow-xs flex items-center gap-3 text-rose-800">
          <AlertCircle className="w-6 h-6 shrink-0 text-rose-600" />
          <div>
            <p className="text-xs font-bold">{error}</p>
            <button
              onClick={fetchBeneficiaries}
              className="text-xs underline text-rose-700 mt-1 font-semibold hover:text-rose-900 cursor-pointer"
            >
              {t.common.retry}
            </button>
          </div>
        </div>
      ) : beneficiaries.length === 0 ? (
        <EmptyState
          icon={Users}
          title={t.beneficiaries.emptyTitle}
          description={t.beneficiaries.emptyDesc}
          actionText={t.beneficiaries.emptyAction}
          onAction={() => setIsAddModalOpen(true)}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {beneficiaries.map((b) => (
            <div
              key={b.id}
              className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs hover:border-emerald-300 hover:shadow-md transition-all flex flex-col justify-between group"
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800 font-bold text-xs shrink-0">
                    {b.beneficiaryName.slice(0, 2).toUpperCase()}
                  </div>
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                    {b.currency}
                  </span>
                </div>

                <h3 className="text-sm font-bold text-slate-900 group-hover:text-emerald-900 transition-colors">
                  {b.beneficiaryName}
                </h3>

                <div className="mt-2 space-y-1">
                  <p className="text-xs font-mono text-slate-600 break-all select-all">
                    {b.accountIdentifier}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {t.beneficiaries.typeLabel}:{' '}
                    <span className="font-medium text-slate-600">
                      {b.beneficiaryType === 'BUSINESS' ? t.common.business : t.common.individual}
                    </span>
                    {b.description ? ` • ${b.description}` : ''}
                  </p>
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
                {onTransferToBeneficiary && (
                  <button
                    onClick={() => onTransferToBeneficiary(b.accountIdentifier, b.currency, b.beneficiaryName)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-800 text-emerald-800 hover:text-white border border-emerald-200/80 text-xs font-bold transition-colors cursor-pointer"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>{t.beneficiaries.sendFunds}</span>
                  </button>
                )}

                {confirmDeleteId === b.id ? (
                  <div className="flex items-center gap-1.5 ml-auto">
                    <button
                      type="button"
                      onClick={() => handleRemove(b.id)}
                      disabled={deletingId === b.id}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-md transition-colors cursor-pointer disabled:opacity-50"
                      aria-label={t.beneficiaries.confirmRemove}
                    >
                      {deletingId === b.id ? '…' : t.beneficiaries.removeTitle}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      {t.common.cancel}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(b.id)}
                    disabled={deletingId === b.id}
                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer ml-auto disabled:opacity-50"
                    title={t.beneficiaries.removeTitle}
                    aria-label={t.beneficiaries.removeTitle}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Beneficiary Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-slate-200 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h3 className="text-base font-extrabold text-slate-900">{t.beneficiaries.modalTitle}</h3>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold cursor-pointer"
                aria-label={t.common.close}
              >
                ✕
              </button>
            </div>

            {formError && (
              <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleAddBeneficiary} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t.beneficiaries.nameLabel}
                </label>
                <input
                  type="text"
                  required
                  placeholder={t.beneficiaries.namePlaceholder}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800 focus:bg-white text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t.beneficiaries.accountLabel}
                </label>
                <input
                  type="text"
                  required
                  placeholder={t.beneficiaries.accountPlaceholder}
                  value={newAccountNum}
                  onChange={(e) => setNewAccountNum(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800 focus:bg-white text-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">{t.common.currency}</label>
                  <select
                    value={newCurrency}
                    onChange={(e) => setNewCurrency(e.target.value as any)}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 text-slate-900"
                  >
                    <option value="USD">USD ($)</option>
                    <option value="BRL">BRL (R$)</option>
                    <option value="XAF">XAF (FCFA)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">{t.beneficiaries.typeField}</label>
                  <select
                    value={newType}
                    onChange={(e) => setNewType(e.target.value as any)}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 text-slate-900"
                  >
                    <option value="INDIVIDUAL">{t.common.individual}</option>
                    <option value="BUSINESS">{t.common.business}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t.beneficiaries.descLabel}
                </label>
                <input
                  type="text"
                  placeholder={t.beneficiaries.descPlaceholder}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800 focus:bg-white text-slate-900"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-emerald-800 hover:bg-emerald-900 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{t.beneficiaries.saveBtn}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
