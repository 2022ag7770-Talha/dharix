import { api } from './api';

export type Business = {
  id: string;
  name: string;
  slug?: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  currency?: string;
  timezone?: string;
  ntn?: string | null;
  strn?: string | null;
  fbrPosId?: string | null;
  fbrApiUrl?: string | null;
  fbrToken?: string | null;
  defaultTaxRate?: number | string | null;
  isFbrEnabled?: boolean;
  maxSalespersonDiscountPercent?: number | string | null;
  requireManagerPinForReturns?: boolean;
  blindShiftClose?: boolean;
};
export type Category = { id: string; name: string; description?: string | null };
export type SubcategoryRecord = {
  id: string;
  companyId: string;
  departmentId: string;
  collectionId?: string | null;
  name: string;
  isActive: boolean;
  _count?: { products?: number };
};
export type CollectionRecord = {
  id: string;
  companyId: string;
  departmentId: string;
  name: string;
  code: string;
  isActive: boolean;
  subcategories?: SubcategoryRecord[];
  _count?: { products?: number };
};
export type DepartmentRecord = {
  id: string;
  companyId: string;
  name: string;
  code: string;
  isActive: boolean;
  collections: CollectionRecord[];
  subcategories?: SubcategoryRecord[];
  _count?: { products?: number; collections?: number };
};
export type CatalogHierarchyResponse = {
  departments: DepartmentRecord[];
};
export type BulkImportRowPayload = {
  name: string;
  department: string;
  collection: string;
  subcategory?: string;
  salePrice: number;
  costPrice?: number;
  sku?: string;
  barcode?: string;
  taxRate?: number;
  requiresSerial?: boolean;
  openingStock?: number;
  description?: string;
  unit?: string;
};
export type BulkImportResult = {
  importedCount: number;
  updatedCount: number;
  skippedCount: number;
  createdDepartments: number;
  createdCollections: number;
  createdSubcategories: number;
  errors: Array<{ rowNumber: number; message: string }>;
};
export type ProductVariantRecord = {
  id: string;
  productId: string;
  name: string;
  size?: string | null;
  color?: string | null;
  pack?: string | null;
  sku: string;
  barcode?: string | null;
  costPrice?: string | number | null;
  salePrice?: string | number | null;
  stockQuantity: number;
  isActive: boolean;
};
export type ProductSerialRecord = {
  id: string;
  productId: string;
  serialNumber: string;
  status: 'IN_STOCK' | 'IN_TRANSIT' | 'SOLD' | 'RETURNED' | 'DEFECTIVE' | 'DISCREPANCY_MISSING' | string;
  saleItemId?: string | null;
  warrantyMonths: number;
  notes?: string | null;
  createdAt: string;
};
export type Product = {
  id: string;
  name: string;
  sku: string;
  barcode?: string | null;
  costPrice?: string | number;
  salePrice: string | number;
  stockQuantity: number;
  stockAlertLevel: number;
  unit: string;
  taxRate?: string | number | null;
  pctCode?: string | null;
  trackSerials?: boolean;
  requiresSerial?: boolean;
  serialLabel?: string | null;
  categoryId?: string | null;
  category?: Category | null;
  departmentId?: string | null;
  department?: { id: string; name: string; code: string } | null;
  collectionId?: string | null;
  collection?: { id: string; name: string; code: string; departmentId?: string } | null;
  subcategoryId?: string | null;
  subcategory?: { id: string; name: string; collectionId?: string | null; departmentId?: string } | null;
  variants?: ProductVariantRecord[];
  serials?: ProductSerialRecord[];
  isActive: boolean;
};
export type Customer = {
  id: string;
  name: string;
  phone?: string | null;
  whatsappNumber?: string | null;
  email?: string | null;
  address?: string | null;
  customerType?: 'WALK_IN' | 'REGULAR' | 'KHATA' | string;
  creditLimit?: string | number | null;
  outstandingBalance: string | number;
  currentBalance?: string | number;
  lastPaymentDate?: string | null;
  notes?: string | null;
  loyaltyPointsBalance?: number;
  lifetimePointsEarned?: number;
  loyaltyTier?: 'BRONZE' | 'SILVER' | 'GOLD' | string;
  isActive: boolean;
};

export type LoyaltyProgramConfigRecord = {
  id: string;
  companyId: string;
  isEnabled: boolean;
  earnSpendUnitPkr: number;
  earnPointsPerUnit: number;
  redeemPointValuePkr: number;
  minPointsToRedeem: number;
  maxRedeemPercentOfBill: number;
  excludeTaxFromPointsCalc: boolean;
  allowPointsOnKhataCredit: boolean;
  silverTierPoints: number;
  goldTierPoints: number;
};

export type LoyaltySummaryRecord = {
  totalActivePointsIssued: number;
  lifetimePointsEarned: number;
  pointsRedeemedThisMonth: number;
  pointsRedeemedValuePkr: number;
  activeCouponsCount: number;
  couponDrivenSalesPkr: number;
  totalCouponDiscountPkr: number;
  activeGiftCardsCount: number;
  totalGiftCardLiabilityPkr: number;
  config: LoyaltyProgramConfigRecord;
};

export type LoyaltyLedgerEntryRecord = {
  id: string;
  companyId: string;
  storeId?: string | null;
  customerId: string;
  saleId?: string | null;
  saleReturnId?: string | null;
  entryType:
    | 'EARNED_ON_SALE'
    | 'REDEEMED_AT_POS'
    | 'CLAWBACK_ON_RETURN'
    | 'RESTORED_ON_RETURN'
    | 'MANUAL_ADJUSTMENT'
    | string;
  pointsDelta: number;
  balanceAfter: number;
  notes?: string | null;
  createdAt: string;
  store?: { id: string; name: string; city: string } | null;
  sale?: { id: string; saleNumber: string; total: string | number } | null;
  saleReturn?: { id: string; returnReceiptNumber: string } | null;
};

export type CustomerLoyaltyDetailResponse = {
  customer: {
    id: string;
    name: string;
    phone?: string | null;
    loyaltyPointsBalance: number;
    lifetimePointsEarned: number;
    loyaltyTier: string;
  };
  redeemValuePkr: number;
  config: LoyaltyProgramConfigRecord;
  entries: LoyaltyLedgerEntryRecord[];
};

export type PromoCouponRecord = {
  id: string;
  companyId: string;
  code: string;
  title: string;
  discountType: 'PERCENTAGE' | 'FIXED_AMOUNT' | string;
  discountValue: number;
  minCartSubtotalPkr: number;
  maxDiscountCapPkr?: number | null;
  applicableDepartmentId?: string | null;
  applicableDepartment?: { id: string; name: string } | null;
  applicableCollectionId?: string | null;
  applicableCollection?: { id: string; name: string } | null;
  validFrom?: string | null;
  validUntil?: string | null;
  totalUsageLimit?: number | null;
  perCustomerLimit: number;
  timesUsed: number;
  isActive: boolean;
  createdAt: string;
  _count?: { redemptions: number };
};

export type ValidateCouponResult = {
  valid: boolean;
  coupon: {
    id: string;
    code: string;
    title: string;
    discountType: string;
    discountValue: number;
    maxDiscountCapPkr?: number | null;
    applicableDepartmentName?: string | null;
    applicableCollectionName?: string | null;
  };
  eligibleSubtotalPkr: number;
  discountAmountPkr: number;
};

export type GiftCardTransactionRecord = {
  id: string;
  giftCardId: string;
  storeId?: string | null;
  saleId?: string | null;
  saleReturnId?: string | null;
  type: 'ISSUED' | 'REDEEMED' | 'REFUND_CREDIT' | 'VOIDED' | string;
  paymentMethod?: string | null;
  amountPkr: number;
  balanceAfterPkr: number;
  notes?: string | null;
  createdAt: string;
  store?: { id: string; name: string; displayName?: string | null } | null;
  sale?: { id: string; saleNumber: string } | null;
  saleReturn?: { id: string; returnReceiptNumber: string } | null;
};

export type GiftCardRecord = {
  id: string;
  companyId: string;
  issuedStoreId?: string | null;
  cardCode: string;
  initialBalancePkr: number;
  currentBalancePkr: number;
  purchaserCustomerId?: string | null;
  recipientName?: string | null;
  recipientPhone?: string | null;
  expiresAt?: string | null;
  status: 'ACTIVE' | 'DEPLETED' | 'EXPIRED' | 'VOIDED' | string;
  createdAt: string;
  isRedeemable?: boolean;
  shiftLinked?: boolean;
  issuedStore?: { id: string; name: string; displayName?: string | null; city: string; phone?: string | null } | null;
  issuedBy?: { id: string; name: string } | null;
  purchaserCustomer?: { id: string; name: string; phone?: string | null } | null;
  transactions?: GiftCardTransactionRecord[];
  _count?: { transactions: number };
};

export type KhataSummaryResult = {
  totalKhataReceivable: number;
  debtorsCount: number;
  overLimitCount: number;
  collectedToday: number;
  totalCustomers: number;
};

export type CustomerLedgerEntryRecord = {
  id: string;
  type: string;
  entryType?: string;
  referenceId?: string | null;
  referenceNumber?: string | null;
  amount: number | string;
  debitAmount?: number;
  creditAmount?: number;
  balanceAfter: number | string;
  runningBalance?: number;
  paymentMethod?: string | null;
  notes?: string | null;
  createdAt: string;
  store?: { id: string; name: string; city: string } | null;
  recordedBy?: { id: string; name: string } | null;
};

export type CustomerLedgerPageResult = PageResult<CustomerLedgerEntryRecord> & {
  openingBalanceForPeriod?: number;
  periodDebits?: number;
  periodCredits?: number;
};

export type KhataPaymentVoucherResult = {
  voucherNumber: string;
  entry: CustomerLedgerEntryRecord;
  customer: {
    id: string;
    name: string;
    phone?: string | null;
    whatsappNumber?: string | null;
    creditLimit?: number | null;
  };
  previousBalance: number;
  amountPaid: number;
  remainingBalance: number;
  paymentMethod: string;
  shiftLinked: boolean;
  shiftId?: string | null;
  paidAt: string;
};
export type InventoryItem = {
  id: string;
  onHand: number;
  available: number;
  reserved: number;
  inTransitInQty?: number;
  lowStockThreshold?: number;
  preferredReorderQty?: number;
  product: Product;
};

export type NotificationPreferenceRecord = {
  id: string;
  companyId: string;
  storeId: string;
  ownerWhatsAppNumber?: string | null;
  ownerAlertEmail?: string | null;
  dailyClosingAutoTriggerOnZReport: boolean;
  dailyClosingScheduledTime: string;
  includeStaffCommissionsInClosing: boolean;
  lowStockAlertEnabled: boolean;
  lowStockNotifyFrequency: 'INSTANT_ON_SALE' | 'DAILY_DIGEST' | string;
  trialExpiryRemindersEnabled: boolean;
  webhookUrl?: string | null;
};

export type SystemNotificationRecord = {
  id: string;
  companyId: string;
  storeId?: string | null;
  targetRole: string;
  category:
    | 'DAILY_CLOSING_SUMMARY'
    | 'LOW_STOCK_ALERT'
    | 'TRIAL_EXPIRY_REMINDER'
    | 'SYNC_CONFLICT'
    | 'TRANSFER_ARRIVAL'
    | string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL' | string;
  title: string;
  messageBody: string;
  formattedWhatsAppText?: string | null;
  actionUrl?: string | null;
  metadataJson?: Record<string, unknown> | null;
  isRead: boolean;
  deliveryChannelStatus: string;
  createdAt: string;
  store?: { id: string; name: string; displayName?: string | null; city: string } | null;
  company?: { id: string; name: string } | null;
};

export type NotificationListResponse = {
  unreadCount: number;
  ownerWhatsAppNumber: string | null;
  notifications: SystemNotificationRecord[];
  restrictedForRole: boolean;
};

export type StockTransferStoreMeta = {
  id: string;
  name: string;
  displayName?: string | null;
  city: string;
  address?: string | null;
  phone?: string | null;
  registerNumber?: string | null;
};

export type StockTransferItemRecord = {
  id: string;
  stockTransferId: string;
  productId: string;
  destinationProductId?: string | null;
  dispatchedQty: number;
  receivedQty: number;
  missingOrDamagedQty: number;
  unitCost: number;
  dispatchedSerials: string[];
  receivedSerials: string[];
  product: {
    id: string;
    name: string;
    sku: string;
    barcode?: string | null;
    unit: string;
    requiresSerial: boolean;
    trackSerials: boolean;
    serialLabel?: string | null;
  };
};

export type StockTransferRecord = {
  id: string;
  companyId: string;
  transferNumber: string;
  fromStoreId: string;
  toStoreId: string;
  status:
    | 'DRAFT'
    | 'IN_TRANSIT'
    | 'PARTIALLY_RECEIVED'
    | 'COMPLETED'
    | 'DISCREPANCY_HOLD'
    | 'CANCELLED'
    | string;
  courierOrDriverName?: string | null;
  trackingOrVehicleRef?: string | null;
  dispatchedByUserId: string;
  dispatchedAt?: string | null;
  receivedByUserId?: string | null;
  receivedAt?: string | null;
  totalCostValuation: number;
  notes?: string | null;
  discrepancyNotes?: string | null;
  createdAt: string;
  fromStore: StockTransferStoreMeta;
  toStore: StockTransferStoreMeta;
  dispatchedBy?: { id: string; name: string; email: string } | null;
  receivedBy?: { id: string; name: string; email: string } | null;
  items: StockTransferItemRecord[];
};

