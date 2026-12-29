'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Crown,
  ExternalLink,
  FileText,
  Globe2,
  ImagePlus,
  Landmark,
  MessageCircle,
  Printer,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UploadCloud,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AccessNotGrantedBanner } from '@/components/auth/permission-guard';
import { ErrorState } from '@/components/feedback/error-state';
import { LoadingState } from '@/components/feedback/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/contexts/auth-context';
import {
  resources,
  type PlatformPaymentAccountCategory,
  type PlatformPaymentAccountRecord,
  type PlatformPaymentSettingsRecord,
  type SubscriptionPaymentRequestRecord,
} from '@/lib/resources';
import { buildWhatsAppUrl } from '@/lib/whatsapp';

interface TierCard {
  tier: 'SIMPLE_SHOP' | 'BASIC' | 'PRO' | 'ENTERPRISE';
  name: string;
  displayName?: string;
  tagline: string;
  pricePkr: number;
  monthlyPricePkr?: number;
  annualPricePkr?: number;
  billingLabel: string;
  maxStores: number | null;
  maxUsersPerStore: number | null;
  highlights: string[];
  featuresList?: string[];
}

interface SubscriptionPayload {
  id?: string;
  status?: string;
  company?: {
    id: string;
    name: string;
    planTier: 'TRIAL' | 'SIMPLE_SHOP' | 'BASIC' | 'PRO' | 'ENTERPRISE';
    planName?: string;
    isCustom?: boolean;
    customPlanName?: string | null;
    customPricePkr?: number | null;
    customExpiresAt?: string | null;
    subscriptionStatus: 'TRIALING' | 'ACTIVE' | 'PAST_DUE' | 'EXPIRED' | 'SUSPENDED';
    trialEndsAt: string;
    currentPeriodEndsAt?: string | null;
    daysRemaining?: number | null;
    gracePeriodActive?: boolean;
    gracePeriodEndsAt?: string | null;
    canRequestGrace?: boolean;
    maxStores: number | null;
    maxUsersPerStore: number | null;
    activeStoreCount: number;
    activeStaffCount?: number;
    isTrialExpired: boolean;
  } | null;
  tiers?: TierCard[];
  paymentSettings?: PlatformPaymentSettingsRecord;
  pendingRequest?: SubscriptionPaymentRequestRecord | null;
  paymentRequests?: SubscriptionPaymentRequestRecord[];
}

type PaymentMethodKey = string;
type AccountFilterTab = 'ALL' | PlatformPaymentAccountCategory;

function derivePaymentMethodCode(acc: PlatformPaymentAccountRecord): string {
  const lower = `${acc.label} ${acc.bankOrProvider || ''}`.toLowerCase();
  if (lower.includes('jazzcash')) return 'JAZZCASH';
  if (lower.includes('easypaisa')) return 'EASYPAISA';
  if (acc.category === 'CRYPTO') return `CRYPTO_${acc.currency || 'USDT'}`;
  if (acc.category === 'INTERNATIONAL') return `INTERNATIONAL_${acc.currency || 'USD'}`;
  return 'RAAST_BANK_TRANSFER';
}

