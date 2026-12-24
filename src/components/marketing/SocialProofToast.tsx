/**
 * Novara Financial — Privacy-First Public Activity Toast
 *
 * Strictly truthful, client-only, accessible, clickable notification widget
 * mounted on the public marketing site only.
 * - Zero fake orders or invented buyers (displays only server-verified items).
 * - Pauses on hover, focus, and hidden tab; respects prefers-reduced-motion.
 * - Dismissible via × button or Esc; session opt-out saved in sessionStorage.
 * - Never steals focus; uses role="status" aria-live="polite".
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Globe, ShieldCheck, CreditCard, X, ArrowUpRight } from 'lucide-react';
import { type PublicPage } from '../../i18n/marketingTranslations.ts';

interface PublicNoticeItem {
  type:
    | 'purchase'
    | 'supported_markets'
    | 'platform_highlight'
    | 'aggregate_purchases'
    | 'bestseller'
    | 'new_arrival'
    | 'customer_rating'
    | 'low_stock';
  productId: string;
  productName: string;
  productImage: string | null;
  productUrl: string;
  productKind: 'retail' | 'wholesale' | 'promo';
  locationLabel: string;
  timeBucket: string;
  promoName?: string;
  quantityLabel?: string;
  detail?: string;
  isPreviewData?: true;
}

interface FeedPayload {
  enabled: boolean;
  source: 'real_orders' | 'truthful_fallback' | 'disabled' | 'empty';
  purchaseNoticesEnabled: boolean;
  config: {
    displaySeconds: number;
    startDelaySeconds: number;
    intervalSeconds: number;
    maxPerSession: number;
    position: 'bottom-left' | 'bottom-right';
    excludePages: string[];
  };
  items: PublicNoticeItem[];
}

interface SocialProofToastProps {
  currentPage: PublicPage;
  language: 'en' | 'pt' | 'fr';
  onNavigatePage: (page: PublicPage) => void;
  suppressed?: boolean;
}

const SESSION_OPTOUT_KEY = 'novara_sp_disabled';
const SESSION_COUNT_KEY = 'novara_sp_count';
const SESSION_SEEN_KEY = 'novara_sp_seen';
const VALID_PAGES: PublicPage[] = ['home', 'accounts', 'cards', 'security', 'about', 'contact'];

const UI_COPY: Record<'en' | 'pt' | 'fr', {
  closeLabel: string;
  dontShow: string;
  verifiedPurchase: string;
  platformInfo: string;
  previewBadge: string;
  viewLabel: string;
  regionLabel: string;
}> = {
  en: {
    closeLabel: 'Dismiss notice',
    dontShow: "Don't show again",
    verifiedPurchase: 'Verified purchase',
    platformInfo: 'Platform catalog',
    previewBadge: 'Preview data',
    viewLabel: 'View page',
    regionLabel: 'Platform notice',
  },
  pt: {
    closeLabel: 'Fechar aviso',
    dontShow: 'Não mostrar novamente',
    verifiedPurchase: 'Compra verificada',
    platformInfo: 'Catálogo da plataforma',
    previewBadge: 'Dados de prévia',
    viewLabel: 'Ver página',
    regionLabel: 'Aviso da plataforma',
  },
  fr: {
    closeLabel: 'Fermer la notification',
    dontShow: 'Ne plus afficher',
    verifiedPurchase: 'Achat vérifié',
    platformInfo: 'Catalogue de la plateforme',
    previewBadge: 'Données de démonstration',
    viewLabel: 'Voir la page',
    regionLabel: 'Notification de la plateforme',
  },
};

function safeSessionGet(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSessionSet(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // Ignore restricted storage contexts
  }
}

function appendUtm(rawUrl: string, campaign: string): string {
  const sep = rawUrl.includes('?') ? '&' : '?';
  return `${rawUrl}${sep}utm_source=site&utm_medium=social_proof&utm_campaign=${encodeURIComponent(campaign)}`;
}

function emitAnalytics(eventName: 'social_proof_view' | 'social_proof_click' | 'social_proof_dismiss', detail: Record<string, string>) {
  try {
    window.dispatchEvent(new CustomEvent('novara:social-proof', { detail: { event: eventName, ...detail } }));
  } catch {
    // Non-blocking analytics hook
  }
}

function extractPageSlug(url: string): PublicPage | null {
  const cleaned = url.replace(/^#\/?/, '').split('?')[0].toLowerCase();
  if (VALID_PAGES.includes(cleaned as PublicPage)) {
    return cleaned as PublicPage;
  }
  return null;
}

export const SocialProofToast: React.FC<SocialProofToastProps> = ({
  currentPage,
  language,
  onNavigatePage,
  suppressed = false,
}) => {
  const copy = UI_COPY[language];
  const [feed, setFeed] = useState<FeedPayload | null>(null);
  const [activeItem, setActiveItem] = useState<PublicNoticeItem | null>(null);
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  const [sessionDisabled, setSessionDisabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return safeSessionGet(SESSION_OPTOUT_KEY) === '1';
  });
  const [reducedMotion, setReducedMotion] = useState(false);

  const hideTimerRef = useRef<number | null>(null);
  const nextTimerRef = useRef<number | null>(null);
  const hideRemainingRef = useRef<number>(4000);
  const hideStartedAtRef = useRef<number>(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq) {
      setReducedMotion(mq.matches);
      const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
      mq.addEventListener?.('change', onChange);
      return () => {
        mountedRef.current = false;
        mq.removeEventListener?.('change', onChange);
      };
    }
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const clearTimers = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (nextTimerRef.current !== null) {
      window.clearTimeout(nextTimerRef.current);
      nextTimerRef.current = null;
    }
  }, []);

  // Fetch sanitized feed immediately so visitors see the notice within startDelaySeconds
  useEffect(() => {
    if (sessionDisabled) return;

    let cancelled = false;
    const loadFeed = async () => {
      try {
        const res = await fetch('/api/v1/social-proof', { credentials: 'omit' });
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled && mountedRef.current && json?.success && json?.data) {
          setFeed(json.data as FeedPayload);
        }
      } catch {
        // Silent failure: never disrupt page experience
      }
    };

    void loadFeed();

    return () => {
      cancelled = true;
    };
  }, [sessionDisabled]);

  const scheduleNext = useCallback(
    (delayMs: number) => {
      if (nextTimerRef.current !== null) window.clearTimeout(nextTimerRef.current);
      nextTimerRef.current = window.setTimeout(() => {
        if (!mountedRef.current || !feed || !feed.enabled || feed.items.length === 0) return;
        if (document.hidden || suppressed || sessionDisabled) {
          scheduleNext(5000);
          return;
        }
        if (feed.config.excludePages.includes(currentPage.toLowerCase())) {
          return;
        }

        const shownCount = Number(safeSessionGet(SESSION_COUNT_KEY) || '0');
        if (shownCount >= feed.config.maxPerSession) return;

        let seenIds: string[] = [];
        try {
          seenIds = JSON.parse(safeSessionGet(SESSION_SEEN_KEY) || '[]');
        } catch {
          seenIds = [];
        }

        // Avoid repeating seen items and avoid showing the exact page user is already viewing
        let candidate = feed.items.find((item) => {
          if (seenIds.includes(item.productId)) return false;
          const targetSlug = extractPageSlug(item.productUrl);
          if (targetSlug && targetSlug === currentPage) return false;
          return true;
        });

        // If every eligible item was already shown in an earlier cycle, reset seen list within maxPerSession
        if (!candidate) {
          seenIds = [];
          candidate = feed.items.find((item) => {
            const targetSlug = extractPageSlug(item.productUrl);
            return !targetSlug || targetSlug !== currentPage;
          }) || feed.items[0];
        }

        if (!candidate) return;

        seenIds.push(candidate.productId);
        safeSessionSet(SESSION_SEEN_KEY, JSON.stringify(seenIds));
        safeSessionSet(SESSION_COUNT_KEY, String(shownCount + 1));

        hideRemainingRef.current = Math.max(3, feed.config.displaySeconds) * 1000;
        hideStartedAtRef.current = Date.now();
        setActiveItem(candidate);
        setVisible(false);
        window.requestAnimationFrame(() => {
          if (mountedRef.current) setVisible(true);
        });
        emitAnalytics('social_proof_view', { type: candidate.type, productKind: candidate.productKind });
      }, delayMs);
    },
    [feed, suppressed, sessionDisabled, currentPage],
  );

  // Start rotation once feed is loaded and page is allowed
  useEffect(() => {
    clearTimers();
    if (!feed || !feed.enabled || sessionDisabled || suppressed) {
      setVisible(false);
      return;
    }
    if (feed.config.excludePages.includes(currentPage.toLowerCase())) {
      setVisible(false);
      return;
    }
    const shownCount = Number(safeSessionGet(SESSION_COUNT_KEY) || '0');
    if (shownCount >= feed.config.maxPerSession) return;

    const initialDelay = shownCount === 0
      ? Math.max(1, feed.config.startDelaySeconds) * 1000
      : Math.min(4, Math.max(2, feed.config.startDelaySeconds)) * 1000;
    scheduleNext(initialDelay);

    return clearTimers;
  }, [feed, currentPage, sessionDisabled, suppressed, scheduleNext, clearTimers]);

  // Auto-hide timer with pause/resume on hover, focus, or hidden tab
  useEffect(() => {
    if (!visible || !activeItem || !feed) return;

    if (paused || document.hidden) {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
        const elapsed = Date.now() - hideStartedAtRef.current;
        hideRemainingRef.current = Math.max(500, hideRemainingRef.current - elapsed);
      }
      return;
    }

    hideStartedAtRef.current = Date.now();
    hideTimerRef.current = window.setTimeout(() => {
      if (!mountedRef.current) return;
      setVisible(false);
      scheduleNext(feed.config.intervalSeconds * 1000);
    }, hideRemainingRef.current);

    return () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };
  }, [visible, activeItem, paused, feed, scheduleNext]);

  // Pause when tab visibility changes
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && visible) {
        setPaused(true);
      } else if (!document.hidden && visible) {
        setPaused(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [visible]);

  const handleDismiss = useCallback(() => {
    if (activeItem) {
      emitAnalytics('social_proof_dismiss', { productId: activeItem.productId });
    }
    setVisible(false);
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (feed && !sessionDisabled) {
      scheduleNext(feed.config.intervalSeconds * 1000);
    }
  }, [activeItem, feed, sessionDisabled, scheduleNext]);

  const handleOptOutSession = useCallback(() => {
    safeSessionSet(SESSION_OPTOUT_KEY, '1');
    setSessionDisabled(true);
    setVisible(false);
    clearTimers();
    if (activeItem) {
      emitAnalytics('social_proof_dismiss', { productId: activeItem.productId, mode: 'session_opt_out' });
    }
  }, [activeItem, clearTimers]);

  // Dismiss via Escape key
  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, handleDismiss]);

  if (!activeItem || sessionDisabled || suppressed) {
    return null;
  }

  const campaign = activeItem.type === 'purchase' ? 'recent_purchase' : 'platform_notice';
  const href = appendUtm(activeItem.productUrl, campaign);
  const Icon =
    activeItem.productUrl.includes('cards')
      ? CreditCard
      : activeItem.productUrl.includes('security')
        ? ShieldCheck
        : Globe;

  const isBottomRight = feed?.config.position === 'bottom-right';
  const positionClass = isBottomRight
    ? 'bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:w-[328px]'
    : 'bottom-4 left-4 right-4 sm:right-auto sm:left-5 sm:w-[328px]';

  const motionClass = reducedMotion
    ? visible
      ? 'opacity-100'
      : 'opacity-0 pointer-events-none'
    : visible
      ? 'opacity-100 translate-y-0'
      : 'opacity-0 translate-y-3 pointer-events-none';

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    emitAnalytics('social_proof_click', { productId: activeItem.productId, type: activeItem.type });
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const pageSlug = extractPageSlug(activeItem.productUrl);
    if (pageSlug) {
      e.preventDefault();
      setVisible(false);
      onNavigatePage(pageSlug);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const headline =
    activeItem.type === 'purchase'
      ? activeItem.productKind === 'wholesale'
        ? `A buyer in ${activeItem.locationLabel} placed a bulk order for ${activeItem.productName}`
        : activeItem.productKind === 'promo' && activeItem.promoName
          ? `Someone in ${activeItem.locationLabel} bought ${activeItem.productName} during the ${activeItem.promoName}`
          : `Someone in ${activeItem.locationLabel} bought ${activeItem.productName}`
      : activeItem.productName;

  const metaLine =
    activeItem.type === 'purchase'
      ? `${activeItem.timeBucket} · ${copy.verifiedPurchase}`
      : `${activeItem.locationLabel} · ${activeItem.timeBucket}`;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      aria-label={copy.regionLabel}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setPaused(false);
        }
      }}
      className={`fixed z-40 ${positionClass} transition-all duration-300 ease-out ${motionClass}`}
    >
      <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xl shadow-slate-950/10 overflow-hidden">
        <div className="flex items-start gap-3 p-3.5 pr-2">
          <a
            href={href}
            onClick={handleLinkClick}
            className="flex-1 min-w-0 flex items-start gap-3 min-h-[44px] rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 group"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-900 flex items-center justify-center shrink-0 overflow-hidden">
              {activeItem.productImage ? (
                <img
                  src={activeItem.productImage}
                  alt=""
                  className="w-full h-full object-cover"
                  loading="lazy"
                />
              ) : (
                <Icon className="w-4.5 h-4.5" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              {activeItem.isPreviewData && (
                <span className="inline-block mb-1 px-1.5 py-0.5 text-[10px] font-semibold bg-amber-100 text-amber-900 rounded">
                  {copy.previewBadge}
                </span>
              )}
              <p className="text-[13px] font-semibold text-slate-900 leading-snug group-hover:text-emerald-900 transition-colors">
                {headline}
              </p>
              <p className="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
                <span className="truncate">{metaLine}</span>
                <ArrowUpRight className="w-3 h-3 shrink-0 opacity-60 group-hover:opacity-100 group-hover:text-emerald-800" aria-hidden="true" />
              </p>
              <span className="sr-only">. {copy.viewLabel}</span>
            </div>
          </a>

          <button
            type="button"
            onClick={handleDismiss}
            aria-label={copy.closeLabel}
            className="p-2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-800"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="px-3.5 py-1.5 bg-slate-50/90 border-t border-slate-100 flex items-center justify-between gap-2 text-[10px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" aria-hidden="true" />
            <span>{activeItem.type === 'purchase' ? copy.verifiedPurchase : copy.platformInfo}</span>
          </span>
          <button
            type="button"
            onClick={handleOptOutSession}
            className="text-slate-500 hover:text-slate-900 underline underline-offset-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-800 rounded-sm"
          >
            {copy.dontShow}
          </button>
        </div>
      </div>
    </div>
  );
};