export type StockTransferListResponse = {
  multiBranchEligible: boolean;
  planTier: string;
  activeStoreId: string | null;
  incomingInTransitCount: number;
  discrepancyCount: number;
  totalInTransitValuation: number;
  stores: StockTransferStoreMeta[];
  transfers: StockTransferRecord[];
};

export type BranchCatalogTransferItem = {
  id: string;
  name: string;
  sku: string;
  barcode?: string | null;
  unit: string;
  costPrice: number;
  salePrice: number;
  availableStock: number;
  inTransitInQty: number;
  requiresSerial: boolean;
  serialLabel: string;
  departmentName?: string | null;
  collectionName?: string | null;
  availableSerials: string[];
};
export type InventoryMovement = { id: string; type: string; quantity: number; reason?: string | null; createdAt: string; inventory: { product: { name: string } }; createdBy?: { id: string; name: string; email: string } | null };
export type PageResult<T> = { items: T[]; page: number; limit: number; total: number; totalPages: number };
export type SaleItemRecord = {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  pctCode?: string | null;
  quantity: number;
  returnedQuantity?: number;
  unitPrice: string | number;
  unitCost: string | number;
  taxRate?: string | number;
  taxAmount?: string | number;
  lineTotal: string | number;
  serialNumber?: string | null;
  serialNumbers?: string[];
};
export type Sale = {
  id: string;
  saleNumber: string;
  shiftId?: string | null;
  approvedByUserId?: string | null;
  overrideReason?: string | null;
  approvedBy?: { id: string; name: string; email: string } | null;
  subtotal?: string | number;
  discount?: string | number;
  couponCode?: string | null;
  couponDiscountPkr?: string | number | null;
  loyaltyPointsRedeemed?: number | null;
  loyaltyDiscountPkr?: string | number | null;
  loyaltyPointsEarned?: number | null;
  giftCardAmountPkr?: string | number | null;
  taxAmount?: string | number;
  total: string | number;
  amountPaid: string | number;
  outstanding: string | number;
  changeDue?: string | number;
  paymentMethod: string;
  status: string;
  fbrInvoiceNumber?: string | null;
  fbrQrData?: string | null;
  fbrStatus?: string | null;
  fbrSyncStatus?: 'NOT_APPLICABLE' | 'SYNCED' | 'FISCALIZED_LOCAL' | 'PENDING_RETRY' | 'FAILED' | string;
  fbrError?: string | null;
  fbrSyncedAt?: string | null;
  createdAt: string;
  business?: {
    name: string;
    phone?: string | null;
    address?: string | null;
    ntn?: string | null;
    strn?: string | null;
    fbrPosId?: string | null;
    defaultTaxRate?: number | string | null;
    isFbrEnabled?: boolean;
  } | null;
  customer?: {
    id?: string;
    name: string;
    phone?: string | null;
    whatsappNumber?: string | null;
    outstandingBalance?: string | number;
    currentBalance?: string | number;
    creditLimit?: string | number | null;
  } | null;
  createdBy?: { id: string; name: string; email: string } | null;
  items?: SaleItemRecord[];
  payments?: { id: string; amount: string | number; method: string; reference?: string | null }[];
};
export type ExpenseCategoryRecord = {
  id: string;
  name: string;
  isSystem: boolean;
  isActive: boolean;
};

export type Expense = {
  id: string;
  category: string;
  categoryId?: string | null;
  title?: string | null;
  description: string;
  amount: string | number;
  taxAmount?: string | number;
  paymentMethod?: string;
  vendorName?: string | null;
  referenceNumber?: string | null;
  shiftId?: string | null;
  isRecurringMonthly?: boolean;
  expenseDate: string;
  notes?: string | null;
  store?: { id: string; name: string; city: string } | null;
  recordedBy?: { id: string; name: string } | null;
};

export type ExpenseSummaryResult = {
  totalExpenses: number;
  paidFromRegisterCash: number;
  paidViaBankDigital: number;
  totalInputGst: number;
  highestCategory: { name: string; amount: number } | null;
  count: number;
};

export type ProfitAndLossResult = {
  grossSalesRevenue: number;
  salesDiscounts: number;
  customerReturns: number;
  netSalesRevenue: number;
  cogs: number;
  grossProfit: number;
  grossMarginPercent: number;
  totalOperatingExpenses: number;
  totalInputGst: number;
  operatingExpensesByCategory: Array<{ category: string; amount: number }>;
  netOperatingProfit: number;
  netMarginPercent: number;
  totalGstCollected: number;
  invoiceCount: number;
  returnCount: number;
  dailyTrend: Array<{
    date: string;
    netRevenue: number;
    cogs: number;
    expenses: number;
    netProfit: number;
  }>;
  planTier: string;
};

export type FbrGstSummaryResult = {
  businessTaxProfile?: {
    name: string;
    ntn?: string | null;
    strn?: string | null;
    fbrPosId?: string | null;
    address?: string | null;
    phone?: string | null;
  } | null;
  slabs: Array<{
    taxRate: number;
    slabLabel: string;
    invoiceCount: number;
    taxableSalesValue: number;
    outputGstCollected: number;
    returnedTaxableValue: number;
    gstReversedOnReturns: number;
    netTaxableSales: number;
    netOutputGst: number;
  }>;
  totals: {
    totalTaxableSales: number;
    totalOutputGst: number;
    totalGstReversed: number;
    netOutputGst: number;
    inputGstClaimable: number;
    netFbrGstPayable: number;
  };
  fbrFiscalizedCount: number;
  fbrPendingRetryCount: number;
  invoices: Array<{
    saleId: string;
    saleNumber: string;
    fbrInvoiceNumber: string | null;
    fbrSyncStatus: string;
    date: string;
    customerName: string;
    taxableValue: number;
    taxRate: number;
    taxAmount: number;
    total: number;
  }>;
  planTier: string;
};
export type RoleRecord = { id: string; name: string; description?: string | null; isSystem?: boolean; permissions: Record<string, boolean> };
export type MembershipRecord = {
  id: string;
  user: { id: string; email: string; name: string; createdAt: string };
  role: RoleRecord;
  storeUser?: {
    id: string;
    role: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON';
    storeId: string | null;
    store?: { id: string; name: string; city: string } | null;
    hasPin?: boolean;
  } | null;
};
export type SeatUsageRecord = {
  planTier: 'TRIAL' | 'BASIC' | 'PRO' | 'ENTERPRISE';
  maxUsersPerStore: number | null;
  activeSeats: number;
  isSeatLimitReached: boolean;
  storeId: string | null;
  storeName: string | null;
};
export type StoreRecord = {
  id: string;
  companyId: string;
  name: string;
  city: string;
  address?: string | null;
  phone?: string | null;
  registerNumber: string;
  isActive: boolean;
  _count?: {
    storeUsers: number;
    products: number;
    sales: number;
  };
};
export type StoresListResponse = {
  company: {
    id: string;
    name: string;
    planTier: 'TRIAL' | 'BASIC' | 'PRO' | 'ENTERPRISE';
    subscriptionStatus: 'TRIALING' | 'ACTIVE' | 'EXPIRED';
    trialEndsAt: string;
    maxStores: number | null;
    maxUsersPerStore: number | null;
  };
  stores: StoreRecord[];
  canAddStore: boolean;
};
export type EmployeeShiftRecord = {
  id: string;
  userId: string;
  user: { id: string; name: string; email: string };
  clockInAt: string;
  clockOutAt?: string | null;
  floorTimeMinutes?: number | null;
  roleSnapshot?: string | null;
  counterName: string;
  notes?: string | null;
  status: 'OPEN' | 'CLOSED' | string;
};
export type CashDrawerSessionRecord = {
  id: string;
  userId: string;
  user: { id: string; name: string; email: string };
  counterName: string;
  openingFloat: string | number;
  expectedCash: string | number;
  actualClosingCash?: string | number | null;
  variance?: string | number | null;
  cashSalesTotal: string | number;
  notes?: string | null;
  status: 'OPEN' | 'CLOSED' | string;
  openedAt: string;
  closedAt?: string | null;
};
export type EmployeesOverviewResult = {
  staff: Array<{
    id: string;
    userId: string;
    user: { id: string; name: string; email: string; lastLoginAt?: string | null };
    role: { id: string; name: string };
  }>;
  activeShifts: EmployeeShiftRecord[];
  shifts: EmployeeShiftRecord[];
  activeDrawer: CashDrawerSessionRecord | null;
  drawers: CashDrawerSessionRecord[];
  stats: {
    totalStaffCount: number;
    activeOnFloorCount: number;
    totalFloorMinutesLogged: number;
    openDrawerStatus: string;
  };
};

export type SupplierRecord = {
  id: string;
  name: string;
  companyName?: string | null;
  contactPerson?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  ntn?: string | null;
  strn?: string | null;
  ntnStrn?: string | null;
  paymentTermsDays?: number;
  payableBalance?: number | string;
  outstandingBalance: number | string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: {
    purchaseOrders: number;
    goodsReceivedNotes?: number;
    ledgerEntries: number;
  };
  purchaseOrders?: Array<{
    id: string;
    orderNumber: string;
    poNumber?: string | null;
    status: string;
    totalAmount: number | string;
    paidAmount: number | string;
    createdAt: string;
    items?: Array<{
      id: string;
      productId: string;
      quantity: number;
      orderedQty?: number;
      receivedQty?: number;
      unitCost: number | string;
      lineTotal: number | string;
      product?: { name: string; sku: string };
    }>;
  }>;
  ledgerEntries?: Array<{
    id: string;
    type: string;
    amount: number | string;
    balanceAfter: number | string;
    referenceId?: string | null;
    notes?: string | null;
    createdAt: string;
  }>;
};

export type PurchaseOrderItemRecord = {
  id: string;
  productId: string;
  orderedQty: number;
  receivedQty: number;
  remainingQty: number;
  unitCost: number;
  lineTotal: number;
  product: {
    id: string;
    name: string;
    sku: string;
    unit?: string;
    costPrice?: number | string;
    salePrice?: number | string;
    requiresSerial?: boolean;
    trackSerials?: boolean;
    serialLabel?: string | null;
  };
};

export type PurchaseOrderRecord = {
  id: string;
  poNumber: string;
  orderNumber: string;
  status: 'DRAFT' | 'ORDERED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED' | string;
  orderDate: string;
  expectedDeliveryDate?: string | null;
  subtotal: number;
  taxAmount: number;
  shippingCost: number;
  totalAmount: number;
  notes?: string | null;
  supplierId: string;
  storeId?: string | null;
  supplier: { id: string; name: string; phone?: string | null; contactPerson?: string | null };
  store?: { id: string; name: string; city: string } | null;
  createdBy?: { id: string; name: string } | null;
  items: PurchaseOrderItemRecord[];
  _count?: { goodsReceivedNotes: number };
};

export type GrnItemRecord = {
  id: string;
  poItemId?: string | null;
  productId: string;
  quantityReceived: number;
  unitCost: number;
  sellingPriceUpdate?: number | null;
  capturedSerials: string[];
  product: {
    id: string;
    name: string;
    sku: string;
    barcode?: string | null;
    salePrice?: number | string;
    unit?: string;
    taxRate?: number | string | null;
    requiresSerial?: boolean;
    serialLabel?: string | null;
  };
};

export type GrnRecord = {
  id: string;
  grnNumber: string;
  supplierInvoiceRef?: string | null;
  receivedAt: string;
  totalReceivedCost: number;
  paymentStatus: 'PAID_CASH' | 'PAID_BANK' | 'CREDIT_PAYABLE' | 'PARTIAL' | string;
  amountPaid: number;
  notes?: string | null;
  supplier: { id: string; name: string; phone?: string | null };
  store?: { id: string; name: string; city: string } | null;
  purchaseOrder?: { id: string; poNumber?: string | null; orderNumber: string; status: string } | null;
  receivedBy?: { id: string; name: string } | null;
  items: GrnItemRecord[];
  _count?: { serials: number };
};

export type RtvItemRecord = {
  id: string;
  productId: string;
  quantityReturned: number;
  unitCost: number;
  lineTotal: number;
  returnedSerials: string[];
  condition: string;
  product: {
    id: string;
    name: string;
    sku: string;
    barcode?: string | null;
    requiresSerial?: boolean;
    serialLabel?: string | null;
  };
};

export type RtvRecord = {
  id: string;
  rtvNumber: string;
  reason: string;
  settlementType: string;
  totalDebitAmount: number;
  status: string;
  notes?: string | null;
  returnedAt: string;
  supplier: { id: string; name: string; companyName?: string | null; phone?: string | null; address?: string | null };
  store?: { id: string; name: string; city: string } | null;
  grn?: { id: string; grnNumber: string } | null;
  returnedBy?: { id: string; name: string; email?: string | null } | null;
  items: RtvItemRecord[];
};