export default function SubscriptionPage() {
  const queryClient = useQueryClient();
  const { user, refetch, isTrialExpired, isTrialing } = useAuth();

  const isSalesperson = user?.storeRole === 'SALESPERSON';
  const isCompanyOwner = Boolean(user && (user.storeRole === 'COMPANY_OWNER' || user.isSuperAdmin || !user.storeRole));

  const [billingCycle, setBillingCycle] = useState<'MONTHLY' | 'ANNUAL'>('MONTHLY');
  const [accountFilter, setAccountFilter] = useState<AccountFilterTab>('ALL');
  const [modalAccountFilter, setModalAccountFilter] = useState<AccountFilterTab>('ALL');
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [payModalTier, setPayModalTier] = useState<TierCard | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodKey>('JAZZCASH');
  const [senderAccountName, setSenderAccountName] = useState('');
  const [senderPhoneOrAccount, setSenderPhoneOrAccount] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [notes, setNotes] = useState('');
  const [receiptImageUrl, setReceiptImageUrl] = useState<string | null>(null);
  const [receiptMimeType, setReceiptMimeType] = useState<string | null>(null);
  const [receiptFileName, setReceiptFileName] = useState<string | null>(null);
  const [receiptFileSize, setReceiptFileSize] = useState<number | null>(null);
  const [isDraggingReceipt, setIsDraggingReceipt] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [submittedConfirmation, setSubmittedConfirmation] = useState<{
    invoiceNumber: string;
    companyName: string;
    targetPlanTier: string;
    billingCycle: string;
    amountPkr: number;
    transactionId: string;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [printingInvoice, setPrintingInvoice] = useState<SubscriptionPaymentRequestRecord | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const { data: subscription, isLoading, error } = useQuery<SubscriptionPayload | null>({
    queryKey: ['subscription'],
    queryFn: resources.subscription,
    enabled: !isSalesperson,
  });

  const paymentAccountsQuery = useQuery({
    queryKey: ['subscription-payment-accounts'],
    queryFn: () => resources.subscriptionPaymentAccounts(),
    enabled: !isSalesperson,
  });

  const activeReceivingAccounts = paymentAccountsQuery.data?.accounts ?? [];
  const filteredPageAccounts =
    accountFilter === 'ALL'
      ? activeReceivingAccounts
      : activeReceivingAccounts.filter((a) => a.category === accountFilter);
  const filteredModalAccounts =
    modalAccountFilter === 'ALL'
      ? activeReceivingAccounts
      : activeReceivingAccounts.filter((a) => a.category === modalAccountFilter);
  const selectedModalAccount =
    filteredModalAccounts.find((a) => a.id === selectedAccountId) ??
    activeReceivingAccounts.find((a) => a.id === selectedAccountId) ??
    filteredModalAccounts[0] ??
    activeReceivingAccounts[0] ??
    null;

  const submitPaymentMutation = useMutation({
    mutationFn: () => {
      if (!payModalTier) throw new Error('Select a plan first');
      return resources.submitSubscriptionPayment({
        targetPlanTier: payModalTier.tier,
        billingCycle,
        paymentMethod,
        senderAccountName: senderAccountName.trim() || undefined,
        senderPhoneOrAccount: senderPhoneOrAccount.trim(),
        transactionId: transactionId.trim(),
        receiptImageUrl: receiptImageUrl || undefined,
        receiptMimeType: receiptMimeType || undefined,
        receiptFileName: receiptFileName || undefined,
        notes: notes.trim() || undefined,
      });
    },
    onSuccess: (res) => {
      setFormError(null);
      setSubmittedConfirmation(res);
      queryClient.invalidateQueries({ queryKey: ['subscription'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setFormError(err?.response?.data?.message || err?.message || 'Could not submit payment proof.');
    },
  });

  const graceMutation = useMutation({
    mutationFn: resources.requestSubscriptionGrace,
    onSuccess: async (res) => {
      setBannerMsg({ type: 'success', text: res.message });
      await refetch();
      await queryClient.invalidateQueries();
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setBannerMsg({
        type: 'error',
        text: err?.response?.data?.message || err?.message || 'Could not activate 24h temporary grace access.',
      });
    },
  });

  if (isSalesperson) {
    return (
      <PageContainer>
        <AccessNotGrantedBanner message="Access not granted for this user. Subscription and billing upgrades are restricted to the Company Owner. Contact the Store Owner or Manager." />
      </PageContainer>
    );
  }

  if (isLoading) {
    return (
      <PageContainer>
        <LoadingState label="Loading subscription, usage limits & Pakistani billing accounts..." />
      </PageContainer>
    );
  }

  if (error) {
    return (
      <PageContainer>
        <ErrorState title="Failed to load subscription" description="Check your connection and try again." />
      </PageContainer>
    );
  }

  const company = subscription?.company ?? null;
  const activeTier = company?.planTier ?? user?.company?.planTier ?? 'TRIAL';
  const expired = Boolean(isTrialExpired || company?.isTrialExpired || company?.subscriptionStatus === 'EXPIRED');
  const trialing = Boolean((isTrialing || company?.subscriptionStatus === 'TRIALING') && !expired);
  const graceActive = Boolean(company?.gracePeriodActive);
  const pendingReq = subscription?.pendingRequest ?? null;
  const paymentRequests = subscription?.paymentRequests ?? [];
  const paymentSettings = subscription?.paymentSettings;
  const tiers = subscription?.tiers ?? [];

  const activeStores = company?.activeStoreCount ?? user?.stores?.length ?? 1;
  const maxStores = company?.maxStores ?? null;
  const activeStaff = company?.activeStaffCount ?? 1;
  const maxSeats = company?.maxUsersPerStore ?? null;

  const storePct = maxStores ? Math.min(100, Math.round((activeStores / maxStores) * 100)) : 25;
  const seatPct = maxSeats ? Math.min(100, Math.round((activeStaff / maxSeats) * 100)) : 25;

  const copyText = (key: string, value: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(value);
      setCopiedField(key);
      setTimeout(() => setCopiedField(null), 1800);
    }
  };

  const ACCEPTED_MIMES = new Set([
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/bmp',
    'image/heic',
    'image/heif',
    'application/pdf',
  ]);
  const ACCEPTED_EXTS = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.heic', '.heif', '.pdf'];

  const processReceiptFile = (file: File) => {
    const maxBytes = 10 * 1024 * 1024;
    if (file.size > maxBytes) {
      setFormError('Receipt file exceeds the 10 MB limit. Please upload a smaller image or PDF.');
      return;
    }
    const lowerName = file.name.toLowerCase();
    const hasValidExt = ACCEPTED_EXTS.some((ext) => lowerName.endsWith(ext));
    const hasValidMime = file.type ? ACCEPTED_MIMES.has(file.type.toLowerCase()) : false;
    if (!hasValidExt && !hasValidMime) {
      setFormError('Unsupported format. Please upload JPG, JPEG, PNG, WebP, GIF, BMP, HEIC, HEIF, or PDF.');
      return;
    }
    setFormError(null);
    const resolvedMime =
      file.type ||
      (lowerName.endsWith('.pdf')
        ? 'application/pdf'
        : lowerName.endsWith('.heic')
          ? 'image/heic'
          : lowerName.endsWith('.heif')
            ? 'image/heif'
            : 'image/jpeg');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setReceiptImageUrl(reader.result);
        setReceiptMimeType(resolvedMime);
        setReceiptFileName(file.name);
        setReceiptFileSize(file.size);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processReceiptFile(file);
  };

  const openReceiptPreviewTab = () => {
    if (!receiptImageUrl) return;
    try {
      const [meta, base64] = receiptImageUrl.split(',');
      const mime = /data:([^;]+)/.exec(meta)?.[1] || receiptMimeType || 'application/octet-stream';
      const binary = atob(base64 || '');
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const blobUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
      window.open(blobUrl, '_blank', 'noopener,noreferrer');
    } catch {
      window.open(receiptImageUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const formatFileSize = (bytes: number | null) => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const openPaymentModal = (tier: TierCard) => {
    const firstAccount = activeReceivingAccounts[0] ?? null;
    setPayModalTier(tier);
    setModalAccountFilter('ALL');
    setSelectedAccountId(firstAccount?.id ?? null);
    setPaymentMethod(firstAccount ? derivePaymentMethodCode(firstAccount) : 'JAZZCASH');
    setSenderAccountName(company?.name ?? user?.name ?? '');
    setSenderPhoneOrAccount('');
    setTransactionId('');
    setNotes('');
    setReceiptImageUrl(null);
    setReceiptMimeType(null);
    setReceiptFileName(null);
    setReceiptFileSize(null);
    setSubmittedConfirmation(null);
    setFormError(null);
  };

  const triggerPrintInvoice = (inv: SubscriptionPaymentRequestRecord) => {
    setPrintingInvoice(inv);
    setTimeout(() => {
      document.body.classList.add('dharix-printing-labels');
      const cleanup = () => {
        document.body.classList.remove('dharix-printing-labels');
        window.removeEventListener('afterprint', cleanup);
      };
      window.addEventListener('afterprint', cleanup);
      window.print();
      setTimeout(cleanup, 1500);
    }, 100);
  };

  const statusPillLabel = graceActive
    ? '24h Grace Unlocked'
    : pendingReq
      ? 'Payment Under Review'
      : expired
        ? 'Expired'
        : company?.daysRemaining !== null && company?.daysRemaining !== undefined && company.daysRemaining <= 3
          ? 'Expiring Soon'
          : 'Active';

  const modalPayableAmount = payModalTier
    ? billingCycle === 'ANNUAL'
      ? Number(payModalTier.annualPricePkr || payModalTier.pricePkr * 10)
      : Number(payModalTier.monthlyPricePkr || payModalTier.pricePkr)
    : 0;

  return (
    <PageContainer>
      <PageHeader
        title="Subscription, Billing & Plan Upgrades"
        description="Manage your Dharix Retail plan, pay via JazzCash, EasyPaisa, or Raast Bank Transfer, and download verified billing receipts."
        eyebrow="Self-Serve Pakistani Billing"
      />

      <div className="mt-6 space-y-6">
        {bannerMsg && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs font-bold flex items-center justify-between ${
              bannerMsg.type === 'success'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-destructive/30 bg-destructive/10 text-destructive'
            }`}
          >
            <span>{bannerMsg.text}</span>
            <button type="button" onClick={() => setBannerMsg(null)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Expired Lock Alert */}
        {expired && !graceActive && (
          <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-destructive/20 text-destructive">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-black text-destructive">
                  Your 3-day free trial or subscription period has ended — pay below to continue
                </h2>
                <p className="text-xs text-foreground/80 mt-0.5">
                  Submit a JazzCash, EasyPaisa, or Raast transfer screenshot below. Once submitted, you can also unlock instant 24-hour temporary counter access while our team verifies your TID.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Pending Payment Verification Banner + 1-Time 24h Grace Unlock */}
        {pendingReq && (
          <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Clock className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs space-y-0.5">
                <p className="font-black text-foreground">
                  Payment Under Verification — Invoice {pendingReq.invoiceNumber} ({pendingReq.targetPlanTier} ·{' '}
                  {pendingReq.billingCycle})
                </p>
                <p className="text-muted-foreground">
                  Amount: <strong className="text-foreground">Rs. {pendingReq.amountPkr.toLocaleString()}</strong> ·{' '}
                  Method: <strong>{pendingReq.paymentMethod.replace(/_/g, ' ')}</strong> · TID:{' '}
                  <code className="font-mono font-bold text-foreground">{pendingReq.transactionId}</code>
                </p>
                {graceActive && company?.gracePeriodEndsAt && (
                  <p className="text-emerald-700 dark:text-emerald-300 font-bold">
                    ✓ 24-Hour Temporary Grace Access active until {new Date(company.gracePeriodEndsAt).toLocaleString()}
                  </p>
                )}
              </div>
            </div>

            {isCompanyOwner && company?.canRequestGrace && (
              <button
                type="button"
                disabled={graceMutation.isPending}
                onClick={() => graceMutation.mutate()}
                className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-amber-700 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{graceMutation.isPending ? 'Unlocking...' : 'Request Instant 24h Temporary Access'}</span>
              </button>
            )}
          </div>
        )}

        {/* 1. Current Plan & Usage Card */}
        {company && (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                    <Crown className="h-5 w-5 text-primary" />
                    <span>
                      {company.name} —{' '}
                      {company.isCustom && company.customPlanName
                        ? company.customPlanName
                        : activeTier === 'TRIAL'
                          ? '3-Day Free Trial'
                          : `${activeTier} Plan`}
                    </span>
                    {company.isCustom && (
                      <span className="rounded-md border border-[#1D4ED8]/30 bg-[#EFF6FF] dark:bg-blue-950/50 px-2 py-0.5 text-[11px] font-black tracking-wide text-[#1D4ED8] dark:text-blue-300">
                        CUSTOM DEAL
                        {company.customPricePkr !== null && company.customPricePkr !== undefined
                          ? ` · Rs. ${Number(company.customPricePkr).toLocaleString()}/mo`
                          : ''}
                      </span>
                    )}
                  </CardTitle>
                  <CardDescription>
                    {trialing && company.trialEndsAt
                      ? `Trial ends ${new Date(company.trialEndsAt).toLocaleString()}`
                      : company.currentPeriodEndsAt
                        ? `Current billing period valid until ${new Date(company.currentPeriodEndsAt).toLocaleDateString()}`
                        : 'Company-wide store branches & per-store staff seat usage'}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  {company.daysRemaining !== null && company.daysRemaining !== undefined && !expired && (
                    <span className="rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs font-bold text-foreground">
                      {company.daysRemaining}d remaining
                    </span>
                  )}
                  <Badge
                    variant={
                      expired && !graceActive
                        ? 'destructive'
                        : pendingReq || graceActive
                          ? 'secondary'
                          : 'default'
                    }
                  >
                    {statusPillLabel}
                  </Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-bold text-muted-foreground uppercase text-xs">
                      <Building2 className="h-3.5 w-3.5 text-primary" />
                      Stores / Branches Used
                    </span>
                    <span className="font-black text-foreground">
                      {activeStores} / {maxStores === null ? 'Unlimited' : maxStores}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                    <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${storePct}%` }} />
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-bold text-muted-foreground uppercase text-xs">
                      <Users className="h-3.5 w-3.5 text-primary" />
                      Active Staff Seats
                    </span>
                    <span className="font-black text-foreground">
                      {activeStaff} / {maxSeats === null ? 'Unlimited' : `${maxSeats} per store`}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                    <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${seatPct}%` }} />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* 2. Plan Comparison & Monthly / Annual (Save 17%) Billing Cycle Toggle */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-foreground">Choose or Renew Your Plan</h2>
              <p className="text-xs text-muted-foreground">
                Pay securely via JazzCash, EasyPaisa, or Raast Bank Transfer — no international credit card required.
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-border bg-muted/40 p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setBillingCycle('MONTHLY')}
                className={`rounded-lg px-3.5 py-1.5 transition-colors ${
                  billingCycle === 'MONTHLY'
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('ANNUAL')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 transition-colors ${
                  billingCycle === 'ANNUAL'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <span>Annual</span>
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-xs font-black text-emerald-700 dark:text-emerald-200">
                  Save 17%
                </span>
              </button>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {tiers.map((tier) => {
              const monthlyPrice = Number(tier.monthlyPricePkr ?? tier.pricePkr);
              const annualPrice = Number(tier.annualPricePkr ?? monthlyPrice * 10);
              const shownPrice = billingCycle === 'ANNUAL' ? annualPrice : monthlyPrice;
              const isCurrent = activeTier === tier.tier && !expired;
              const features = tier.featuresList?.length ? tier.featuresList : tier.highlights;

              return (
                <div
                  key={tier.tier}
                  className={`rounded-2xl border p-5 flex flex-col justify-between bg-card shadow-sm transition-all ${
                    tier.tier === 'PRO' ? 'border-primary ring-1 ring-primary/20' : 'border-border'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-black text-foreground">{tier.displayName || tier.name}</h3>
                      {tier.tier === 'PRO' && (
                        <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-black text-primary">
                          Most Popular
                        </span>
                      )}
                      {isCurrent && (
                        <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-black text-emerald-700 dark:text-emerald-300">
                          Current
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">{tier.tagline}</p>

                    <div className="pt-1">
                      <p className="text-2xl font-black text-foreground">
                        Rs. {shownPrice.toLocaleString()}
                        <span className="text-xs font-semibold text-muted-foreground">
                          {' '}
                          / {billingCycle === 'ANNUAL' ? 'year' : 'month'}
                        </span>
                      </p>
                      {billingCycle === 'ANNUAL' && (
                        <p className="text-[13px] font-bold text-emerald-600 dark:text-emerald-400">
                          2 months free (saves Rs. {(monthlyPrice * 12 - annualPrice).toLocaleString()}/yr)
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5 text-xs font-bold">
                      <span className="rounded-md bg-muted px-2 py-0.5 text-foreground">
                        {tier.maxStores === null ? 'Unlimited Branches' : `${tier.maxStores} Branch${tier.maxStores > 1 ? 'es' : ''}`}
                      </span>
                      <span className="rounded-md bg-muted px-2 py-0.5 text-foreground">
                        {tier.maxUsersPerStore === null ? 'Unlimited Staff' : `${tier.maxUsersPerStore} Staff / Branch`}
                      </span>
                    </div>

                    <ul className="space-y-2 pt-2 border-t border-border text-xs text-muted-foreground">
                      {features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-5">
                    {isCompanyOwner ? (
                      <button
                        type="button"
                        onClick={() => openPaymentModal(tier)}
                        className={`w-full h-10 rounded-xl text-xs font-bold transition-all ${
                          tier.tier === 'PRO'
                            ? 'bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm'
                            : 'border border-primary/40 bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground'
                        }`}
                      >
                        {isCurrent ? 'Renew / Extend Plan' : `Select & Pay (Rs. ${shownPrice.toLocaleString()})`}
                      </button>
                    ) : (
                      <div className="rounded-xl bg-muted/40 py-2 text-center text-[13px] font-semibold text-muted-foreground">
                        Company Owner access required to upgrade
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 2B. Live Dharix Receiving Accounts (Pakistani, International & Crypto) */}
        <section
          data-testid="tenant-payment-accounts-section"
          className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EFF6FF] dark:bg-blue-950/50 text-[#1D4ED8] dark:text-blue-300">
                <Wallet className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-foreground">
                  Official Dharix Payment &amp; Receiving Accounts
                </h3>
                <p className="text-xs text-muted-foreground">
                  Transfer your plan amount to any active Pakistani, International, or Crypto account below, then click <strong>Select &amp; Pay</strong> to upload your proof.
                </p>
              </div>
            </div>

            <div className="inline-flex flex-wrap rounded-xl border border-border bg-muted/40 p-1 text-xs font-bold gap-1">
              {(
                [
                  { key: 'ALL', label: 'All' },
                  { key: 'LOCAL_PK', label: 'Pakistan (PKR)' },
                  { key: 'INTERNATIONAL', label: 'International' },
                  { key: 'CRYPTO', label: 'Crypto' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  data-testid={`filter-accounts-${tab.key}`}
                  onClick={() => setAccountFilter(tab.key)}
                  className={`rounded-lg px-3 py-1.5 transition-colors ${
                    accountFilter === tab.key
                      ? 'bg-[#0B1E3B] text-white shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredPageAccounts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-muted/20 p-6 text-center text-xs text-muted-foreground">
              No active receiving accounts available under this category right now. Switch tabs to view other supported payment options.
            </div>
          ) : (
            <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
              {filteredPageAccounts.map((acc) => {
                const isCrypto = acc.category === 'CRYPTO';
                const isIntl = acc.category === 'INTERNATIONAL';
                const badgeClass = isCrypto
                  ? 'border-amber-300 bg-[#FFFBEB] text-[#D97706] dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                  : isIntl
                    ? 'border-emerald-300 bg-[#ECFDF5] text-[#059669] dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-blue-300 bg-[#EFF6FF] text-[#1D4ED8] dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300';

                return (
                  <div
                    key={acc.id}
                    data-testid={`tenant-account-card-${acc.id}`}
                    className="rounded-xl border border-border bg-muted/15 p-4 space-y-2.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-black text-sm text-foreground">{acc.label}</p>
                        <p className="text-xs text-muted-foreground">
                          {acc.bankOrProvider || acc.accountType} · {acc.accountType}
                        </p>
                      </div>
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-bold shrink-0 ${badgeClass}`}>
                        {isCrypto ? <Coins className="h-3 w-3" /> : isIntl ? <Globe2 className="h-3 w-3" /> : <Landmark className="h-3 w-3" />}
                        <span>{acc.currency}</span>
                      </span>
                    </div>

                    <div className="space-y-1.5 border-t border-border/70 pt-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">Title</span>
                        <span className="font-bold text-foreground text-right">{acc.accountTitle}</span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground shrink-0">
                          {isCrypto ? 'Wallet Address' : 'Account #'}
                        </span>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono font-bold text-foreground truncate max-w-[175px]" title={acc.accountNumber}>
                            {acc.accountNumber}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyText(`num-${acc.id}`, acc.accountNumber)}
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-xs font-bold hover:bg-muted shrink-0"
                          >
                            <Copy className="h-3 w-3" />
                            <span>{copiedField === `num-${acc.id}` ? 'Copied!' : 'Copy'}</span>
                          </button>
                        </div>
                      </div>

                      {acc.ibanOrNetwork && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-muted-foreground shrink-0">
                            {isCrypto ? 'Network' : 'IBAN / SWIFT'}
                          </span>
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-mono font-semibold text-foreground truncate max-w-[165px]" title={acc.ibanOrNetwork}>
                              {acc.ibanOrNetwork}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyText(`iban-${acc.id}`, acc.ibanOrNetwork || '')}
                              className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-xs font-bold hover:bg-muted shrink-0"
                            >
                              <Copy className="h-3 w-3" />
                              <span>{copiedField === `iban-${acc.id}` ? 'Copied!' : 'Copy'}</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {acc.instructions && (
                      <p className="text-xs text-muted-foreground border-t border-border/70 pt-2 leading-relaxed">
                        {acc.instructions}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {(paymentAccountsQuery.data?.paymentInstructionsNote || paymentSettings?.paymentInstructionsNote) && (
            <div className="rounded-xl border border-blue-200 dark:border-blue-900/50 bg-[#EFF6FF]/60 dark:bg-blue-950/20 px-3.5 py-2.5 text-xs text-foreground">
              <strong>Note:</strong>{' '}
              {paymentAccountsQuery.data?.paymentInstructionsNote || paymentSettings?.paymentInstructionsNote}
            </div>
          )}
        </section>

        {/* 3. Billing History Table */}
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
          <div>
            <h3 className="text-sm font-black text-foreground">Billing &amp; Subscription Payment History</h3>
            <p className="text-xs text-muted-foreground">
              Track submitted JazzCash, EasyPaisa, and Raast transfer proofs and print approved invoices.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 px-3">Invoice #</th>
                  <th className="py-2 px-3">Plan &amp; Cycle</th>
                  <th className="py-2 px-3">Method &amp; TID</th>
                  <th className="py-2 px-3 text-right">Amount</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 pl-3 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {paymentRequests.map((req) => (
                  <tr key={req.id} className="hover:bg-muted/20">
                    <td className="py-2.5 pr-3 text-muted-foreground">
                      {new Date(req.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-bold text-foreground">{req.invoiceNumber}</td>
                    <td className="py-2.5 px-3 font-semibold">
                      {req.targetPlanTier} · <span className="text-muted-foreground">{req.billingCycle}</span>
                    </td>
                    <td className="py-2.5 px-3">
                      <span>{req.paymentMethod.replace(/_/g, ' ')}</span>
                      <div className="font-mono text-xs text-muted-foreground">TID: {req.transactionId}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold">
                      Rs. {req.amountPkr.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${
                          req.status === 'APPROVED'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : req.status === 'REJECTED'
                              ? 'bg-destructive/15 text-destructive'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {req.status.replace(/_/g, ' ')}
                      </span>
                      {req.rejectionReason && (
                        <p className="text-xs text-destructive mt-0.5">{req.rejectionReason}</p>
                      )}
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      {req.status === 'APPROVED' ? (
                        <button
                          type="button"
                          onClick={() => triggerPrintInvoice(req)}
                          className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-[13px] font-bold hover:bg-muted"
                        >
                          <Printer className="h-3 w-3" />
                          <span>Print Receipt</span>
                        </button>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                ))}
                {paymentRequests.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-muted-foreground">
                      No billing payments submitted yet. Select a plan above to pay via JazzCash, EasyPaisa, or Raast.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* ── PAKISTANI PAYMENT & RECEIPT UPLOAD MODAL ── */}
      {payModalTier && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
          onClick={() => setPayModalTier(null)}
        >
          <div
            className="w-full max-w-xl max-h-[92vh] flex flex-col rounded-2xl border border-border bg-card shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5 bg-muted/30">
              <div>
                <h3 className="text-sm font-black text-foreground">
                  Pay for {payModalTier.displayName || payModalTier.name} ({billingCycle})
                </h3>
                <p className="text-[13px] text-muted-foreground">
                  Payable Amount:{' '}
                  <strong className="text-emerald-600 dark:text-emerald-400">
                    Rs. {modalPayableAmount.toLocaleString()}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayModalTier(null)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {submittedConfirmation ? (
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-center space-y-3">
                  <CheckCircle2 className="h-10 w-10 text-emerald-600 mx-auto" />
                  <h4 className="text-base font-black text-foreground">Payment Proof Submitted!</h4>
                  <p className="text-xs text-muted-foreground">
                    Invoice <strong className="font-mono text-foreground">{submittedConfirmation.invoiceNumber}</strong>{' '}
                    (TID: <strong className="font-mono text-foreground">{submittedConfirmation.transactionId}</strong>) for{' '}
                    <strong>Rs. {submittedConfirmation.amountPkr.toLocaleString()}</strong> is now in our verification queue.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                    {paymentSettings?.billingSupportWhatsApp && (
                      <a
                        href={buildWhatsAppUrl(
                          paymentSettings.billingSupportWhatsApp,
                          `Assalam-o-Alaikum Dharix Billing!\nI have submitted subscription payment proof:\n• Company: ${submittedConfirmation.companyName}\n• Invoice #: ${submittedConfirmation.invoiceNumber}\n• Plan: ${submittedConfirmation.targetPlanTier} (${submittedConfirmation.billingCycle})\n• Amount: Rs. ${submittedConfirmation.amountPkr.toLocaleString()}\n• TID: ${submittedConfirmation.transactionId}\nPlease verify & activate. Shukriya!`,
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <MessageCircle className="h-4 w-4" />
                        <span>Notify Billing Support on WhatsApp</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setPayModalTier(null)}
                      className="rounded-xl border border-border bg-card px-4 py-2 text-xs font-bold"
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Step 1: Choose Dynamic Receiving Account */}
                  <div className="space-y-2.5">
                    <p className="text-[13px] font-black uppercase tracking-wider text-muted-foreground">
                      Step 1 — Transfer Rs. {modalPayableAmount.toLocaleString()} to Any Active Dharix Account
                    </p>

                    {/* Category Filter Pills inside Modal */}
                    <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-muted/40 p-1 text-xs font-bold">
                      {(
                        [
                          { key: 'ALL', label: 'All' },
                          { key: 'LOCAL_PK', label: 'Pakistan (PKR)' },
                          { key: 'INTERNATIONAL', label: 'International' },
                          { key: 'CRYPTO', label: 'Crypto' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => {
                            setModalAccountFilter(tab.key);
                            const nextList =
                              tab.key === 'ALL'
                                ? activeReceivingAccounts
                                : activeReceivingAccounts.filter((a) => a.category === tab.key);
                            if (nextList[0]) {
                              setSelectedAccountId(nextList[0].id);
                              setPaymentMethod(derivePaymentMethodCode(nextList[0]));
                            }
                          }}
                          className={`rounded-lg px-2.5 py-1.5 transition-colors ${
                            modalAccountFilter === tab.key
                              ? 'bg-[#0B1E3B] text-white shadow-xs'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {/* Account Selector Pills */}
                    {filteredModalAccounts.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {filteredModalAccounts.map((acc) => {
                          const active = selectedModalAccount?.id === acc.id;
                          return (
                            <button
                              key={acc.id}
                              type="button"
                              onClick={() => {
                                setSelectedAccountId(acc.id);
                                setPaymentMethod(derivePaymentMethodCode(acc));
                              }}
                              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                                active
                                  ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8] dark:bg-blue-950/50 dark:text-blue-300'
                                  : 'border-border bg-background text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              {acc.category === 'CRYPTO' ? (
                                <Coins className="h-3.5 w-3.5" />
                              ) : acc.category === 'INTERNATIONAL' ? (
                                <Globe2 className="h-3.5 w-3.5" />
                              ) : (
                                <Smartphone className="h-3.5 w-3.5" />
                              )}
                              <span>{acc.label}</span>
                              <span className="font-mono text-xs opacity-75">({acc.currency})</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Selected Receiving Account Card with One-Click Copy */}
                    {selectedModalAccount ? (
                      <div className="rounded-xl border border-border bg-muted/20 p-3.5 text-xs space-y-2">
                        <div className="flex justify-between gap-2">
                          <span className="text-muted-foreground">Account / Provider</span>
                          <span className="font-bold text-right">
                            {selectedModalAccount.label}
                            {selectedModalAccount.bankOrProvider ? ` · ${selectedModalAccount.bankOrProvider}` : ''}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-muted-foreground">Account Holder</span>
                          <span className="font-bold text-right">{selectedModalAccount.accountTitle}</span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-muted-foreground">
                            {selectedModalAccount.category === 'CRYPTO' ? 'Wallet Address' : 'Account Number'}
                          </span>
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono font-black text-xs break-all text-right">
                              {selectedModalAccount.accountNumber}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyText('modal-acct', selectedModalAccount.accountNumber)}
                              className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-xs font-bold hover:bg-muted shrink-0"
                            >
                              <Copy className="h-3 w-3" />
                              <span>{copiedField === 'modal-acct' ? 'Copied!' : 'Copy'}</span>
                            </button>
                          </div>
                        </div>
                        {selectedModalAccount.ibanOrNetwork && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-muted-foreground">
                              {selectedModalAccount.category === 'CRYPTO' ? 'Network' : 'IBAN / SWIFT'}
                            </span>
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono font-bold text-xs break-all text-right">
                                {selectedModalAccount.ibanOrNetwork}
                              </span>
                              <button
                                type="button"
                                onClick={() => copyText('modal-iban', selectedModalAccount.ibanOrNetwork || '')}
                                className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-xs font-bold hover:bg-muted shrink-0"
                              >
                                <Copy className="h-3 w-3" />
                                <span>{copiedField === 'modal-iban' ? 'Copied!' : 'Copy'}</span>
                              </button>
                            </div>
                          </div>
                        )}
                        {selectedModalAccount.instructions && (
                          <p className="text-xs text-muted-foreground border-t border-border pt-2">
                            {selectedModalAccount.instructions}
                          </p>
                        )}
                        {(paymentAccountsQuery.data?.paymentInstructionsNote || paymentSettings?.paymentInstructionsNote) && (
                          <p className="text-xs text-muted-foreground border-t border-border pt-2">
                            {paymentAccountsQuery.data?.paymentInstructionsNote || paymentSettings?.paymentInstructionsNote}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-border bg-muted/20 p-4 text-xs text-muted-foreground text-center">
                        No active payment account found in this category. Select another tab above.
                      </div>
                    )}
                  </div>

                  {/* Step 2: Submit Proof of Payment */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      submitPaymentMutation.mutate();
                    }}
                    className="space-y-3 text-xs pt-1"
                  >
                    <p className="text-[13px] font-black uppercase tracking-wider text-muted-foreground">
                      Step 2 — Submit Transfer Proof &amp; TID
                    </p>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <label className="block">
                        <span className="font-semibold text-muted-foreground">Sender Account Name</span>
                        <input
                          type="text"
                          value={senderAccountName}
                          onChange={(e) => setSenderAccountName(e.target.value)}
                          placeholder="e.g., Bilal Ahmed"
                          className="mt-1 w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                        />
                      </label>
                      <label className="block">
                        <span className="font-semibold text-muted-foreground">Sender Mobile / Account # *</span>
                        <input
                          type="text"
                          required
                          value={senderPhoneOrAccount}
                          onChange={(e) => setSenderPhoneOrAccount(e.target.value)}
                          placeholder="e.g., 0300-1234567"
                          className="mt-1 w-full h-9 rounded-xl border border-border bg-background px-3 font-mono text-xs"
                        />
                      </label>
                    </div>

                    <label className="block">
                      <span className="font-semibold text-muted-foreground">Transaction ID (TID / RRN / Bank Ref #) *</span>
                      <input
                        type="text"
                        required
                        value={transactionId}
                        onChange={(e) => setTransactionId(e.target.value)}
                        placeholder="e.g., JC-8829104421 or RAAST-991204"
                        className="mt-1 w-full h-9 rounded-xl border border-border bg-background px-3 font-mono font-bold text-xs"
                      />
                    </label>

                    <div>
                      <span className="block font-semibold text-muted-foreground mb-1">
                        Upload Payment Receipt (JPG, PNG, WebP, GIF, BMP, HEIC/HEIF or PDF — max 10 MB)
                      </span>
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          setIsDraggingReceipt(true);
                        }}
                        onDragLeave={() => setIsDraggingReceipt(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setIsDraggingReceipt(false);
                          const dropped = e.dataTransfer.files?.[0];
                          if (dropped) processReceiptFile(dropped);
                        }}
                        className={`rounded-xl border-2 border-dashed p-3 transition-colors ${
                          isDraggingReceipt
                            ? 'border-[#1D4ED8] bg-[#EFF6FF] dark:bg-blue-950/30'
                            : 'border-border bg-muted/20 hover:border-[#1D4ED8]/50'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <label className="inline-flex items-center gap-2 rounded-xl border border-[#1D4ED8]/30 bg-[#EFF6FF] dark:bg-blue-950/40 px-3.5 py-2 text-xs font-bold text-[#1D4ED8] dark:text-blue-300 cursor-pointer hover:bg-blue-100 dark:hover:bg-blue-900/40">
                            {receiptImageUrl ? <ImagePlus className="h-4 w-4" /> : <UploadCloud className="h-4 w-4" />}
                            <span>{receiptImageUrl ? 'Replace File' : 'Drop or Choose Image / PDF'}</span>
                            <input
                              type="file"
                              accept=".jpg,.jpeg,.png,.webp,.gif,.bmp,.heic,.heif,.pdf,image/jpeg,image/png,image/webp,image/gif,image/bmp,image/heic,image/heif,application/pdf"
                              onChange={handleFileChange}
                              className="hidden"
                            />
                          </label>

                          {receiptImageUrl && (
                            <div className="flex flex-1 min-w-[200px] items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5">
                              {receiptMimeType === 'application/pdf' ||
                              receiptFileName?.toLowerCase().endsWith('.pdf') ||
                              receiptImageUrl.startsWith('data:application/pdf') ? (
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#FEF2F2] text-[#DC2626] border border-red-200">
                                    <FileText className="h-4 w-4" />
                                  </span>
                                  <div className="min-w-0">
                                    <p className="truncate font-bold text-foreground text-xs">
                                      {receiptFileName || 'Bank_Receipt.pdf'}
                                    </p>
                                    <p className="text-[11px] text-muted-foreground">
                                      PDF Document {receiptFileSize ? `· ${formatFileSize(receiptFileSize)}` : ''}
                                    </p>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex items-center gap-2 min-w-0">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={receiptImageUrl}
                                    alt="Receipt preview"
                                    className="h-11 w-14 shrink-0 rounded-md border border-border object-cover"
                                  />
                                  <div className="min-w-0">
                                    <p className="truncate font-bold text-foreground text-xs">
                                      {receiptFileName || 'Receipt_Screenshot.jpg'}
                                    </p>
                                    <p className="text-[11px] text-muted-foreground">
                                      Image {receiptFileSize ? `· ${formatFileSize(receiptFileSize)}` : ''}
                                    </p>
                                  </div>
                                </div>
                              )}
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={openReceiptPreviewTab}
                                  className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] font-bold text-[#1D4ED8] hover:bg-muted"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                  <span>Open Preview</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReceiptImageUrl(null);
                                    setReceiptMimeType(null);
                                    setReceiptFileName(null);
                                    setReceiptFileSize(null);
                                  }}
                                  className="text-xs font-bold text-destructive hover:underline"
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <label className="block">
                      <span className="font-semibold text-muted-foreground">Notes (Optional)</span>
                      <input
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Any note for Dharix billing team..."
                        className="mt-1 w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
                      />
                    </label>

                    {formError && (
                      <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs font-semibold text-destructive">
                        {formError}
                      </div>
                    )}

                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setPayModalTier(null)}
                        className="rounded-xl border border-border px-4 py-2 text-xs font-bold"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={submitPaymentMutation.isPending}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-50"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        <span>{submitPaymentMutation.isPending ? 'Submitting...' : 'Submit Payment Proof'}</span>
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Isolated @media print Portal for Approved Subscription Invoice */}
      {mounted &&
        printingInvoice &&
        createPortal(
          <div id="dharix-label-print-sheet" className="hidden print:block bg-white text-slate-900 p-8 text-xs">
            <div className="max-w-xl mx-auto border border-slate-300 rounded-xl p-6 space-y-5">
              <div className="flex justify-between border-b-2 border-slate-900 pb-4">
                <div>
                  <h1 className="text-lg font-black uppercase">DHARIX TECHNOLOGIES (PVT) LTD</h1>
                  <p className="text-slate-600">Retail ERP &amp; POS SaaS Subscription Invoice</p>
                </div>
                <div className="text-right">
                  <span className="inline-block rounded bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white uppercase">
                    PAID RECEIPT
                  </span>
                  <p className="font-mono font-bold mt-1">{printingInvoice.invoiceNumber}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-xs uppercase font-bold text-slate-600">Billed To</p>
                  <p className="font-bold">{company?.name}</p>
                  <p className="text-slate-600">{user?.email}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs uppercase font-bold text-slate-600">Payment Reference</p>
                  <p>{printingInvoice.paymentMethod.replace(/_/g, ' ')}</p>
                  <p className="font-mono font-bold">TID: {printingInvoice.transactionId}</p>
                </div>
              </div>
              <table className="w-full text-left border-t border-b border-slate-300">
                <thead>
                  <tr className="text-xs uppercase text-slate-600">
                    <th className="py-2">Subscription Plan</th>
                    <th className="py-2">Billing Period</th>
                    <th className="py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="py-3 font-bold">
                      Dharix {printingInvoice.targetPlanTier} ({printingInvoice.billingCycle})
                    </td>
                    <td className="py-3">
                      {printingInvoice.periodStartsAt
                        ? `${new Date(printingInvoice.periodStartsAt).toLocaleDateString()} – ${
                            printingInvoice.periodEndsAt
                              ? new Date(printingInvoice.periodEndsAt).toLocaleDateString()
                              : ''
                          }`
                        : new Date(printingInvoice.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 text-right font-black">Rs. {printingInvoice.amountPkr.toLocaleString()}</td>
                  </tr>
                </tbody>
              </table>
              <p className="text-center text-xs text-slate-600">
                Thank you for choosing Dharix Retail ERP &amp; POS! Support WhatsApp:{' '}
                {paymentSettings?.billingSupportWhatsApp || '+923018854210'}
              </p>
            </div>
          </div>,
          document.body,
        )}
    </PageContainer>
  );
}
