/**
 * Novara Financial — Cross-Portal & Cross-Tab Live Sync Utility
 *
 * Broadcasts lightweight invalidation events between the Admin Console and
 * Customer Portal (in the same tab or across separate browser tabs) so account
 * lifecycle updates, balance adjustments, KYC decisions, and support replies
 * reflect immediately in the customer experience.
 */

export type SyncEventType =
  | 'ACCOUNT_UPDATED'
  | 'BALANCE_ADJUSTED'
  | 'COMPLIANCE_UPDATED'
  | 'SUPPORT_UPDATED'
  | 'TRANSFER_COMPLETED'
  | 'NOTIFICATION_CREATED'
  | 'CARD_UPDATED'
  | 'CRYPTO_UPDATED';

export interface SyncEventPayload {
  type: SyncEventType;
  targetCustomerId?: string;
  accountId?: string;
  ticketId?: string;
  summary?: string;
  timestamp: string;
}

const CHANNEL_NAME = 'novara_portal_sync';
const STORAGE_KEY = 'novara_portal_sync_event';
const WINDOW_EVENT = 'novara:sync';

let channel: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!channel) {
    try {
      channel = new BroadcastChannel(CHANNEL_NAME);
    } catch {
      return null;
    }
  }
  return channel;
}

export function emitSyncEvent(
  event: Omit<SyncEventPayload, 'timestamp'>,
): void {
  if (typeof window === 'undefined') return;
  const payload: SyncEventPayload = {
    ...event,
    timestamp: new Date().toISOString(),
  };

  // Same-tab notification
  window.dispatchEvent(new CustomEvent<SyncEventPayload>(WINDOW_EVENT, { detail: payload }));

  // Cross-tab BroadcastChannel
  const ch = getChannel();
  if (ch) {
    try {
      ch.postMessage(payload);
    } catch {
      // Non-fatal in sandboxed iframes
    }
  }

  // Storage fallback for tabs without BroadcastChannel
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Non-fatal
  }
}

export function subscribeSyncEvents(
  handler: (event: SyncEventPayload) => void,
): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const onWindowEvent = (e: Event) => {
    const custom = e as CustomEvent<SyncEventPayload>;
    if (custom.detail?.type) {
      handler(custom.detail);
    }
  };

  const onMessage = (e: MessageEvent<SyncEventPayload>) => {
    if (e.data?.type) {
      handler(e.data);
    }
  };

  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY && e.newValue) {
      try {
        const parsed = JSON.parse(e.newValue) as SyncEventPayload;
        if (parsed?.type) {
          handler(parsed);
        }
      } catch {
        // Ignore malformed payloads
      }
    }
  };

  window.addEventListener(WINDOW_EVENT, onWindowEvent);
  window.addEventListener('storage', onStorage);

  const ch = getChannel();
  ch?.addEventListener('message', onMessage);

  return () => {
    window.removeEventListener(WINDOW_EVENT, onWindowEvent);
    window.removeEventListener('storage', onStorage);
    ch?.removeEventListener('message', onMessage);
  };
}