export type ProductSerialInspectorUnit = {
  id: string;
  serialNumber: string;
  status: 'IN_STOCK' | 'SOLD' | 'RETURNED' | 'DEFECTIVE' | string;
  grnNumber: string | null;
  receivedAt: string | null;
  supplierName: string | null;
  saleId: string | null;
  saleNumber: string | null;
  soldAt: string | null;
  storeName: string | null;
  warrantyMonths: number;
  notes: string | null;
  createdAt: string;
};

export type ProductSerialInspectorResult = {
  product: {
    id: string;
    name: string;
    sku: string;
    requiresSerial: boolean;
    serialLabel: string;
    stockQuantity: number;
  };
  counts: {
    total: number;
    inStock: number;
    sold: number;
    returned: number;
    defective: number;
  };
  serials: ProductSerialInspectorUnit[];
};

export type SupplierStats = {
  totalPayables: number;
  activeSuppliersCount: number;
  withPayablesCount: number;
  openPoCount?: number;
  monthlyDeliveriesCount: number;
};

export type DeadStockResult = {
  daysThreshold: number;
  cutoffDate: string;
  stagnantItemCount: number;
  totalTiedUpCapital: number;
  totalRetailValue: number;
  items: Array<{
    id: string;
    name: string;
    sku: string;
    barcode?: string | null;
    categoryName: string;
    stockQuantity: number;
    unit: string;
    costPrice: number;
    salePrice: number;
    tiedUpCapital: number;
    retailValue: number;
    lastSoldAt?: string | null;
    daysSinceLastSale?: number;
    agingBucket?: string;
  }>;
};

export type CashierPerformanceStat = {
  cashierId: string;
  cashierName: string;
  cashierEmail: string | null;
  totalSalesCount: number;
  completedCount: number;
  returnCount: number;
  voidCount: number;
  grossRevenue: number;
  discountsGiven: number;
  netRevenue: number;
  avgOrderValue: number;
  unitsSold: number;
  unitsReturned: number;
};

export type PosSecuritySettings = {
  maxSalespersonDiscountPercent: number;
  requireManagerPinForReturns: boolean;
  blindShiftClose: boolean;
  hasPersonalPin: boolean;
  managersWithPinCount: number;
};

export type VerifyPinResult = {
  approved: boolean;
  approvedByUserId: string;
  approvedByName: string;
  approvedByRole: string;
  approvedAt: string;
};

export type RegisterShiftRecord = {
  id: string;
  registerNumber: string;
  status: 'OPEN' | 'CLOSED' | string;
  openedAt: string;
  closedAt?: string | null;
  openedBy?: { id: string; name: string; email: string } | null;
  closedBy?: { id: string; name: string; email: string } | null;
  store?: { id: string; name: string; city: string; registerNumber: string } | null;
  openingFloat: number;
  cashSalesTotal: number | null;
  cashRefundsTotal: number | null;
  expectedCash: number | null;
  countedCash?: number | null;
  cashVariance?: number | null;
  grossSales?: number;
  netSales?: number;
  totalDiscounts?: number;
  totalGst?: number;
  invoiceCount?: number;
  refundCount?: number;
  paymentBreakdown?: {
    cash: number;
    card: number;
    bank: number;
    easypaisa: number;
    jazzcash: number;
    credit: number;
  };
  notes?: string | null;
};

export type CurrentShiftResponse = {
  shift: RegisterShiftRecord | null;
  suggestedOpeningFloat: number;
  blindShiftClose: boolean;
};

export type PlatformPlanConfigRecord = {
  id?: string;
  tier: 'TRIAL' | 'SIMPLE_SHOP' | 'BASIC' | 'PRO' | 'ENTERPRISE';
  name: string;
  displayName?: string;
  tagline: string;
  pricePkr: number;
  monthlyPricePkr?: number;
  annualPricePkr?: number;
  maxStores: number | null;
  maxUsersPerStore: number | null;
  trialDurationDays?: number;
  featuresList?: string[];
  featureFlags: Record<string, boolean>;
  isActive: boolean;
};

export type CustomFeatureFlags = {
  multiBranch: boolean;
  fbrPos: boolean;
  advancedReports: boolean;
  managerPin: boolean;
  serialTracking: boolean;
  expressRegister: boolean;
};

export type UpsertCustomSubscriptionPayload = {
  isCustom: boolean;
  customPlanName?: string | null;
  customPricePkr?: number | null;
  customMaxStores?: number | null;
  customMaxUsersPerStore?: number | null;
  customFeatureFlags?: CustomFeatureFlags | null;
  customBillingNotes?: string | null;
  customExpiresAt?: string | null;
};

export type TenantCustomSubscriptionResponse = {
  tenantId: string;
  businessId?: string | null;
  companyName: string;
  owner: { id: string; name: string; email: string };
  basePlan: {
    tier: 'TRIAL' | 'SIMPLE_SHOP' | 'BASIC' | 'PRO' | 'ENTERPRISE';
    name: string;
    monthlyPricePkr: number;
    maxStores: number | null;
    maxUsersPerStore: number | null;
    featureFlags: CustomFeatureFlags;
  };
  customOverride: {
    isCustom: boolean;
    customPlanName: string | null;
    customPricePkr: number | null;
    customMaxStores: number | null;
    customMaxUsersPerStore: number | null;
    customFeatureFlags: CustomFeatureFlags;
    customBillingNotes: string | null;
    customExpiresAt: string | null;
  };
  effective: {
    planTier: 'TRIAL' | 'SIMPLE_SHOP' | 'BASIC' | 'PRO' | 'ENTERPRISE';
    planName: string;
    isCustom: boolean;
    customPlanName: string | null;
    monthlyPricePkr: number;
    maxStores: number | null;
    maxUsersPerStore: number | null;
    featureFlags: CustomFeatureFlags;
    customBillingNotes: string | null;
    expiresAt: string | null;
    isExpired: boolean;
  };
  subscriptionStatus: string;
  activeStoresCount: number;
};

export type SuperAdminCompanyRow = {
  id: string;
  businessId?: string | null;
  name: string;
  owner: { id: string; name: string; email: string };
  planTier: 'TRIAL' | 'SIMPLE_SHOP' | 'BASIC' | 'PRO' | 'ENTERPRISE';
  planName?: string;
  subscriptionStatus: 'TRIALING' | 'ACTIVE' | 'EXPIRED' | 'SUSPENDED' | string;
  trialEndsAt: string;
  subscriptionExpiresAt?: string | null;
  suspendedReason?: string | null;
  maxStores: number | null;
  maxUsersPerStore: number | null;
  isCustom?: boolean;
  customPlanName?: string | null;
  customPricePkr?: number | null;
  customMaxStores?: number | null;
  customMaxUsersPerStore?: number | null;
  customFeatureFlags?: CustomFeatureFlags;
  customBillingNotes?: string | null;
  customExpiresAt?: string | null;
  effectiveMonthlyPricePkr?: number;
  activeStoresCount: number;
  staffSeatsUsed: number;
  createdAt: string;
  stores: Array<{
    id: string;
    name: string;
    city: string;
    address?: string | null;
    phone?: string | null;
    registerNumber: string;
    isActive: boolean;
    productsCount: number;
    salesCount: number;
    staffCount: number;
  }>;
  staff: Array<{
    id: string;
    userId: string;
    name: string;
    email: string;
    role: string;
    storeId?: string | null;
    storeName: string;
    isActive: boolean;
  }>;
};

export type PlatformActiveSessionRow = {
  sessionId: string;
  activeTokenSessionId?: string | null;
  userId: string;
  userName: string;
  userEmail: string;
  userPhone?: string | null;
  role: 'SUPER_ADMIN' | 'DHARIX_MANAGER' | 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON';
  staffCode?: string | null;
  companyId?: string | null;
  companyName: string;
  storeName?: string | null;
  branchCity?: string | null;
  deviceSummary: string;
  userAgent?: string | null;
  ipAddress: string;
  createdAt: string;
  expiresAt: string;
  lastActiveAt: string;
  activeSessionCountForUser: number;
  tokenVersion: number;
  isCurrentAdmin?: boolean;
};

export type PlatformActiveSessionsResponse = {
  summary: {
    totalActiveSessions: number;
    totalActiveUsersOnline: number;
    anomaliesCount: number;
    singleBrowserLockEnabled: boolean;
  };
  companies: Array<{ id: string; name: string }>;
  sessions: PlatformActiveSessionRow[];
};

export type SuperAdminOverview = {
  kpis: {
    totalCompanies: number;
    activePaidSubscriptions: number;
    activeTrials: number;
    expiredOrSuspended: number;
    totalMrrPkr: number;
    pendingPaymentsCount?: number;
  };
  companies: SuperAdminCompanyRow[];
  plans: PlatformPlanConfigRecord[];
};

export type ReturnLookupItem = {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  quantityReturned: number;
  remainingReturnable: number;
  unitPrice: number;
  taxRate: number;
  taxAmount: number;
  lineTotal: number;
  proportionalNetUnitPrice: number;
  proportionalUnitDiscount: number;
  proportionalUnitTax: number;
  requiresSerial: boolean;
  serialLabel: string;
  originalSerials: string[];
  returnableSerials: string[];
  isMatchedBySerial: boolean;
};

export type ReturnLookupSale = {
  id: string;
  saleNumber: string;
  createdAt: string;
  status: string;
  paymentMethod: string;
  subtotal: number;
  discount: number;
  taxAmount: number;
  total: number;
  amountPaid: number;
  outstanding: number;
  store?: { id: string; name: string; city: string; registerNumber: string } | null;
  cashier?: { id: string; name: string; email: string } | null;
  customer?: {
    id: string;
    name: string;
    phone?: string | null;
    outstandingBalance: number;
    creditLimit: number | null;
  } | null;
  items: ReturnLookupItem[];
  returns: Array<{
    id: string;
    returnReceiptNumber: string;
    totalRefundAmount: number;
    isExchange: boolean;
    createdAt: string;
  }>;
  hasReturnableItems: boolean;
  matchedSerial?: string | null;
};

export type CreateSaleReturnPayload = {
  originalSaleId: string;
  shiftId?: string;
  returnReason: 'DEFECTIVE' | 'WRONG_ITEM' | 'CUSTOMER_CHANGED_MIND' | 'WARRANTY_CLAIM' | 'OTHER';
  refundMethod: 'CASH' | 'CARD' | 'EASYPAISA' | 'JAZZCASH' | 'KHATA_CREDIT' | 'EXCHANGE_OFFSET';
  notes?: string;
  approvedByUserId?: string;
  overrideReason?: string;
  managerPin?: string;
  items: Array<{
    originalSaleItemId: string;
    quantityReturned: number;
    serialNumber?: string;
    serialNumbers?: string[];
    restockCondition: 'RESELLABLE' | 'DAMAGED_DEFECTIVE';
  }>;
  exchange?: {
    items: Array<{ productId: string; quantity: number; serialNumbers?: string[] }>;
    discount?: number;
    taxRate?: number;
    paymentMethod?: string;
    amountPaid?: number;
    customerId?: string;
  };
};

export type SaleReturnReceiptDetail = {
  id: string;
  returnReceiptNumber: string;
  returnReason: string;
  refundMethod: string;
  totalRefundAmount: number;
  taxRefunded: number;
  netCashRefunded: number;
  isExchange: boolean;
  notes?: string | null;
  createdAt: string;
  business?: {
    name: string;
    phone?: string | null;
    address?: string | null;
    ntn?: string | null;
    strn?: string | null;
  } | null;
  store?: {
    name: string;
    city: string;
    address?: string | null;
    phone?: string | null;
    registerNumber: string;
  } | null;
  originalSale: {
    id: string;
    saleNumber: string;
    createdAt: string;
    paymentMethod: string;
    total: number | string;
    customer?: { id: string; name: string; phone?: string | null } | null;
  };
  processedBy?: { id: string; name: string; email: string } | null;
  approvedBy?: { id: string; name: string; email: string } | null;
  items: Array<{
    id: string;
    productName: string;
    sku: string;
    quantityReturned: number;
    unitPriceRefunded: number;
    taxRefunded: number;
    lineRefundTotal: number;
    serialNumber?: string | null;
    restockCondition: string;
  }>;
  exchangeSales: Array<{
    id: string;
    saleNumber: string;
    subtotal: number;
    discount: number;
    taxAmount: number;
    total: number;
    amountPaid: number;
    outstanding: number;
    paymentMethod: string;
    items: Array<{
      id: string;
      productName: string;
      sku: string;
      quantity: number;
      unitPrice: number;
      lineTotal: number;
      serialNumber?: string | null;
      serialNumbers?: string[];
    }>;
  }>;
};

export type TaxRuleRecord = {
  id: string;
  businessId: string;
  companyId?: string | null;
  storeId?: string | null;
  name: string;
  rate: string | number;
  pctCode?: string | null;
  isDefault: boolean;
  isActive: boolean;
};

export type TodaySalesSummary = {
  date: string;
  storeId: string | null;
  grossSales: number;
  netRevenue: number;
  totalDiscounts: number;
  totalGstCollected: number;
  invoiceCount: number;
  paymentBreakdown: {
    cash: number;
    card: number;
    bank: number;
    easypaisa: number;
    jazzcash: number;
    credit: number;
  };
  invoices: Array<{
    id: string;
    saleNumber: string;
    subtotal: number;
    discount: number;
    taxAmount: number;
    total: number;
    paymentMethod: string;
    status: string;
    createdAt: string;
    customerName: string;
    cashierName: string;
    itemCount: number;
  }>;
};

