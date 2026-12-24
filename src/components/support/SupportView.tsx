/**
 * Novara Financial — Customer Support & Help Centre View
 * Stage 2, Prompt 11 (Persistent Backend Integration)
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  MessageSquare,
  FileQuestion,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Send,
  Plus,
  Clock,
  Loader2,
  RefreshCw,
  ArrowLeft,
} from 'lucide-react';
import {
  SupportTicketRecord,
  SupportTicketStatus,
  SupportTicketPriority,
  SupportTicketCategory,
} from '@novara/shared';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { useTranslation } from '../../i18n/translations.ts';
import { subscribeSyncEvents } from '../../utils/liveSync.ts';
import { EmptyState } from '../common/EmptyState.tsx';

export const SupportView: React.FC = () => {
  const { apiClient } = useCustomerAuth();
  const { t, locale } = useTranslation();
  const [activeTab, setActiveTab] = useState<'FAQS' | 'TICKETS' | 'NEW_TICKET'>('TICKETS');
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicketRecord | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // FAQ state
  const [searchQuery, setSearchQuery] = useState('');
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  // New ticket state
  const [newSubject, setNewSubject] = useState('');
  const [newCategory, setNewCategory] = useState<SupportTicketCategory>('TRANSFERS_PAYMENTS');
  const [newPriority, setNewPriority] = useState<SupportTicketPriority>('MEDIUM');
  const [newDescription, setNewDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Message reply state
  const [replyText, setReplyText] = useState('');
  const [isSendingReply, setIsSendingReply] = useState(false);

  const faqs = t.support.faqs;

  const filteredFaqs = faqs.filter(
    (f) =>
      f.q.toLowerCase().includes(searchQuery.toLowerCase()) ||
      f.a.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  const fetchTickets = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiClient.getSupportTickets();
      if (res.success && res.data) {
        setTickets(res.data);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load support tickets.');
    } finally {
      setIsLoading(false);
    }
  }, [apiClient]);

  useEffect(() => {
    fetchTickets();
    const onFocus = () => fetchTickets();
    window.addEventListener('focus', onFocus);
    const unsubscribe = subscribeSyncEvents((evt) => {
      if (evt.type === 'SUPPORT_UPDATED') {
        fetchTickets();
        if (selectedTicket?.id && (!evt.ticketId || evt.ticketId === selectedTicket.id)) {
          loadTicketDetail(selectedTicket.id);
        }
      }
    });
    return () => {
      window.removeEventListener('focus', onFocus);
      unsubscribe();
    };
  }, [fetchTickets, selectedTicket?.id]);

  const loadTicketDetail = async (id: string) => {
    setIsLoading(true);
    try {
      const res = await apiClient.getSupportTicketById(id);
      if (res.success && res.data) {
        setSelectedTicket(res.data);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load ticket details.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newSubject.trim().length < 5) {
      setFormError('Subject must be at least 5 characters long.');
      return;
    }
    if (newDescription.trim().length < 10) {
      setFormError('Description must be at least 10 characters long.');
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      const res = await apiClient.createSupportTicket({
        subject: newSubject.trim(),
        category: newCategory,
        priority: newPriority,
        description: newDescription.trim(),
      });

      if (res.success && res.data) {
        setNewSubject('');
        setNewDescription('');
        setActiveTab('TICKETS');
        await fetchTickets();
        setSelectedTicket(res.data);
      }
    } catch (err: any) {
      setFormError(err?.message || 'Failed to submit support ticket.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim()) return;

    setIsSendingReply(true);
    try {
      const res = await apiClient.addSupportMessage(selectedTicket.id, replyText.trim());
      if (res.success) {
        setReplyText('');
        await loadTicketDetail(selectedTicket.id);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to send message.');
    } finally {
      setIsSendingReply(false);
    }
  };

  const getStatusBadge = (status: SupportTicketStatus) => {
    switch (status) {
      case 'OPEN':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">OPEN</span>;
      case 'IN_PROGRESS':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">IN PROGRESS</span>;
      case 'WAITING_FOR_CUSTOMER':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">ACTION REQUIRED</span>;
      case 'RESOLVED':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">RESOLVED</span>;
      case 'CLOSED':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">CLOSED</span>;
      default:
        return null;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row — Light Editorial */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">{t.support.badge}</p>
          <h2 className="font-display text-2xl sm:text-3xl font-medium text-slate-950 tracking-tight mt-0.5">
            {t.support.title}
          </h2>
          <p className="text-sm text-slate-500 mt-1">{t.support.subtitle}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeTab !== 'NEW_TICKET' && (
            <button
              type="button"
              onClick={() => {
                setSelectedTicket(null);
                setActiveTab('NEW_TICKET');
              }}
              className="px-4 py-2.5 bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{t.support.tabNew}</span>
            </button>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200/90 shadow-xs text-xs font-semibold overflow-x-auto">
        <button
          onClick={() => {
            setSelectedTicket(null);
            setActiveTab('TICKETS');
          }}
          className={`px-4 py-2 rounded-xl transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'TICKETS'
              ? 'bg-emerald-800 text-white font-bold shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <MessageSquare className="w-4 h-4" />
          <span>{t.support.tabTickets} ({tickets.length})</span>
        </button>

        <button
          onClick={() => {
            setSelectedTicket(null);
            setActiveTab('FAQS');
          }}
          className={`px-4 py-2 rounded-xl transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'FAQS'
              ? 'bg-emerald-800 text-white font-bold shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <FileQuestion className="w-4 h-4" />
          <span>{t.support.tabFaqs}</span>
        </button>

        <button
          onClick={() => {
            setSelectedTicket(null);
            setActiveTab('NEW_TICKET');
          }}
          className={`px-4 py-2 rounded-xl transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'NEW_TICKET'
              ? 'bg-emerald-800 text-white font-bold shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Plus className="w-4 h-4" />
          <span>{t.support.tabNew}</span>
        </button>
      </div>

      {/* TAB 1: TICKETS LIST OR DETAIL */}
      {activeTab === 'TICKETS' && (
        <>
          {selectedTicket ? (
            /* Detailed Ticket View */
            <div className="space-y-4">
              <button
                onClick={() => {
                  setError(null);
                  setSelectedTicket(null);
                }}
                className="flex items-center gap-2 text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to All Tickets</span>
              </button>

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{error}</span>
                </div>
              )}

              <div className="bg-white p-6 rounded-2xl border border-slate-200/90 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-mono text-xs font-bold text-slate-500">{selectedTicket.ticketReference}</span>
                      {getStatusBadge(selectedTicket.status)}
                      <span className="text-[10px] font-semibold text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">
                        {selectedTicket.category}
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-slate-900">{selectedTicket.subject}</h3>
                    <p className="text-xs text-slate-400 mt-1">
                      {new Date(selectedTicket.createdAt).toLocaleString(locale)}
                      {selectedTicket.assignedStaffEmail ? ` • ${selectedTicket.assignedStaffEmail}` : ''}
                    </p>
                  </div>

                  <button
                    onClick={() => loadTicketDetail(selectedTicket.id)}
                    className="p-2 bg-slate-50 hover:bg-slate-100 text-slate-600 rounded-xl transition-all border border-slate-200 cursor-pointer self-start sm:self-auto"
                    title="Refresh Thread"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>

                {/* Initial Description */}
                <div className="py-4 border-b border-slate-100 text-xs text-slate-700 leading-relaxed bg-slate-50/50 p-4 rounded-xl mt-4">
                  <p className="font-bold text-slate-900 mb-1">Ticket Description:</p>
                  <p className="whitespace-pre-wrap">{selectedTicket.description}</p>
                </div>

                {/* Conversation Thread */}
                <div className="py-6 space-y-4">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Message Thread ({selectedTicket.messages?.length || 0})
                  </h4>

                  {selectedTicket.messages && selectedTicket.messages.length > 0 ? (
                    selectedTicket.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`p-4 rounded-2xl border text-xs ${
                          m.isStaff
                            ? 'bg-emerald-50/50 border-emerald-200 ml-6 sm:ml-12'
                            : 'bg-white border-slate-200 mr-6 sm:mr-12'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900">
                              {m.isStaff ? 'Novara Staff Agent' : 'You'}
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono">
                              ({m.senderRole})
                            </span>
                          </div>
                          <span className="text-[10px] text-slate-400">
                            {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <p className="text-slate-700 whitespace-pre-wrap leading-relaxed">{m.message}</p>
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-slate-400 italic">No additional messages in this thread.</p>
                  )}
                </div>

                {/* Reply Composer */}
                {selectedTicket.status !== 'CLOSED' ? (
                  <form onSubmit={handleSendReply} className="pt-4 border-t border-slate-100 flex gap-2">
                    <input
                      type="text"
                      required
                      placeholder={t.support.replyPlaceholder}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      className="flex-1 px-4 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-800 focus:bg-white text-slate-900"
                    />
                    <button
                      type="submit"
                      disabled={isSendingReply || !replyText.trim()}
                      className="px-4 py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-40"
                    >
                      {isSendingReply ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                      <span>{locale === 'pt-BR' ? 'Enviar' : locale === 'fr-FR' ? 'Envoyer' : 'Send'}</span>
                    </button>
                  </form>
                ) : (
                  <div className="p-3 bg-slate-100 rounded-xl text-center text-xs text-slate-500 font-semibold">
                    This support ticket has been closed. Please open a new ticket if you require further assistance.
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Tickets Listing */
            <div>
              {isLoading ? (
                <div className="bg-white p-12 rounded-2xl border border-slate-200/90 shadow-xs flex flex-col items-center justify-center text-center">
                  <Loader2 className="w-8 h-8 text-emerald-800 animate-spin mb-3" />
                  <p className="text-sm font-semibold text-slate-700">Loading your support tickets...</p>
                </div>
              ) : error ? (
                <div className="bg-white p-8 rounded-2xl border border-rose-200 shadow-xs flex items-center gap-3 text-rose-800">
                  <AlertCircle className="w-6 h-6 shrink-0 text-rose-600" />
                  <div>
                    <p className="text-xs font-bold">{error}</p>
                    <button onClick={fetchTickets} className="text-xs underline text-rose-700 mt-1 font-semibold hover:text-rose-900">
                      Try again
                    </button>
                  </div>
                </div>
              ) : tickets.length === 0 ? (
                <EmptyState
                  icon={MessageSquare}
                  title="No Support Tickets"
                  description="You have not submitted any customer inquiries. Need help? Open a new ticket anytime."
                  actionText="Open a Support Ticket"
                  onAction={() => setActiveTab('NEW_TICKET')}
                />
              ) : (
                <div className="space-y-3">
                  {tickets.map((t) => (
                    <div
                      key={t.id}
                      onClick={() => loadTicketDetail(t.id)}
                      className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs hover:border-emerald-300 transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4 group"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <span className="font-mono text-xs font-bold text-slate-500">{t.ticketReference}</span>
                          {getStatusBadge(t.status)}
                          <span className="text-[10px] font-semibold text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">
                            {t.category}
                          </span>
                        </div>
                        <h4 className="text-sm font-bold text-slate-900 group-hover:text-emerald-900 transition-colors truncate">
                          {t.subject}
                        </h4>
                        <p className="text-xs text-slate-500 mt-1 line-clamp-1">{t.description}</p>
                      </div>

                      <div className="flex items-center sm:flex-col sm:items-end justify-between gap-1 text-[11px] text-slate-400 shrink-0">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>{new Date(t.createdAt).toLocaleDateString(locale)}</span>
                        </span>
                        <span className="font-semibold text-emerald-800 group-hover:underline">View Thread →</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* TAB 2: FAQS */}
      {activeTab === 'FAQS' && (
        <div className="space-y-6">
          <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs">
            <div className="relative max-w-xl mx-auto">
              <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={t.support.searchFaqs}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-11 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden divide-y divide-slate-100">
            {filteredFaqs.map((faq, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div key={idx} className="p-4 sm:p-5">
                  <button
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className="w-full text-left flex items-center justify-between gap-3 text-sm font-bold text-slate-900 hover:text-emerald-800 transition-colors cursor-pointer"
                  >
                    <span>{faq.q}</span>
                    {isOpen ? <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" /> : <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />}
                  </button>
                  {isOpen && (
                    <div className="mt-3 text-xs text-slate-600 leading-relaxed pt-2 border-t border-slate-100/60">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: NEW TICKET FORM */}
      {activeTab === 'NEW_TICKET' && (
        <div className="bg-white p-6 sm:p-8 rounded-2xl border border-slate-200/90 shadow-xs max-w-2xl mx-auto">
          <div className="flex items-center gap-3 pb-5 border-b border-slate-100">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800 font-bold shrink-0">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">Create a New Support Ticket</h3>
              <p className="text-xs text-slate-400">Our customer operations desk will respond promptly to your request.</p>
            </div>
          </div>

          {formError && (
            <div className="mt-5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleCreateTicket} className="space-y-4 mt-6">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">{t.support.subjectLabel}</label>
              <input
                type="text"
                required
                placeholder="e.g. Question regarding internal transfer settlement"
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-800 focus:bg-white text-slate-900"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">{t.support.categoryLabel}</label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-800 text-slate-900"
                >
                  <option value="TRANSFERS_PAYMENTS">Transfers & Payments</option>
                  <option value="ACCOUNT_ACCESS">Account Access</option>
                  <option value="COMPLIANCE_KYC">Compliance & KYC</option>
                  <option value="TECHNICAL_SUPPORT">Technical Support</option>
                  <option value="GENERAL_INQUIRY">General Inquiry</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">{t.support.priorityLabel}</label>
                <select
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-800 text-slate-900"
                >
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                  <option value="URGENT">Urgent</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">{t.support.descLabel}</label>
              <textarea
                required
                rows={5}
                placeholder={t.support.replyPlaceholder}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-800 focus:bg-white text-slate-900 resize-none"
              />
            </div>

            <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setActiveTab('TICKETS')}
                className="px-4 py-2.5 text-xs font-bold text-slate-600 hover:text-slate-800 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{t.support.createTicket}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
