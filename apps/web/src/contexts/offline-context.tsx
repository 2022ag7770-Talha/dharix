'use client';

import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { SyncOperation } from '@/lib/offline-db';
import { syncService, type EnqueueOperationInput, type SyncStatus } from '@/lib/sync';

interface OfflineContextValue {
  isOnline: boolean;
  syncStatus: SyncStatus;
  pendingCount: number;
  pendingItems: SyncOperation[];
  recentSynced: SyncOperation[];
  enqueue: (operation: EnqueueOperationInput) => Promise<{ clientTransactionId: string; offlineReceiptNumber: string }>;
  processQueue: () => Promise<void>;
  refreshSnapshot: () => Promise<void>;
  clearCompleted: () => Promise<void>;
}

const OfflineContext = createContext<OfflineContextValue | undefined>(undefined);

export function OfflineProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [isOnline, setIsOnline] = useState(true);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [pendingCount, setPendingCount] = useState(0);
  const [pendingItems, setPendingItems] = useState<SyncOperation[]>([]);
  const [recentSynced, setRecentSynced] = useState<SyncOperation[]>([]);

  const refreshSnapshot = useCallback(async () => {
    try {
      const snap = await syncService.getQueueSnapshot();
      setPendingItems(snap.pending);
      setRecentSynced(snap.recentSynced);
      setPendingCount(snap.pending.length);
    } catch {
      // Ignore IndexedDB unavailability during SSR
    }
  }, []);

  const processQueue = useCallback(async () => {
    const res = await syncService.processQueue();
    await refreshSnapshot();
    if (res && (res.syncedCount > 0 || res.conflictCount > 0)) {
      await queryClient.invalidateQueries();
    }
  }, [queryClient, refreshSnapshot]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void processQueue();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    setIsOnline(navigator.onLine);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const unsubscribeStatus = syncService.onStatusChange((status) => {
      setSyncStatus(status);
    });
    const unsubscribeQueue = syncService.onQueueChange(() => {
      void refreshSnapshot();
    });

    void refreshSnapshot().then(() => {
      if (navigator.onLine) {
        void processQueue();
      }
    });

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      unsubscribeStatus();
      unsubscribeQueue();
    };
  }, [processQueue, refreshSnapshot]);

  const enqueue = useCallback(
    async (operation: EnqueueOperationInput) => {
      const ids = await syncService.enqueue(operation);
      await refreshSnapshot();
      return ids;
    },
    [refreshSnapshot],
  );

  const clearCompleted = useCallback(async () => {
    await syncService.clearCompleted();
    await refreshSnapshot();
  }, [refreshSnapshot]);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      const handleMessage = (event: MessageEvent) => {
        if (event.data?.type === 'SYNC_TRIGGERED') {
          void processQueue();
        }
      };

      navigator.serviceWorker.addEventListener('message', handleMessage);
      return () => navigator.serviceWorker.removeEventListener('message', handleMessage);
    }
  }, [processQueue]);

  return (
    <OfflineContext.Provider
      value={{
        isOnline,
        syncStatus,
        pendingCount,
        pendingItems,
        recentSynced,
        enqueue,
        processQueue,
        refreshSnapshot,
        clearCompleted,
      }}
    >
      {children}
    </OfflineContext.Provider>
  );
}

export function useOffline() {
  const context = useContext(OfflineContext);
  if (context === undefined) {
    throw new Error('useOffline must be used within an OfflineProvider');
  }
  return context;
}
