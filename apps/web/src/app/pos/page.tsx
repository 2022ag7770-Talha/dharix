'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeftRight,
  Award,
  Barcode,
  Bookmark,
  Calculator,
  ChevronDown,
  ChevronUp,
  Clock,
  FolderClock,
  Gift,
  KeyRound,
  Lock,
  Minus,
  PackagePlus,
  Pencil,
  Percent,
  Plus,
  Receipt,
  ReceiptText,
  RotateCcw,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Split,
  Tag,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useRef, useEffect, useMemo } from 'react';
import { KhataCollectModal } from '@/components/customers/khata-collect-modal';
import { ClockPunchModal } from '@/components/employees/clock-punch-modal';
import { ErrorState } from '@/components/feedback/error-state';
import { LoadingState } from '@/components/feedback/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { ExpressRegisterPanel } from '@/components/pos/express-register-panel';
import { ManagerPinModal } from '@/components/pos/manager-pin-modal';
import { NewCustomerModal } from '@/components/pos/new-customer-modal';
import { QuickAddProductModal } from '@/components/pos/quick-add-product-modal';
import { ReturnExchangePanel, type PreparedReturnDraft } from '@/components/pos/return-exchange-panel';
import { SerialCaptureModal } from '@/components/pos/serial-capture-modal';
import { CloseShiftModal, OpenShiftModal } from '@/components/pos/shift-modal';
import { TodaySalesDrawer } from '@/components/pos/today-sales-drawer';
import { useAuth } from '@/contexts/auth-context';
import { useOffline } from '@/contexts/offline-context';
import { api } from '@/lib/api';
import {
  blockInvalidNumberKey,
  preventWheelChange,
  sanitizePositiveNumberInput,
} from '@/lib/numeric-input';
import { offlineDb } from '@/lib/offline-db';
import {
  resources,
  type CreateSaleReturnPayload,
  type Customer,
  type GiftCardRecord,
  type Product,
  type ValidateCouponResult,
  type VerifyPinResult,
} from '@/lib/resources';
import { generateClientTransactionId, generateOfflineReceiptNumber } from '@/lib/sync';

type CartLine = { product: Product; quantity: number; serialNumbers: string[] };
type PaymentMethod = 'cash' | 'card' | 'bank' | 'easypaisa' | 'jazzcash' | 'gift_card' | 'credit' | 'split';
type SplitLeg = { method: 'cash' | 'card' | 'bank' | 'easypaisa' | 'jazzcash' | 'gift_card'; amount: string; reference: string };
type ParkedCart = {
  id: string;
  label: string;
  parkedAt: string;
  cart: CartLine[];
  customerId: string;
  discountInput: string;
  discountMode: 'pkr' | 'percent';
  taxRateInput: string;
};

const PAYMENT_METHODS: Array<{ id: PaymentMethod; label: string }> = [
  { id: 'cash', label: '💵 Cash' },
  { id: 'card', label: '💳 Card' },
  { id: 'bank', label: '🏦 Bank / Raast' },
  { id: 'easypaisa', label: '📱 EasyPaisa' },
  { id: 'jazzcash', label: '📱 JazzCash' },
  { id: 'gift_card', label: '🎁 Gift Card' },
  { id: 'credit', label: '📒 Khata Udhaar' },
  { id: 'split', label: '🔀 Split Pay' },
];