export interface StaffCompensationProfile {
  id: string;
  userId: string;
  name: string;
  email: string;
  lastLoginAt?: string | null;
  role: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON';
  storeId?: string | null;
  storeName: string;
  storeCity?: string | null;
  baseMonthlySalary?: number;
  commissionType?: 'NONE' | 'PERCENT_OF_NET_SALE' | 'FLAT_PER_ITEM' | 'CATEGORY_TIERED' | string;
  commissionRate?: number;
  commissionTargetThreshold?: number;
  bankAccountOrWallet?: string | null;
  joiningDate?: string | null;
  hasPin: boolean;
}

export interface StaffAttendanceLog {
  id: string;
  staffUserId: string;
  staffName: string;
  staffEmail: string;
  storeId?: string | null;
  storeName: string;
  shiftId?: string | null;
  attendanceDate: string;
  clockInAt?: string | null;
  clockOutAt?: string | null;
  totalWorkedMinutes: number;
  status: 'PRESENT' | 'LATE' | 'HALF_DAY' | 'ABSENT' | 'ON_LEAVE' | string;
  clockInMethod: string;
  notes?: string | null;
}

export interface AttendanceMatrixResponse {
  periodMonth: string;
  todayDate: string;
  myTodayAttendance: {
    id: string;
    attendanceDate: string;
    clockInAt?: string | null;
    clockOutAt?: string | null;
    totalWorkedMinutes: number;
    status: string;
    isClockedIn: boolean;
  } | null;
  summaryByStaff: Array<{
    staffUserId: string;
    staffName: string;
    staffEmail: string;
    daysPresent: number;
    daysLate: number;
    daysHalf: number;
    daysAbsent: number;
    daysLeave: number;
    totalWorkedMinutes: number;
  }>;
  logs: StaffAttendanceLog[];
}

export interface MyEmployeeSummaryResponse {
  periodMonth: string;
  profile: {
    name: string;
    email: string;
    role: string;
    storeName: string;
    commissionType: string;
    commissionRate: number;
    commissionTargetThreshold: number;
  } | null;
  todayAttendance: {
    id: string;
    attendanceDate: string;
    clockInAt?: string | null;
    clockOutAt?: string | null;
    totalWorkedMinutes: number;
    status: string;
    isClockedIn: boolean;
  } | null;
  stats: {
    salesCount: number;
    netSalesVolume: number;
    earnedCommission: number;
    clawbackCommission: number;
    netCommission: number;
    unsettledCommission: number;
    daysPresent: number;
    daysLate: number;
    daysHalf: number;
    daysAbsent: number;
    totalWorkedMinutes: number;
  };
  commissions: Array<{
    id: string;
    entryType: string;
    netSaleBasis: number;
    commissionAmount: number;
    saleNumber?: string | null;
    returnReceiptNumber?: string | null;
    settled: boolean;
    notes?: string | null;
    createdAt: string;
  }>;
  attendances: Array<{
    id: string;
    attendanceDate: string;
    clockInAt?: string | null;
    clockOutAt?: string | null;
    totalWorkedMinutes: number;
    status: string;
    clockInMethod: string;
    notes?: string | null;
  }>;
}

export interface CommissionsOverviewResponse {
  periodMonth: string;
  totals: {
    totalNetCommission: number;
    totalUnsettled: number;
    totalClawbacks: number;
    entriesCount: number;
  };
  leaderboard: Array<{
    staffUserId: string;
    staffName: string;
    staffEmail: string;
    salesCount: number;
    returnsCount: number;
    netSalesBasis: number;
    earnedCommission: number;
    clawbackCommission: number;
    netCommission: number;
    unsettledCommission: number;
  }>;
  entries: Array<{
    id: string;
    staffUserId: string;
    staffName: string;
    storeName: string;
    entryType: string;
    netSaleBasis: number;
    commissionAmount: number;
    saleNumber?: string | null;
    returnReceiptNumber?: string | null;
    settled: boolean;
    notes?: string | null;
    createdAt: string;
  }>;
}

export interface PayrollRunItemRecord {
  id: string;
  staffUserId: string;
  staffName: string;
  staffEmail: string;
  daysPresent: number;
  daysAbsent: number;
  daysHalf: number;
  baseSalary: number;
  absenceDeduction: number;
  earnedCommission: number;
  bonuses: number;
  advanceOrLoanDeduction: number;
  netPayable: number;
  paymentMethod: 'CASH' | 'BANK_RAAST' | 'EASYPAISA' | 'JAZZCASH' | string;
  paymentRef?: string | null;
}

export interface PayrollRunRecord {
  id: string;
  periodMonth: string;
  storeId?: string | null;
  storeName: string;
  status: 'DRAFT' | 'FINALIZED' | 'PAID' | string;
  deductAbsences: boolean;
  totalGrossPayroll: number;
  totalNetPayable: number;
  expenseId?: string | null;
  processedByName?: string | null;
  paidAt?: string | null;
  notes?: string | null;
  createdAt: string;
  items: PayrollRunItemRecord[];
}

export interface PayrollRunsResponse {
  planTier: string;
  payrollGatedOnTrial: boolean;
  runs: PayrollRunRecord[];
}

export interface SyncConflictRecord {
  id: string;
  clientTransactionId: string;
  offlineReceiptNumber?: string | null;
  conflictType: 'DUPLICATE_IMEI_CONFLICT' | 'NEGATIVE_STOCK_CONFLICT' | 'KHATA_LIMIT_CONFLICT' | string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  details?: Record<string, unknown> | null;
  status: 'UNRESOLVED' | 'RESOLVED' | string;
  resolutionAction?: string | null;
  resolutionNotes?: string | null;
  resolvedBy?: { id: string; name: string } | null;
  resolvedAt?: string | null;
  store?: { id: string; name: string; city?: string } | null;
  createdAt: string;
}

export interface BackupSnapshotRecord {
  id: string;
  scope?: string;
  fileName: string;
  fileSizeBytes: number;
  recordCounts: Record<string, number>;
  triggerType: 'SCHEDULED_DAILY' | 'MANUAL_ADMIN' | 'PRE_RESTORE_SAFETY' | string;
  createdByName: string;
  createdAt: string;
  fileExistsOnDisk?: boolean;
}

export interface PlatformBackupsResponse {
  health: {
    status: string;
    lastBackupAt: string | null;
    totalSnapshots: number;
    totalStorageBytes: number;
    retentionDays: number;
  };
  snapshots: BackupSnapshotRecord[];
}

export interface TenantBackupsResponse {
  companyId: string;
  companyName: string;
  planTier: string;
  isTrialPlan: boolean;
  snapshots: BackupSnapshotRecord[];
}

function triggerBlobDownload(blob: Blob, fallbackFileName: string, contentDisposition?: string) {
  let fileName = fallbackFileName;
  if (contentDisposition) {
    const match = /filename="?([^";]+)"?/i.exec(contentDisposition);
    if (match?.[1]) fileName = match[1];
  }
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

export type PlatformPaymentAccountCategory = 'LOCAL_PK' | 'INTERNATIONAL' | 'CRYPTO';
export type PlatformPaymentAccountAudience = 'PAKISTAN_ONLY' | 'INTERNATIONAL_ONLY' | 'ALL';

