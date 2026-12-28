import Dexie, { type Table } from 'dexie';

export type SyncOperationStatus = 'pending' | 'syncing' | 'completed' | 'failed';

export interface SyncOperation {
  id?: number;
  operationId: string;
  clientTransactionId: string;
  offlineReceiptNumber?: string;
  businessId: string;
  entityType: string;
  entityId: string;
  operation: 'create' | 'update' | 'delete';
  payload: unknown;
  status: SyncOperationStatus;
  createdAt: Date;
  syncedAt?: Date;
  serverId?: string;
  serverReceiptNumber?: string;
  conflictCount?: number;
  retryCount: number;
  lastError?: string;
}

export interface OfflineProduct {
  id: string;
  businessId: string;
  departmentId?: string | null;
  collectionId?: string | null;
  subcategoryId?: string | null;
  categoryId?: string | null;
  sku: string;
  name: string;
  description?: string;
  barcode?: string;
  costPrice: number;
  salePrice: number;
  stockQuantity: number;
  stockAlertLevel: number;
  unit: string;
  isActive: boolean;
  updatedAt: Date;
}

export interface OfflineCustomer {
  id: string;
  businessId: string;
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  creditLimit?: number;
  outstandingBalance: number;
  isActive: boolean;
  updatedAt: Date;
}

export interface OfflineSale {
  id: string;
  clientTransactionId?: string;
  offlineReceiptNumber?: string;
  businessId: string;
  customerId?: string;
  shiftId?: string;
  creditedSalespersonId?: string;
  soldByUserId?: string;
  approvedByUserId?: string;
  overrideReason?: string;
  couponCode?: string;
  couponDiscountPkr?: number;
  loyaltyPointsRedeemed?: number;
  loyaltyDiscountPkr?: number;
  giftCardRedemptions?: Array<{ cardCode: string; amountPkr?: number }>;
  saleNumber: string;
  subtotal: number;
  discount: number;
  total: number;
  amountPaid: number;
  outstanding: number;
  paymentMethod: string;
  status: string;
  items: OfflineSaleItem[];
  createdAt: Date;
}

export interface OfflineSaleItem {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPrice: number;
  unitCost: number;
  lineTotal: number;
  serialNumbers?: string[];
  capturedSerials?: string[];
}

export interface OfflineCategory {
  id: string;
  businessId: string;
  name: string;
  slug: string;
  description?: string;
  isActive: boolean;
  updatedAt: Date;
}

export class DharixOfflineDatabase extends Dexie {
  products!: Table<OfflineProduct, string>;
  customers!: Table<OfflineCustomer, string>;
  categories!: Table<OfflineCategory, string>;
  sales!: Table<OfflineSale, string>;
  syncQueue!: Table<SyncOperation, number>;

  constructor() {
    super('dharx-offline');
    this.version(1).stores({
      products: 'id, businessId, sku, updatedAt',
      customers: 'id, businessId, updatedAt',
      categories: 'id, businessId, slug, updatedAt',
      sales: 'id, businessId, createdAt',
      syncQueue: '++id, operationId, businessId, entityType, status, createdAt',
    });
    this.version(2).stores({
      products: 'id, businessId, sku, updatedAt',
      customers: 'id, businessId, updatedAt',
      categories: 'id, businessId, slug, updatedAt',
      sales: 'id, businessId, createdAt',
      syncQueue: '++id, operationId, clientTransactionId, businessId, entityType, status, createdAt, syncedAt',
    });
  }
}

export const offlineDb = new DharixOfflineDatabase();
