/**
 * Novara Financial — Notification Centre
 * Stage 2, Prompt 11 (Persistent Backend Integration)
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  Bell,
  CheckCircle2,
  ShieldAlert,
  ArrowRightLeft,
  Clock,
  CheckCheck,
  Trash2,
  AlertCircle,
  HelpCircle,
  Settings,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import { NotificationRecord, NotificationCategory } from '@novara/shared';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { useTranslation } from '../../i18n/translations.ts';
import { subscribeSyncEvents } from '../../utils/liveSync.ts';
import { EmptyState } from '../common/EmptyState.tsx';

export const NotificationsView: React.FC = () => {
  const { apiClient } = useCustomerAuth();
  const { t, locale } = useTranslation();
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'ALL' | 'UNREAD' | 'TRANSFER' | 'SECURITY' | 'ACCOUNT' | 'SUPPORT'>('ALL');

  const fetchNotifications = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const categoryParam =
        filter === 'TRANSFER' || filter === 'SECURITY' || filter === 'ACCOUNT' || filter === 'SUPPORT'
          ? filter
          : undefined;

      const res = await apiClient.getNotifications({
        category: categoryParam,
        unreadOnly: filter === 'UNREAD',
      });

      if (res.success && res.data) {
        setNotifications(res.data);
      }

      const countRes = await apiClient.getUnreadNotificationCount();
      if (countRes.success && countRes.data) {
        setUnreadCount(countRes.data.unreadCount);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load notifications.');
    } finally {
      setIsLoading(false);
    }
  }, [apiClient, filter]);

  useEffect(() => {
    fetchNotifications();
    const onFocus = () => fetchNotifications();
    window.addEventListener('focus', onFocus);
    const unsubscribe = subscribeSyncEvents(() => {
      fetchNotifications();
    });
    return () => {
      window.removeEventListener('focus', onFocus);
      unsubscribe();
    };
  }, [fetchNotifications]);

  const handleMarkAsRead = async (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      const res = await apiClient.markNotificationRead(id);
      if (res.success && res.data) {
        setNotifications((prev) =>
          prev.map((n) => (n.id === id ? { ...n, isRead: true, readAt: res.data.readAt } : n)),
        );
        setUnreadCount((prev) => Math.max(0, prev - 1));
      }
    } catch (err: any) {
      console.error('Failed to mark read', err);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await apiClient.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch (err: any) {
      setError(err?.message || 'Failed to mark all as read.');
    }
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await apiClient.deleteNotification(id);
      setNotifications((prev) => prev.filter((n) => n.id !== id));
    } catch (err: any) {
      setError(err?.message || 'Failed to remove notification.');
    }
  };

  const getCategoryIcon = (category: NotificationCategory) => {
    switch (category) {
      case 'TRANSFER':
        return <ArrowRightLeft className="w-4 h-4 text-emerald-600" />;
      case 'SECURITY':
        return <ShieldAlert className="w-4 h-4 text-amber-600" />;
      case 'ACCOUNT':
        return <CheckCircle2 className="w-4 h-4 text-blue-600" />;
      case 'SUPPORT':
        return <HelpCircle className="w-4 h-4 text-purple-600" />;
      default:
        return <Settings className="w-4 h-4 text-slate-600" />;
    }
  };

  const formatTimestamp = (isoString: string) => {
    try {
      const date = new Date(isoString);
      const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
      const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
      if (diffSec < 60) return rtf.format(0, 'second');
      if (diffSec < 3600) return rtf.format(-Math.floor(diffSec / 60), 'minute');
      if (diffSec < 86400) return rtf.format(-Math.floor(diffSec / 3600), 'hour');
      return date.toLocaleDateString(locale);
    } catch {
      return isoString;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row — Light Editorial */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">{t.notifications.badge}</p>
          <h2 className="font-display text-2xl sm:text-3xl font-medium text-slate-950 tracking-tight mt-0.5">
            {t.notifications.title}
          </h2>
          <p className="text-sm text-slate-500 mt-1">{t.notifications.subtitle}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={fetchNotifications}
            className="p-2.5 bg-white hover:bg-slate-50 text-slate-600 rounded-lg transition-colors border border-slate-200 cursor-pointer"
            title={t.common.refresh}
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={handleMarkAllRead}
            disabled={unreadCount === 0}
            className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer disabled:opacity-40 shrink-0"
          >
            <CheckCheck className="w-4 h-4 text-slate-600" />
            <span>{t.notifications.markAllRead}</span>
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200/90 shadow-xs text-xs font-semibold overflow-x-auto">
        {[
          { id: 'ALL', label: t.common.all },
          { id: 'UNREAD', label: `${t.notifications.unread} (${unreadCount})` },
          { id: 'TRANSFER', label: t.notifications.transfer },
          { id: 'ACCOUNT', label: t.notifications.account },
          { id: 'SECURITY', label: t.notifications.security },
          { id: 'SUPPORT', label: t.notifications.support },
        ].map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id as any)}
            className={`px-4 py-2 rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
              filter === f.id
                ? 'bg-emerald-800 text-white shadow-xs font-bold'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Notifications List */}
      {isLoading ? (
        <div className="bg-white p-12 rounded-2xl border border-slate-200/90 shadow-xs flex flex-col items-center justify-center text-center">
          <Loader2 className="w-8 h-8 text-emerald-800 animate-spin mb-3" />
          <p className="text-sm font-semibold text-slate-700">{t.common.loading}</p>
        </div>
      ) : error ? (
        <div className="bg-white p-8 rounded-2xl border border-rose-200 shadow-xs flex items-center gap-3 text-rose-800">
          <AlertCircle className="w-6 h-6 shrink-0 text-rose-600" />
          <div>
            <p className="text-xs font-bold">{error}</p>
            <button
              onClick={fetchNotifications}
              className="text-xs underline text-rose-700 mt-1 font-semibold hover:text-rose-900 cursor-pointer"
            >
              {t.common.retry}
            </button>
          </div>
        </div>
      ) : notifications.length === 0 ? (
        <EmptyState
          icon={Bell}
          title={t.notifications.emptyTitle}
          description={t.notifications.emptyDesc}
        />
      ) : (
        <div className="space-y-3">
          {notifications.map((item) => (
            <div
              key={item.id}
              onClick={() => !item.isRead && handleMarkAsRead(item.id)}
              className={`p-4 sm:p-5 rounded-2xl border transition-all flex items-start justify-between gap-3.5 ${
                item.isRead
                  ? 'bg-white border-slate-200/80 hover:border-slate-300'
                  : 'bg-emerald-50/40 border-emerald-200/90 hover:border-emerald-300 shadow-xs'
              }`}
            >
              <div className="flex items-start gap-3.5 flex-1 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                    item.isRead
                      ? 'bg-slate-50 border-slate-200'
                      : 'bg-white border-emerald-200 shadow-2xs'
                  }`}
                >
                  {getCategoryIcon(item.category)}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <h3 className="text-sm font-bold text-slate-900 truncate">{item.title}</h3>
                    {!item.isRead && (
                      <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                    )}
                    <span className="text-[10px] font-semibold text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">
                      {item.category}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed break-words">{item.message}</p>

                  <div className="mt-2 flex items-center gap-4 text-[11px] text-slate-400">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>{formatTimestamp(item.createdAt)}</span>
                    </span>
                    {item.referenceId && (
                      <span className="font-mono text-slate-500">Ref: {item.referenceId.slice(0, 8)}...</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0 ml-2">
                {!item.isRead && (
                  <button
                    onClick={(e) => handleMarkAsRead(item.id, e)}
                    className="p-1.5 text-slate-400 hover:text-emerald-800 rounded-lg hover:bg-emerald-50 transition-colors cursor-pointer"
                    title="Mark as read"
                  >
                    <CheckCheck className="w-4 h-4" />
                  </button>
                )}
                <button
                  onClick={(e) => handleDelete(item.id, e)}
                  className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                  title="Remove notification"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
