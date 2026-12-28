import { api } from './api';
import { offlineDb, type SyncOperation } from './offline-db';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

export type EnqueueOperationInput = Omit<
  SyncOperation,
  'id' | 'status' | 'createdAt' | 'retryCount' | 'clientTransactionId'
> & {
  clientTransactionId?: string;
};

type BatchItemResponse = {
  clientTransactionId: string;
  offlineReceiptNumber?: string | null;
  entityType: string;
  status: 'synced' | 'duplicate_ignored' | 'rejected' | 'failed';
  serverId?: string | null;
  serverReceiptNumber?: string | null;
  conflicts: Array<{ id?: string; conflictType: string; summary: string }>;
  error?: string;
};

type BatchResponse = {
  processedCount: number;
  syncedCount: number;
  duplicateCount: number;
  conflictCount: number;
  failedCount: number;
  results: BatchItemResponse[];
};

export function generateClientTransactionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function generateOfflineReceiptNumber(prefix = 'REG1'): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || 'REG1';
  return `OFF-${cleanPrefix}-${Math.floor(Date.now() / 1000)}`;
}

export class SyncService {
  private statusListeners: Set<(status: SyncStatus) => void> = new Set();
  private queueListeners: Set<() => void> = new Set();
  private currentStatus: SyncStatus = 'idle';

  async enqueue(operation: EnqueueOperationInput): Promise<{ clientTransactionId: string; offlineReceiptNumber: string }> {
    const clientTransactionId = operation.clientTransactionId || generateClientTransactionId();
    const offlineReceiptNumber = operation.offlineReceiptNumber || generateOfflineReceiptNumber('REG1');

    await offlineDb.syncQueue.add({
      ...operation,
      clientTransactionId,
      offlineReceiptNumber,
      status: 'pending',
      createdAt: new Date(),
      retryCount: 0,
    });

    this.notifyQueueChanged();

    if (typeof navigator !== 'undefined' && navigator.onLine) {
      void this.processQueue();
    }

    return { clientTransactionId, offlineReceiptNumber };
  }

  async processQueue(): Promise<BatchResponse | null> {
    if (this.currentStatus === 'syncing') return null;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return null;
    }

    const pending = await offlineDb.syncQueue
      .where('status')
      .anyOf(['pending', 'failed'])
      .sortBy('createdAt');

    if (pending.length === 0) {
      this.notifyStatus('synced');
      return null;
    }

    this.notifyStatus('syncing');

    try {
      const batchOps = pending.map((op) => ({
        clientTransactionId: op.clientTransactionId || op.operationId || generateClientTransactionId(),
        offlineReceiptNumber: op.offlineReceiptNumber,
        entityType: op.entityType,
        clientCreatedAt:
          op.createdAt instanceof Date ? op.createdAt.toISOString() : new Date(op.createdAt).toISOString(),
        payload:
          typeof op.payload === 'object' && op.payload !== null
            ? (op.payload as Record<string, unknown>)
            : {},
      }));

      const { data } = await api.post<BatchResponse>('/sync/batch', { operations: batchOps });
      const resultMap = new Map(data.results.map((r) => [r.clientTransactionId, r]));

      for (let i = 0; i < pending.length; i++) {
        const op = pending[i]!;
        const txId = batchOps[i]!.clientTransactionId;
        const itemRes = resultMap.get(txId);
        if (!itemRes) continue;

        if (itemRes.status === 'synced' || itemRes.status === 'duplicate_ignored') {
          await offlineDb.syncQueue.update(op.id!, {
            clientTransactionId: txId,
            status: 'completed',
            syncedAt: new Date(),
            serverId: itemRes.serverId ?? undefined,
            serverReceiptNumber: itemRes.serverReceiptNumber ?? undefined,
            conflictCount: itemRes.conflicts?.length ?? 0,
            lastError: undefined,
          });
        } else {
          await offlineDb.syncQueue.update(op.id!, {
            clientTransactionId: txId,
            status: 'failed',
            retryCount: (op.retryCount ?? 0) + 1,
            lastError: itemRes.error || 'Sync rejected by server',
          });
        }
      }

      const remaining = await this.getPendingCount();
      this.notifyStatus(remaining === 0 ? 'synced' : 'error');
      this.notifyQueueChanged();
      return data;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error during batch sync';
      for (const op of pending) {
        await offlineDb.syncQueue.update(op.id!, {
          status: 'failed',
          retryCount: (op.retryCount ?? 0) + 1,
          lastError: msg,
        });
      }
      this.notifyStatus('error');
      this.notifyQueueChanged();
      return null;
    }
  }

  getStatus(): SyncStatus {
    return this.currentStatus;
  }

  onStatusChange(listener: (status: SyncStatus) => void) {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  onQueueChange(listener: () => void) {
    this.queueListeners.add(listener);
    return () => this.queueListeners.delete(listener);
  }

  private notifyStatus(status: SyncStatus) {
    this.currentStatus = status;
    this.statusListeners.forEach((listener) => listener(status));
  }

  private notifyQueueChanged() {
    this.queueListeners.forEach((listener) => listener());
  }

  async getPendingCount(): Promise<number> {
    return offlineDb.syncQueue.where('status').anyOf(['pending', 'failed']).count();
  }

  async getQueueSnapshot(): Promise<{ pending: SyncOperation[]; recentSynced: SyncOperation[] }> {
    const [pending, completed] = await Promise.all([
      offlineDb.syncQueue.where('status').anyOf(['pending', 'failed', 'syncing']).sortBy('createdAt'),
      offlineDb.syncQueue.where('status').equals('completed').reverse().sortBy('syncedAt'),
    ]);
    return {
      pending,
      recentSynced: completed.slice(0, 20),
    };
  }

  async clearCompleted() {
    await offlineDb.syncQueue.where('status').equals('completed').delete();
    this.notifyQueueChanged();
  }
}

export const syncService = new SyncService();
