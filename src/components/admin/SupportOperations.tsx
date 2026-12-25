/**
 * Novara Financial — Support Operations Workspace
 * Light editorial queue, ticket thread, and customer dossier lookup.
 * Removes alert() in favor of inline feedback and emits live sync events on updates.
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  RefreshCw,
  Send,
  ArrowLeft,
  Lock,
} from 'lucide-react';
import { SupportTicketRecord, SupportTicketStatus } from '@novara/shared';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { emitSyncEvent, subscribeSyncEvents } from '../../utils/liveSync.ts';

const STATUS_STYLE: Record<string, string> = {
  OPEN: 'text-blue-700',
  IN_PROGRESS: 'text-amber-700',
  WAITING_FOR_CUSTOMER: 'text-slate-600',
  RESOLVED: 'text-emerald-800',
  CLOSED: 'text-slate-500',
};

const STATUS_LABEL: Record<string, string> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In progress',
  WAITING_FOR_CUSTOMER: 'Waiting on customer',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
};

const PRIORITY_STYLE: Record<string, string> = {
  URGENT: 'text-rose-700 font-semibold',
  HIGH: 'text-amber-700 font-semibold',
  MEDIUM: 'text-slate-600',
  LOW: 'text-slate-400',
};

export const SupportOperations: React.FC = () => {
  const { apiClient, user } = useCustomerAuth();
  const [workspaceTab, setWorkspaceTab] = useState<'TICKETS' | 'DOSSIER'>('TICKETS');

  // Tickets state
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicketRecord | null>(null);
  const [isLoadingTickets, setIsLoadingTickets] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [ticketSearch, setTicketSearch] = useState<string>('');

  // Mutation state
  const [staffList, setStaffList] = useState<any[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [statusReason, setStatusReason] = useState<string>('');
  const [staffReply, setStaffReply] = useState<string>('');
  const [isUpdating, setIsUpdating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Dossier lookup state
  const [lookupQuery, setLookupQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [customerResult, setCustomerResult] = useState<any | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  const isReadOnly = user?.role === 'READ_ONLY_AUDITOR';
  const canLoadStaffDirectory =
    user?.role === 'SUPER_ADMIN' || user?.role === 'READ_ONLY_AUDITOR';

  const fetchTickets = useCallback(async (silent = false) => {
    if (!silent) setIsLoadingTickets(true);
    setActionError(null);
    try {
      const res = await apiClient.getAdminSupportTickets({
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        category: categoryFilter !== 'ALL' ? categoryFilter : undefined,
        search: ticketSearch.trim() || undefined,
      });
      if (res.success && res.data) {
        setTickets(res.data);
      } else {
        setActionError((res as any).error?.message || 'Unable to load support tickets.');
      }
    } catch (err: any) {
      setActionError(err?.message || 'Unable to reach the support service.');
    } finally {
      if (!silent) setIsLoadingTickets(false);
    }
  }, [apiClient, statusFilter, categoryFilter, ticketSearch]);

  const loadTicketDetail = useCallback(async (id: string, silent = false) => {
    if (!silent) setIsLoadingTickets(true);
    setActionError(null);
    try {
      const res = await apiClient.getAdminSupportTicketById(id);
      if (res.success && res.data) {
        setSelectedTicket(res.data);
        setSelectedStaffId(res.data.assignedStaffId || '');
      } else {
        setActionError((res as any).error?.message || 'Unable to load ticket details.');
      }
    } catch (err: any) {
      setActionError(err?.message || 'Unable to load ticket details.');
    } finally {
      if (!silent) setIsLoadingTickets(false);
    }
  }, [apiClient]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  useEffect(() => {
    const onFocus = () => {
      fetchTickets(true);
      if (selectedTicket?.id) loadTicketDetail(selectedTicket.id, true);
    };
    window.addEventListener('focus', onFocus);
    const unsubscribe = subscribeSyncEvents((evt) => {
      if (evt.type === 'SUPPORT_UPDATED') {
        fetchTickets(true);
        if (selectedTicket?.id && (!evt.ticketId || evt.ticketId === selectedTicket.id)) {
          loadTicketDetail(selectedTicket.id, true);
        }
      }
    });
    return () => {
      window.removeEventListener('focus', onFocus);
      unsubscribe();
    };
  }, [fetchTickets, loadTicketDetail, selectedTicket?.id]);

  useEffect(() => {
    if (!canLoadStaffDirectory) {
      setStaffList([]);
      return;
    }
    async function loadStaff() {
      try {
        const res = await apiClient.getAdminStaff();
        if (res.success && res.data) {
          setStaffList(res.data);
        }
      } catch {
        // Leave dropdown empty if staff list is unavailable
      }
    }
    loadStaff();
  }, [apiClient, user?.id, canLoadStaffDirectory]);

  const handleAssign = async () => {
    if (!selectedTicket || !selectedStaffId || isReadOnly) return;
    setIsUpdating(true);
    setActionError(null);
    try {
      const res = await apiClient.assignAdminSupportTicket(selectedTicket.id, selectedStaffId);
      if (res.success) {
        await loadTicketDetail(selectedTicket.id, true);
        fetchTickets(true);
        emitSyncEvent({
          type: 'SUPPORT_UPDATED',
          targetCustomerId: selectedTicket.customerId,
          ticketId: selectedTicket.id,
          summary: `Support ticket ${selectedTicket.ticketReference} was assigned to an agent.`,
        });
      } else {
        setActionError((res as any).error?.message || 'Unable to assign ticket.');
      }
    } catch (err: any) {
      setActionError(err?.message || 'Unable to assign ticket.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleStatusChange = async (newStatus: SupportTicketStatus) => {
    if (!selectedTicket || isReadOnly) return;
    setIsUpdating(true);
    setActionError(null);
    try {
      const res = await apiClient.updateAdminSupportTicketStatus(
        selectedTicket.id,
        newStatus,
        statusReason.trim() || undefined,
      );
      if (res.success) {
        setStatusReason('');
        await loadTicketDetail(selectedTicket.id, true);
        fetchTickets(true);
        emitSyncEvent({
          type: 'SUPPORT_UPDATED',
          targetCustomerId: selectedTicket.customerId,
          ticketId: selectedTicket.id,
          summary: `Support ticket ${selectedTicket.ticketReference} is now ${STATUS_LABEL[newStatus] || newStatus}.`,
        });
      } else {
        setActionError((res as any).error?.message || 'Unable to update ticket status.');
      }
    } catch (err: any) {
      setActionError(err?.message || 'Unable to update ticket status.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleSendStaffReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !staffReply.trim() || isReadOnly) return;
    setIsUpdating(true);
    setActionError(null);
    try {
      const res = await apiClient.addAdminSupportMessage(selectedTicket.id, staffReply.trim());
      if (res.success) {
        setStaffReply('');
        await loadTicketDetail(selectedTicket.id, true);
        fetchTickets(true);
        emitSyncEvent({
          type: 'SUPPORT_UPDATED',
          targetCustomerId: selectedTicket.customerId,
          ticketId: selectedTicket.id,
          summary: `New support reply on ticket ${selectedTicket.ticketReference}.`,
        });
      } else {
        setActionError((res as any).error?.message || 'Unable to send reply.');
      }
    } catch (err: any) {
      setActionError(err?.message || 'Unable to send reply.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupQuery.trim()) return;
    setIsSearching(true);
    setSearchError(null);
    setCustomerResult(null);

    try {
      const res = await apiClient.getAdminCustomers({ search: lookupQuery.trim() });
      if (res.success && res.data && res.data.length > 0) {
        const found = res.data[0];
        const detailRes = await apiClient.getAdminCustomerById(found.id);
        if (detailRes.success && detailRes.data) {
          setCustomerResult(detailRes.data);
        } else {
          setCustomerResult({ user: found, accounts: found.accounts || [], recentTransfers: [] });
        }
      } else {
        setSearchError(`No customer found matching "${lookupQuery.trim()}".`);
      }
    } catch (err: any) {
      setSearchError(err?.message || 'Unable to look up customer.');
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-slate-950 tracking-tight">Support</h1>
          <p className="text-sm text-slate-500 mt-1">
            Respond to customer tickets, assign owners, and look up customer account summaries.
          </p>
        </div>

        <div className="inline-flex p-1 bg-slate-200/70 rounded-lg self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setSelectedTicket(null);
              setWorkspaceTab('TICKETS');
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              workspaceTab === 'TICKETS'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tickets ({tickets.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedTicket(null);
              setWorkspaceTab('DOSSIER');
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              workspaceTab === 'DOSSIER'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Customer lookup
          </button>
        </div>
      </div>

      {isReadOnly && (
        <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          <Lock className="w-4 h-4 shrink-0 text-amber-700" />
          <span>View-only access. Replies, assignments, and status updates are disabled.</span>
        </div>
      )}

      {actionError && (
        <div className="px-4 py-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800">
          {actionError}
        </div>
      )}

      {workspaceTab === 'TICKETS' ? (
        selectedTicket ? (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => setSelectedTicket(null)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-900 hover:underline cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to tickets</span>
            </button>

            <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-6">
              {/* Ticket Header */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-2.5 text-xs flex-wrap">
                    <span className="font-mono font-medium text-slate-500">
                      {selectedTicket.ticketReference}
                    </span>
                    <span className={`font-medium ${STATUS_STYLE[selectedTicket.status] || 'text-slate-600'}`}>
                      {STATUS_LABEL[selectedTicket.status] || selectedTicket.status}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className={PRIORITY_STYLE[selectedTicket.priority] || 'text-slate-600'}>
                      {selectedTicket.priority} priority
                    </span>
                  </div>
                  <h2 className="text-lg font-semibold text-slate-950 mt-1.5">
                    {selectedTicket.subject}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    {selectedTicket.customerEmail || selectedTicket.customerId} · Opened{' '}
                    {new Date(selectedTicket.createdAt).toLocaleString()}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => loadTicketDetail(selectedTicket.id)}
                  className="p-2 bg-white hover:bg-slate-50 text-slate-500 rounded-lg border border-slate-200 cursor-pointer self-start"
                  title="Refresh ticket"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Assignment & Status */}
              {!isReadOnly && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-6 border-b border-slate-100 text-xs">
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-slate-700 block">Assigned agent</label>
                    {canLoadStaffDirectory ? (
                      <div className="flex gap-2">
                        <select
                          value={selectedStaffId}
                          onChange={(e) => setSelectedStaffId(e.target.value)}
                          className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-800 text-xs focus:outline-none focus:border-emerald-800"
                        >
                          <option value="">Select staff member…</option>
                          {staffList.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.email} ({st.role})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={handleAssign}
                          disabled={isUpdating || !selectedStaffId}
                          className="px-3.5 py-2 bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg font-medium text-xs cursor-pointer disabled:opacity-40"
                        >
                          Assign
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                        Only a Super Admin can reassign tickets to other agents.
                      </p>
                    )}
                    <p className="text-[11px] text-slate-500">
                      Current owner: {selectedTicket.assignedStaffEmail || 'Unassigned'}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-medium text-slate-700 block">Update status</label>
                    <input
                      type="text"
                      placeholder="Optional note for status change"
                      value={statusReason}
                      onChange={(e) => setStatusReason(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-800 text-xs focus:outline-none focus:border-emerald-800"
                    />
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {selectedTicket.status === 'OPEN' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleStatusChange('IN_PROGRESS')}
                            disabled={isUpdating}
                            className="px-2.5 py-1.5 bg-white hover:bg-amber-50 border border-slate-200 hover:border-amber-200 text-amber-800 rounded-md text-xs font-medium cursor-pointer"
                          >
                            Start working
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange('CLOSED')}
                            disabled={isUpdating}
                            className="px-2.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-md text-xs font-medium cursor-pointer"
                          >
                            Close
                          </button>
                        </>
                      )}
                      {selectedTicket.status === 'IN_PROGRESS' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleStatusChange('WAITING_FOR_CUSTOMER')}
                            disabled={isUpdating}
                            className="px-2.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-md text-xs font-medium cursor-pointer"
                          >
                            Wait on customer
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange('RESOLVED')}
                            disabled={isUpdating}
                            className="px-2.5 py-1.5 bg-emerald-900 hover:bg-emerald-950 text-white rounded-md text-xs font-medium cursor-pointer"
                          >
                            Mark resolved
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange('CLOSED')}
                            disabled={isUpdating}
                            className="px-2.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-md text-xs font-medium cursor-pointer"
                          >
                            Close
                          </button>
                        </>
                      )}
                      {selectedTicket.status === 'WAITING_FOR_CUSTOMER' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleStatusChange('IN_PROGRESS')}
                            disabled={isUpdating}
                            className="px-2.5 py-1.5 bg-white hover:bg-amber-50 border border-slate-200 text-amber-800 rounded-md text-xs font-medium cursor-pointer"
                          >
                            Resume
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange('RESOLVED')}
                            disabled={isUpdating}
                            className="px-2.5 py-1.5 bg-emerald-900 hover:bg-emerald-950 text-white rounded-md text-xs font-medium cursor-pointer"
                          >
                            Mark resolved
                          </button>
                        </>
                      )}
                      {selectedTicket.status === 'RESOLVED' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleStatusChange('CLOSED')}
                            disabled={isUpdating}
                            className="px-2.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-md text-xs font-medium cursor-pointer"
                          >
                            Close ticket
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange('OPEN')}
                            disabled={isUpdating}
                            className="px-2.5 py-1.5 bg-white hover:bg-blue-50 border border-slate-200 text-blue-700 rounded-md text-xs font-medium cursor-pointer"
                          >
                            Reopen
                          </button>
                        </>
                      )}
                      {selectedTicket.status === 'CLOSED' && (
                        <span className="text-[11px] text-slate-400">Ticket is closed.</span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Original inquiry */}
              <div className="space-y-1.5 text-xs">
                <div className="font-medium text-slate-500">Customer inquiry</div>
                <p className="text-slate-800 whitespace-pre-wrap leading-relaxed bg-slate-50 border border-slate-100 rounded-xl p-4">
                  {selectedTicket.description}
                </p>
              </div>

              {/* Conversation */}
              <div className="space-y-3">
                <h3 className="text-xs font-medium text-slate-500">
                  Conversation ({selectedTicket.messages?.length || 0})
                </h3>
                <div className="space-y-3">
                  {selectedTicket.messages && selectedTicket.messages.length > 0 ? (
                    selectedTicket.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`p-4 rounded-xl border text-xs ${
                          m.isStaff
                            ? 'bg-emerald-50/70 border-emerald-200/80 text-slate-900 ml-6 sm:ml-12'
                            : 'bg-white border-slate-200 text-slate-800 mr-6 sm:mr-12'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-slate-200/60 text-[11px]">
                          <span className="font-medium text-slate-700">
                            {m.isStaff ? `Support · ${m.senderEmail || m.senderRole}` : `Customer · ${m.senderEmail || 'Member'}`}
                          </span>
                          <span className="text-slate-400 tabular-nums">
                            {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap leading-relaxed">{m.message}</p>
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-slate-400">No replies yet.</p>
                  )}
                </div>
              </div>

              {/* Reply Composer */}
              {!isReadOnly && selectedTicket.status !== 'CLOSED' && (
                <form onSubmit={handleSendStaffReply} className="pt-4 border-t border-slate-100 flex gap-2.5">
                  <input
                    type="text"
                    required
                    placeholder="Write a reply to the customer…"
                    value={staffReply}
                    onChange={(e) => setStaffReply(e.target.value)}
                    className="flex-1 px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-800"
                  />
                  <button
                    type="submit"
                    disabled={isUpdating || !staffReply.trim()}
                    className="px-4 py-2.5 bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    {isUpdating ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    <span>Send reply</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Filters */}
            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search reference or subject"
                  value={ticketSearch}
                  onChange={(e) => setTicketSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-800"
                />
              </div>

              <div className="flex items-center gap-2.5 flex-wrap">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="Filter by status"
                  className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none focus:border-emerald-800"
                >
                  <option value="ALL">All statuses</option>
                  <option value="OPEN">Open</option>
                  <option value="IN_PROGRESS">In progress</option>
                  <option value="WAITING_FOR_CUSTOMER">Waiting on customer</option>
                  <option value="RESOLVED">Resolved</option>
                  <option value="CLOSED">Closed</option>
                </select>

                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  aria-label="Filter by category"
                  className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none focus:border-emerald-800"
                >
                  <option value="ALL">All categories</option>
                  <option value="TRANSFERS_PAYMENTS">Transfers</option>
                  <option value="ACCOUNT_ACCESS">Account access</option>
                  <option value="COMPLIANCE_KYC">Compliance</option>
                  <option value="TECHNICAL_SUPPORT">Technical</option>
                  <option value="GENERAL_INQUIRY">General</option>
                </select>

                <button
                  type="button"
                  onClick={() => fetchTickets()}
                  className="p-2 bg-white hover:bg-slate-50 text-slate-500 rounded-lg border border-slate-200 cursor-pointer"
                  title="Refresh tickets"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingTickets ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* Table */}
            <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
              {isLoadingTickets ? (
                <div className="p-12 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
                  <RefreshCw className="w-5 h-5 animate-spin text-emerald-800" />
                  <span>Loading tickets…</span>
                </div>
              ) : actionError && tickets.length === 0 ? (
                <div className="p-10 text-center space-y-2 text-xs">
                  <div className="font-medium text-rose-700">{actionError}</div>
                  <button
                    type="button"
                    onClick={() => fetchTickets()}
                    className="font-semibold text-emerald-900 hover:underline cursor-pointer"
                  >
                    Try again
                  </button>
                </div>
              ) : tickets.length === 0 ? (
                <div className="p-12 text-center space-y-1">
                  <div className="text-sm font-medium text-slate-900">No tickets found</div>
                  <div className="text-xs text-slate-500">Adjust filters to view other conversations.</div>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 text-[11px] font-medium text-slate-500 bg-slate-50/60">
                      <tr>
                        <th className="py-3 px-5">Reference</th>
                        <th className="py-3 px-4">Subject</th>
                        <th className="py-3 px-4">Priority</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Owner</th>
                        <th className="py-3 px-4">Opened</th>
                        <th className="py-3 px-5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {tickets.map((t) => (
                        <tr
                          key={t.id}
                          onClick={() => loadTicketDetail(t.id)}
                          className="hover:bg-slate-50/70 transition-colors cursor-pointer"
                        >
                          <td className="py-3.5 px-5 font-mono font-medium text-slate-950 whitespace-nowrap">
                            {t.ticketReference}
                          </td>
                          <td className="py-3.5 px-4 text-slate-800 max-w-xs truncate">
                            {t.subject}
                          </td>
                          <td className={`py-3.5 px-4 whitespace-nowrap ${PRIORITY_STYLE[t.priority] || 'text-slate-600'}`}>
                            {t.priority}
                          </td>
                          <td className={`py-3.5 px-4 whitespace-nowrap font-medium ${STATUS_STYLE[t.status] || 'text-slate-600'}`}>
                            {STATUS_LABEL[t.status] || t.status}
                          </td>
                          <td className="py-3.5 px-4 text-slate-500 truncate max-w-[160px]">
                            {t.assignedStaffEmail || 'Unassigned'}
                          </td>
                          <td className="py-3.5 px-4 text-slate-500 tabular-nums whitespace-nowrap">
                            {new Date(t.createdAt).toLocaleDateString()}
                          </td>
                          <td className="py-3.5 px-5 text-right font-medium text-emerald-900 whitespace-nowrap">
                            Open
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )
      ) : (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-950">Customer lookup</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Search by email address or customer ID (for example, individual@novara.dev or usr-ind-001).
              </p>
            </div>

            <form onSubmit={handleLookup} className="flex gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={lookupQuery}
                  onChange={(e) => setLookupQuery(e.target.value)}
                  placeholder="Email or customer ID"
                  className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-800"
                />
              </div>
              <button
                type="submit"
                disabled={isSearching}
                className="px-4 py-2 bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isSearching ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <span>Look up</span>}
              </button>
            </form>

            {searchError && (
              <p className="text-xs text-rose-700">{searchError}</p>
            )}
          </div>

          {customerResult && (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-6">
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <div className="text-base font-semibold text-slate-950">{customerResult.user.email}</div>
                  <div className="text-xs text-slate-400 font-mono mt-0.5">{customerResult.user.id}</div>
                </div>
                <span
                  className={`text-xs font-medium ${
                    customerResult.user.status === 'ACTIVE'
                      ? 'text-emerald-800'
                      : customerResult.user.status === 'SUSPENDED' || customerResult.user.status === 'DEACTIVATED'
                        ? 'text-rose-700'
                        : 'text-amber-700'
                  }`}
                >
                  {customerResult.user.status}
                </span>
              </div>

              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <dt className="text-slate-400">Type</dt>
                  <dd className="text-slate-900 font-medium mt-0.5">{customerResult.user.role}</dd>
                </div>
                <div>
                  <dt className="text-slate-400">Market</dt>
                  <dd className="text-slate-900 font-medium mt-0.5">{customerResult.user.market}</dd>
                </div>
                <div>
                  <dt className="text-slate-400">KYC status</dt>
                  <dd className="text-slate-900 font-medium mt-0.5">
                    {customerResult.onboarding?.status || 'Not started'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400">Accounts</dt>
                  <dd className="text-slate-900 font-medium mt-0.5 tabular-nums">
                    {(customerResult.accounts || []).length}
                  </dd>
                </div>
              </dl>

              <div className="space-y-2 pt-2 border-t border-slate-100">
                <h3 className="text-xs font-medium text-slate-500">Linked accounts</h3>
                {!customerResult.accounts || customerResult.accounts.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2">No accounts linked to this customer yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {customerResult.accounts.map((acc: any) => {
                      const netBalance =
                        typeof acc.balance === 'string'
                          ? acc.balance
                          : acc.balance?.netBalance ?? '0.00';
                      return (
                        <div key={acc.id} className="py-3 flex items-center justify-between text-xs">
                          <div>
                            <span className="font-mono font-medium text-slate-950">{acc.accountNumber}</span>
                            <span className="text-slate-400 ml-2">{acc.currency}</span>
                            <span className="text-slate-500 ml-2">· {acc.status}</span>
                          </div>
                          <div className="font-mono font-semibold tabular-nums text-slate-950">
                            {acc.currency} {netBalance}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