export default function PosPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { isOnline, enqueue } = useOffline();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const checkoutInFlightRef = useRef(false);
  const [search, setSearch] = useState('');
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string>('ALL');
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>('ALL');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customerId, setCustomerId] = useState('');
  const [localAddedCustomers, setLocalAddedCustomers] = useState<Customer[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [amountPaid, setAmountPaid] = useState('');
  const [discountInput, setDiscountInput] = useState('');
  const [discountMode, setDiscountMode] = useState<'pkr' | 'percent'>('pkr');
  const [splitLegs, setSplitLegs] = useState<SplitLeg[]>([
    { method: 'cash', amount: '', reference: '' },
    { method: 'easypaisa', amount: '', reference: '' },
  ]);
  const [error, setError] = useState<string | null>(null);
  const [offlineNotice, setOfflineNotice] = useState<string | null>(null);
  const [showNewCustomerModal, setShowNewCustomerModal] = useState(false);
  const [showTodaySalesDrawer, setShowTodaySalesDrawer] = useState(false);
  const [showSavedCarts, setShowSavedCarts] = useState(false);
  const [parkedCarts, setParkedCarts] = useState<ParkedCart[]>([]);

  // Promo Coupon, Loyalty Points & Store Gift Card state
  const [showPromoAccordion, setShowPromoAccordion] = useState(false);
  const [couponCodeInput, setCouponCodeInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<ValidateCouponResult | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [isValidatingCoupon, setIsValidatingCoupon] = useState(false);
  const [pointsToRedeemInput, setPointsToRedeemInput] = useState('');
  const [giftCardCodeInput, setGiftCardCodeInput] = useState('');
  const [appliedGiftCard, setAppliedGiftCard] = useState<GiftCardRecord | null>(null);
  const [giftCardError, setGiftCardError] = useState<string | null>(null);
  const [isCheckingGiftCard, setIsCheckingGiftCard] = useState(false);

  // POS Mode (Sale vs Return/Exchange) & Express Register Mode (default for SIMPLE_SHOP, toggleable by all)
  const [posMode, setPosMode] = useState<'sale' | 'return'>('sale');
  const [registerMode, setRegisterMode] = useState<boolean>(false);
  const [registerModeInitialized, setRegisterModeInitialized] = useState(false);
  const [showQuickAddModal, setShowQuickAddModal] = useState(false);
  const [quickAddCallback, setQuickAddCallback] = useState<((product: Product) => void) | null>(null);

  useEffect(() => {
    if (!registerModeInitialized && user?.company?.planTier) {
      setRegisterMode(user.company.planTier === 'SIMPLE_SHOP');
      setRegisterModeInitialized(true);
    }
  }, [registerModeInitialized, user?.company?.planTier]);
  const [initialReturnQuery, setInitialReturnQuery] = useState('');
  const [activeExchangeReturn, setActiveExchangeReturn] = useState<PreparedReturnDraft | null>(null);
  const [exchangeRefundMethod, setExchangeRefundMethod] = useState<
    'CASH' | 'CARD' | 'EASYPAISA' | 'JAZZCASH' | 'KHATA_CREDIT'
  >('CASH');
  const [pendingReturnDraft, setPendingReturnDraft] = useState<PreparedReturnDraft | null>(null);
  const [discountOverride, setDiscountOverride] = useState<{
    approvedByUserId: string;
    approvedByName: string;
    reason: string;
    approvedPercent: number;
  } | null>(null);
  const [returnOverride, setReturnOverride] = useState<{
    approvedByUserId: string;
    approvedByName: string;
    reason: string;
  } | null>(null);
  const [pinModalState, setPinModalState] = useState<{
    isOpen: boolean;
    action: 'POS_DISCOUNT_OVERRIDE' | 'POS_RETURN_OVERRIDE' | 'POS_CREDIT_LIMIT_OVERRIDE';
    reason: string;
    metadata?: Record<string, unknown>;
    pendingCallback?:
      | 'checkout'
      | 'switch-return'
      | 'discount-unlock'
      | 'submit-refund'
      | 'submit-exchange'
      | 'credit-limit-checkout';
  }>({
    isOpen: false,
    action: 'POS_DISCOUNT_OVERRIDE',
    reason: '',
  });
  const [showCollectKhataModal, setShowCollectKhataModal] = useState(false);
  const [showClockPunchModal, setShowClockPunchModal] = useState(false);
  const [soldByUserId, setSoldByUserId] = useState('');

  // Register Shift (Open Gate & Close Z-Report) state
  const [shiftDismissedForDemo, setShiftDismissedForDemo] = useState(false);
  const [showCloseShiftModal, setShowCloseShiftModal] = useState(false);

  // Mandatory IMEI / Serial Capture Modal state
  const [serialModalState, setSerialModalState] = useState<{
    isOpen: boolean;
    product: Product | null;
    targetQuantity: number;
    existingSerials: string[];
    isEditingExisting: boolean;
  }>({
    isOpen: false,
    product: null,
    targetQuantity: 1,
    existingSerials: [],
    isEditingExisting: false,
  });

  const normalizedLegacyRole = String(user?.role?.name ?? '').toUpperCase();
  const isManagerOrOwner = Boolean(
    user &&
      (user.storeRole === 'COMPANY_OWNER' ||
        user.storeRole === 'STORE_MANAGER' ||
        (!user.storeRole &&
          (normalizedLegacyRole === 'OWNER' ||
            normalizedLegacyRole === 'ADMIN' ||
            normalizedLegacyRole === 'STORE_MANAGER' ||
            normalizedLegacyRole === 'MANAGER'))),
  );
  const parkedCartStorageKey = `dharix-parked-carts-${user?.activeStoreId ?? 'default'}`;

  // Load parked carts for the active store from localStorage (offline-safe)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(parkedCartStorageKey);
      setParkedCarts(raw ? (JSON.parse(raw) as ParkedCart[]) : []);
    } catch {
      setParkedCarts([]);
    }
  }, [parkedCartStorageKey]);

  const persistParkedCarts = (next: ParkedCart[]) => {
    setParkedCarts(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(parkedCartStorageKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
    }
  };

  // Auto-focus search input on page load and handle ?mode=return&invoice=... + header pill toggle
  useEffect(() => {
    searchInputRef.current?.focus();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const modeParam = params.get('mode');
      const invoiceParam = params.get('invoice') || '';
      if (invoiceParam) {
        setInitialReturnQuery(invoiceParam);
      }
      if (modeParam === 'return') {
        setPosMode('return');
      }
      if (params.get('drawer') === 'today-sales') {
        setShowTodaySalesDrawer(true);
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onHeaderToggle = () => {
      setPosMode((current) => (current === 'return' ? 'sale' : 'return'));
    };
    const onOpenTodaySales = () => {
      setShowTodaySalesDrawer(true);
    };
    window.addEventListener('dharix-pos-toggle-mode', onHeaderToggle);
    window.addEventListener('dharix-pos-open-today-sales', onOpenTodaySales);
    return () => {
      window.removeEventListener('dharix-pos-toggle-mode', onHeaderToggle);
      window.removeEventListener('dharix-pos-open-today-sales', onOpenTodaySales);
    };
  }, []);

  // Global POS keyboard shortcuts: F2 search, F4 park/saved carts, F8 checkout focus, F9 quick add item, Esc close modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const anyModalOpen =
        showNewCustomerModal ||
        showTodaySalesDrawer ||
        pinModalState.isOpen ||
        showCloseShiftModal ||
        showClockPunchModal ||
        serialModalState.isOpen ||
        showQuickAddModal;
      if (e.key === 'F2' && !anyModalOpen) {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === 'F4' && !anyModalOpen) {
        e.preventDefault();
        if (cart.length > 0) {
          handleParkCurrentCart();
        } else {
          setShowSavedCarts((prev) => !prev);
        }
      } else if (e.key === 'F8' && !anyModalOpen) {
        e.preventDefault();
        const payEl = document.querySelector<HTMLInputElement>('input[placeholder*="tendered" i], input[aria-label*="Amount" i]');
        if (payEl) {
          payEl.focus();
          payEl.select();
        } else {
          const checkoutBtn = document.querySelector<HTMLButtonElement>('button[data-pos-checkout="true"]');
          checkoutBtn?.focus();
        }
      } else if (e.key === 'F9' && !anyModalOpen) {
        e.preventDefault();
        setShowQuickAddModal(true);
      } else if (e.key === 'Escape') {
        if (showQuickAddModal) {
          setShowQuickAddModal(false);
        } else if (pinModalState.isOpen) {
          setPinModalState((prev) => ({ ...prev, isOpen: false }));
        } else if (serialModalState.isOpen) {
          setSerialModalState((prev) => ({ ...prev, isOpen: false }));
        } else if (showClockPunchModal) {
          setShowClockPunchModal(false);
        } else if (showCloseShiftModal) {
          setShowCloseShiftModal(false);
        } else if (showNewCustomerModal) {
          setShowNewCustomerModal(false);
        } else if (showTodaySalesDrawer) {
          setShowTodaySalesDrawer(false);
        } else if (showSavedCarts) {
          setShowSavedCarts(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    cart.length,
    showNewCustomerModal,
    showTodaySalesDrawer,
    showSavedCarts,
    showQuickAddModal,
    pinModalState.isOpen,
    showCloseShiftModal,
    showClockPunchModal,
    serialModalState.isOpen,
  ]);

  const staffProfilesQuery = useQuery({
    queryKey: ['pos-staff-profiles', user?.activeStoreId],
    queryFn: () => resources.staffProfiles(user?.activeStoreId || undefined),
    staleTime: 60_000,
  });

  const loyaltyConfigQuery = useQuery({
    queryKey: ['pos-loyalty-config'],
    queryFn: resources.loyaltyConfig,
    staleTime: 60_000,
  });

  const addWithScannedSerial = (product: Product, scannedSerial: string) => {
    const cleanSerial = scannedSerial.trim();
    const existingLine = cart.find((line) => line.product.id === product.id);
    if (existingLine?.serialNumbers.some((s) => s.toLowerCase() === cleanSerial.toLowerCase())) {
      setError(`${product.serialLabel || 'IMEI/Serial'} "${cleanSerial}" is already in the cart.`);
      return;
    }

    setCart((lines) => {
      const existing = lines.find((line) => line.product.id === product.id);
      if (existing) {
        const nextSerials = [...existing.serialNumbers, cleanSerial];
        return lines.map((line) =>
          line.product.id === product.id
            ? { ...line, quantity: Math.max(line.quantity + 1, nextSerials.length), serialNumbers: nextSerials }
            : line,
        );
      }
      return [...lines, { product, quantity: 1, serialNumbers: [cleanSerial] }];
    });
    setError(null);
  };

  const handleSearchKeyDown = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const rawTrimmed = search.trim();
      const query = rawTrimmed.toLowerCase();
      if (!query) return;

      let items = products.data?.items ?? [];

      const findMatch = (list: Product[]) => {
        for (const p of list) {
          const serialHit = p.serials?.find(
            (s) =>
              (s.status === 'IN_STOCK' || s.status === 'RETURNED') &&
              s.serialNumber.toLowerCase() === query,
          );
          if (serialHit) return { product: p, serialNumber: serialHit.serialNumber };
        }
        const exactProd = list.find(
          (p) =>
            p.sku.toLowerCase() === query ||
            (p.barcode && p.barcode.toLowerCase() === query),
        );
        if (exactProd) return { product: exactProd, serialNumber: null };
        return null;
      };

      let hit = findMatch(items);
      if (!hit) {
        try {
          const fetched = await resources.products(rawTrimmed, 1);
          items = fetched.items ?? [];
          hit = findMatch(items);
        } catch {
          // Offline fallback: use cached query items
        }
      }

      const resolvedProduct = hit?.product ?? items[0];
      if (resolvedProduct) {
        if (hit?.serialNumber) {
          addWithScannedSerial(resolvedProduct, hit.serialNumber);
          setSearch('');
          setTimeout(() => searchInputRef.current?.focus(), 20);
        } else {
          add(resolvedProduct);
          setSearch('');
          if (!isProductSerialRequired(resolvedProduct)) {
            setTimeout(() => searchInputRef.current?.focus(), 20);
          }
        }
      }
    }
  };

  const products = useQuery({
    queryKey: ['pos-products', search, user?.activeStoreId],
    queryFn: () => resources.products(search),
  });

  const hierarchyQuery = useQuery({
    queryKey: ['pos-catalog-hierarchy', user?.activeStoreId],
    queryFn: resources.catalogHierarchy,
    staleTime: 60_000,
  });

  const departments = hierarchyQuery.data?.departments ?? [];
  const activeDepartment = departments.find((d) => d.id === selectedDepartmentId) ?? null;
  const activeCollections = activeDepartment?.collections ?? [];

  useEffect(() => {
    setSelectedDepartmentId('ALL');
    setSelectedCollectionId('ALL');
  }, [user?.activeStoreId]);

  const visibleCatalogProducts = useMemo(() => {
    const all = products.data?.items ?? [];
    if (selectedDepartmentId === 'ALL') return all;
    if (selectedDepartmentId === 'SERIALIZED') {
      return all.filter((p) => Boolean(p.requiresSerial || p.trackSerials));
    }
    const byDept = all.filter((p) => (p.departmentId || p.department?.id) === selectedDepartmentId);
    if (selectedCollectionId === 'ALL') return byDept;
    return byDept.filter((p) => (p.collectionId || p.collection?.id) === selectedCollectionId);
  }, [products.data?.items, selectedDepartmentId, selectedCollectionId]);

  const customers = useQuery({
    queryKey: ['pos-customers'],
    queryFn: () => resources.customers(),
  });

  const business = useQuery({
    queryKey: ['pos-business'],
    queryFn: () => resources.businesses().then((b) => b[0]),
  });

  const taxRulesQuery = useQuery({
    queryKey: ['pos-tax-rules', user?.activeStoreId],
    queryFn: resources.taxRules,
  });

  const securitySettingsQuery = useQuery({
    queryKey: ['pos-security-settings'],
    queryFn: resources.posSecuritySettings,
  });

  const currentShiftQuery = useQuery({
    queryKey: ['current-register-shift', user?.activeStoreId],
    queryFn: resources.currentRegisterShift,
  });

  const activeShift = currentShiftQuery.data?.shift ?? null;
  const maxSalespersonDiscountPct = securitySettingsQuery.data?.maxSalespersonDiscountPercent ?? 5;
  const requirePinForReturns = securitySettingsQuery.data?.requireManagerPinForReturns ?? true;

  const isProductSerialRequired = (product: Product) =>
    Boolean(product.requiresSerial || product.trackSerials);

  const configuredTaxSlabs = useMemo(() => {
    const apiRules = taxRulesQuery.data ?? [];
    if (apiRules.length > 0) {
      return apiRules.map((r) => ({
        id: r.id,
        label: Number(r.rate) === 0 ? '0% (Exempt)' : `${Number(r.rate)}%`,
        name: r.name,
        rate: Number(r.rate),
        isDefault: r.isDefault,
      }));
    }
    return [
      { id: 'fallback-0', label: '0% (Exempt)', name: '0% (Exempt)', rate: 0, isDefault: true },
      { id: 'fallback-5', label: '5%', name: '5% GST', rate: 5, isDefault: false },
      { id: 'fallback-15', label: '15%', name: '15% GST', rate: 15, isDefault: false },
      { id: 'fallback-18', label: '18%', name: '18% GST', rate: 18, isDefault: false },
    ];
  }, [taxRulesQuery.data]);

  // If any product in the cart carries a locked positive taxRate, capture the highest locked rate
  const lockedCartTaxRate = useMemo(() => {
    const rates = cart
      .map((line) => Number(line.product.taxRate ?? 0))
      .filter((r) => r > 0);
    return rates.length > 0 ? Math.max(...rates) : null;
  }, [cart]);

  const [taxRateInput, setTaxRateInput] = useState<string>('');

  useEffect(() => {
    if (taxRateInput === '') {
      const defaultSlab = configuredTaxSlabs.find((s) => s.isDefault);
      if (defaultSlab) {
        setTaxRateInput(String(defaultSlab.rate));
      } else if (business.data?.defaultTaxRate !== undefined && business.data?.defaultTaxRate !== null) {
        setTaxRateInput(String(business.data.defaultTaxRate));
      }
    }
  }, [configuredTaxSlabs, business.data?.defaultTaxRate, taxRateInput]);

  // Auto-select locked product tax slab for SALESPERSON accounts to prevent unauthorized removal
  useEffect(() => {
    if (!isManagerOrOwner && lockedCartTaxRate !== null) {
      const currentVal = Number(taxRateInput || 0);
      if (currentVal < lockedCartTaxRate) {
        setTaxRateInput(String(lockedCartTaxRate));
      }
    }
  }, [isManagerOrOwner, lockedCartTaxRate, taxRateInput]);

  // Combine fetched customers with any newly created/offline-queued customers
  const mergedCustomers = useMemo(() => {
    const apiList = customers.data?.items ?? [];
    const existingIds = new Set(apiList.map((c) => c.id));
    const extras = localAddedCustomers.filter((c) => !existingIds.has(c.id));
    return [...extras, ...apiList];
  }, [customers.data?.items, localAddedCustomers]);

  const handleParkCurrentCart = () => {
    if (cart.length === 0) return;
    const customerName = mergedCustomers.find((c) => c.id === customerId)?.name ?? 'Walk-in';
    const nextParked: ParkedCart = {
      id: `park-${Date.now()}`,
      label: `${customerName} · ${cart.reduce((s, l) => s + l.quantity, 0)} items`,
      parkedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      cart,
      customerId,
      discountInput,
      discountMode,
      taxRateInput,
    };
    persistParkedCarts([nextParked, ...parkedCarts]);
    setCart([]);
    setCustomerId('');
    setDiscountInput('');
    setAmountPaid('');
    setError(null);
  };

  const handleRestoreParkedCart = (parked: ParkedCart) => {
    setCart(parked.cart);
    setCustomerId(parked.customerId);
    setDiscountInput(parked.discountInput);
    setDiscountMode(parked.discountMode);
    setTaxRateInput(parked.taxRateInput);
    persistParkedCarts(parkedCarts.filter((p) => p.id !== parked.id));
    setShowSavedCarts(false);
    setError(null);
  };

  const subtotal = cart.reduce((sum, line) => {
    const price = Number(line.product.salePrice);
    return sum + price * line.quantity;
  }, 0);

  const rawDiscount = Number(discountInput || 0);
  const computedDiscount =
    discountMode === 'percent'
      ? Math.min(subtotal, Math.max(0, Math.round(((subtotal * rawDiscount) / 100) * 100) / 100))
      : Math.min(subtotal, Math.max(0, rawDiscount));
  const effectiveDiscountPercent =
    subtotal > 0 ? Math.round(((computedDiscount / subtotal) * 100) * 100) / 100 : 0;

  const requiresDiscountManagerOverride =
    !isManagerOrOwner &&
    computedDiscount > 0 &&
    effectiveDiscountPercent > maxSalespersonDiscountPct &&
    (!discountOverride || effectiveDiscountPercent > discountOverride.approvedPercent);

  const missingSerialLines = useMemo(
    () =>
      cart.filter((line) => {
        if (!isProductSerialRequired(line.product)) return false;
        const unique = new Set(line.serialNumbers.map((s) => s.trim().toLowerCase()).filter(Boolean));
        return unique.size !== line.quantity;
      }),
    [cart],
  );

  // Customer Khata & Loyalty context
  const selectedCustomer = useMemo(
    () => mergedCustomers.find((c) => c.id === customerId) ?? null,
    [mergedCustomers, customerId],
  );
  const loyaltyConfig = loyaltyConfigQuery.data;
  const selectedCustomerPoints = Number(selectedCustomer?.loyaltyPointsBalance ?? 0);
  const minPointsToRedeem = loyaltyConfig?.minPointsToRedeem ?? 50;
  const pointValuePkr = Number(loyaltyConfig?.redeemPointValuePkr ?? 1);
  const maxRedeemPctOfBill = Number(loyaltyConfig?.maxRedeemPercentOfBill ?? 50);
  const canRedeemCustomerPoints =
    Boolean(selectedCustomer) &&
    (loyaltyConfig?.isEnabled ?? true) &&
    selectedCustomerPoints >= minPointsToRedeem;

  const appliedCouponDiscount = appliedCoupon ? Math.min(subtotal, appliedCoupon.discountAmountPkr) : 0;
  const remainingAfterManualAndCoupon = Math.max(0, subtotal - computedDiscount - appliedCouponDiscount);
  const maxRedeemablePkr = Math.round(((remainingAfterManualAndCoupon * maxRedeemPctOfBill) / 100) * 100) / 100;
  const maxRedeemablePoints = canRedeemCustomerPoints
    ? Math.min(selectedCustomerPoints, Math.floor(maxRedeemablePkr / Math.max(0.01, pointValuePkr)))
    : 0;
  const requestedPointsToRedeem = Math.max(0, Math.floor(Number(pointsToRedeemInput || 0)));
  const effectivePointsRedeemed =
    canRedeemCustomerPoints && requestedPointsToRedeem >= minPointsToRedeem
      ? Math.min(requestedPointsToRedeem, maxRedeemablePoints)
      : 0;
  const loyaltyDiscountPkr = Math.round(effectivePointsRedeemed * pointValuePkr * 100) / 100;

  const taxableBase = Math.max(0, subtotal - computedDiscount - appliedCouponDiscount - loyaltyDiscountPkr);
  const rawTaxRate = Number(taxRateInput || 0);
  const computedTax = rawTaxRate > 0 ? Math.round(((taxableBase * rawTaxRate) / 100) * 100) / 100 : 0;
  const total = Math.max(0, Math.round((taxableBase + computedTax) * 100) / 100);

  // Exchange Net Balance Math: >0 customer pays difference, <0 refund balance to customer, 0 even exchange
  const exchangeReturnCredit = activeExchangeReturn?.totalRefundCredit ?? 0;
  const exchangeNetDifference = activeExchangeReturn
    ? Math.round((total - exchangeReturnCredit) * 100) / 100
    : total;
  const payableAmount = activeExchangeReturn ? Math.max(0, exchangeNetDifference) : total;
  const exchangeRefundDue = activeExchangeReturn && exchangeNetDifference < 0 ? Math.abs(exchangeNetDifference) : 0;

  const giftCardAppliedPkr =
    appliedGiftCard && (appliedGiftCard.isRedeemable ?? appliedGiftCard.status === 'ACTIVE')
      ? Math.min(Number(appliedGiftCard.currentBalancePkr ?? 0), payableAmount)
      : 0;
  const remainingAfterGiftCard = Math.max(0, Math.round((payableAmount - giftCardAppliedPkr) * 100) / 100);

  const splitTotalPaid = splitLegs.reduce((acc, leg) => acc + Math.max(0, Number(leg.amount || 0)), 0);
  const effectiveTendered =
    paymentMethod === 'split'
      ? splitTotalPaid + (splitLegs.some((l) => l.method === 'gift_card') ? 0 : giftCardAppliedPkr)
      : paymentMethod === 'gift_card'
        ? giftCardAppliedPkr
        : paymentMethod === 'credit'
          ? Number(amountPaid || 0) + giftCardAppliedPkr
          : (amountPaid === '' ? remainingAfterGiftCard : Number(amountPaid)) + giftCardAppliedPkr;

  const changeDue = Math.max(0, effectiveTendered - payableAmount);
  const outstanding = Math.max(0, payableAmount - effectiveTendered);

  const handleApplyCoupon = async () => {
    const clean = couponCodeInput.trim().toUpperCase();
    if (!clean || cart.length === 0) return;
    setCouponError(null);
    setIsValidatingCoupon(true);
    try {
      const res = await resources.validatePromoCoupon({
        code: clean,
        customerId: customerId && !customerId.startsWith('offline-cust-') ? customerId : null,
        items: cart.map((line) => ({
          productId: line.product.id,
          departmentId: line.product.departmentId ?? null,
          collectionId: line.product.collectionId ?? null,
          lineSubtotal: Number(line.product.salePrice) * line.quantity,
        })),
      });
      setAppliedCoupon(res);
      setCouponCodeInput(res.coupon.code);
    } catch (err: unknown) {
      setAppliedCoupon(null);
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setCouponError(msg || 'Invalid or ineligible coupon code.');
    } finally {
      setIsValidatingCoupon(false);
    }
  };

  const handleLookupGiftCard = async () => {
    const clean = giftCardCodeInput.trim().toUpperCase();
    if (!clean) return;
    setGiftCardError(null);
    setIsCheckingGiftCard(true);
    try {
      const card = await resources.lookupGiftCard(clean);
      if (!card.isRedeemable || card.currentBalancePkr <= 0) {
        setAppliedGiftCard(null);
        setGiftCardError(`Gift card "${card.cardCode}" is ${card.status} (Balance: Rs. ${card.currentBalancePkr}).`);
      } else {
        setAppliedGiftCard(card);
        setGiftCardCodeInput(card.cardCode);
      }
    } catch (err: unknown) {
      setAppliedGiftCard(null);
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setGiftCardError(msg || `Gift card "${clean}" not found.`);
    } finally {
      setIsCheckingGiftCard(false);
    }
  };

  // Reset redeemed points when switching customer
  useEffect(() => {
    setPointsToRedeemInput('');
  }, [customerId]);

  const selectedCustomerBalance = selectedCustomer
    ? Number(selectedCustomer.currentBalance ?? selectedCustomer.outstandingBalance ?? 0)
    : 0;
  const selectedCustomerCreditLimit =
    selectedCustomer?.creditLimit !== null && selectedCustomer?.creditLimit !== undefined
      ? Number(selectedCustomer.creditLimit)
      : 0;
  const creditLimitOverage =
    selectedCustomer && outstanding > 0 && selectedCustomerCreditLimit > 0
      ? Math.max(
          0,
          Math.round((selectedCustomerBalance + outstanding - selectedCustomerCreditLimit) * 100) / 100,
        )
      : 0;
  const requiresCreditLimitOverride = creditLimitOverage > 0;

  const checkout = useMutation({
    mutationFn: async (overrideApproval?: { approvedByUserId: string; overrideReason: string }) => {
      const validSplitLegs =
        paymentMethod === 'split'
          ? splitLegs
              .filter((leg) => Number(leg.amount) > 0)
              .map((leg) => ({
                method: leg.method,
                amount: Number(leg.amount),
                ...(leg.reference.trim() ? { reference: leg.reference.trim() } : {}),
              }))
          : undefined;

      const effectiveApproverId = overrideApproval?.approvedByUserId ?? discountOverride?.approvedByUserId;
      const effectiveOverrideReason = overrideApproval?.overrideReason ?? discountOverride?.reason;

      const cashDigitalPaidForApi =
        paymentMethod === 'gift_card'
          ? 0
          : Math.max(0, Number((effectiveTendered - giftCardAppliedPkr).toFixed(2)));

      const salePayload = {
        items: cart.map((line) => ({
          productId: line.product.id,
          quantity: line.quantity,
          ...(line.serialNumbers.length > 0 ? { serialNumbers: line.serialNumbers } : {}),
        })),
        customerId: customerId && !customerId.startsWith('offline-cust-') ? customerId : undefined,
        discount: computedDiscount > 0 ? computedDiscount : undefined,
        ...(appliedCoupon ? { couponCode: appliedCoupon.coupon.code, couponDiscountPkr: appliedCouponDiscount } : {}),
        ...(effectivePointsRedeemed > 0
          ? { loyaltyPointsToRedeem: effectivePointsRedeemed, loyaltyDiscountPkr }
          : {}),
        ...(appliedGiftCard && giftCardAppliedPkr > 0
          ? { giftCardRedemptions: [{ cardCode: appliedGiftCard.cardCode, amountPkr: giftCardAppliedPkr }] }
          : {}),
        taxRate: taxRateInput !== '' ? rawTaxRate : undefined,
        amountPaid: cashDigitalPaidForApi,
        paymentMethod,
        ...(activeShift?.id ? { shiftId: activeShift.id } : {}),
        ...(soldByUserId ? { soldByUserId } : {}),
        ...(effectiveApproverId ? { approvedByUserId: effectiveApproverId } : {}),
        ...(effectiveOverrideReason ? { overrideReason: effectiveOverrideReason } : {}),
        ...(validSplitLegs && validSplitLegs.length > 0 ? { payments: validSplitLegs } : {}),
      };

      if (!isOnline) {
        const clientTransactionId = generateClientTransactionId();
        const regPrefix = (user?.activeStore?.registerNumber || 'REG1').replace(/[^a-zA-Z0-9]/g, '');
        const offlineReceiptNumber = generateOfflineReceiptNumber(regPrefix || 'REG1');
        const offlineSaleId = `offline-sale-${Date.now()}`;
        const businessId = user?.activeBusinessId ?? 'default';
        await offlineDb.sales.put({
          id: offlineSaleId,
          clientTransactionId,
          offlineReceiptNumber,
          businessId,
          customerId: customerId || undefined,
          shiftId: activeShift?.id,
          creditedSalespersonId: soldByUserId || undefined,
          soldByUserId: soldByUserId || undefined,
          approvedByUserId: effectiveApproverId,
          overrideReason: effectiveOverrideReason,
          ...(appliedCoupon ? { couponCode: appliedCoupon.coupon.code, couponDiscountPkr: appliedCouponDiscount } : {}),
          ...(effectivePointsRedeemed > 0
            ? { loyaltyPointsRedeemed: effectivePointsRedeemed, loyaltyDiscountPkr }
            : {}),
          ...(appliedGiftCard && giftCardAppliedPkr > 0
            ? { giftCardRedemptions: [{ cardCode: appliedGiftCard.cardCode, amountPkr: giftCardAppliedPkr }] }
            : {}),
          saleNumber: offlineReceiptNumber,
          subtotal,
          discount: computedDiscount + appliedCouponDiscount + loyaltyDiscountPkr,
          total,
          amountPaid: Number(effectiveTendered.toFixed(2)),
          outstanding,
          paymentMethod,
          status: 'QUEUED_OFFLINE',
          items: cart.map((line, idx) => ({
            id: `${offlineSaleId}-${idx}`,
            productId: line.product.id,
            productName: line.product.name,
            sku: line.product.sku,
            quantity: line.quantity,
            unitPrice: Number(line.product.salePrice),
            unitCost: Number(line.product.costPrice ?? 0),
            lineTotal: Number(line.product.salePrice) * line.quantity,
            ...(line.serialNumbers.length > 0
              ? { serialNumbers: line.serialNumbers, capturedSerials: line.serialNumbers }
              : {}),
          })),
          createdAt: new Date(),
        });
        await enqueue({
          operationId: `sale-create-${clientTransactionId}`,
          clientTransactionId,
          offlineReceiptNumber,
          businessId,
          entityType: 'Sale',
          entityId: offlineSaleId,
          operation: 'create',
          payload: {
            ...salePayload,
            ...(soldByUserId ? { creditedSalespersonId: soldByUserId } : {}),
            ...(effectivePointsRedeemed > 0 ? { loyaltyPointsRedeemed: effectivePointsRedeemed } : {}),
            items: cart.map((line) => ({
              productId: line.product.id,
              quantity: line.quantity,
              ...(line.serialNumbers.length > 0
                ? { serialNumbers: line.serialNumbers, capturedSerials: line.serialNumbers }
                : {}),
            })),
          },
        });
        return { data: { id: null, offlineQueued: true, offlineReceiptNumber, changeDue } };
      }

      return api.post('/sales', salePayload);
    },
    onSuccess: (response) => {
      checkoutInFlightRef.current = false;
      setCart([]);
      setAmountPaid('');
      setDiscountInput('');
      setDiscountOverride(null);
      setAppliedCoupon(null);
      setCouponCodeInput('');
      setCouponError(null);
      setPointsToRedeemInput('');
      setAppliedGiftCard(null);
      setGiftCardCodeInput('');
      setGiftCardError(null);
      setCustomerId('');
      setPaymentMethod('cash');
      setError(null);
      if ((response.data as { offlineQueued?: boolean; offlineReceiptNumber?: string })?.offlineQueued) {
        const offRef = (response.data as { offlineReceiptNumber?: string })?.offlineReceiptNumber;
        setOfflineNotice(
          `Sale ${offRef ? `(${offRef}) ` : ''}saved offline in IndexedDB with serials & shift metadata — will sync automatically when online.`,
        );
        setTimeout(() => searchInputRef.current?.focus(), 40);
        return;
      }
      setOfflineNotice(null);
      queryClient.invalidateQueries({ queryKey: ['pos-products'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['sales'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['pos-today-summary'] });
      queryClient.invalidateQueries({ queryKey: ['current-register-shift'] });
      queryClient.invalidateQueries({ queryKey: ['pos-customers'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['gift-cards'] });
      queryClient.invalidateQueries({ queryKey: ['loyalty-summary'] });
      const saleId = response.data?.id;
      const change = Number(response.data?.changeDue ?? changeDue);
      if (saleId) {
        const changeParam = change > 0 ? `?changeDue=${change}` : '';
        router.push(`/sales/${saleId}/receipt${changeParam}`);
      } else {
        setTimeout(() => searchInputRef.current?.focus(), 40);
      }
    },
    onError: (err: { response?: { data?: { message?: string } } }) => {
      checkoutInFlightRef.current = false;
      setError(err?.response?.data?.message || 'Checkout failed. Please try again.');
    },
  });

  const processReturnMutation = useMutation({
    mutationFn: (payload: CreateSaleReturnPayload) => resources.processSaleReturn(payload),
    onSuccess: (result) => {
      checkoutInFlightRef.current = false;
      setActiveExchangeReturn(null);
      setPendingReturnDraft(null);
      setCart([]);
      setAmountPaid('');
      setDiscountInput('');
      setDiscountOverride(null);
      setCustomerId('');
      setPosMode('sale');
      setError(null);
      queryClient.invalidateQueries({ queryKey: ['return-lookup'] });
      queryClient.invalidateQueries({ queryKey: ['sales'] });
      queryClient.invalidateQueries({ queryKey: ['pos-products'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['current-register-shift'] });
      queryClient.invalidateQueries({ queryKey: ['pos-today-summary'] });
      router.push(`/sales/returns/${result.id}/receipt`);
    },
    onError: (err: { response?: { data?: { message?: string } } }) => {
      checkoutInFlightRef.current = false;
      setError(err?.response?.data?.message || 'Return / exchange failed. Please verify items & manager authorization.');
    },
  });

  const buildReturnPayloadFromDraft = (
    draft: PreparedReturnDraft,
    approval?: { approvedByUserId?: string; overrideReason?: string },
    includeExchangeCart = false,
  ): CreateSaleReturnPayload => {
    const resolvedRefundMethod =
      includeExchangeCart && exchangeNetDifference >= 0
        ? 'EXCHANGE_OFFSET'
        : includeExchangeCart
          ? exchangeRefundMethod
          : draft.refundMethod;

    return {
      originalSaleId: draft.sale.id,
      ...(activeShift?.id ? { shiftId: activeShift.id } : {}),
      returnReason: draft.returnReason,
      refundMethod: resolvedRefundMethod,
      ...(draft.notes.trim() ? { notes: draft.notes.trim() } : {}),
      ...(approval?.approvedByUserId ? { approvedByUserId: approval.approvedByUserId } : {}),
      ...(approval?.overrideReason ? { overrideReason: approval.overrideReason } : {}),
      items: draft.selectedLines.map((line) => ({
        originalSaleItemId: line.item.id,
        quantityReturned: line.quantityReturned,
        ...(line.serialNumbers.length > 0 ? { serialNumbers: line.serialNumbers } : {}),
        restockCondition: line.restockCondition,
      })),
      ...(includeExchangeCart
        ? {
            exchange: {
              items: cart.map((line) => ({
                productId: line.product.id,
                quantity: line.quantity,
                ...(line.serialNumbers.length > 0 ? { serialNumbers: line.serialNumbers } : {}),
              })),
              discount: computedDiscount > 0 ? computedDiscount : undefined,
              taxRate: taxRateInput !== '' ? rawTaxRate : undefined,
              paymentMethod: paymentMethod === 'split' || paymentMethod === 'gift_card' ? 'cash' : paymentMethod,
              amountPaid: payableAmount > 0 ? Number(effectiveTendered.toFixed(2)) : 0,
              customerId:
                (customerId && !customerId.startsWith('offline-cust-') ? customerId : undefined) ??
                draft.sale.customer?.id,
            },
          }
        : {}),
    };
  };

  const handleRequestReturnMode = () => {
    if (posMode === 'return') {
      setPosMode('sale');
      return;
    }
    setPosMode('return');
  };

  const handleProcessRefundOnly = (draft: PreparedReturnDraft) => {
    setError(null);
    if (!isManagerOrOwner && requirePinForReturns && !returnOverride) {
      setPendingReturnDraft(draft);
      setPinModalState({
        isOpen: true,
        action: 'POS_RETURN_OVERRIDE',
        reason: `Processing refund of Rs. ${draft.totalRefundCredit.toLocaleString()} on ${draft.sale.saleNumber} requires Manager PIN.`,
        metadata: { saleNumber: draft.sale.saleNumber, refundAmount: draft.totalRefundCredit },
        pendingCallback: 'submit-refund',
      });
      return;
    }

    checkoutInFlightRef.current = true;
    processReturnMutation.mutate(
      buildReturnPayloadFromDraft(draft, returnOverride ?? undefined, false),
    );
  };

  const handleStartExchangeFromReturn = (draft: PreparedReturnDraft) => {
    setActiveExchangeReturn(draft);
    setExchangeRefundMethod(draft.refundMethod);
    if (draft.sale.customer?.id) {
      setCustomerId(draft.sale.customer.id);
    }
    setPosMode('sale');
    setError(null);
    setTimeout(() => searchInputRef.current?.focus(), 40);
  };

  const handleManagerPinApproved = (result: VerifyPinResult) => {
    const callback = pinModalState.pendingCallback;
    const reasonText = pinModalState.reason;
    setPinModalState((prev) => ({ ...prev, isOpen: false }));

    if (callback === 'switch-return') {
      setReturnOverride({
        approvedByUserId: result.approvedByUserId,
        approvedByName: result.approvedByName,
        reason: reasonText,
      });
      setPosMode('return');
      return;
    }

    if (callback === 'submit-refund' && pendingReturnDraft) {
      const approval = {
        approvedByUserId: result.approvedByUserId,
        approvedByName: result.approvedByName,
        reason: reasonText,
      };
      setReturnOverride(approval);
      checkoutInFlightRef.current = true;
      processReturnMutation.mutate(
        buildReturnPayloadFromDraft(
          pendingReturnDraft,
          { approvedByUserId: approval.approvedByUserId, overrideReason: reasonText },
          false,
        ),
      );
      return;
    }

    if (callback === 'submit-exchange' && activeExchangeReturn) {
      const approval = {
        approvedByUserId: result.approvedByUserId,
        approvedByName: result.approvedByName,
        reason: reasonText,
      };
      setReturnOverride(approval);
      checkoutInFlightRef.current = true;
      processReturnMutation.mutate(
        buildReturnPayloadFromDraft(
          activeExchangeReturn,
          { approvedByUserId: approval.approvedByUserId, overrideReason: reasonText },
          true,
        ),
      );
      return;
    }

    if (callback === 'credit-limit-checkout') {
      checkoutInFlightRef.current = true;
      checkout.mutate({
        approvedByUserId: result.approvedByUserId,
        overrideReason: reasonText,
      });
      return;
    }

    const overrideRecord = {
      approvedByUserId: result.approvedByUserId,
      approvedByName: result.approvedByName,
      reason: reasonText,
      approvedPercent: effectiveDiscountPercent,
    };
    setDiscountOverride(overrideRecord);

    if (callback === 'checkout') {
      checkoutInFlightRef.current = true;
      checkout.mutate({
        approvedByUserId: result.approvedByUserId,
        overrideReason: reasonText,
      });
    }
  };

  const handleCheckoutClick = () => {
    if (checkoutInFlightRef.current || checkout.isPending || processReturnMutation.isPending || cart.length === 0) {
      return;
    }
    setError(null);
    if (missingSerialLines.length > 0) {
      const firstMissing = missingSerialLines[0]!;
      setSerialModalState({
        isOpen: true,
        product: firstMissing.product,
        targetQuantity: firstMissing.quantity,
        existingSerials: firstMissing.serialNumbers,
        isEditingExisting: true,
      });
      return;
    }

    if (activeExchangeReturn) {
      if (!isManagerOrOwner && requirePinForReturns && !returnOverride) {
        setPinModalState({
          isOpen: true,
          action: 'POS_RETURN_OVERRIDE',
          reason: `Finalizing exchange on ${activeExchangeReturn.sale.saleNumber} requires Manager 4-digit PIN.`,
          metadata: {
            saleNumber: activeExchangeReturn.sale.saleNumber,
            returnCredit: activeExchangeReturn.totalRefundCredit,
            replacementTotal: total,
          },
          pendingCallback: 'submit-exchange',
        });
        return;
      }

      checkoutInFlightRef.current = true;
      processReturnMutation.mutate(
        buildReturnPayloadFromDraft(
          activeExchangeReturn,
          returnOverride
            ? { approvedByUserId: returnOverride.approvedByUserId, overrideReason: returnOverride.reason }
            : undefined,
          true,
        ),
      );
      return;
    }

    if (requiresCreditLimitOverride) {
      setPinModalState({
        isOpen: true,
        action: 'POS_CREDIT_LIMIT_OVERRIDE',
        reason: `Credit Limit Exceeded by Rs. ${creditLimitOverage.toLocaleString()} for ${selectedCustomer?.name ?? 'customer'} (Limit: Rs. ${selectedCustomerCreditLimit.toLocaleString()}). Manager 4-digit PIN required.`,
        metadata: {
          customerId: selectedCustomer?.id,
          currentBalance: selectedCustomerBalance,
          newCredit: outstanding,
          creditLimit: selectedCustomerCreditLimit,
          overage: creditLimitOverage,
        },
        pendingCallback: 'credit-limit-checkout',
      });
      return;
    }

    if (requiresDiscountManagerOverride) {
      setPinModalState({
        isOpen: true,
        action: 'POS_DISCOUNT_OVERRIDE',
        reason: `Discount of ${effectiveDiscountPercent.toFixed(1)}% exceeds your ${maxSalespersonDiscountPct}% salesperson limit.`,
        metadata: { discountPercent: effectiveDiscountPercent, discountAmount: computedDiscount },
        pendingCallback: 'checkout',
      });
      return;
    }

    checkoutInFlightRef.current = true;
    checkout.mutate(undefined);
  };

  const add = (product: Product) => {
    if (isProductSerialRequired(product)) {
      const existing = cart.find((line) => line.product.id === product.id);
      const nextQty = existing ? existing.quantity + 1 : 1;
      setSerialModalState({
        isOpen: true,
        product,
        targetQuantity: nextQty,
        existingSerials: existing?.serialNumbers ?? [],
        isEditingExisting: Boolean(existing),
      });
      setError(null);
      return;
    }

    setCart((lines) => {
      const existing = lines.find((line) => line.product.id === product.id);
      if (existing) {
        return lines.map((line) =>
          line.product.id === product.id ? { ...line, quantity: line.quantity + 1 } : line,
        );
      }
      return [...lines, { product, quantity: 1, serialNumbers: [] }];
    });
    setError(null);
  };

  const handleSerialModalConfirm = (capturedSerials: string[]) => {
    const product = serialModalState.product;
    if (!product) return;
    setCart((lines) => {
      const existing = lines.find((line) => line.product.id === product.id);
      if (existing) {
        return lines.map((line) =>
          line.product.id === product.id
            ? { ...line, quantity: serialModalState.targetQuantity, serialNumbers: capturedSerials }
            : line,
        );
      }
      return [
        ...lines,
        { product, quantity: serialModalState.targetQuantity, serialNumbers: capturedSerials },
      ];
    });
    setSerialModalState((prev) => ({ ...prev, isOpen: false }));
    setError(null);
  };

  if (products.isLoading) {
    return (
      <PageContainer>
        <LoadingState label="Loading products for counter POS..." />
      </PageContainer>
    );
  }

  if (products.isError) {
    return (
      <PageContainer>
        <ErrorState description="Products could not be loaded for checkout." />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        title={registerMode ? 'Express Cash Register' : 'Point of Sale'}
        description={
          registerMode
            ? 'Fast keypad billing, quick-tap items, and instant thermal receipts in PKR.'
            : 'High-speed barcode & IMEI checkout, split payments, and live PKR stock sync.'
        }
        eyebrow="Sale & Return"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {/* Express Register Mode vs Full Catalog Mode Switcher (Default ON for SIMPLE_SHOP, toggleable by all) */}
            <div className="inline-flex h-9 items-center rounded-xl border border-border bg-card p-1 text-xs font-bold shadow-xs">
              <button
                type="button"
                onClick={() => {
                  setRegisterMode(false);
                  setPosMode('sale');
                }}
                className={`h-7 px-2.5 rounded-lg transition-colors ${
                  !registerMode && posMode === 'sale'
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Catalog POS
              </button>
              <button
                type="button"
                onClick={() => {
                  setRegisterMode(true);
                  setPosMode('sale');
                }}
                className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-lg transition-colors ${
                  registerMode && posMode === 'sale'
                    ? 'bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] text-white'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Calculator className="h-3 w-3" />
                <span>Register Mode</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setRegisterMode(false);
                  handleRequestReturnMode();
                }}
                className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-lg transition-colors ${
                  posMode === 'return'
                    ? 'bg-amber-500 text-white'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <RotateCcw className="h-3 w-3" />
                <span>Return / Refund</span>
              </button>
            </div>

            {/* Register Shift Status / Close Shift (Z-Report) Button */}
            {activeShift ? (
              <button
                type="button"
                onClick={() => setShowCloseShiftModal(true)}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-border bg-card text-foreground font-bold text-xs shadow-xs hover:border-primary/50 hover:bg-muted transition-all active:scale-95"
              >
                <ReceiptText className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Close Shift (Z-Report)</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShiftDismissedForDemo(false)}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-bold text-xs shadow-xs hover:bg-amber-500/20 transition-all"
              >
                <ReceiptText className="h-3.5 w-3.5" />
                <span>Open Shift</span>
              </button>
            )}

            {/* Compact Shift Attendance Clock-In / Clock-Out Pill */}
            <button
              type="button"
              onClick={() => setShowClockPunchModal(true)}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-bold text-xs shadow-xs hover:bg-emerald-500/20 transition-all active:scale-95"
              title="Clock In / Clock Out for Shift Attendance (supports 4-digit POS PIN)"
            >
              <Clock className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Clock In / Out</span>
            </button>

            {/* Mid-Day Today's Sales Drawer Trigger (OWNER & STORE_MANAGER ONLY) */}
            {isManagerOrOwner && (
              <button
                type="button"
                onClick={() => setShowTodaySalesDrawer(true)}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-border bg-card text-foreground font-bold text-xs shadow-xs hover:border-primary/50 hover:bg-muted transition-all active:scale-95"
              >
                <Receipt className="h-3.5 w-3.5 text-primary" />
                <span>Today&apos;s Sales</span>
              </button>
            )}
          </div>
        }
      />

      {registerMode && posMode === 'sale' ? (
        <div className="mt-5">
          <ExpressRegisterPanel
            products={products.data?.items ?? []}
            customers={mergedCustomers}
            activeShiftId={activeShift?.id}
            onOpenQuickAdd={(cb) => {
              setQuickAddCallback(() => cb);
              setShowQuickAddModal(true);
            }}
          />
        </div>
      ) : (
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        {/* Left Catalog Panel (lg:col-span-7 xl:col-span-8) */}
        <section className="lg:col-span-7 xl:col-span-8 min-w-0 space-y-4">
          {posMode === 'return' ? (
            <ReturnExchangePanel
              initialQuery={initialReturnQuery}
              isSubmitting={processReturnMutation.isPending}
              onExitReturnMode={() => setPosMode('sale')}
              onProcessRefundOnly={handleProcessRefundOnly}
              onStartExchange={handleStartExchangeFromReturn}
            />
          ) : (
            <>
              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <input
                      ref={searchInputRef}
                      autoFocus
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      onKeyDown={handleSearchKeyDown}
                      placeholder="Scan barcode, IMEI, or type SKU / product name (Press Enter to add)..."
                      className="w-full h-11 rounded-2xl border border-border bg-card px-4 pl-10 pr-36 text-xs sm:text-sm shadow-sm transition-all focus:border-primary focus:ring-2 focus:ring-primary/20"
                    />
                    <span className="absolute left-3.5 top-3.5 text-muted-foreground">
                      <Barcode className="h-4 w-4" />
                    </span>
                    <div className="absolute right-3 top-2.5 hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                      <span>F2 · Scanner</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickAddCallback(null);
                      setShowQuickAddModal(true);
                    }}
                    className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-2xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-3.5 text-xs font-bold text-white shadow-sm hover:brightness-110 transition-all whitespace-nowrap"
                    title="Quickly create a new product and add it straight into the active cart"
                  >
                    <PackagePlus className="h-4 w-4 shrink-0" />
                    <span className="hidden sm:inline">+ Quick Add Item</span>
                    <span className="sm:hidden">+ Add</span>
                  </button>
                </div>

                {/* Cascading Department -> Collection Filter Pills Bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDepartmentId('ALL');
                        setSelectedCollectionId('ALL');
                      }}
                      className={`shrink-0 rounded-full px-3 py-1 text-[13px] font-bold border transition-colors ${
                        selectedDepartmentId === 'ALL'
                          ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                          : 'border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted'
                      }`}
                    >
                      All ({(products.data?.items ?? []).length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDepartmentId('SERIALIZED');
                        setSelectedCollectionId('ALL');
                      }}
                      className={`shrink-0 inline-flex items-center gap-1 rounded-full px-3 py-1 text-[13px] font-bold border transition-colors ${
                        selectedDepartmentId === 'SERIALIZED'
                          ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                          : 'border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted'
                      }`}
                    >
                      <Smartphone className="h-3 w-3" />
                      <span>IMEI / Serialized</span>
                    </button>
                    {departments.map((dept) => (
                      <button
                        key={dept.id}
                        type="button"
                        onClick={() => {
                          setSelectedDepartmentId(dept.id);
                          setSelectedCollectionId('ALL');
                        }}
                        className={`shrink-0 rounded-full px-3 py-1 text-[13px] font-bold border transition-colors ${
                          selectedDepartmentId === dept.id
                            ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                            : 'border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted'
                        }`}
                      >
                        {dept.name}
                      </button>
                    ))}
                  </div>

                  {/* Collection Sub-Pills (Revealed dynamically when a Department is selected) */}
                  {activeDepartment && activeCollections.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pl-1">
                      <span className="shrink-0 text-xs font-bold uppercase tracking-wider text-muted-foreground mr-1">
                        {activeDepartment.name} ›
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedCollectionId('ALL')}
                        className={`shrink-0 rounded-lg px-2.5 py-0.5 text-[13px] font-bold border transition-colors ${
                          selectedCollectionId === 'ALL'
                            ? 'border-primary/60 bg-primary/15 text-primary'
                            : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        All {activeDepartment.name}
                      </button>
                      {activeCollections.map((col) => (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => setSelectedCollectionId(col.id)}
                          className={`shrink-0 rounded-lg px-2.5 py-0.5 text-[13px] font-bold border transition-colors ${
                            selectedCollectionId === col.id
                              ? 'border-primary/60 bg-primary/15 text-primary'
                              : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {col.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {visibleCatalogProducts.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border p-12 text-center text-xs text-muted-foreground">
                  {search || selectedDepartmentId !== 'ALL'
                    ? 'No products match your search or selected department/collection.'
                    : 'No products available yet in this branch.'}
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {visibleCatalogProducts.map((product) => (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => add(product)}
                      className="min-h-[132px] rounded-2xl border border-border bg-card p-4 text-left shadow-sm transition-all hover:border-primary/60 hover:shadow-md active:scale-[0.99] flex flex-col justify-between gap-2.5 min-w-0"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-bold text-foreground text-[15px] leading-snug line-clamp-2 break-words min-w-0">
                            {product.name}
                          </p>
                          <span
                            className={`shrink-0 whitespace-nowrap px-2 py-0.5 rounded-md text-xs font-mono font-bold tabular-nums ${
                              product.stockQuantity > product.stockAlertLevel
                                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                                : 'bg-destructive/10 text-destructive'
                            }`}
                          >
                            {product.stockQuantity} {product.unit}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-xs font-mono font-medium text-muted-foreground truncate">SKU: {product.sku}</p>
                          {isProductSerialRequired(product) && (
                            <span className="inline-flex items-center gap-1 rounded bg-blue-500/10 px-2 py-0.5 text-xs font-bold text-blue-700 dark:text-blue-300 border border-blue-500/20 whitespace-nowrap">
                              <Smartphone className="h-3 w-3 shrink-0" />
                              <span>{product.serialLabel || 'IMEI'}</span>
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="pt-2.5 border-t border-border/80 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs uppercase font-bold text-muted-foreground">Price</p>
                          <p className="text-base font-black text-foreground tabular-nums whitespace-nowrap">
                            Rs. {Number(product.salePrice).toLocaleString()}
                          </p>
                        </div>
                        <span className="shrink-0 px-3.5 py-1.5 rounded-xl bg-primary/10 text-primary text-[13px] font-bold hover:bg-primary hover:text-primary-foreground transition-colors">
                          + Add
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </section>

        {/* Right Checkout Cart Panel (lg:col-span-5 xl:col-span-4 · Fixed Viewport Height Flex Column) */}
        <aside className="lg:col-span-5 xl:col-span-4 xl:min-w-[360px] min-w-0 rounded-2xl border border-border bg-card shadow-sm flex flex-col lg:sticky lg:top-4 lg:h-[calc(100vh-5.5rem)] overflow-hidden">
          {/* 1. Top Cart Header (shrink-0) */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-border bg-muted/20 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <ShoppingCart className="h-4 w-4 text-primary shrink-0" />
              <h3 className="font-black text-foreground text-sm truncate">Current Order</h3>
              {cart.length > 0 && (
                <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-black text-primary tabular-nums">
                  {cart.reduce((s, l) => s + l.quantity, 0)}
                </span>
              )}
              {posMode === 'return' || activeExchangeReturn ? (
                <>
                  <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-xs font-black uppercase text-amber-700 dark:text-amber-300">
                    <ArrowLeftRight className="h-2.5 w-2.5" />
                    <span>{activeExchangeReturn ? 'EXCHANGE' : 'RETURN'}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPosMode('sale');
                      setActiveExchangeReturn(null);
                    }}
                    className="rounded-md border border-border bg-background px-1.5 py-0.5 text-xs font-bold text-muted-foreground hover:text-foreground"
                  >
                    Sale Mode
                  </button>
                </>
              ) : (
                <span className="rounded-md border border-border bg-background px-1.5 py-0.5 text-xs font-bold uppercase text-muted-foreground">
                  SALE
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={handleParkCurrentCart}
                  title="Park current cart to serve the next customer"
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2 py-1 text-xs font-bold text-muted-foreground hover:border-primary hover:text-primary transition-colors"
                >
                  <Bookmark className="h-3 w-3" />
                  <span>Park</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowSavedCarts((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-bold transition-colors ${
                  parkedCarts.length > 0
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                    : 'border-border bg-background text-muted-foreground hover:text-foreground'
                }`}
              >
                <FolderClock className="h-3 w-3" />
                <span>Saved ({parkedCarts.length})</span>
              </button>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-xs font-bold text-destructive hover:underline ml-0.5"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* 2. Scrollable Middle Area: Alerts + Line Items (flex-1 min-h-0 overflow-y-auto) */}
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 py-3 space-y-2.5">

            {showSavedCarts && (
              <div className="mt-2.5 rounded-xl border border-border bg-muted/40 p-2.5 space-y-2">
                <div className="flex items-center justify-between text-[13px] font-bold text-foreground">
                  <span>Parked / Saved Carts</span>
                  <button
                    type="button"
                    onClick={() => setShowSavedCarts(false)}
                    className="text-xs text-muted-foreground hover:text-foreground"
                  >
                    Close
                  </button>
                </div>
                {parkedCarts.length === 0 ? (
                  <p className="py-2 text-center text-[13px] text-muted-foreground">
                    No parked carts. Click &quot;Park Cart&quot; to hold a customer&apos;s bill.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {parkedCarts.map((parked) => (
                      <div
                        key={parked.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[13px]"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-bold text-foreground">{parked.label}</p>
                          <p className="text-xs text-muted-foreground">Parked at {parked.parkedAt}</p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleRestoreParkedCart(parked)}
                            className="rounded-md bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground hover:bg-primary/90"
                          >
                            Restore
                          </button>
                          <button
                            type="button"
                            onClick={() => persistParkedCarts(parkedCarts.filter((p) => p.id !== parked.id))}
                            className="rounded-md border border-border px-1.5 py-0.5 text-xs text-destructive hover:bg-destructive/10"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeExchangeReturn && (
              <div className="mt-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-[13px] space-y-1 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-amber-800 dark:text-amber-200 flex items-center gap-1">
                    <ArrowLeftRight className="h-3 w-3" />
                    <span>Return Credit ({activeExchangeReturn.sale.saleNumber})</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveExchangeReturn(null)}
                    className="text-xs font-bold text-destructive hover:underline"
                  >
                    Cancel Exchange
                  </button>
                </div>
                <p className="text-xs text-amber-900/80 dark:text-amber-100/80">
                  {activeExchangeReturn.selectedLines
                    .map((l) => `${l.quantityReturned}× ${l.item.productName}`)
                    .join(', ')}{' '}
                  · Credit:{' '}
                  <span className="font-mono font-black">
                    Rs. {activeExchangeReturn.totalRefundCredit.toLocaleString()}
                  </span>
                </p>
                <p className="text-xs text-muted-foreground">
                  Scan or add replacement item(s) from the catalog on the left.
                </p>
              </div>
            )}

            {offlineNotice && (
              <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[13px] font-medium text-amber-800 dark:text-amber-200">
                <span>{offlineNotice}</span>
                <button
                  type="button"
                  onClick={() => setOfflineNotice(null)}
                  className="shrink-0 font-bold hover:underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            {cart.length === 0 ? (
              <div className="my-6 rounded-xl border border-dashed border-border p-8 text-center">
                <p className="text-xs font-bold text-muted-foreground">Cart is currently empty.</p>
                <p className="mt-1 text-[13px] text-muted-foreground">
                  Scan a barcode, IMEI, or click a product card on the left to ring it up.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {cart.map((line) => {
                  const isSerialized = isProductSerialRequired(line.product);
                  const serialLabel = line.product.serialLabel || 'IMEI / Serial';
                  const missingSerialCount = isSerialized ? Math.max(0, line.quantity - line.serialNumbers.length) : 0;

                  return (
                    <div
                      key={line.product.id}
                      className={`rounded-xl border p-2.5 text-xs space-y-2 ${
                        missingSerialCount > 0
                          ? 'border-amber-500/50 bg-amber-500/5'
                          : 'border-border bg-muted/30'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-bold text-foreground">{line.product.name}</p>
                          <p className="text-[13px] text-muted-foreground">
                            Rs. {Number(line.product.salePrice).toLocaleString()} × {line.quantity} ={' '}
                            <span className="font-bold text-foreground">
                              Rs. {(Number(line.product.salePrice) * line.quantity).toLocaleString()}
                            </span>
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() =>
                              setCart((items) =>
                                items.map((item) =>
                                  item.product.id === line.product.id
                                    ? {
                                        ...item,
                                        quantity: Math.max(1, item.quantity - 1),
                                        serialNumbers: item.serialNumbers.slice(0, Math.max(1, item.quantity - 1)),
                                      }
                                    : item,
                                ),
                              )
                            }
                            className="flex h-6 w-6 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:bg-muted"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-5 text-center font-bold text-foreground">{line.quantity}</span>
                          <button
                            onClick={() => add(line.product)}
                            className="flex h-6 w-6 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:bg-muted"
                            aria-label="Increase quantity"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                          <button
                            onClick={() =>
                              setCart((items) => items.filter((item) => item.product.id !== line.product.id))
                            }
                            className="ml-1 flex h-6 w-6 items-center justify-center rounded-lg text-destructive hover:bg-destructive/10"
                            aria-label="Remove item"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      {/* Captured IMEI / Serial Badge beneath title + Edit Trigger */}
                      {isSerialized && (
                        <div className="pt-1.5 border-t border-border/60 flex items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1 min-w-0">
                            {line.serialNumbers.length > 0 ? (
                              line.serialNumbers.map((sn, idx) => (
                                <span
                                  key={`${sn}-${idx}`}
                                  className="inline-flex items-center gap-1 rounded-md border border-blue-500/30 bg-blue-500/10 px-1.5 py-0.5 font-mono text-xs font-bold text-blue-700 dark:text-blue-300"
                                >
                                  <Smartphone className="h-2.5 w-2.5" />
                                  <span>
                                    {serialLabel}: {sn}
                                  </span>
                                </span>
                              ))
                            ) : (
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 dark:text-amber-300">
                                <AlertTriangle className="h-3 w-3" />
                                <span>
                                  {missingSerialCount} {serialLabel} required before checkout
                                </span>
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setSerialModalState({
                                isOpen: true,
                                product: line.product,
                                targetQuantity: line.quantity,
                                existingSerials: line.serialNumbers,
                                isEditingExisting: true,
                              })
                            }
                            title={`Edit ${serialLabel}s`}
                            className="shrink-0 inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 text-xs font-bold text-muted-foreground hover:border-primary hover:text-primary"
                          >
                            <Pencil className="h-2.5 w-2.5" />
                            <span>Edit</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {cart.length > 0 && (
              <div className="pt-2.5 border-t border-border space-y-2.5">
                {/* Customer Selector + Inline "+ New" Modal Trigger */}
              <div>
                <label className="text-[13px] font-semibold text-muted-foreground block mb-1">
                  Customer (Walk-in Cash or Credit Khata)
                </label>
                <div className="flex items-center gap-1.5">
                  <select
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                    className="min-w-0 flex-1 h-9 rounded-xl border border-border bg-background px-3 text-xs"
                  >
                    <option value="">Walk-in Customer (Instant Payment)</option>
                    {mergedCustomers.map((customer) => (
                      <option key={customer.id} value={customer.id}>
                        {customer.name} {customer.phone ? `(${customer.phone})` : ''} — Bal: Rs.{' '}
                        {Number(customer.outstandingBalance || 0).toLocaleString()}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowNewCustomerModal(true)}
                    title="Quickly create a new customer and assign to this cart"
                    className="shrink-0 inline-flex items-center gap-1 h-9 px-2.5 rounded-xl border border-primary/30 bg-primary/10 text-primary text-xs font-bold hover:bg-primary hover:text-primary-foreground transition-colors"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>+ New</span>
                  </button>
                </div>
              </div>

              {/* Subtle Inline Salesperson Attribution Pill (Floor Commission Override) */}
              <div className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/25 px-2.5 py-1.5">
                <span className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-muted-foreground shrink-0">
                  <UserCheck className="h-3 w-3 text-emerald-600" />
                  <span>Sold By</span>
                </span>
                <select
                  value={soldByUserId}
                  onChange={(e) => setSoldByUserId(e.target.value)}
                  className="min-w-0 max-w-[230px] bg-transparent text-[13px] font-bold text-foreground focus:outline-none truncate cursor-pointer"
                  title="Select which salesperson earns commission for this receipt"
                >
                  <option value="">{user?.name || 'Current Cashier'} (Me)</option>
                  {(staffProfilesQuery.data ?? [])
                    .filter((sp) => sp.userId !== user?.id)
                    .map((sp) => (
                      <option key={sp.userId} value={sp.userId}>
                        {sp.name} ({sp.role.replace('_', ' ')})
                      </option>
                    ))}
                </select>
              </div>

              {/* Bill-Level Discount Control (PKR or %) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[13px] font-semibold text-muted-foreground flex items-center gap-1">
                    <Percent className="h-3 w-3 text-primary" />
                    <span>Discount</span>
                  </label>
                  <div className="inline-flex rounded-lg border border-border p-0.5 bg-muted/40 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setDiscountMode('pkr')}
                      className={`px-2 py-0.5 rounded-md transition-colors ${
                        discountMode === 'pkr' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                      }`}
                    >
                      Rs.
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscountMode('percent')}
                      className={`px-2 py-0.5 rounded-md transition-colors ${
                        discountMode === 'percent' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                      }`}
                    >
                      %
                    </button>
                  </div>
                </div>
                <input
                  value={discountInput}
                  onKeyDown={(e) => blockInvalidNumberKey(e, true)}
                  onWheel={preventWheelChange}
                  onChange={(e) =>
                    setDiscountInput(
                      sanitizePositiveNumberInput(e.target.value, {
                        allowDecimal: true,
                        max: discountMode === 'percent' ? 100 : subtotal > 0 ? subtotal : undefined,
                      }),
                    )
                  }
                  type="text"
                  inputMode="decimal"
                  placeholder={discountMode === 'percent' ? '0% discount' : 'Rs. 0 discount'}
                  className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                />
                {requiresDiscountManagerOverride && (
                  <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs font-bold text-amber-800 dark:text-amber-200">
                    <span>
                      {effectiveDiscountPercent.toFixed(1)}% exceeds {maxSalespersonDiscountPct}% limit
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPinModalState({
                          isOpen: true,
                          action: 'POS_DISCOUNT_OVERRIDE',
                          reason: `Discount of ${effectiveDiscountPercent.toFixed(1)}% exceeds your ${maxSalespersonDiscountPct}% salesperson limit.`,
                          metadata: { discountPercent: effectiveDiscountPercent, discountAmount: computedDiscount },
                          pendingCallback: 'discount-unlock',
                        })
                      }
                      className="inline-flex items-center gap-1 rounded bg-amber-500 px-2 py-0.5 text-white hover:bg-amber-600"
                    >
                      <KeyRound className="h-2.5 w-2.5" />
                      <span>Manager PIN</span>
                    </button>
                  </div>
                )}
                {!requiresDiscountManagerOverride && discountOverride && computedDiscount > 0 && (
                  <p className="mt-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    ✓ Discount authorized by {discountOverride.approvedByName}
                  </p>
                )}
              </div>

              {/* Dynamic Role-Based Tax / GST Slabs & FBR Mode Indicator */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[13px] font-semibold text-muted-foreground flex items-center gap-1">
                    <ShieldCheck className="h-3 w-3 text-primary" />
                    <span>GST / Sales Tax (%)</span>
                    {!isManagerOrOwner && lockedCartTaxRate !== null && (
                      <span
                        title={`Product has locked ${lockedCartTaxRate}% GST slab — manager permission required to lower`}
                        className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-xs font-bold text-amber-700 dark:text-amber-300"
                      >
                        <Lock className="h-2.5 w-2.5" />
                        <span>Min {lockedCartTaxRate}%</span>
                      </span>
                    )}
                  </label>
                  {(business.data?.isFbrEnabled || business.data?.fbrPosId) && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 font-bold text-xs border border-emerald-200 dark:border-emerald-800">
                      FBR POS Active
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {configuredTaxSlabs.map((slab) => {
                    const isLockedBelow = !isManagerOrOwner && lockedCartTaxRate !== null && slab.rate < lockedCartTaxRate;
                    return (
                      <button
                        key={slab.id}
                        type="button"
                        disabled={isLockedBelow}
                        title={
                          isLockedBelow
                            ? `Locked: an item in cart requires at least ${lockedCartTaxRate}% GST`
                            : slab.name
                        }
                        onClick={() => setTaxRateInput(String(slab.rate))}
                        className={`h-7 rounded-lg border text-[13px] font-bold transition-all truncate px-1 ${
                          rawTaxRate === slab.rate
                            ? 'border-primary bg-primary text-primary-foreground shadow-2xs'
                            : isLockedBelow
                              ? 'border-border bg-muted/50 text-muted-foreground/40 cursor-not-allowed'
                              : 'border-border bg-background text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {slab.label}
                      </button>
                    );
                  })}
                </div>
                {isManagerOrOwner && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="text-xs text-muted-foreground whitespace-nowrap">Manager custom %:</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={taxRateInput}
                      onKeyDown={(e) => blockInvalidNumberKey(e, true)}
                      onWheel={preventWheelChange}
                      onChange={(e) =>
                        setTaxRateInput(sanitizePositiveNumberInput(e.target.value, { allowDecimal: true, max: 100 }))
                      }
                      className="h-7 w-24 rounded-lg border border-border bg-background px-2 text-[13px] font-bold"
                    />
                  </div>
                )}
              </div>

              {/* Compact Collapsible Promo / Loyalty Points / Gift Card Accordion */}
              {!activeExchangeReturn && (
                <div className="rounded-xl border border-border bg-card overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowPromoAccordion((v) => !v)}
                    className="w-full flex items-center justify-between px-3 py-2 text-[13px] font-bold text-foreground hover:bg-muted/40 transition-colors"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Tag className="h-3.5 w-3.5 text-primary" />
                      <span>Promo / Points / Gift Card</span>
                      {(appliedCoupon || effectivePointsRedeemed > 0 || appliedGiftCard) && (
                        <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-xs font-black text-emerald-800">
                          ACTIVE
                        </span>
                      )}
                      {canRedeemCustomerPoints && effectivePointsRedeemed === 0 && (
                        <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-xs font-black text-amber-900">
                          {selectedCustomerPoints} pts avail
                        </span>
                      )}
                    </span>
                    {showPromoAccordion ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  </button>

                  {(showPromoAccordion || appliedCoupon || canRedeemCustomerPoints || appliedGiftCard || paymentMethod === 'gift_card') && (
                    <div className="border-t border-border p-2.5 space-y-2.5 bg-muted/20">
                      {/* 1. Promo Coupon Code */}
                      <div className="space-y-1">
                        {appliedCoupon ? (
                          <div className="flex items-center justify-between rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[13px] font-bold text-emerald-900">
                            <span className="inline-flex items-center gap-1.5">
                              <Tag className="h-3 w-3" />
                              <span className="font-mono">{appliedCoupon.coupon.code}</span>
                              <span>(-Rs. {appliedCouponDiscount.toLocaleString()})</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setAppliedCoupon(null);
                                setCouponCodeInput('');
                                setCouponError(null);
                              }}
                              className="text-emerald-800 hover:text-rose-600"
                              title="Remove coupon"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <input
                              value={couponCodeInput}
                              onChange={(e) => setCouponCodeInput(e.target.value.toUpperCase())}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleApplyCoupon();
                                }
                              }}
                              placeholder="Promo code (e.g. WELCOME10)"
                              className="h-7 flex-1 rounded-lg border border-border bg-background px-2 font-mono text-[13px] font-bold uppercase"
                            />
                            <button
                              type="button"
                              disabled={!couponCodeInput.trim() || cart.length === 0 || isValidatingCoupon}
                              onClick={handleApplyCoupon}
                              className="h-7 rounded-lg bg-primary px-2.5 text-xs font-bold text-primary-foreground disabled:opacity-50"
                            >
                              {isValidatingCoupon ? '...' : 'Apply'}
                            </button>
                          </div>
                        )}
                        {couponError && <p className="text-xs font-bold text-rose-600">{couponError}</p>}
                      </div>

                      {/* 2. Customer Loyalty Points Redemption (Auto-shown when customer eligible) */}
                      {canRedeemCustomerPoints && (
                        <div className="rounded-lg border border-amber-300/70 bg-amber-50/70 dark:bg-amber-950/20 p-2 space-y-1.5">
                          <div className="flex items-center justify-between text-xs font-bold text-amber-900 dark:text-amber-200">
                            <span className="inline-flex items-center gap-1">
                              <Award className="h-3 w-3" />
                              <span>
                                Available: {selectedCustomerPoints.toLocaleString()} pts (Rs.{' '}
                                {Math.round(selectedCustomerPoints * pointValuePkr).toLocaleString()})
                              </span>
                            </span>
                            <button
                              type="button"
                              disabled={maxRedeemablePoints < minPointsToRedeem}
                              onClick={() => setPointsToRedeemInput(String(maxRedeemablePoints))}
                              className="rounded bg-amber-600 px-2 py-0.5 text-xs font-black text-white hover:bg-amber-700 disabled:opacity-40"
                            >
                              Redeem Max ({maxRedeemablePoints})
                            </button>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min="0"
                              max={maxRedeemablePoints}
                              value={pointsToRedeemInput}
                              onChange={(e) => setPointsToRedeemInput(e.target.value)}
                              placeholder={`Points (min ${minPointsToRedeem})`}
                              className="h-7 flex-1 rounded-lg border border-amber-300 bg-background px-2 font-mono text-[13px] font-bold"
                            />
                            {effectivePointsRedeemed > 0 && (
                              <span className="text-xs font-black text-emerald-700 whitespace-nowrap">
                                -Rs. {loyaltyDiscountPkr.toLocaleString()}
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      {/* 3. Gift Card Balance Check & Redemption */}
                      <div className="space-y-1">
                        {appliedGiftCard ? (
                          <div className="flex items-center justify-between rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-1.5 text-[13px] font-bold text-primary">
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              <Gift className="h-3.5 w-3.5 shrink-0" />
                              <span className="font-mono truncate">{appliedGiftCard.cardCode}</span>
                              <span className="whitespace-nowrap text-emerald-700">
                                Bal: Rs. {appliedGiftCard.currentBalancePkr.toLocaleString()} (-Rs.{' '}
                                {giftCardAppliedPkr.toLocaleString()})
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setAppliedGiftCard(null);
                                setGiftCardCodeInput('');
                                setGiftCardError(null);
                              }}
                              className="hover:text-rose-600 ml-1"
                              title="Remove gift card"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <input
                              value={giftCardCodeInput}
                              onChange={(e) => setGiftCardCodeInput(e.target.value.toUpperCase())}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleLookupGiftCard();
                                }
                              }}
                              placeholder="Scan/enter Gift Card (GC-1000-2026)"
                              className="h-7 flex-1 rounded-lg border border-border bg-background px-2 font-mono text-[13px] font-bold uppercase"
                            />
                            <button
                              type="button"
                              disabled={!giftCardCodeInput.trim() || isCheckingGiftCard}
                              onClick={handleLookupGiftCard}
                              className="h-7 rounded-lg border border-primary/40 bg-primary/10 px-2.5 text-xs font-bold text-primary hover:bg-primary/20 disabled:opacity-50"
                            >
                              {isCheckingGiftCard ? '...' : 'Check'}
                            </button>
                          </div>
                        )}
                        {giftCardError && <p className="text-xs font-bold text-rose-600">{giftCardError}</p>}
                      </div>
                    </div>
                  )}
                </div>
              )}
              </div>
            )}
          </div>

          {cart.length > 0 && (
            <div className="border-t border-border bg-card px-4 py-2.5 space-y-2 shrink-0">
              {/* Pricing Totals */}
              <div className="space-y-1.5 text-[13px] bg-muted/40 p-3 rounded-xl border border-border">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span className="font-semibold text-foreground">Rs. {subtotal.toLocaleString()}</span>
                </div>
                {computedDiscount > 0 && (
                  <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                    <span>Discount {discountMode === 'percent' ? `(${rawDiscount}%)` : ''}</span>
                    <span className="font-bold">-Rs. {computedDiscount.toLocaleString()}</span>
                  </div>
                )}
                {appliedCoupon && appliedCouponDiscount > 0 && (
                  <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                    <span>Promo ({appliedCoupon.coupon.code})</span>
                    <span className="font-bold">-Rs. {appliedCouponDiscount.toLocaleString()}</span>
                  </div>
                )}
                {effectivePointsRedeemed > 0 && loyaltyDiscountPkr > 0 && (
                  <div className="flex justify-between text-amber-700 dark:text-amber-300">
                    <span>Loyalty Points ({effectivePointsRedeemed} pts)</span>
                    <span className="font-bold">-Rs. {loyaltyDiscountPkr.toLocaleString()}</span>
                  </div>
                )}
                {giftCardAppliedPkr > 0 && (
                  <div className="flex justify-between text-primary">
                    <span>Gift Card ({appliedGiftCard?.cardCode})</span>
                    <span className="font-bold">-Rs. {giftCardAppliedPkr.toLocaleString()}</span>
                  </div>
                )}
                {computedTax > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>GST ({rawTaxRate}%)</span>
                    <span className="font-semibold text-foreground">+Rs. {computedTax.toLocaleString()}</span>
                  </div>
                )}
                {activeExchangeReturn && (
                  <div className="flex justify-between text-amber-700 dark:text-amber-300 font-bold">
                    <span>Return Credit ({activeExchangeReturn.sale.saleNumber})</span>
                    <span className="font-mono">-Rs. {exchangeReturnCredit.toLocaleString()}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-black pt-1 border-t border-border tabular-nums">
                  <span className="text-foreground">
                    {activeExchangeReturn
                      ? exchangeNetDifference > 0
                        ? 'Customer Pays Difference'
                        : exchangeNetDifference < 0
                          ? 'Refund Balance to Customer'
                          : 'Even Exchange'
                      : 'Net Payable'}
                  </span>
                  <span
                    className={`font-black font-mono ${
                      activeExchangeReturn && exchangeNetDifference < 0
                        ? 'text-amber-600 dark:text-amber-400'
                        : activeExchangeReturn && exchangeNetDifference === 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-primary'
                    }`}
                  >
                    Rs. {Math.abs(exchangeNetDifference).toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Refund Method Selector when Exchange results in Refund Due to Customer */}
              {activeExchangeReturn && exchangeRefundDue > 0 ? (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 space-y-1.5">
                  <label className="text-[13px] font-bold text-amber-800 dark:text-amber-200 block">
                    Refund Balance Method (Rs. {exchangeRefundDue.toLocaleString()} back to customer)
                  </label>
                  <select
                    value={exchangeRefundMethod}
                    onChange={(e) =>
                      setExchangeRefundMethod(
                        e.target.value as 'CASH' | 'CARD' | 'EASYPAISA' | 'JAZZCASH' | 'KHATA_CREDIT',
                      )
                    }
                    className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold"
                  >
                    <option value="CASH">Cash (Deducts from Shift Drawer)</option>
                    <option value="EASYPAISA">EasyPaisa</option>
                    <option value="JAZZCASH">JazzCash</option>
                    <option value="CARD">Card Reversal</option>
                    {activeExchangeReturn.sale.customer && (
                      <option value="KHATA_CREDIT">Khata Credit ({activeExchangeReturn.sale.customer.name})</option>
                    )}
                  </select>
                </div>
              ) : activeExchangeReturn && exchangeNetDifference === 0 ? (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 text-center">
                  Even Exchange (Rs. 0 Balance) — No Cash Collected or Refunded
                </div>
              ) : (
                <>
                  {/* Payment Method Selector */}
                  <div>
                    <label className="text-[13px] font-semibold text-muted-foreground block mb-1.5">
                      Payment Method
                    </label>
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                      {PAYMENT_METHODS.filter((pm) => !activeExchangeReturn || pm.id !== 'split').map((pm) => (
                        <button
                          key={pm.id}
                          type="button"
                          onClick={() => {
                            setPaymentMethod(pm.id);
                            if (pm.id === 'credit') {
                              setAmountPaid('0');
                            } else if (pm.id === 'gift_card') {
                              setShowPromoAccordion(true);
                              setAmountPaid('0');
                            } else if (pm.id !== 'split') {
                              setAmountPaid(String(remainingAfterGiftCard));
                            }
                          }}
                          className={`px-2 py-1.5 rounded-xl border text-[13px] font-bold transition-all text-center truncate ${
                            paymentMethod === pm.id
                              ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                              : 'border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted/50'
                          }`}
                        >
                          {pm.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Split Payment Builder OR Single Tender Input */}
                  {paymentMethod === 'split' && !activeExchangeReturn ? (
                    <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[13px] font-bold text-foreground flex items-center gap-1">
                          <Split className="h-3 w-3 text-primary" /> Split Tender Legs
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setSplitLegs((legs) => [...legs, { method: 'card', amount: '', reference: '' }])
                          }
                          className="text-xs font-bold text-primary hover:underline"
                        >
                          + Add Leg
                        </button>
                      </div>
                      {splitLegs.map((leg, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <select
                            value={leg.method}
                            onChange={(e) =>
                              setSplitLegs((legs) =>
                                legs.map((item, i) =>
                                  i === idx ? { ...item, method: e.target.value as SplitLeg['method'] } : item,
                                ),
                              )
                            }
                            className="h-8 rounded-lg border border-border bg-background px-2 text-[13px] font-semibold"
                          >
                            <option value="cash">Cash</option>
                            <option value="card">Card</option>
                            <option value="bank">Bank/Raast</option>
                            <option value="easypaisa">EasyPaisa</option>
                            <option value="jazzcash">JazzCash</option>
                            <option value="gift_card">Gift Card (Ref=Code)</option>
                          </select>
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="Amount"
                            value={leg.amount}
                            onKeyDown={(e) => blockInvalidNumberKey(e, true)}
                            onWheel={preventWheelChange}
                            onChange={(e) => {
                              const sanitized = sanitizePositiveNumberInput(e.target.value, { allowDecimal: true });
                              setSplitLegs((legs) =>
                                legs.map((item, i) => (i === idx ? { ...item, amount: sanitized } : item)),
                              );
                            }}
                            className="h-8 w-24 rounded-lg border border-border bg-background px-2 text-xs font-bold"
                          />
                          <input
                            type="text"
                            placeholder="Ref # (opt)"
                            value={leg.reference}
                            onChange={(e) =>
                              setSplitLegs((legs) =>
                                legs.map((item, i) => (i === idx ? { ...item, reference: e.target.value } : item)),
                              )
                            }
                            className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-background px-2 text-[13px]"
                          />
                          {splitLegs.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setSplitLegs((legs) => legs.filter((_, i) => i !== idx))}
                              className="text-destructive hover:bg-destructive/10 p-1 rounded"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[13px] font-semibold text-muted-foreground">
                          Amount Tendered / Paid (PKR)
                        </label>
                        <div className="flex items-center gap-1.5">
                          {[payableAmount, 500, 1000, 5000].map((val, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => setAmountPaid(String(val))}
                              className="px-1.5 py-0.5 rounded bg-primary/10 text-xs font-bold text-primary hover:bg-primary hover:text-primary-foreground transition-colors"
                            >
                              {i === 0 ? 'Exact' : val}
                            </button>
                          ))}
                        </div>
                      </div>
                      <input
                        value={amountPaid}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (effectiveTendered >= payableAmount && cart.length > 0 && missingSerialLines.length === 0) {
                              handleCheckoutClick();
                            }
                            return;
                          }
                          blockInvalidNumberKey(e, true);
                        }}
                        onWheel={preventWheelChange}
                        onChange={(e) =>
                          setAmountPaid(sanitizePositiveNumberInput(e.target.value, { allowDecimal: true }))
                        }
                        type="text"
                        inputMode="decimal"
                        placeholder={`Rs. ${payableAmount}`}
                        className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold"
                      />
                    </div>
                  )}
                </>
              )}

              {/* Live Change Due / Khata Balance Indicator */}
              <div className="flex items-center justify-between text-xs pt-0.5">
                {changeDue > 0 ? (
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                    Change Due to Customer: Rs. {changeDue.toLocaleString()}
                  </span>
                ) : outstanding > 0 ? (
                  <span className="text-destructive font-bold">
                    Khata Balance (Udhaar): Rs. {outstanding.toLocaleString()}
                    {!customerId ? ' (Select Customer!)' : ''}
                  </span>
                ) : (
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                    Full Payment Settled (Rs. {total.toLocaleString()})
                  </span>
                )}
              </div>

              {requiresCreditLimitOverride && (
                <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-[13px] font-bold text-destructive flex items-start gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>
                    Credit Limit Exceeded by Rs. {creditLimitOverage.toLocaleString()} (Limit: Rs.{' '}
                    {selectedCustomerCreditLimit.toLocaleString()}). Manager 4-digit PIN override required to complete.
                  </span>
                </div>
              )}

              {missingSerialLines.length > 0 && (
                <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[13px] font-bold text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Capture required IMEI / Serial Number for {missingSerialLines.map((l) => l.product.name).join(', ')} before checkout.
                  </span>
                </p>
              )}

              {error && <p className="text-xs font-semibold text-destructive">{error}</p>}

              <button
                disabled={
                  checkout.isPending ||
                  processReturnMutation.isPending ||
                  cart.length === 0 ||
                  missingSerialLines.length > 0
                }
                onClick={handleCheckoutClick}
                className="w-full h-11 rounded-xl bg-primary text-primary-foreground font-bold text-xs sm:text-sm shadow-md hover:bg-primary/90 transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {checkout.isPending || processReturnMutation.isPending
                  ? 'Processing Transaction...'
                  : missingSerialLines.length > 0
                    ? 'Enter Required IMEI / Serial to Checkout'
                    : activeExchangeReturn
                      ? 'Complete Exchange & Print Return Slip →'
                      : requiresCreditLimitOverride
                        ? 'Override Credit Limit with Manager PIN →'
                        : requiresDiscountManagerOverride
                          ? 'Authorize Discount with Manager PIN →'
                          : 'Complete Checkout & Print Receipt →'}
              </button>
            </div>
          )}
        </aside>
      </div>
      )}

      {/* Inline "+ Quick Add Item" Modal (Creates product in General dept & adds straight into active cart) */}
      <QuickAddProductModal
        isOpen={showQuickAddModal}
        onClose={() => {
          setShowQuickAddModal(false);
          setQuickAddCallback(null);
        }}
        onCreated={(createdProduct) => {
          if (quickAddCallback) {
            quickAddCallback(createdProduct);
          } else {
            add(createdProduct);
          }
        }}
      />

      {/* Inline Quick "+ New Customer" Modal (Offline-Queue Compatible) */}
      <NewCustomerModal
        isOpen={showNewCustomerModal}
        onClose={() => setShowNewCustomerModal(false)}
        onCreated={(createdCustomer, queuedOffline) => {
          setLocalAddedCustomers((prev) => [createdCustomer, ...prev.filter((c) => c.id !== createdCustomer.id)]);
          setCustomerId(createdCustomer.id);
          if (queuedOffline) {
            setOfflineNotice(`Customer "${createdCustomer.name}" queued offline and selected for this cart.`);
          } else {
            queryClient.invalidateQueries({ queryKey: ['pos-customers'] });
            queryClient.invalidateQueries({ queryKey: ['customers'] });
          }
        }}
      />

      {/* Role-Gated Mid-Day "Today's Sales" Slide-Over Drawer (Owner & Manager Only) */}
      {isManagerOrOwner && (
        <TodaySalesDrawer
          isOpen={showTodaySalesDrawer}
          onClose={() => setShowTodaySalesDrawer(false)}
          storeName={user?.activeStore ? `${user.activeStore.name} (${user.activeStore.city})` : user?.activeBusinessName ?? undefined}
          onOpenCloseShift={activeShift ? () => setShowCloseShiftModal(true) : undefined}
          onOpenCollectKhata={() => setShowCollectKhataModal(true)}
        />
      )}

      {/* Quick Counter Khata Payment Collection Modal */}
      <KhataCollectModal
        isOpen={showCollectKhataModal}
        onClose={() => setShowCollectKhataModal(false)}
        customersList={mergedCustomers}
        activeShiftId={activeShift?.id}
        storeName={user?.activeStore?.name ?? business.data?.name ?? user?.activeBusinessName ?? 'DHARIX RETAIL'}
        storePhone={business.data?.phone}
        scopeId={user?.activeStore?.id ?? user?.activeBusinessId}
      />

      {/* Manager 4-Digit PIN Authorization Modal */}
      <ManagerPinModal
        isOpen={pinModalState.isOpen}
        action={pinModalState.action}
        reason={pinModalState.reason}
        metadata={pinModalState.metadata}
        onClose={() => setPinModalState((prev) => ({ ...prev, isOpen: false }))}
        onApproved={(result) => handleManagerPinApproved(result)}
      />

      {/* Register Shift Gate (Open Shift Prompt when no OPEN shift exists) */}
      <OpenShiftModal
        isOpen={Boolean(currentShiftQuery.isSuccess && !activeShift && !shiftDismissedForDemo)}
        suggestedOpeningFloat={currentShiftQuery.data?.suggestedOpeningFloat ?? 0}
        registerNumber={user?.activeStore?.registerNumber ?? 'Register #1'}
        onOpened={() => {
          queryClient.invalidateQueries({ queryKey: ['current-register-shift'] });
          queryClient.invalidateQueries({ queryKey: ['register-shifts'] });
        }}
        onDismissForDemo={() => setShiftDismissedForDemo(true)}
      />

      {/* Close Register Shift & Thermal Z-Report Reconciliation Modal */}
      <CloseShiftModal
        isOpen={showCloseShiftModal}
        shift={activeShift}
        blindShiftClose={Boolean(currentShiftQuery.data?.blindShiftClose)}
        isManagerOrOwner={isManagerOrOwner}
        onClose={() => setShowCloseShiftModal(false)}
        onShiftClosed={() => {
          queryClient.invalidateQueries({ queryKey: ['current-register-shift'] });
          queryClient.invalidateQueries({ queryKey: ['register-shifts'] });
          queryClient.invalidateQueries({ queryKey: ['pos-today-summary'] });
        }}
      />

      {/* Mandatory IMEI / Serial Number Capture Modal */}
      <SerialCaptureModal
        isOpen={serialModalState.isOpen}
        product={serialModalState.product}
        requiredQuantity={serialModalState.targetQuantity}
        initialSerials={serialModalState.existingSerials}
        onClose={() => setSerialModalState((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={handleSerialModalConfirm}
      />

      {/* Quick POS Attendance Clock-In / Clock-Out Modal */}
      <ClockPunchModal isOpen={showClockPunchModal} onClose={() => setShowClockPunchModal(false)} />
    </PageContainer>
  );
}
