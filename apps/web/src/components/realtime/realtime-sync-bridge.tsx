'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useAuth } from '@/contexts/auth-context';

const SCOPE_TO_QUERY_KEYS: Record<string, string[][]> = {
  dashboard: [['dashboard']],
  sales: [['sales'], ['today-sales'], ['pos-today-summary']],
  'today-sales': [['today-sales'], ['pos-today-summary'], ['sales']],
  inventory: [['inventory'], ['products']],
  products: [['products'], ['inventory']],
  customers: [['customers']],
  expenses: [['expenses'], ['dashboard']],
  reports: [
    ['reports'],
    ['reports-overview'],
    ['reports-pl'],
    ['reports-tax'],
    ['reports-dead-stock'],
    ['reports-cashiers'],
    ['reports-shifts'],
  ],
  shift: [['current-shift'], ['current-register-shift'], ['register-shifts'], ['today-sales'], ['pos-today-summary']],
  subscription: [['subscription'], ['subscription-payment-accounts']],
  'super-admin': [
    ['super-admin-overview'],
    ['super-admin-payment-requests'],
    ['super-admin-payment-accounts'],
    ['super-admin-payment-settings'],
    ['super-admin-dharix-managers'],
    ['audit-logs'],
  ],
  audit: [['audit-logs']],
  notifications: [['notifications']],
  stores: [['stores'], ['store-staff-ids']],
  settings: [['settings'], ['business'], ['pos-settings'], ['stores']],
  'tax-rules': [['tax-rules'], ['pos-tax-rules']],
  pos: [['pos-settings'], ['pos-tax-rules'], ['products'], ['pos-customers']],
  employees: [['employees'], ['staff-profiles'], ['store-staff-ids']],
  users: [['users'], ['seat-usage'], ['store-staff-ids']],
};

export function RealtimeSyncBridge() {
  const { user, isAuthenticated, refetch } = useAuth();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isAuthenticated || typeof window === 'undefined') return undefined;

    const token = window.localStorage.getItem('dharix-access-token');
    if (!token) return undefined;

    const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';
    const streamUrl = `${apiBase}/events/stream?token=${encodeURIComponent(token)}`;
    let es: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const forceSessionReplacedLogout = () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      es?.close();
      // Preserve IndexedDB / Dexie offline POS queue — clear only auth session caches
      window.localStorage.removeItem('dharix-access-token');
      window.localStorage.removeItem('dharix-refresh-token');
      window.localStorage.removeItem('dharix-user');
      window.localStorage.removeItem('dharix-active-store-id');
      queryClient.clear();
      void fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
      window.location.href = '/login?reason=session_replaced';
    };

    const handleScopes = (scopes: string[]) => {
      const seen = new Set<string>();
      for (const scope of scopes) {
        if (scope === 'auth-me') {
          void refetch();
          continue;
        }
        const keys = SCOPE_TO_QUERY_KEYS[scope] ?? [[scope]];
        for (const key of keys) {
          const sig = key.join(':');
          if (!seen.has(sig)) {
            seen.add(sig);
            void queryClient.invalidateQueries({ queryKey: key });
          }
        }
      }
    };

    const connect = () => {
      if (disposed) return;
      try {
        es = new EventSource(streamUrl);

        // Instant push logout when another browser/device signs into this same account
        es.addEventListener('session:revoked', (rawEvent) => {
          try {
            const parsed = JSON.parse((rawEvent as MessageEvent).data) as {
              userId?: string;
              revokedSessionId?: string;
              activeSessionId?: string;
            };
            if (parsed.userId && user?.id && parsed.userId !== user.id) return;
            if (parsed.activeSessionId && user?.sessionId && parsed.activeSessionId === user.sessionId) {
              return;
            }
            forceSessionReplacedLogout();
          } catch {
            forceSessionReplacedLogout();
          }
        });

        es.addEventListener('dharix-update', (rawEvent) => {
          try {
            const parsed = JSON.parse((rawEvent as MessageEvent).data) as {
              type?: string;
              scopes?: string[];
            };
            if (Array.isArray(parsed.scopes) && parsed.scopes.length > 0) {
              handleScopes(parsed.scopes);
            }
          } catch {
            // Ignore malformed event payloads
          }
        });

        es.onerror = () => {
          es?.close();
          es = null;
          if (!disposed) {
            reconnectTimer = setTimeout(connect, 4000);
          }
        };
      } catch {
        // Fallback to window focus invalidation
      }
    };

    connect();

    const onFocus = () => {
      void queryClient.invalidateQueries({ refetchType: 'active' });
    };
    window.addEventListener('focus', onFocus);

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      es?.close();
      window.removeEventListener('focus', onFocus);
    };
  }, [isAuthenticated, user?.id, user?.sessionId, queryClient, refetch]);

  return null;
}