export interface PlatformPaymentAccountRecord {
  id: string;
  label: string;
  category: PlatformPaymentAccountCategory;
  accountType: string;
  accountTitle: string;
  accountNumber: string;
  ibanOrNetwork?: string | null;
  bankOrProvider?: string | null;
  currency: string;
  instructions?: string | null;
  audience: PlatformPaymentAccountAudience;
  isActive: boolean;
  sortOrder: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface PlatformPaymentAccountInput {
  label: string;
  category: PlatformPaymentAccountCategory;
  accountType: string;
  accountTitle: string;
  accountNumber: string;
  ibanOrNetwork?: string;
  bankOrProvider?: string;
  currency?: string;
  instructions?: string;
  audience?: PlatformPaymentAccountAudience;
  isActive?: boolean;
  sortOrder?: number;
}

export interface PlatformPaymentSettingsRecord {
  id?: number;
  jazzcashAccountTitle: string;
  jazzcashNumber: string;
  easypaisaAccountTitle: string;
  easypaisaNumber: string;
  bankName: string;
  bankAccountTitle: string;
  bankAccountNumber: string;
  raastIban: string;
  billingSupportWhatsApp: string;
  paymentInstructionsNote: string;
  updatedAt?: string;
}

export interface SubscriptionPaymentRequestRecord {
  id: string;
  invoiceNumber: string;
  targetPlanTier: 'BASIC' | 'PRO' | 'ENTERPRISE';
  billingCycle: 'MONTHLY' | 'ANNUAL';
  amountPkr: number;
  paymentMethod: 'JAZZCASH' | 'EASYPAISA' | 'RAAST_BANK_TRANSFER' | string;
  senderAccountName?: string | null;
  senderPhoneOrAccount: string;
  transactionId: string;
  receiptImageUrl?: string | null;
  receiptMimeType?: string | null;
  receiptFileName?: string | null;
  notes?: string | null;
  status: 'PENDING_VERIFICATION' | 'APPROVED' | 'REJECTED' | string;
  rejectionReason?: string | null;
  periodStartsAt?: string | null;
  periodEndsAt?: string | null;
  reviewedAt?: string | null;
  reviewedByName?: string | null;
  submittedByName?: string | null;
  createdAt: string;
}

export interface SuperAdminPaymentRequestRow extends SubscriptionPaymentRequestRecord {
  companyId: string;
  companyName: string;
  companyCurrentTier: string;
  companyStatus: string;
  companyPhone?: string | null;
  ownerName: string;
  ownerEmail: string;
  duplicateTidWarning: boolean;
  duplicateTidInvoices: string[];
}

export const resources = {
  businesses: () => api.get<Business[]>('/businesses').then((response) => response.data),
  createBusiness: (data: Partial<Business>) => api.post<Business>('/businesses', data).then((response) => response.data),
  updateBusiness: (id: string, data: Partial<Business>) => api.patch<Business>(`/businesses/${id}`, data).then((response) => response.data),
  categories: () => api.get<Category[]>('/products/categories').then((response) => response.data),
  products: (search?: string, page = 1) => api.get<PageResult<Product>>('/products', { params: { search, page, limit: 25 } }).then((response) => response.data),
  quickAddProduct: (data: { name: string; salePrice: number; openingStock?: number; costPrice?: number; unit?: string }) =>
    api.post<Product>('/products/quick-add', data).then((response) => response.data),
  addVariant: (
    productId: string,
    data: { name: string; size?: string; color?: string; pack?: string; sku: string; barcode?: string; costPrice?: number; salePrice?: number; stockQuantity?: number },
  ) => api.post<ProductVariantRecord>(`/products/${productId}/variants`, data).then((res) => res.data),
  removeVariant: (productId: string, variantId: string) =>
    api.delete(`/products/${productId}/variants/${variantId}`).then((res) => res.data),
  addSerials: (
    productId: string,
    data: { serialNumbers: string[]; warrantyMonths?: number; notes?: string; adjustStock?: boolean },
  ) => api.post<ProductSerialRecord[]>(`/products/${productId}/serials`, data).then((res) => res.data),
  removeSerial: (productId: string, serialId: string) =>
    api.delete(`/products/${productId}/serials/${serialId}`).then((res) => res.data),
  sales: (page = 1, params?: { customerId?: string; status?: string; from?: string; to?: string }) => {
    const searchParams = new URLSearchParams();
    searchParams.set('page', String(page));
    searchParams.set('limit', '25');
    if (params?.customerId) searchParams.set('customerId', params.customerId);
    if (params?.status) searchParams.set('status', params.status);
    if (params?.from) searchParams.set('from', params.from);
    if (params?.to) searchParams.set('to', params.to);
    return api.get<PageResult<Sale>>(`/sales?${searchParams.toString()}`).then((response) => response.data);
  },
  dashboard: () => api.get('/reports/dashboard').then((response) => response.data),
  todaySalesSummary: () => api.get<TodaySalesSummary>('/sales/today-summary').then((response) => response.data),
  taxRules: () => api.get<TaxRuleRecord[]>('/tax-rules').then((response) => response.data),
  createTaxRule: (data: { name: string; rate: number; pctCode?: string; isDefault?: boolean }) =>
    api.post<TaxRuleRecord>('/tax-rules', data).then((response) => response.data),
  updateTaxRule: (id: string, data: Partial<{ name: string; rate: number; pctCode?: string; isDefault?: boolean }>) =>
    api.patch<TaxRuleRecord>(`/tax-rules/${id}`, data).then((response) => response.data),
  deleteTaxRule: (id: string) => api.delete(`/tax-rules/${id}`).then((response) => response.data),
  createCustomer: (data: {
    name: string;
    phone?: string;
    whatsappNumber?: string;
    email?: string;
    address?: string;
    customerType?: 'WALK_IN' | 'REGULAR' | 'KHATA';
    creditLimit?: number;
    openingBalance?: number;
    notes?: string;
  }) => api.post<Customer>('/customers', data).then((response) => response.data),
  sale: (id: string) => api.get<Sale>(`/sales/${id}`).then((response) => response.data),
  returnSale: (id: string, data?: { items?: { productId: string; quantity: number }[]; reason?: string }) =>
    api.post<Sale>(`/sales/${id}/return`, data ?? {}).then((response) => response.data),
  voidSale: (id: string, reason?: string) =>
    api.post<Sale>(`/sales/${id}/void`, { reason }).then((response) => response.data),
  retryFbrSale: (id: string) =>
    api.post<Sale>(`/sales/${id}/fbr-retry`).then((response) => response.data),
  syncPendingFbr: () =>
    api.post<{ processed: number; synced: number; failed: number }>('/sales/fbr-sync-pending').then((response) => response.data),
  customers: (search?: string, page = 1, filter?: 'all' | 'debtors' | 'over_limit') =>
    api
      .get<PageResult<Customer>>('/customers', { params: { search, page, limit: 25, filter } })
      .then((response) => response.data),
  khataSummary: () =>
    api.get<KhataSummaryResult>('/customers/summary').then((response) => response.data),
  collectKhataPayment: (
    customerId: string,
    payload: {
      amount: number;
      paymentMethod: 'CASH' | 'CARD' | 'BANK_RAAST' | 'EASYPAISA' | 'JAZZCASH';
      referenceNumber?: string;
      notes?: string;
      shiftId?: string;
    },
  ) =>
    api
      .post<KhataPaymentVoucherResult>(`/customers/${customerId}/collect-payment`, payload)
      .then((response) => response.data),
  inventory: () => api.get<InventoryItem[]>('/inventory').then((response) => response.data),
  movements: (page = 1) => api.get<PageResult<InventoryMovement>>('/inventory/movements', { params: { page, limit: 25 } }).then((response) => response.data),
  ledger: (customerId: string, page = 1, range: 'this_month' | 'last_30_days' | 'all' = 'all') =>
    api
      .get<CustomerLedgerPageResult>(`/customers/${customerId}/ledger`, { params: { page, limit: 50, range } })
      .then((response) => response.data),
  expenses: (
    from?: string,
    to?: string,
    params?: { storeId?: string; categoryId?: string; paymentMethod?: string; search?: string },
  ) =>
    api
      .get<Expense[]>('/expenses', { params: { from, to, ...params } })
      .then((response) => response.data),
  expenseCategories: () =>
    api.get<ExpenseCategoryRecord[]>('/expenses/categories').then((response) => response.data),
  createExpenseCategory: (name: string) =>
    api.post<ExpenseCategoryRecord>('/expenses/categories', { name }).then((response) => response.data),
  expenseSummary: (from?: string, to?: string, storeId?: string) =>
    api
      .get<ExpenseSummaryResult>('/expenses/summary', { params: { from, to, storeId } })
      .then((response) => response.data),
  createExpense: (data: {
    categoryId?: string;
    category: string;
    title: string;
    description: string;
    amount: number;
    taxAmount?: number;
    paymentMethod: 'CASH_DRAWER' | 'CASH_PETTY' | 'BANK_RAAST' | 'CARD' | 'EASYPAISA' | 'JAZZCASH';
    vendorName?: string;
    referenceNumber?: string;
    expenseDate: string;
    isRecurringMonthly?: boolean;
    storeId?: string;
    notes?: string;
  }) => api.post<Expense>('/expenses', data).then((response) => response.data),
  deleteExpense: (id: string) => api.delete(`/expenses/${id}`).then((response) => response.data),
  pnlReport: (from?: string, to?: string, storeId?: string) =>
    api
      .get<ProfitAndLossResult>('/reports/pnl', { params: { from, to, storeId } })
      .then((response) => response.data),
  fbrGstSummary: (from?: string, to?: string, storeId?: string) =>
    api
      .get<FbrGstSummaryResult>('/reports/fbr-gst-summary', { params: { from, to, storeId } })
      .then((response) => response.data),
  report: (from?: string, to?: string) => api.get('/reports/overview', { params: { from, to } }).then((response) => response.data),
  salesTrend: (from?: string, to?: string) => api.get('/reports/sales-trend', { params: { from, to } }).then((response) => response.data),
  expenseBreakdown: (from?: string, to?: string) => api.get('/reports/expense-breakdown', { params: { from, to } }).then((response) => response.data),
  users: () => api.get<MembershipRecord[]>('/users').then((response) => response.data),
  seatUsage: (storeId?: string) =>
    api.get<SeatUsageRecord>('/users/seat-usage', { params: storeId ? { storeId } : undefined }).then((response) => response.data),
  inviteUser: (data: {
    email: string;
    name: string;
    roleId?: string;
    password?: string;
    storeId?: string;
    storeRole?: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON';
    pinCode?: string;
  }) => api.post<MembershipRecord>('/users/invite', data).then((response) => response.data),
  updateUserRole: (membershipId: string, roleId: string) =>
    api.patch<MembershipRecord>(`/users/${membershipId}/role`, { roleId }).then((response) => response.data),
  deactivateUser: (membershipId: string) =>
    api.patch<MembershipRecord>(`/users/${membershipId}/deactivate`).then((response) => response.data),
  roles: () => api.get<RoleRecord[]>('/roles').then((response) => response.data),
  subscription: () => api.get('/subscriptions').then((response) => response.data),
  plans: () => api.get('/plans').then((response) => response.data),
  switchPlan: (planId: string) => api.patch('/subscriptions/switch-plan', { planId }).then((response) => response.data),
  switchTier: (planTier: 'BASIC' | 'PRO' | 'ENTERPRISE') =>
    api.patch('/subscriptions/switch-tier', { planTier }).then((response) => response.data),
  stores: () => api.get<StoresListResponse>('/stores').then((response) => response.data),
  createStore: (data: { name: string; city: string; address?: string; phone?: string; registerNumber?: string }) =>
    api.post<StoreRecord>('/stores', data).then((response) => response.data),
  updateStore: (id: string, data: Partial<StoreRecord>) =>
    api.patch<StoreRecord>(`/stores/${id}`, data).then((response) => response.data),
  deactivateStore: (id: string) => api.delete(`/stores/${id}`).then((response) => response.data),
  employeesOverview: () => api.get<EmployeesOverviewResult>('/employees/overview').then((res) => res.data),
  clockInShift: (data: { userId?: string; counterName?: string; notes?: string }) =>
    api.post<EmployeeShiftRecord>('/employees/shifts/clock-in', data).then((res) => res.data),
  clockOutShift: (shiftId: string, notes?: string) =>
    api.post<EmployeeShiftRecord>(`/employees/shifts/${shiftId}/clock-out`, { notes }).then((res) => res.data),
  openCashDrawer: (data: { openingFloat: number; counterName?: string; notes?: string }) =>
    api.post<CashDrawerSessionRecord>('/employees/drawers/open', data).then((res) => res.data),
  closeCashDrawer: (drawerId: string, data: { actualClosingCash: number; notes?: string }) =>
    api.post<CashDrawerSessionRecord>(`/employees/drawers/${drawerId}/close`, data).then((res) => res.data),
  suppliers: (search?: string, hasBalance?: boolean) =>
    api.get<SupplierRecord[]>('/suppliers', { params: { search, hasBalance: hasBalance ? 'true' : undefined } }).then((res) => res.data),
  supplierStats: () =>
    api.get<SupplierStats>('/suppliers/stats').then((res) => res.data),
  supplier: (id: string) =>
    api.get<SupplierRecord>(`/suppliers/${id}`).then((res) => res.data),
  createSupplier: (data: {
    name: string;
    companyName?: string;
    contactPerson?: string;
    phone?: string;
    email?: string;
    address?: string;
    ntn?: string;
    strn?: string;
    ntnStrn?: string;
    paymentTermsDays?: number;
    openingBalance?: number;
  }) => api.post<SupplierRecord>('/suppliers', data).then((res) => res.data),
  updateSupplier: (id: string, data: Partial<SupplierRecord>) =>
    api.patch<SupplierRecord>(`/suppliers/${id}`, data).then((res) => res.data),
  deleteSupplier: (id: string) =>
    api.delete(`/suppliers/${id}`).then((res) => res.data),
  purchaseOrders: (status?: string) =>
    api.get<PurchaseOrderRecord[]>('/suppliers/purchase-orders', { params: { status: status || undefined } }).then((res) => res.data),
  createPurchaseOrder: (data: {
    supplierId: string;
    storeId?: string;
    status?: 'DRAFT' | 'ORDERED';
    expectedDeliveryDate?: string;
    taxAmount?: number;
    shippingCost?: number;
    notes?: string;
    items: Array<{ productId: string; orderedQty: number; unitCost: number }>;
  }) => api.post<PurchaseOrderRecord>('/suppliers/purchase-orders', data).then((res) => res.data),
  updatePurchaseOrderStatus: (poId: string, status: 'DRAFT' | 'ORDERED' | 'CANCELLED') =>
    api.patch(`/suppliers/purchase-orders/${poId}/status`, { status }).then((res) => res.data),
  grns: () =>
    api.get<GrnRecord[]>('/suppliers/grns').then((res) => res.data),
  rtvs: () =>
    api.get<RtvRecord[]>('/suppliers/rtv').then((res) => res.data),
  createRtv: (data: {
    supplierId: string;
    storeId?: string;
    grnId?: string;
    reason?: string;
    settlementType?: string;
    notes?: string;
    items: Array<{
      productId: string;
      quantityReturned: number;
      unitCost: number;
      returnedSerials?: string[];
      condition?: 'DEFECTIVE' | 'RESELLABLE_EXCESS' | 'EXPIRED' | 'DAMAGED';
    }>;
  }) => api.post<RtvRecord>('/suppliers/rtv', data).then((res) => res.data),
  bulkInventoryAdjust: (data: {
    defaultReason?: string;
    items: Array<{
      productId: string;
      type: 'INCREASE' | 'DECREASE' | 'ADJUSTMENT' | 'RETURN';
      quantity: number;
      reason?: string;
    }>;
  }) =>
    api
      .post<{ adjustedCount: number; results: Array<{ productId: string; onHand: number; available: number }> }>(
        '/inventory/movements/bulk',
        data,
      )
      .then((res) => res.data),
  createFullGrn: (data: {
    supplierId: string;
    storeId?: string;
    purchaseOrderId?: string;
    supplierInvoiceRef?: string;
    paymentStatus: 'PAID_CASH' | 'PAID_BANK' | 'CREDIT_PAYABLE' | 'PARTIAL';
    amountPaid?: number;
    notes?: string;
    items: Array<{
      poItemId?: string;
      productId: string;
      quantityReceived: number;
      unitCost: number;
      sellingPriceUpdate?: number;
      capturedSerials?: string[];
    }>;
  }) =>
    api
      .post<{
        id: string;
        grnNumber: string;
        totalReceivedCost: number;
        amountPaid: number;
        unpaidAddedToPayable: number;
        supplierPayableBalance: number;
        poStatus: string | null;
        serialsCapturedCount: number;
      }>('/suppliers/grns', data)
      .then((res) => res.data),
  productSerialsInspector: (productId: string) =>
    api.get<ProductSerialInspectorResult>(`/inventory/products/${productId}/serials`).then((res) => res.data),
  generateUniqueBarcode: (format: 'EAN13' | 'CODE128' = 'EAN13', prefix?: string) =>
    api
      .post<{ barcode: string; format: 'EAN13' | 'CODE128' }>('/products/generate-barcode', { format, prefix })
      .then((res) => res.data),
  receiveGrn: (data: {
    supplierId: string;
    orderNumber?: string;
    items: Array<{ productId: string; quantity: number; unitCost: number }>;
    paidAmount?: number;
    paymentMethod?: string;
    notes?: string;
  }) => api.post('/suppliers/grn', data).then((res) => res.data),
  recordSupplierPayment: (data: {
    supplierId: string;
    amount: number;
    paymentMethod?: string;
    reference?: string;
    notes?: string;
    recordAsExpense?: boolean;
  }) => api.post('/suppliers/payments', data).then((res) => res.data),
  deadStock: (days?: number) =>
    api.get<DeadStockResult>('/reports/dead-stock', { params: { days } }).then((res) => res.data),
  cashierPerformance: (from?: string, to?: string) =>
    api.get<CashierPerformanceStat[]>('/reports/cashier-performance', { params: { from, to } }).then((res) => res.data),
  posSecuritySettings: () =>
    api.get<PosSecuritySettings>('/pos-controls/security-settings').then((res) => res.data),
  updatePosSecuritySettings: (data: {
    maxSalespersonDiscountPercent?: number;
    requireManagerPinForReturns?: boolean;
    blindShiftClose?: boolean;
  }) => api.patch<PosSecuritySettings>('/pos-controls/security-settings', data).then((res) => res.data),
  setManagerPin: (pin: string) =>
    api.post<{ success: boolean; hasPersonalPin: boolean }>('/pos-controls/manager-pin', { pin }).then((res) => res.data),
  verifyManagerPin: (data: {
    pin: string;
    action: string;
    reason?: string;
    metadata?: Record<string, unknown>;
  }) => api.post<VerifyPinResult>('/pos-controls/verify-pin', data).then((res) => res.data),
  currentRegisterShift: () =>
    api.get<CurrentShiftResponse>('/register-shifts/current').then((res) => res.data),
  registerShifts: () =>
    api.get<RegisterShiftRecord[]>('/register-shifts').then((res) => res.data),
  openRegisterShift: (data: { openingFloat: number; registerNumber?: string; notes?: string }) =>
    api.post<RegisterShiftRecord>('/register-shifts/open', data).then((res) => res.data),
  closeRegisterShift: (shiftId: string, data: { countedCash: number; notes?: string }) =>
    api.post<RegisterShiftRecord>(`/register-shifts/${shiftId}/close`, data).then((res) => res.data),
  returnSaleWithOverride: (
    saleId: string,
    data: {
      items?: Array<{ productId: string; quantity: number }>;
      reason?: string;
      approvedByUserId?: string;
      overrideReason?: string;
      managerPin?: string;
    },
  ) => api.post<Sale>(`/sales/${saleId}/return`, data).then((res) => res.data),
  superAdminOverview: () =>
    api.get<SuperAdminOverview>('/super-admin/overview').then((res) => res.data),
  superAdminListSessions: (params?: { search?: string; role?: string; companyId?: string }) =>
    api
      .get<PlatformActiveSessionsResponse>('/super-admin/sessions', {
        params: {
          search: params?.search?.trim() || undefined,
          role: params?.role && params.role !== 'ALL' ? params.role : undefined,
          companyId: params?.companyId && params.companyId !== 'ALL' ? params.companyId : undefined,
        },
      })
      .then((res) => res.data),
  superAdminRevokeSession: (sessionId: string) =>
    api
      .delete<{
        revoked: boolean;
        sessionId: string;
        userId: string;
        userEmail: string;
        revokedCount: number;
        tokenVersion: number;
      }>(`/super-admin/sessions/${encodeURIComponent(sessionId)}`)
      .then((res) => res.data),
  superAdminForceLogoutUser: (userId: string) =>
    api
      .post<{
        revoked: boolean;
        userId: string;
        userEmail: string;
        revokedCount: number;
        tokenVersion: number;
      }>(`/super-admin/users/${encodeURIComponent(userId)}/force-logout`)
      .then((res) => res.data),
  superAdminUpdateCompanyPlan: (
    companyId: string,
    data: {
      planTier?: 'TRIAL' | 'SIMPLE_SHOP' | 'BASIC' | 'PRO' | 'ENTERPRISE';
      extendTrialDays?: number;
      activateDays?: number;
      paymentChannel?: string;
      paymentReference?: string;
    },
  ) => api.patch(`/super-admin/companies/${companyId}/plan`, data).then((res) => res.data),
  superAdminUpdateCompanyLimits: (
    companyId: string,
    data: { maxStores?: number | null; maxUsersPerStore?: number | null },
  ) => api.patch(`/super-admin/companies/${companyId}/limits`, data).then((res) => res.data),
  superAdminGetTenantSubscription: (tenantId: string) =>
    api
      .get<TenantCustomSubscriptionResponse>(`/super-admin/tenants/${tenantId}/subscription`)
      .then((res) => res.data),
  superAdminSaveCustomSubscription: (tenantId: string, data: UpsertCustomSubscriptionPayload) =>
    api
      .put<TenantCustomSubscriptionResponse>(`/super-admin/tenants/${tenantId}/subscription/custom`, data)
      .then((res) => res.data),
  superAdminRevertCustomSubscription: (tenantId: string) =>
    api
      .delete<TenantCustomSubscriptionResponse>(`/super-admin/tenants/${tenantId}/subscription/custom`)
      .then((res) => res.data),
  superAdminUpdateCompanyStatus: (
    companyId: string,
    data: { status: 'ACTIVE' | 'TRIALING' | 'EXPIRED' | 'SUSPENDED'; reason?: string },
  ) => api.patch(`/super-admin/companies/${companyId}/status`, data).then((res) => res.data),
  superAdminDeleteCompany: (companyId: string, confirmText: string) =>
    api.delete(`/super-admin/companies/${companyId}`, { data: { confirmText } }).then((res) => res.data),
  superAdminUpdateStoreStatus: (storeId: string, isActive: boolean) =>
    api.patch(`/super-admin/stores/${storeId}/status`, { isActive }).then((res) => res.data),
  superAdminDeleteStore: (storeId: string) =>
    api.delete(`/super-admin/stores/${storeId}`).then((res) => res.data),
  superAdminUpdatePlanConfig: (
    tier: 'TRIAL' | 'SIMPLE_SHOP' | 'BASIC' | 'PRO' | 'ENTERPRISE',
    data: {
      name?: string;
      displayName?: string;
      tagline?: string;
      pricePkr?: number;
      monthlyPricePkr?: number;
      annualPricePkr?: number;
      trialDurationDays?: number;
      maxStores?: number | null;
      maxUsersPerStore?: number | null;
      featureFlags?: Record<string, boolean>;
      isActive?: boolean;
    },
  ) => api.patch<PlatformPlanConfigRecord>(`/super-admin/plans/${tier}`, data).then((res) => res.data),
  lookupReturnInvoices: (q?: string) =>
    api.get<ReturnLookupSale[]>('/returns/lookup', { params: { q: q?.trim() || undefined } }).then((res) => res.data),
  processSaleReturn: (payload: CreateSaleReturnPayload) =>
    api
      .post<{
        id: string;
        returnReceiptNumber: string;
        totalRefundAmount: number;
        netCashRefunded: number;
        isExchange: boolean;
        exchangeSaleId?: string | null;
      }>('/returns', payload)
      .then((res) => res.data),
  returnReceipt: (id: string) =>
    api.get<SaleReturnReceiptDetail>(`/returns/${id}`).then((res) => res.data),
  staffProfiles: (storeId?: string) =>
    api
      .get<StaffCompensationProfile[]>('/employees/staff-profiles', {
        params: { storeId: storeId && storeId !== 'ALL' ? storeId : undefined },
      })
      .then((res) => res.data),
  updateStaffProfile: (
    storeUserId: string,
    data: {
      baseMonthlySalary?: number;
      commissionType?: string;
      commissionRate?: number;
      commissionTargetThreshold?: number;
      bankAccountOrWallet?: string;
      joiningDate?: string;
      pinCode?: string;
    },
  ) => api.patch<StaffCompensationProfile>(`/employees/staff-profiles/${storeUserId}`, data).then((res) => res.data),
  myEmployeeSummary: (month?: string) =>
    api.get<MyEmployeeSummaryResponse>('/employees/my-summary', { params: { month } }).then((res) => res.data),
  attendanceLogs: (month?: string, storeId?: string) =>
    api
      .get<AttendanceMatrixResponse>('/employees/attendance', {
        params: { month, storeId: storeId && storeId !== 'ALL' ? storeId : undefined },
      })
      .then((res) => res.data),
  punchAttendance: (data: { action: 'IN' | 'OUT'; pin?: string; staffUserId?: string; notes?: string }) =>
    api
      .post<{ action: 'IN' | 'OUT'; staffName: string; attendance: StaffAttendanceLog }>('/employees/attendance/punch', data)
      .then((res) => res.data),
  manualAttendance: (data: {
    staffUserId: string;
    attendanceDate: string;
    status: string;
    clockInAt?: string;
    clockOutAt?: string;
    storeId?: string;
    notes?: string;
  }) => api.patch<StaffAttendanceLog>('/employees/attendance/manual', data).then((res) => res.data),
  commissionsOverview: (month?: string, storeId?: string) =>
    api
      .get<CommissionsOverviewResponse>('/employees/commissions', {
        params: { month, storeId: storeId && storeId !== 'ALL' ? storeId : undefined },
      })
      .then((res) => res.data),
  payrollRuns: (storeId?: string) =>
    api
      .get<PayrollRunsResponse>('/employees/payroll-runs', {
        params: { storeId: storeId && storeId !== 'ALL' ? storeId : undefined },
      })
      .then((res) => res.data),
  generatePayrollRun: (data: { periodMonth: string; storeId?: string; deductAbsences?: boolean; notes?: string }) =>
    api.post<PayrollRunRecord>('/employees/payroll-runs/generate', data).then((res) => res.data),
  updatePayrollItem: (
    runId: string,
    itemId: string,
    data: { bonuses?: number; advanceOrLoanDeduction?: number; paymentMethod?: string; paymentRef?: string },
  ) =>
    api
      .patch<{ item: PayrollRunItemRecord; totalGrossPayroll: number; totalNetPayable: number }>(
        `/employees/payroll-runs/${runId}/items/${itemId}`,
        data,
      )
      .then((res) => res.data),
  markPayrollPaid: (runId: string, data?: { expensePaymentMethod?: string; notes?: string }) =>
    api
      .post<PayrollRunRecord & { expense?: { id: string; title: string; amount: number; category: string } }>(
        `/employees/payroll-runs/${runId}/mark-paid`,
        data ?? {},
      )
      .then((res) => res.data),
  syncConflicts: (status?: 'UNRESOLVED' | 'RESOLVED' | 'ALL') =>
    api
      .get<{ unresolvedCount: number; conflicts: SyncConflictRecord[] }>('/sync/conflicts', {
        params: { status: status || 'ALL' },
      })
      .then((res) => res.data),
  resolveSyncConflict: (
    conflictId: string,
    data: {
      action: 'REASSIGN_IMEI' | 'ACKNOWLEDGE_STOCK_VARIANCE' | 'APPROVE_KHATA_OVERLIMIT' | 'DISMISS';
      replacementSerialNumber?: string;
      reconcileStockToZero?: boolean;
      newCreditLimit?: number;
      notes?: string;
    },
  ) => api.post<SyncConflictRecord>(`/sync/conflicts/${conflictId}/resolve`, data).then((res) => res.data),
  platformBackups: () => api.get<PlatformBackupsResponse>('/system/backups').then((res) => res.data),
  runPlatformBackup: () =>
    api.post<BackupSnapshotRecord>('/system/backups/run', { triggerType: 'MANUAL_ADMIN' }).then((res) => res.data),
  downloadPlatformBackup: async (snapshotId: string, format: 'gz' | 'json' = 'gz') => {
    const res = await api.get(`/system/backups/${snapshotId}/download`, {
      params: { format },
      responseType: 'blob',
    });
    triggerBlobDownload(
      res.data as Blob,
      format === 'json' ? `dharix-backup-${snapshotId}.json` : `dharix-backup-${snapshotId}.json.gz`,
      res.headers['content-disposition'],
    );
  },
  restorePlatformBackup: (snapshotId: string, confirmText: string) =>
    api
      .post<{
        success: boolean;
        restoredFromFileName: string;
        safetyBackupFileName: string;
        summary: { restoredPlanConfigs: number; restoredCompanies: number; restoredStores: number };
      }>(`/system/backups/${snapshotId}/restore`, { confirmText })
      .then((res) => res.data),
  tenantBackups: () => api.get<TenantBackupsResponse>('/backups/tenant').then((res) => res.data),
  runTenantBackup: () => api.post<BackupSnapshotRecord>('/backups/tenant/run').then((res) => res.data),
  downloadTenantBackup: async (snapshotId: string, format: 'gz' | 'json' = 'gz') => {
    const res = await api.get(`/backups/tenant/${snapshotId}/download`, {
      params: { format },
      responseType: 'blob',
    });
    triggerBlobDownload(
      res.data as Blob,
      format === 'json' ? `dharix-company-backup.json` : `dharix-company-backup.json.gz`,
      res.headers['content-disposition'],
    );
  },
  downloadTenantArchiveJson: async () => {
    const res = await api.get('/exports/tenant/archive', { responseType: 'blob' });
    triggerBlobDownload(res.data as Blob, 'Dharix_Tenant_Full_Archive.json', res.headers['content-disposition']);
  },
  downloadTenantCsv: async (
    dataset: 'products' | 'sales' | 'khata' | 'expenses',
    filters?: { from?: string; to?: string; storeId?: string },
  ) => {
    const res = await api.get('/exports/tenant/csv', {
      params: { dataset, ...filters },
      responseType: 'blob',
    });
    triggerBlobDownload(res.data as Blob, `dharix-${dataset}.csv`, res.headers['content-disposition']);
  },
  submitSubscriptionPayment: (data: {
    targetPlanTier: 'SIMPLE_SHOP' | 'BASIC' | 'PRO' | 'ENTERPRISE';
    billingCycle: 'MONTHLY' | 'ANNUAL';
    paymentMethod: string;
    senderAccountName?: string;
    senderPhoneOrAccount: string;
    transactionId: string;
    receiptImageUrl?: string;
    receiptMimeType?: string;
    receiptFileName?: string;
    notes?: string;
  }) =>
    api
      .post<{
        id: string;
        invoiceNumber: string;
        companyName: string;
        targetPlanTier: string;
        billingCycle: string;
        amountPkr: number;
        paymentMethod: string;
        transactionId: string;
        status: string;
      }>('/subscriptions/payment-requests', data)
      .then((res) => res.data),
  requestSubscriptionGrace: () =>
    api
      .post<{ success: boolean; gracePeriodActive: boolean; gracePeriodEndsAt: string; message: string }>(
        '/subscriptions/request-grace',
      )
      .then((res) => res.data),
  superAdminPaymentSettings: () =>
    api.get<PlatformPaymentSettingsRecord>('/super-admin/payment-settings').then((res) => res.data),
  tenantAuditLogs: (params?: { action?: string; search?: string; limit?: number }) =>
    api
      .get<
        Array<{
          id: string;
          action: string;
          actorUserId: string | null;
          actorName: string;
          actorEmail: string | null;
          actorStaffCode?: string | null;
          actorRole: string | null;
          approvedByName: string | null;
          storeName: string;
          entityType: string | null;
          entityId: string | null;
          reason: string | null;
          ipAddress?: string | null;
          userAgent?: string | null;
          createdAt: string;
        }>
      >('/pos-controls/audit-logs', { params })
      .then((res) => res.data),
  superAdminAuditLogs: (params?: { action?: string; companyId?: string; search?: string; limit?: number }) =>
    api
      .get<
        Array<{
          id: string;
          action: string;
          actorUserId: string | null;
          actorName: string;
          actorEmail: string | null;
          actorStaffCode?: string | null;
          actorRole: string | null;
          approvedByName: string | null;
          companyName: string | null;
          storeName: string;
          entityType: string | null;
          entityId: string | null;
          reason: string | null;
          ipAddress?: string | null;
          userAgent?: string | null;
          createdAt: string;
        }>
      >('/super-admin/audit-logs', { params })
      .then((res) => res.data),
  authSecurityProfile: () =>
    api
      .get<{
        email: string;
        phoneNumber: string | null;
        emailVerified: boolean;
        phoneVerified: boolean;
        mustChangePassword: boolean;
        passwordChangedAt: string | null;
        isMasterSuperAdmin: boolean;
        twoFactorEnforced: boolean;
        twoFactorEnabled: boolean;
        twoFactorMethod: string;
        twoFactorChannel: 'EMAIL' | 'SMS_WHATSAPP' | 'TOTP' | 'NONE' | string;
        preferredTwoFactorMethod?: 'EMAIL_OTP' | 'AUTHENTICATOR_APP';
        totpEnabled?: boolean;
        hasTotpConfigured: boolean;
        recoveryCodesRemaining: number;
        tokenVersion: number;
        enforceSingleIp?: boolean;
        globalSingleIpEnforced?: boolean;
        lastLoginIp?: string | null;
        activeSessions: Array<{
          id: string;
          familyId: string | null;
          ipAddress: string | null;
          userAgent: string | null;
          lastUsedAt: string | null;
          createdAt: string;
          expiresAt: string;
        }>;
      }>('/auth/security')
      .then((res) => res.data),
  authToggleSingleIp: (enabled: boolean) =>
    api
      .post<{ enforceSingleIp: boolean; userPreference: boolean; globalSingleIpEnforced: boolean }>(
        '/auth/security/single-ip',
        { enabled },
      )
      .then((res) => res.data),
  authSetupTotp: () =>
    api
      .post<{
        qrCodeDataUrl: string;
        manualKey: string;
        otpauthUrl: string;
        secret: string;
        otpauthUri: string;
        email: string;
        issuer: string;
      }>('/auth/totp/setup')
      .then((res) => res.data),
  authVerifyTotpSetup: (code: string) =>
    api
      .post<{ enabled: boolean; totpEnabled: boolean; method: string; recoveryCodes: string[] }>(
        '/auth/totp/verify-setup',
        { code },
      )
      .then((res) => res.data),
  authDisableTotp: (currentPassword?: string) =>
    api
      .post<{ totpEnabled: boolean; preferredTwoFactorMethod?: 'EMAIL_OTP' | 'AUTHENTICATOR_APP'; twoFactorEnabled: boolean }>('/auth/totp/disable', {
        ...(currentPassword ? { currentPassword } : {}),
      })
      .then((res) => res.data),
  authSetPreferredTwoFactorMethod: (method: 'EMAIL_OTP' | 'AUTHENTICATOR_APP') =>
    api
      .patch<{ preferredTwoFactorMethod: 'EMAIL_OTP' | 'AUTHENTICATOR_APP' }>('/auth/2fa/preferred-method', { method })
      .then((res) => res.data),
  authConfirmTotp: (secret: string, code: string) =>
    api
      .post<{ enabled: boolean; method: string; recoveryCodes: string[] }>('/auth/2fa/totp/confirm', { secret, code })
      .then((res) => res.data),
  authToggleTwoFactor: (
    enabled: boolean,
    method?: 'EMAIL_OTP' | 'TOTP' | 'BOTH',
    channel?: 'EMAIL' | 'SMS_WHATSAPP' | 'TOTP' | 'NONE',
    currentPassword?: string,
  ) =>
    api
      .post<{ twoFactorEnabled: boolean; twoFactorMethod: string; twoFactorChannel?: string; recoveryCodes?: string[] }>(
        '/auth/2fa/toggle',
        { enabled, method, channel, ...(currentPassword ? { currentPassword } : {}) },
      )
      .then((res) => res.data),
  authSendContactOtp: (channel: 'EMAIL' | 'SMS_WHATSAPP', destination: string) =>
    api
      .post<{
        sent: boolean;
        otpId: string;
        channel: 'EMAIL' | 'SMS_WHATSAPP';
        destination: string;
        maskedDestination: string;
        expiresInSeconds: number;
        deliveryMode?: string;
      }>('/auth/contact/send-otp', { channel, destination })
      .then((res) => res.data),
  authVerifyContactOtp: (channel: 'EMAIL' | 'SMS_WHATSAPP', destination: string, code: string) =>
    api
      .post<{
        verified: boolean;
        channel: 'EMAIL' | 'SMS_WHATSAPP';
        email: string;
        phoneNumber: string | null;
        emailVerified: boolean;
        phoneVerified: boolean;
      }>('/auth/contact/verify-otp', { channel, destination, code })
      .then((res) => res.data),
  authChangePassword: (currentPassword: string | undefined, newPassword: string) =>
    api
      .post<{ updated: boolean; message: string }>('/auth/change-password', {
        ...(currentPassword ? { currentPassword } : {}),
        newPassword,
      })
      .then((res) => res.data),
  authRegenerateRecoveryCodes: () =>
    api.post<{ recoveryCodes: string[] }>('/auth/2fa/recovery-codes/regenerate').then((res) => res.data),
  authRevokeSession: (sessionId: string) =>
    api.delete<{ revoked: boolean; sessionId: string }>(`/auth/sessions/${sessionId}`).then((res) => res.data),
  authRevokeAllSessions: () =>
    api.post<{ revokedAll: boolean; tokenVersion: number }>('/auth/sessions/revoke-all').then((res) => res.data),
  superAdminUpdatePaymentSettings: (
    data: Partial<PlatformPaymentSettingsRecord> & { id?: unknown; createdAt?: unknown; updatedAt?: unknown },
  ) => {
    const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...editable } = data;
    return api
      .patch<PlatformPaymentSettingsRecord>('/super-admin/payment-settings', editable)
      .then((res) => res.data);
  },
  superAdminPaymentAccounts: () =>
    api.get<PlatformPaymentAccountRecord[]>('/super-admin/payment-accounts').then((res) => res.data),
  superAdminCreatePaymentAccount: (
    data: PlatformPaymentAccountInput & { id?: unknown; createdAt?: unknown; updatedAt?: unknown },
  ) => {
    const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...editable } = data;
    return api
      .post<PlatformPaymentAccountRecord>('/super-admin/payment-accounts', editable)
      .then((res) => res.data);
  },
  superAdminUpdatePaymentAccount: (
    id: string,
    data: Partial<PlatformPaymentAccountInput> & { id?: unknown; createdAt?: unknown; updatedAt?: unknown },
  ) => {
    const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...editable } = data;
    return api
      .patch<PlatformPaymentAccountRecord>(`/super-admin/payment-accounts/${id}`, editable)
      .then((res) => res.data);
  },
  superAdminDeletePaymentAccount: (id: string) =>
    api.delete<{ deleted: boolean; id: string; label: string }>(`/super-admin/payment-accounts/${id}`).then((res) => res.data),
  subscriptionPaymentAccounts: (audience?: PlatformPaymentAccountAudience) =>
    api
      .get<{
        accounts: PlatformPaymentAccountRecord[];
        billingSupportWhatsApp: string;
        paymentInstructionsNote: string;
      }>('/subscription/payment-accounts', {
        params: audience ? { audience } : undefined,
      })
      .then((res) => res.data),
  superAdminPaymentRequests: () =>
    api
      .get<{ pendingCount: number; requests: SuperAdminPaymentRequestRow[] }>('/super-admin/payment-requests')
      .then((res) => res.data),
  superAdminApprovePayment: (id: string) =>
    api.post(`/super-admin/payment-requests/${id}/approve`).then((res) => res.data),
  superAdminRejectPayment: (id: string, rejectionReason: string) =>
    api.post(`/super-admin/payment-requests/${id}/reject`, { rejectionReason }).then((res) => res.data),
  updateStoreBranding: (
    storeId: string,
    data: {
      displayName?: string;
      tagline?: string;
      logoUrl?: string | null;
      primaryColor?: string;
      accentColor?: string;
      themePreset?: string;
      showPoweredByDharix?: boolean;
    },
  ) => api.patch(`/stores/${storeId}/branding`, data).then((res) => res.data),
  storeReceiptConfig: (storeId: string) =>
    api.get(`/stores/${storeId}/receipt-config`).then((res) => res.data),
  updateStoreReceiptConfig: (storeId: string, data: Record<string, unknown>) =>
    api.patch(`/stores/${storeId}/receipt-config`, data).then((res) => res.data),
  catalogHierarchy: () => api.get<CatalogHierarchyResponse>('/products/hierarchy').then((res) => res.data),
  createDepartment: (data: { name: string; code?: string }) =>
    api.post<DepartmentRecord>('/products/departments', data).then((res) => res.data),
  archiveDepartment: (id: string) => api.delete(`/products/departments/${id}`).then((res) => res.data),
  createCollection: (data: { departmentId: string; name: string; code?: string }) =>
    api.post<CollectionRecord>('/products/collections', data).then((res) => res.data),
  archiveCollection: (id: string) => api.delete(`/products/collections/${id}`).then((res) => res.data),
  createSubcategory: (data: { departmentId: string; collectionId?: string; name: string }) =>
    api.post<SubcategoryRecord>('/products/subcategories', data).then((res) => res.data),
  archiveSubcategory: (id: string) => api.delete(`/products/subcategories/${id}`).then((res) => res.data),
  importProductsBatch: (data: { duplicateStrategy: 'SKIP' | 'UPDATE'; rows: BulkImportRowPayload[] }) =>
    api.post<BulkImportResult>('/products/import-batch', data).then((res) => res.data),
  sampleDataSummary: () =>
    api
      .get<{ sampleProductCount: number; deletableCount: number; archiveOnlyCount: number }>(
        '/products/sample-data/summary',
      )
      .then((res) => res.data),
  clearSampleData: () =>
    api
      .delete<{ cleared: boolean; deletedCount: number; archivedCount: number; message: string }>(
        '/products/sample-data',
      )
      .then((res) => res.data),
  storeStaffIds: (storeId: string) =>
    api
      .get<{
        store: { id: string; name: string; city: string };
        canEditAllIds: boolean;
        canEditSalespersonIds: boolean;
        staff: Array<{
          id: string;
          userId: string;
          storeId: string | null;
          storeName: string;
          role: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON';
          storeStaffCode: string | null;
          hasPin: boolean;
          isActive: boolean;
          name: string;
          email: string;
          lastLoginAt: string | null;
          canEdit: boolean;
        }>;
      }>(`/stores/${storeId}/staff-ids`)
      .then((res) => res.data),
  createStoreStaffId: (
    storeId: string,
    data: {
      name: string;
      email: string;
      password: string;
      role: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON';
      storeStaffCode?: string;
      pinCode?: string;
    },
  ) => api.post(`/stores/${storeId}/staff-ids`, data).then((res) => res.data),
  updateStoreStaffId: (
    storeId: string,
    storeUserId: string,
    data: {
      name?: string;
      storeStaffCode?: string;
      role?: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON';
      newPassword?: string;
      newPinCode?: string;
      isActive?: boolean;
    },
  ) => api.patch(`/stores/${storeId}/staff-ids/${storeUserId}`, data).then((res) => res.data),
  superAdminDharixManagers: () =>
    api
      .get<{
        managers: Array<{
          id: string;
          name: string;
          email: string;
          isActive: boolean;
          lastLoginAt: string | null;
          createdAt: string;
          assignedCompanies: Array<{
            assignmentId: string;
            companyId: string;
            companyName: string;
            planTier: string;
            subscriptionStatus: string;
            storesCount: number;
            staffCount: number;
            assignedAt: string;
          }>;
        }>;
        availableCompanies: Array<{ id: string; name: string; planTier: string; subscriptionStatus: string }>;
      }>('/super-admin/dharix-managers')
      .then((res) => res.data),
  superAdminCreateDharixManager: (data: { name: string; email: string; password: string; companyIds?: string[] }) =>
    api.post('/super-admin/dharix-managers', data).then((res) => res.data),
  superAdminAssignCompanyToManager: (managerId: string, companyId: string) =>
    api.post(`/super-admin/dharix-managers/${managerId}/assign`, { companyId }).then((res) => res.data),
  superAdminRevokeCompanyFromManager: (managerId: string, companyId: string) =>
    api.delete(`/super-admin/dharix-managers/${managerId}/companies/${companyId}`).then((res) => res.data),
  superAdminUpdateDharixManager: (
    managerId: string,
    data: { name?: string; isActive?: boolean; newPassword?: string },
  ) => api.patch(`/super-admin/dharix-managers/${managerId}`, data).then((res) => res.data),
  superAdminDeleteDharixManager: (managerId: string) =>
    api.delete(`/super-admin/dharix-managers/${managerId}`).then((res) => res.data),
  managerAdminCompanies: () =>
    api
      .get<{
        companies: Array<{
          id: string;
          name: string;
          ownerName: string;
          ownerEmail: string;
          ownerPhone?: string;
          planTier: string;
          subscriptionStatus: string;
          trialEndsAt: string;
          currentPeriodEndsAt: string | null;
          maxStores: number | null;
          maxUsersPerStore: number | null;
          storesCount: number;
          totalStoresCount?: number;
          staffCount: number;
          stores: Array<{
            id: string;
            name: string;
            displayName?: string;
            tagline?: string;
            city: string;
            address?: string;
            phone?: string;
            registerNumber: string;
            themePreset: string;
            primaryColor?: string;
            accentColor?: string;
            isActive?: boolean;
            invoiceTemplate: string;
            digitalQrEnabled: boolean;
            fbrEnabled: boolean;
            receiptConfig?: Record<string, unknown> | null;
          }>;
        }>;
      }>('/manager-admin/companies')
      .then((res) => res.data),
  managerAdminCompanyStaffIds: (companyId: string) =>
    api
      .get<
        Array<{
          id: string;
          userId: string;
          name: string;
          email: string;
          role: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON';
          storeStaffCode: string | null;
          storeId: string | null;
          storeName: string;
          hasPin: boolean;
          isActive: boolean;
          lastLoginAt: string | null;
        }>
      >(`/manager-admin/companies/${companyId}/staff-ids`)
      .then((res) => res.data),
  managerAdminCreateStaffId: (
    companyId: string,
    data: {
      name: string;
      email: string;
      password: string;
      role: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON';
      storeId?: string;
      storeStaffCode?: string;
      pinCode?: string;
    },
  ) => api.post(`/manager-admin/companies/${companyId}/staff-ids`, data).then((res) => res.data),
  managerAdminUpdateStaffId: (
    companyId: string,
    storeUserId: string,
    data: {
      name?: string;
      storeStaffCode?: string;
      role?: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON';
      newPassword?: string;
      newPinCode?: string;
      isActive?: boolean;
    },
  ) => api.patch(`/manager-admin/companies/${companyId}/staff-ids/${storeUserId}`, data).then((res) => res.data),
  managerAdminBranches: (companyId: string) =>
    api
      .get<{
        companyId: string;
        companyName: string;
        planTier: string;
        maxStores: number | null;
        activeStoresCount: number;
        branches: Array<{
          id: string;
          name: string;
          displayName: string;
          tagline: string;
          city: string;
          address: string;
          phone: string;
          registerNumber: string;
          themePreset: string;
          primaryColor: string;
          accentColor: string;
          isActive: boolean;
          receiptConfig: Record<string, unknown> | null;
        }>;
      }>(`/manager-admin/companies/${companyId}/branches`)
      .then((res) => res.data),
  managerAdminCreateBranch: (
    companyId: string,
    data: {
      name: string;
      displayName?: string;
      city?: string;
      address?: string;
      phone?: string;
      registerNumber?: string;
      themePreset?: string;
    },
  ) => api.post(`/manager-admin/companies/${companyId}/branches`, data).then((res) => res.data),
  managerAdminUpdateBranch: (
    companyId: string,
    storeId: string,
    data: {
      name?: string;
      displayName?: string;
      tagline?: string;
      city?: string;
      address?: string;
      phone?: string;
      registerNumber?: string;
      themePreset?: string;
      primaryColor?: string;
      accentColor?: string;
      isActive?: boolean;
      receiptConfig?: Record<string, unknown>;
    },
  ) => api.patch(`/manager-admin/companies/${companyId}/branches/${storeId}`, data).then((res) => res.data),
  managerAdminTaxSecurity: (companyId: string) =>
    api
      .get<{
        companyId: string;
        businessId: string;
        ntn: string;
        strn: string;
        fbrPosId: string;
        isFbrEnabled: boolean;
        defaultTaxRate: number;
        maxSalespersonDiscountPercent: number;
        requireManagerPinForReturns: boolean;
        blindShiftClose: boolean;
        stores: Array<{ id: string; name: string; city: string }>;
        taxSlabs: Array<{
          id: string;
          name: string;
          rate: number;
          storeId: string | null;
          storeName: string;
          isDefault: boolean;
        }>;
      }>(`/manager-admin/companies/${companyId}/tax-security`)
      .then((res) => res.data),
  managerAdminUpdateTaxSecurity: (
    companyId: string,
    data: {
      ntn?: string;
      strn?: string;
      fbrPosId?: string;
      isFbrEnabled?: boolean;
      defaultTaxRate?: number;
      maxSalespersonDiscountPercent?: number;
      requireManagerPinForReturns?: boolean;
      blindShiftClose?: boolean;
      addTaxSlab?: { name: string; rate: number; storeId?: string; isDefault?: boolean };
      deleteTaxSlabId?: string;
      setDefaultTaxSlabId?: string;
    },
  ) => api.patch(`/manager-admin/companies/${companyId}/tax-security`, data).then((res) => res.data),
  managerAdminCompanyHealth: (companyId: string) =>
    api
      .get<{
        companyId: string;
        companyName: string;
        planTier: string;
        subscriptionStatus: string;
        trialEndsAt: string;
        openSyncConflicts: number;
        conflicts?: Array<{ id: string; conflictType: string; entityType: string; details: string; createdAt: string }>;
        lowStockCount?: number;
        lowStockItems?: Array<{ id: string; name: string; sku: string; stockQuantity: number; stockAlertLevel: number }>;
        pendingPaymentRequests: number;
        onboardingChecklist?: Array<{ key: string; label: string; done: boolean }>;
        branches: Array<{
          id: string;
          name: string;
          city: string;
          themePreset: string;
          invoiceTemplate: string;
          digitalQrEnabled: boolean;
          fbrEnabled: boolean;
          taxSlabs: Array<{ name: string; rate: number }>;
        }>;
      }>(`/manager-admin/companies/${companyId}/health`)
      .then((res) => res.data),
  managerAdminExtendTrial: (companyId: string, days: number) =>
    api.post(`/manager-admin/companies/${companyId}/extend-trial`, { days }).then((res) => res.data),
  stockTransfers: (params?: { direction?: 'all' | 'incoming' | 'outgoing' | 'discrepancy'; status?: string }) =>
    api.get<StockTransferListResponse>('/stock-transfers', { params }).then((res) => res.data),
  branchTransferCatalog: (storeId: string) =>
    api.get<BranchCatalogTransferItem[]>(`/stock-transfers/branch-catalog/${storeId}`).then((res) => res.data),
  createStockTransfer: (data: {
    fromStoreId: string;
    toStoreId: string;
    courierOrDriverName?: string;
    trackingOrVehicleRef?: string;
    notes?: string;
    dispatchImmediately?: boolean;
    items: Array<{ productId: string; dispatchedQty: number; dispatchedSerials?: string[] }>;
  }) => api.post<StockTransferRecord>('/stock-transfers', data).then((res) => res.data),
  receiveStockTransfer: (
    id: string,
    data: {
      items: Array<{
        transferItemId: string;
        receivedQty: number;
        missingOrDamagedQty?: number;
        receivedSerials?: string[];
      }>;
      discrepancyNotes?: string;
    },
  ) => api.post<StockTransferRecord>(`/stock-transfers/${id}/receive`, data).then((res) => res.data),
  resolveTransferDiscrepancy: (id: string, data: { resolutionNotes: string; markCompleted?: boolean }) =>
    api.post<StockTransferRecord>(`/stock-transfers/${id}/resolve-discrepancy`, data).then((res) => res.data),
  cancelStockTransfer: (id: string) =>
    api.post<StockTransferRecord>(`/stock-transfers/${id}/cancel`).then((res) => res.data),
  loyaltyConfig: () => api.get<LoyaltyProgramConfigRecord>('/loyalty/config').then((res) => res.data),
  updateLoyaltyConfig: (data: Partial<LoyaltyProgramConfigRecord>) =>
    api.patch<LoyaltyProgramConfigRecord>('/loyalty/config', data).then((res) => res.data),
  loyaltySummary: () => api.get<LoyaltySummaryRecord>('/loyalty/summary').then((res) => res.data),
  customerLoyalty: (customerId: string) =>
    api.get<CustomerLoyaltyDetailResponse>(`/loyalty/customers/${customerId}`).then((res) => res.data),
  adjustCustomerLoyalty: (customerId: string, data: { pointsDelta: number; notes?: string }) =>
    api.post(`/loyalty/customers/${customerId}/adjust`, data).then((res) => res.data),
  promoCoupons: () => api.get<PromoCouponRecord[]>('/loyalty/coupons').then((res) => res.data),
  createPromoCoupon: (data: {
    code: string;
    title: string;
    discountType: 'PERCENTAGE' | 'FIXED_AMOUNT';
    discountValue: number;
    minCartSubtotalPkr?: number;
    maxDiscountCapPkr?: number | null;
    applicableDepartmentId?: string | null;
    applicableCollectionId?: string | null;
    validFrom?: string | null;
    validUntil?: string | null;
    totalUsageLimit?: number | null;
    perCustomerLimit?: number;
    isActive?: boolean;
  }) => api.post<PromoCouponRecord>('/loyalty/coupons', data).then((res) => res.data),
  updatePromoCoupon: (id: string, data: Partial<PromoCouponRecord>) =>
    api.patch<PromoCouponRecord>(`/loyalty/coupons/${id}`, data).then((res) => res.data),
  deletePromoCoupon: (id: string) => api.delete(`/loyalty/coupons/${id}`).then((res) => res.data),
  validatePromoCoupon: (data: {
    code: string;
    customerId?: string | null;
    items: Array<{ productId: string; departmentId?: string | null; collectionId?: string | null; lineSubtotal: number }>;
  }) => api.post<ValidateCouponResult>('/loyalty/coupons/validate', data).then((res) => res.data),
  giftCards: (params?: { search?: string; status?: string }) =>
    api.get<GiftCardRecord[]>('/loyalty/gift-cards', { params }).then((res) => res.data),
  lookupGiftCard: (code: string) =>
    api.get<GiftCardRecord>(`/loyalty/gift-cards/lookup/${encodeURIComponent(code.trim())}`).then((res) => res.data),
  giftCardHistory: (id: string) =>
    api.get<GiftCardRecord>(`/loyalty/gift-cards/${id}/history`).then((res) => res.data),
  issueGiftCard: (data: {
    cardCode?: string;
    initialBalancePkr: number;
    purchaserCustomerId?: string | null;
    recipientName?: string;
    recipientPhone?: string;
    expiresAt?: string | null;
    paymentMethod?: 'CASH' | 'CARD' | 'EASYPAISA' | 'JAZZCASH' | 'BANK_RAAST';
    notes?: string;
  }) => api.post<GiftCardRecord>('/loyalty/gift-cards', data).then((res) => res.data),
  voidGiftCard: (id: string, reason?: string) =>
    api.post<GiftCardRecord>(`/loyalty/gift-cards/${id}/void`, { reason }).then((res) => res.data),
  notifications: (params?: { category?: string; unreadOnly?: boolean }) =>
    api.get<NotificationListResponse>('/notifications', { params }).then((res) => res.data),
  markNotificationRead: (id: string) =>
    api.post<SystemNotificationRecord>(`/notifications/${id}/read`).then((res) => res.data),
  markAllNotificationsRead: () =>
    api.post<{ updatedCount: number }>('/notifications/read-all').then((res) => res.data),
  notificationPreferences: (storeId?: string) =>
    api
      .get<NotificationPreferenceRecord>('/notifications/preferences', {
        params: storeId ? { storeId } : undefined,
      })
      .then((res) => res.data),
  updateNotificationPreferences: (data: Partial<NotificationPreferenceRecord>) =>
    api.patch<NotificationPreferenceRecord>('/notifications/preferences', data).then((res) => res.data),
  sendTestNotification: () => api.post<SystemNotificationRecord>('/notifications/test').then((res) => res.data),
  sendDailyClosingNow: (data?: { storeId?: string; shiftId?: string }) =>
    api.post<SystemNotificationRecord>('/notifications/daily-closing/send', data || {}).then((res) => res.data),
  updateInventoryThresholds: (inventoryId: string, data: { lowStockThreshold: number; preferredReorderQty: number }) =>
    api.patch(`/notifications/inventory/${inventoryId}/thresholds`, data).then((res) => res.data),
  createDraftPoFromLowStock: (data: { productIds: string[]; storeId?: string }) =>
    api
      .post<{
        createdCount: number;
        purchaseOrders: Array<{ id: string; poNumber: string; supplierId: string; itemCount: number; totalAmount: number }>;
      }>('/notifications/low-stock/create-draft-po', data)
      .then((res) => res.data),
};
