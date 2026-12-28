'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Coins,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Globe2,
  Landmark,
  Maximize2,
  Plus,
  RotateCw,
  Save,
  ShieldAlert,
  Trash2,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  resources,
  type PlatformPaymentAccountAudience,
  type PlatformPaymentAccountCategory,
  type PlatformPaymentAccountInput,
  type PlatformPaymentAccountRecord,
  type PlatformPaymentSettingsRecord,
  type SuperAdminPaymentRequestRow,
} from '@/lib/resources';

function extractApiErrorMessage(err: unknown, fallback: string): string {
  const e = err as { response?: { data?: { message?: string | string[] } }; message?: string };
  const raw = e?.response?.data?.message;
  if (Array.isArray(raw)) {
    const joined = raw.filter(Boolean).join(', ');
    if (joined) return joined;
  }
  if (typeof raw === 'string' && raw.trim()) return raw;
  if (typeof e?.message === 'string' && e.message.trim()) return e.message;
  return fallback;
}

function pickEditablePaymentSettings(
  data: Partial<PlatformPaymentSettingsRecord>,
): PlatformPaymentSettingsRecord {
  return {
    jazzcashAccountTitle: String(data.jazzcashAccountTitle ?? ''),
    jazzcashNumber: String(data.jazzcashNumber ?? ''),
    easypaisaAccountTitle: String(data.easypaisaAccountTitle ?? ''),
    easypaisaNumber: String(data.easypaisaNumber ?? ''),
    bankName: String(data.bankName ?? ''),
    bankAccountTitle: String(data.bankAccountTitle ?? ''),
    bankAccountNumber: String(data.bankAccountNumber ?? ''),
    raastIban: String(data.raastIban ?? ''),
    billingSupportWhatsApp: String(data.billingSupportWhatsApp ?? ''),
    paymentInstructionsNote: String(data.paymentInstructionsNote ?? ''),
  };
}

function pickEditablePaymentAccount(
  data: Partial<PlatformPaymentAccountRecord>,
): PlatformPaymentAccountInput {
  return {
    label: String(data.label ?? ''),
    category: (data.category ?? 'LOCAL_PK') as PlatformPaymentAccountCategory,
    accountType: String(data.accountType ?? 'Mobile Wallet'),
    accountTitle: String(data.accountTitle ?? ''),
    accountNumber: String(data.accountNumber ?? ''),
    ibanOrNetwork: String(data.ibanOrNetwork ?? ''),
    bankOrProvider: String(data.bankOrProvider ?? ''),
    currency: String(data.currency ?? 'PKR'),
    instructions: String(data.instructions ?? ''),
    audience: (data.audience ?? 'ALL') as PlatformPaymentAccountAudience,
    isActive: data.isActive ?? true,
    sortOrder: Number.isFinite(Number(data.sortOrder)) ? Number(data.sortOrder) : 0,
  };
}

const EMPTY_NEW_ACCOUNT: PlatformPaymentAccountInput = {
  label: '',
  category: 'LOCAL_PK',
  accountType: 'Mobile Wallet',
  accountTitle: '',
  accountNumber: '',
  ibanOrNetwork: '',
  bankOrProvider: '',
  currency: 'PKR',
  instructions: '',
  audience: 'ALL',
  isActive: true,
};

function categoryBadgeStyle(category: PlatformPaymentAccountCategory): { label: string; className: string } {
  if (category === 'CRYPTO') {
    return {
      label: 'Crypto',
      className: 'border-amber-300 bg-[#FFFBEB] text-[#D97706] dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
    };
  }
  if (category === 'INTERNATIONAL') {
    return {
      label: 'International',
      className: 'border-emerald-300 bg-[#ECFDF5] text-[#059669] dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
    };
  }
  return {
    label: 'Local Pakistan',
    className: 'border-blue-300 bg-[#EFF6FF] text-[#1D4ED8] dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300',
  };
}

export function BillingPaymentsTab({ mode = 'all' }: { mode?: 'all' | 'payments' | 'accounts' } = {}) {
  const queryClient = useQueryClient();
  const [inspecting, setInspecting] = useState<SuperAdminPaymentRequestRow | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Dynamic Custom Payment Accounts state
  const [accountDrafts, setAccountDrafts] = useState<Record<string, PlatformPaymentAccountInput>>({});
  const [showAddAccountModal, setShowAddAccountModal] = useState(false);
  const [newAccountForm, setNewAccountForm] = useState<PlatformPaymentAccountInput>(EMPTY_NEW_ACCOUNT);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [settingsForm, setSettingsForm] = useState<PlatformPaymentSettingsRecord>({
    jazzcashAccountTitle: '',
    jazzcashNumber: '',
    easypaisaAccountTitle: '',
    easypaisaNumber: '',
    bankName: '',
    bankAccountTitle: '',
    bankAccountNumber: '',
    raastIban: '',
    billingSupportWhatsApp: '',
    paymentInstructionsNote: '',
  });

  const requestsQuery = useQuery({
    queryKey: ['super-admin-payment-requests'],
    queryFn: resources.superAdminPaymentRequests,
    enabled: mode !== 'accounts',
  });

  const settingsQuery = useQuery({
    queryKey: ['super-admin-payment-settings'],
    queryFn: resources.superAdminPaymentSettings,
    enabled: mode !== 'payments',
  });

  const accountsQuery = useQuery({
    queryKey: ['super-admin-payment-accounts'],
    queryFn: resources.superAdminPaymentAccounts,
    enabled: mode !== 'payments',
  });

  useEffect(() => {
    if (settingsQuery.data) {
      setSettingsForm(pickEditablePaymentSettings(settingsQuery.data));
    }
  }, [settingsQuery.data]);

  useEffect(() => {
    if (accountsQuery.data) {
      const next: Record<string, PlatformPaymentAccountInput> = {};
      for (const acc of accountsQuery.data) {
        next[acc.id] = pickEditablePaymentAccount(acc);
      }
      setAccountDrafts(next);
    }
  }, [accountsQuery.data]);

  useEffect(() => {
    if (!inspecting?.receiptImageUrl) {
      setPreviewBlobUrl(null);
      return undefined;
    }
    let objectUrl: string | null = null;
    try {
      const dataUrl = inspecting.receiptImageUrl;
      if (dataUrl.startsWith('data:')) {
        const [meta, b64] = dataUrl.split(',');
        const mime = /data:([^;]+)/.exec(meta)?.[1] || inspecting.receiptMimeType || 'application/octet-stream';
        const bin = atob(b64 || '');
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        objectUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
        setPreviewBlobUrl(objectUrl);
      } else {
        setPreviewBlobUrl(dataUrl);
      }
    } catch {
      setPreviewBlobUrl(inspecting.receiptImageUrl);
    }
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [inspecting]);

  const isInspectingPdf = Boolean(
    inspecting &&
      (inspecting.receiptMimeType?.toLowerCase() === 'application/pdf' ||
        inspecting.receiptImageUrl?.startsWith('data:application/pdf') ||
        inspecting.receiptFileName?.toLowerCase().endsWith('.pdf')),
  );

  const getDownloadFileName = (req: SuperAdminPaymentRequestRow) => {
    if (req.receiptFileName) return req.receiptFileName;
    const ext =
      req.receiptMimeType === 'application/pdf' || req.receiptImageUrl?.startsWith('data:application/pdf')
        ? 'pdf'
        : req.receiptMimeType?.includes('png')
          ? 'png'
          : req.receiptMimeType?.includes('webp')
            ? 'webp'
            : 'jpg';
    return `${req.invoiceNumber}_receipt.${ext}`;
  };

  const saveSettingsMutation = useMutation({
    mutationFn: () =>
      resources.superAdminUpdatePaymentSettings({
        billingSupportWhatsApp: settingsForm.billingSupportWhatsApp,
        paymentInstructionsNote: settingsForm.paymentInstructionsNote,
      }),
    onSuccess: () => {
      setFeedback({
        type: 'success',
        message: 'Global Billing Support WhatsApp & Payment Instructions Note updated live.',
      });
      queryClient.invalidateQueries({ queryKey: ['super-admin-payment-settings'] });
      queryClient.invalidateQueries({ queryKey: ['subscription'] });
      queryClient.invalidateQueries({ queryKey: ['subscription-payment-accounts'] });
    },
    onError: (err: unknown) => {
      setFeedback({
        type: 'error',
        message: extractApiErrorMessage(err, 'Failed to save global billing notes.'),
      });
    },
  });

  const createAccountMutation = useMutation({
    mutationFn: (payload: PlatformPaymentAccountInput) =>
      resources.superAdminCreatePaymentAccount(pickEditablePaymentAccount(payload)),
    onSuccess: (created) => {
      setShowAddAccountModal(false);
      setNewAccountForm(EMPTY_NEW_ACCOUNT);
      setFeedback({
        type: 'success',
        message: `Added "${created.label}" (${created.currency}) — ${created.isActive ? 'now visible on /subscription' : 'saved as hidden'}.`,
      });
      queryClient.invalidateQueries({ queryKey: ['super-admin-payment-accounts'] });
      queryClient.invalidateQueries({ queryKey: ['subscription-payment-accounts'] });
    },
    onError: (err: unknown) => {
      setFeedback({
        type: 'error',
        message: extractApiErrorMessage(err, 'Could not create receiving account.'),
      });
    },
  });

  const updateAccountMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<PlatformPaymentAccountInput> }) =>
      resources.superAdminUpdatePaymentAccount(id, data),
    onSuccess: (updated) => {
      setFeedback({
        type: 'success',
        message: `Updated "${updated.label}" (${updated.isActive ? 'Visible to tenants' : 'Hidden from tenants'}).`,
      });
      queryClient.invalidateQueries({ queryKey: ['super-admin-payment-accounts'] });
      queryClient.invalidateQueries({ queryKey: ['subscription-payment-accounts'] });
    },
    onError: (err: unknown) => {
      setFeedback({
        type: 'error',
        message: extractApiErrorMessage(err, 'Could not update receiving account.'),
      });
    },
  });

  const deleteAccountMutation = useMutation({
    mutationFn: (id: string) => resources.superAdminDeletePaymentAccount(id),
    onSuccess: (res) => {
      setConfirmDeleteId(null);
      setFeedback({
        type: 'success',
        message: `Removed "${res.label}" from platform receiving accounts.`,
      });
      queryClient.invalidateQueries({ queryKey: ['super-admin-payment-accounts'] });
      queryClient.invalidateQueries({ queryKey: ['subscription-payment-accounts'] });
    },
    onError: (err: unknown) => {
      setFeedback({
        type: 'error',
        message: extractApiErrorMessage(err, 'Could not delete receiving account.'),
      });
    },
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => resources.superAdminApprovePayment(id),
    onSuccess: () => {
      setInspecting(null);
      setShowRejectBox(false);
      setRejectionReason('');
      setFeedback({
        type: 'success',
        message: 'Payment APPROVED! Tenant subscription tier, limits, and active period have been updated immediately.',
      });
      queryClient.invalidateQueries({ queryKey: ['super-admin-payment-requests'] });
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
    },
    onError: (err: unknown) => {
      setFeedback({
        type: 'error',
        message: extractApiErrorMessage(err, 'Could not approve payment.'),
      });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (payload: { id: string; reason: string }) =>
      resources.superAdminRejectPayment(payload.id, payload.reason),
    onSuccess: () => {
      setInspecting(null);
      setShowRejectBox(false);
      setRejectionReason('');
      setFeedback({
        type: 'success',
        message: 'Payment marked REJECTED with reason recorded for the company owner.',
      });
      queryClient.invalidateQueries({ queryKey: ['super-admin-payment-requests'] });
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
    },
    onError: (err: unknown) => {
      setFeedback({
        type: 'error',
        message: extractApiErrorMessage(err, 'Could not reject payment.'),
      });
    },
  });

  const requests = requestsQuery.data?.requests ?? [];
  const pendingCount = requestsQuery.data?.pendingCount ?? 0;

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`rounded-xl border p-3.5 text-xs font-semibold flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-destructive/30 bg-destructive/10 text-destructive'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            {feedback.message}
          </span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 1. Payment Verification Queue Table */}
      {mode !== 'accounts' && (
      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div className="flex items-center gap-2.5">
            <Banknote className="h-4 w-4 text-emerald-600" />
            <div>
              <h3 className="text-sm font-black text-foreground">
                Subscription Payment Verification Queue ({pendingCount} Pending)
              </h3>
              <p className="text-xs text-muted-foreground">
                Inspect uploaded JazzCash, EasyPaisa, and Raast transfer screenshots, verify TIDs, and activate tenant plans.
              </p>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border text-xs uppercase text-muted-foreground">
              <tr>
                <th className="py-2 pr-3">Invoice / Date</th>
                <th className="py-2 px-3">Company &amp; Owner</th>
                <th className="py-2 px-3">Requested Plan</th>
                <th className="py-2 px-3">Method &amp; TID</th>
                <th className="py-2 px-3 text-right">Amount</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 pl-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {requests.map((req) => (
                <tr
                  key={req.id}
                  className={
                    req.status === 'PENDING_VERIFICATION'
                      ? 'bg-amber-500/5 hover:bg-amber-500/10'
                      : 'hover:bg-muted/20'
                  }
                >
                  <td className="py-2.5 pr-3">
                    <p className="font-mono font-bold text-foreground">{req.invoiceNumber}</p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(req.createdAt).toLocaleString()}
                    </p>
                  </td>
                  <td className="py-2.5 px-3">
                    <p className="font-bold text-foreground">{req.companyName}</p>
                    <p className="text-xs text-muted-foreground">{req.ownerEmail}</p>
                  </td>
                  <td className="py-2.5 px-3">
                    <span className="font-bold text-foreground">{req.targetPlanTier}</span>
                    <span className="text-xs text-muted-foreground block">{req.billingCycle}</span>
                  </td>
                  <td className="py-2.5 px-3">
                    <p className="font-semibold text-foreground">{req.paymentMethod.replace(/_/g, ' ')}</p>
                    <p className="font-mono text-xs text-muted-foreground flex items-center gap-1">
                      <span>TID: {req.transactionId}</span>
                      {req.duplicateTidWarning && (
                        <span
                          title={`Duplicate TID also seen on ${req.duplicateTidInvoices.join(', ')}`}
                          className="inline-flex items-center gap-0.5 rounded bg-destructive/15 px-1 text-xs font-black text-destructive"
                        >
                          <ShieldAlert className="h-2.5 w-2.5" /> DUP
                        </span>
                      )}
                    </p>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-black text-foreground">
                    Rs. {req.amountPkr.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${
                        req.status === 'APPROVED'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : req.status === 'REJECTED'
                            ? 'bg-destructive/15 text-destructive'
                            : 'bg-amber-500/20 text-amber-800 dark:text-amber-200'
                      }`}
                    >
                      {req.status.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="py-2.5 pl-3 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setInspecting(req);
                        setZoomed(false);
                        setRotationDeg(0);
                        setShowRejectBox(false);
                        setRejectionReason('');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-primary/10 px-2.5 py-1.5 text-[13px] font-bold text-primary hover:bg-primary hover:text-primary-foreground transition-colors"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Inspect Receipt</span>
                    </button>
                  </td>
                </tr>
              ))}
              {requests.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-muted-foreground">
                    No subscription payment requests submitted yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      )}

      {/* 2. Dynamic Custom Payment Accounts Manager (Pakistani, International & Crypto) */}
      {mode !== 'payments' && (
      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-5" data-testid="dynamic-payment-accounts-section">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EFF6FF] dark:bg-blue-950/50 text-[#1D4ED8] dark:text-blue-300">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-foreground">
                Platform Receiving Accounts ({accountsQuery.data?.length ?? 0})
              </h3>
              <p className="text-xs text-muted-foreground">
                Manage Pakistani, International, and Crypto receiving accounts live. Flip any toggle to show or hide on <code>/subscription</code> immediately.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="add-custom-account-btn"
              onClick={() => {
                setNewAccountForm(EMPTY_NEW_ACCOUNT);
                setShowAddAccountModal(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-4 text-xs font-bold text-white shadow-sm hover:brightness-110"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Custom Account</span>
            </button>
            <button
              type="button"
              disabled={saveSettingsMutation.isPending}
              onClick={() => saveSettingsMutation.mutate()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-4 text-xs font-bold text-foreground hover:bg-muted disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saveSettingsMutation.isPending ? 'Saving...' : 'Save Global Notes'}</span>
            </button>
          </div>
        </div>

        {/* Dynamic Payment Account Cards Grid */}
        {accountsQuery.isLoading ? (
          <div className="grid gap-4 md:grid-cols-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-64 animate-pulse rounded-2xl border border-border bg-muted/30" />
            ))}
          </div>
        ) : (accountsQuery.data?.length ?? 0) === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-muted/20 p-8 text-center space-y-2">
            <Wallet className="h-8 w-8 text-muted-foreground mx-auto" />
            <p className="text-sm font-bold text-foreground">No receiving accounts configured yet</p>
            <p className="text-xs text-muted-foreground">
              Add your first Pakistani wallet, bank transfer, international USD, or crypto USDT account.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {(accountsQuery.data ?? []).map((acc) => {
              const draft = accountDrafts[acc.id] ?? pickEditablePaymentAccount(acc);
              const badge = categoryBadgeStyle(draft.category);
              const setDraftField = <K extends keyof PlatformPaymentAccountInput>(
                key: K,
                val: PlatformPaymentAccountInput[K],
              ) => {
                setAccountDrafts((prev) => ({
                  ...prev,
                  [acc.id]: { ...(prev[acc.id] ?? pickEditablePaymentAccount(acc)), [key]: val },
                }));
              };

              return (
                <div
                  key={acc.id}
                  data-testid={`payment-account-card-${acc.id}`}
                  className={`rounded-2xl border p-4 space-y-3 transition-all ${
                    acc.isActive
                      ? 'border-border bg-muted/15'
                      : 'border-dashed border-border/80 bg-muted/40 opacity-85'
                  }`}
                >
                  {/* Card Top Bar: Category Accent Badge + Live Visible/Hidden Toggle */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${badge.className}`}>
                        {draft.category === 'CRYPTO' ? (
                          <Coins className="h-3 w-3" />
                        ) : draft.category === 'INTERNATIONAL' ? (
                          <Globe2 className="h-3 w-3" />
                        ) : (
                          <Landmark className="h-3 w-3" />
                        )}
                        <span>{badge.label}</span>
                      </span>
                      <span className="rounded-full border border-border bg-background px-2 py-0.5 font-mono text-xs font-bold text-foreground">
                        {draft.currency || 'PKR'}
                      </span>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={acc.isActive}
                      data-testid={`toggle-visibility-${acc.id}`}
                      disabled={updateAccountMutation.isPending}
                      onClick={() =>
                        updateAccountMutation.mutate({
                          id: acc.id,
                          data: { isActive: !acc.isActive },
                        })
                      }
                      className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition-colors ${
                        acc.isActive
                          ? 'border-emerald-300 bg-[#ECFDF5] text-[#059669] hover:bg-emerald-100'
                          : 'border-border bg-background text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {acc.isActive ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      <span>{acc.isActive ? 'Visible' : 'Hidden'}</span>
                    </button>
                  </div>

                  {/* Editable Fields Grid */}
                  <div className="grid gap-2.5 sm:grid-cols-2 text-xs">
                    <label className="block">
                      <span className="font-semibold text-muted-foreground">Account Label *</span>
                      <input
                        value={draft.label}
                        onChange={(e) => setDraftField('label', e.target.value)}
                        placeholder="e.g. USDT (TRC-20)"
                        className="mt-1 w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
                      />
                    </label>
                    <label className="block">
                      <span className="font-semibold text-muted-foreground">Category</span>
                      <select
                        value={draft.category}
                        onChange={(e) => setDraftField('category', e.target.value as PlatformPaymentAccountCategory)}
                        className="mt-1 w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
                      >
                        <option value="LOCAL_PK">Local Pakistan</option>
                        <option value="INTERNATIONAL">International</option>
                        <option value="CRYPTO">Crypto</option>
                      </select>
                    </label>

                    <label className="block">
                      <span className="font-semibold text-muted-foreground">Account Type</span>
                      <input
                        value={draft.accountType}
                        onChange={(e) => setDraftField('accountType', e.target.value)}
                        placeholder="Mobile Wallet / Bank Transfer / Crypto Wallet"
                        className="mt-1 w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
                      />
                    </label>
                    <label className="block">
                      <span className="font-semibold text-muted-foreground">Provider / Bank</span>
                      <input
                        value={draft.bankOrProvider || ''}
                        onChange={(e) => setDraftField('bankOrProvider', e.target.value)}
                        placeholder="Meezan Bank / Binance / Wise"
                        className="mt-1 w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
                      />
                    </label>

                    <label className="block">
                      <span className="font-semibold text-muted-foreground">Account Holder / Wallet Label *</span>
                      <input
                        value={draft.accountTitle}
                        onChange={(e) => setDraftField('accountTitle', e.target.value)}
                        className="mt-1 w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
                      />
                    </label>
                    <label className="block">
                      <span className="font-semibold text-muted-foreground">Account # / Wallet Address *</span>
                      <input
                        value={draft.accountNumber}
                        onChange={(e) => setDraftField('accountNumber', e.target.value)}
                        className="mt-1 w-full h-9 rounded-lg border border-border bg-background px-2.5 font-mono text-xs"
                      />
                    </label>

                    <label className="block">
                      <span className="font-semibold text-muted-foreground">IBAN / SWIFT / Crypto Network</span>
                      <input
                        value={draft.ibanOrNetwork || ''}
                        onChange={(e) => setDraftField('ibanOrNetwork', e.target.value)}
                        placeholder="PK44MEZN... / TRC-20 / SWIFT"
                        className="mt-1 w-full h-9 rounded-lg border border-border bg-background px-2.5 font-mono text-xs"
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="font-semibold text-muted-foreground">Currency</span>
                        <input
                          value={draft.currency || 'PKR'}
                          onChange={(e) => setDraftField('currency', e.target.value.toUpperCase())}
                          placeholder="PKR / USD / USDT"
                          className="mt-1 w-full h-9 rounded-lg border border-border bg-background px-2.5 font-mono text-xs uppercase"
                        />
                      </label>
                      <label className="block">
                        <span className="font-semibold text-muted-foreground">Audience</span>
                        <select
                          value={draft.audience || 'ALL'}
                          onChange={(e) => setDraftField('audience', e.target.value as PlatformPaymentAccountAudience)}
                          className="mt-1 w-full h-9 rounded-lg border border-border bg-background px-2 text-xs"
                        >
                          <option value="ALL">All Regions</option>
                          <option value="PAKISTAN_ONLY">Pakistan Only</option>
                          <option value="INTERNATIONAL_ONLY">International Only</option>
                        </select>
                      </label>
                    </div>

                    <label className="block sm:col-span-2">
                      <span className="font-semibold text-muted-foreground">Per-Account Transfer Instructions</span>
                      <textarea
                        rows={2}
                        value={draft.instructions || ''}
                        onChange={(e) => setDraftField('instructions', e.target.value)}
                        placeholder="Optional instructions shown beneath this receiving account..."
                        className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs leading-relaxed resize-y"
                      />
                    </label>
                  </div>

                  {/* Card Footer Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
                    {confirmDeleteId === acc.id ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[#DC2626]">Delete this account?</span>
                        <button
                          type="button"
                          disabled={deleteAccountMutation.isPending}
                          onClick={() => deleteAccountMutation.mutate(acc.id)}
                          className="h-8 rounded-lg bg-[#DC2626] px-2.5 text-xs font-bold text-white hover:bg-red-700"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="h-8 rounded-lg border border-border px-2.5 text-xs font-bold text-muted-foreground"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(acc.id)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-red-200 dark:border-red-900 bg-[#FEF2F2] dark:bg-red-950/30 px-2.5 text-xs font-bold text-[#DC2626] hover:bg-red-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={updateAccountMutation.isPending}
                      onClick={() =>
                        updateAccountMutation.mutate({
                          id: acc.id,
                          data: pickEditablePaymentAccount(draft),
                        })
                      }
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 text-xs font-bold text-white hover:bg-[#1D4ED8] transition-colors disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>Save Account</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Global Billing Support WhatsApp & Payment Instructions Bar */}
        <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
          <div className="grid gap-4 sm:grid-cols-3 text-xs items-start">
            <label className="block">
              <span className="text-[13px] font-semibold text-muted-foreground">Billing Support WhatsApp</span>
              <input
                value={settingsForm.billingSupportWhatsApp}
                onChange={(e) => setSettingsForm((s) => ({ ...s, billingSupportWhatsApp: e.target.value }))}
                placeholder="+923018854210"
                className="mt-1 w-full h-10 rounded-lg border border-border bg-background px-3 font-mono text-xs"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="text-[13px] font-semibold text-muted-foreground">Global Payment Instructions Note</span>
              <textarea
                rows={2}
                value={settingsForm.paymentInstructionsNote}
                onChange={(e) => setSettingsForm((s) => ({ ...s, paymentInstructionsNote: e.target.value }))}
                placeholder="Transfer the exact subscription amount, enter your Transaction ID (TID) / TX Hash, and upload your receipt screenshot for activation."
                className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-xs leading-relaxed resize-y"
              />
            </label>
          </div>
        </div>
      </section>
      )}

      {/* Add Custom Payment Account Modal */}
      {showAddAccountModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
          onClick={() => setShowAddAccountModal(false)}
        >
          <div
            className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-sm font-black text-foreground">Add Custom Receiving Account</h3>
                <p className="text-xs text-muted-foreground">
                  Supports Pakistani Wallets/Banks, International USD/Wise/Payoneer, and Crypto (USDT TRC-20 / ERC-20 / BEP-20).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddAccountModal(false)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                createAccountMutation.mutate(newAccountForm);
              }}
              className="grid gap-3 sm:grid-cols-2 text-xs"
            >
              <label className="block">
                <span className="font-semibold text-muted-foreground">Account Label *</span>
                <input
                  required
                  value={newAccountForm.label}
                  onChange={(e) => setNewAccountForm((s) => ({ ...s, label: e.target.value }))}
                  placeholder="e.g. USDT (TRC-20) or Wise USD"
                  className="mt-1 w-full h-9 rounded-lg border border-border bg-background px-3 text-xs"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-muted-foreground">Category *</span>
                <select
                  value={newAccountForm.category}
                  onChange={(e) => {
                    const cat = e.target.value as PlatformPaymentAccountCategory;
                    setNewAccountForm((s) => ({
                      ...s,
                      category: cat,
                      accountType:
                        cat === 'CRYPTO'
                          ? 'Crypto Wallet'
                          : cat === 'INTERNATIONAL'
                            ? 'Global Transfer'
                            : 'Mobile Wallet',
                      currency: cat === 'CRYPTO' ? 'USDT' : cat === 'INTERNATIONAL' ? 'USD' : 'PKR',
                      audience:
                        cat === 'INTERNATIONAL'
                          ? 'INTERNATIONAL_ONLY'
                          : cat === 'LOCAL_PK'
                            ? 'PAKISTAN_ONLY'
                            : 'ALL',
                    }));
                  }}
                  className="mt-1 w-full h-9 rounded-lg border border-border bg-background px-3 text-xs font-semibold"
                >
                  <option value="LOCAL_PK">Local Pakistan</option>
                  <option value="INTERNATIONAL">International</option>
                  <option value="CRYPTO">Crypto</option>
                </select>
              </label>

              <label className="block">
                <span className="font-semibold text-muted-foreground">Account Type *</span>
                <input
                  required
                  value={newAccountForm.accountType}
                  onChange={(e) => setNewAccountForm((s) => ({ ...s, accountType: e.target.value }))}
                  placeholder="Crypto Wallet / Bank Transfer / Global Transfer"
                  className="mt-1 w-full h-9 rounded-lg border border-border bg-background px-3 text-xs"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-muted-foreground">Provider / Bank / Exchange</span>
                <input
                  value={newAccountForm.bankOrProvider || ''}
                  onChange={(e) => setNewAccountForm((s) => ({ ...s, bankOrProvider: e.target.value }))}
                  placeholder="Binance / Wise / Payoneer / HBL"
                  className="mt-1 w-full h-9 rounded-lg border border-border bg-background px-3 text-xs"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-muted-foreground">Account Holder / Wallet Name *</span>
                <input
                  required
                  value={newAccountForm.accountTitle}
                  onChange={(e) => setNewAccountForm((s) => ({ ...s, accountTitle: e.target.value }))}
                  placeholder="Dharix Treasury Wallet"
                  className="mt-1 w-full h-9 rounded-lg border border-border bg-background px-3 text-xs"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-muted-foreground">Account # / Wallet Address *</span>
                <input
                  required
                  value={newAccountForm.accountNumber}
                  onChange={(e) => setNewAccountForm((s) => ({ ...s, accountNumber: e.target.value }))}
                  placeholder="T... or IBAN / Account #"
                  className="mt-1 w-full h-9 rounded-lg border border-border bg-background px-3 font-mono text-xs"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-muted-foreground">IBAN / SWIFT / Crypto Network</span>
                <input
                  value={newAccountForm.ibanOrNetwork || ''}
                  onChange={(e) => setNewAccountForm((s) => ({ ...s, ibanOrNetwork: e.target.value }))}
                  placeholder="TRC-20 / ERC-20 / SWIFT BIC"
                  className="mt-1 w-full h-9 rounded-lg border border-border bg-background px-3 font-mono text-xs"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="font-semibold text-muted-foreground">Currency</span>
                  <input
                    value={newAccountForm.currency || 'PKR'}
                    onChange={(e) => setNewAccountForm((s) => ({ ...s, currency: e.target.value.toUpperCase() }))}
                    placeholder="USDT"
                    className="mt-1 w-full h-9 rounded-lg border border-border bg-background px-3 font-mono text-xs uppercase"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-muted-foreground">Audience</span>
                  <select
                    value={newAccountForm.audience || 'ALL'}
                    onChange={(e) =>
                      setNewAccountForm((s) => ({
                        ...s,
                        audience: e.target.value as PlatformPaymentAccountAudience,
                      }))
                    }
                    className="mt-1 w-full h-9 rounded-lg border border-border bg-background px-2 text-xs"
                  >
                    <option value="ALL">All Regions</option>
                    <option value="PAKISTAN_ONLY">Pakistan Only</option>
                    <option value="INTERNATIONAL_ONLY">International Only</option>
                  </select>
                </label>
              </div>

              <label className="block sm:col-span-2">
                <span className="font-semibold text-muted-foreground">Per-Account Instructions</span>
                <textarea
                  rows={2}
                  value={newAccountForm.instructions || ''}
                  onChange={(e) => setNewAccountForm((s) => ({ ...s, instructions: e.target.value }))}
                  placeholder="e.g. Send ONLY USDT on TRC-20 network and paste the TX Hash as Transaction ID."
                  className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-xs leading-relaxed"
                />
              </label>

              <label className="sm:col-span-2 flex items-center gap-2 font-semibold text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={newAccountForm.isActive ?? true}
                  onChange={(e) => setNewAccountForm((s) => ({ ...s, isActive: e.target.checked }))}
                  className="h-4 w-4 rounded border-border"
                />
                <span>Visible immediately on tenant <code>/subscription</code> page</span>
              </label>

              <div className="sm:col-span-2 flex items-center justify-end gap-2 border-t border-border pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddAccountModal(false)}
                  className="h-9 rounded-xl border border-border px-4 text-xs font-bold text-muted-foreground"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createAccountMutation.isPending}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-4 text-xs font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{createAccountMutation.isPending ? 'Creating...' : 'Create Receiving Account'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. Split-View Receipt Inspection & Approval Modal */}
      {inspecting && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
          onClick={() => setInspecting(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-border bg-card shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5 bg-muted/30">
              <div>
                <h3 className="text-sm font-black text-foreground">
                  Inspect Payment Proof — {inspecting.invoiceNumber}
                </h3>
                <p className="text-[13px] text-muted-foreground">
                  {inspecting.companyName} · {inspecting.ownerEmail}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspecting(null)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto grid gap-5 lg:grid-cols-2 p-5">
              {/* Left Pane: Multi-Format Receipt Viewer (Zoom + Rotate 90° for Images, Inline PDF Viewer for PDFs) */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    {isInspectingPdf && <FileText className="h-3.5 w-3.5 text-[#DC2626]" />}
                    <span>
                      {isInspectingPdf ? 'Uploaded Bank PDF Receipt' : 'Uploaded Payment Screenshot'}
                    </span>
                  </span>
                  {inspecting.receiptImageUrl && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!isInspectingPdf && (
                        <>
                          <button
                            type="button"
                            onClick={() => setRotationDeg((deg) => (deg + 90) % 360)}
                            className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs font-bold hover:bg-muted"
                            title="Rotate image 90 degrees"
                          >
                            <RotateCw className="h-3 w-3" />
                            <span>Rotate</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setZoomed((z) => !z)}
                            className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs font-bold hover:bg-muted"
                          >
                            <Maximize2 className="h-3 w-3" />
                            <span>{zoomed ? 'Fit' : 'Zoom'}</span>
                          </button>
                        </>
                      )}
                      {previewBlobUrl && (
                        <>
                          <a
                            href={previewBlobUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs font-bold text-[#1D4ED8] hover:bg-muted"
                          >
                            <ExternalLink className="h-3 w-3" />
                            <span>Open</span>
                          </a>
                          <a
                            href={previewBlobUrl}
                            download={getDownloadFileName(inspecting)}
                            className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs font-bold text-foreground hover:bg-muted"
                          >
                            <Download className="h-3 w-3" />
                            <span>Download</span>
                          </a>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {inspecting.receiptFileName && (
                  <p className="text-xs font-mono text-muted-foreground truncate">
                    File: {inspecting.receiptFileName}
                    {inspecting.receiptMimeType ? ` (${inspecting.receiptMimeType})` : ''}
                  </p>
                )}

                {inspecting.receiptImageUrl ? (
                  isInspectingPdf ? (
                    <div className="rounded-xl border border-border bg-slate-950/5 p-2 space-y-2">
                      {previewBlobUrl ? (
                        <iframe
                          src={previewBlobUrl}
                          title={`PDF Receipt ${inspecting.invoiceNumber}`}
                          className="w-full h-[380px] rounded-lg border border-border bg-white"
                        />
                      ) : (
                        <div className="p-8 text-center text-xs text-muted-foreground">
                          Preparing inline PDF viewer...
                        </div>
                      )}
                      <div className="flex items-center justify-between px-1 text-xs text-muted-foreground">
                        <span>Embedded PDF viewer · use Open/Download if blocked by browser settings</span>
                        {previewBlobUrl && (
                          <a
                            href={previewBlobUrl}
                            download={getDownloadFileName(inspecting)}
                            className="font-bold text-[#1D4ED8] hover:underline"
                          >
                            Download PDF
                          </a>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div
                      className={`rounded-xl border border-border bg-slate-950/5 p-3 flex items-center justify-center overflow-auto ${
                        zoomed ? 'max-h-[70vh]' : 'max-h-[360px]'
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={inspecting.receiptImageUrl}
                        alt={`Payment receipt ${inspecting.invoiceNumber}`}
                        style={{ transform: `rotate(${rotationDeg}deg)` }}
                        className={`transition-transform duration-200 ${
                          zoomed ? 'max-w-none' : 'max-h-[330px] w-auto object-contain rounded-lg'
                        }`}
                      />
                    </div>
                  )
                ) : (
                  <div className="rounded-xl border border-dashed border-border p-10 text-center text-xs text-muted-foreground">
                    No receipt file attached — verify directly using Transaction ID (TID) in your bank/wallet portal.
                  </div>
                )}
              </div>

              {/* Right Pane: Verification Details & Approve/Reject Controls */}
              <div className="space-y-4 text-xs">
                {inspecting.duplicateTidWarning && (
                  <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-destructive font-bold flex items-start gap-2">
                    <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                    <div>
                      <p>Duplicate Transaction ID Detected!</p>
                      <p className="text-[13px] font-medium mt-0.5">
                        TID <code>{inspecting.transactionId}</code> also appears on:{' '}
                        {inspecting.duplicateTidInvoices.join(', ')}. Verify carefully to prevent screenshot reuse.
                      </p>
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-2.5">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Company</span>
                    <span className="font-bold text-foreground">{inspecting.companyName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Owner Contact</span>
                    <span className="font-semibold text-foreground">
                      {inspecting.ownerEmail} {inspecting.companyPhone ? `· ${inspecting.companyPhone}` : ''}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Requested Plan</span>
                    <span className="font-black text-primary">
                      {inspecting.targetPlanTier} ({inspecting.billingCycle})
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-border pt-2">
                    <span className="text-muted-foreground">Expected Amount</span>
                    <span className="text-base font-black text-emerald-600 dark:text-emerald-400">
                      Rs. {inspecting.amountPkr.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Payment Channel</span>
                    <span className="font-bold">{inspecting.paymentMethod.replace(/_/g, ' ')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Sender Account / Phone</span>
                    <span className="font-mono font-semibold">
                      {inspecting.senderPhoneOrAccount}
                      {inspecting.senderAccountName ? ` (${inspecting.senderAccountName})` : ''}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Transaction ID (TID)</span>
                    <span className="font-mono font-black text-foreground bg-muted px-2 py-0.5 rounded">
                      {inspecting.transactionId}
                    </span>
                  </div>
                  {inspecting.notes && (
                    <div className="pt-1 border-t border-border">
                      <span className="text-muted-foreground block text-xs uppercase font-bold">Tenant Note</span>
                      <p className="text-foreground mt-0.5">{inspecting.notes}</p>
                    </div>
                  )}
                </div>

                {inspecting.status === 'PENDING_VERIFICATION' ? (
                  <div className="space-y-3 pt-1">
                    {!showRejectBox ? (
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled={approveMutation.isPending}
                          onClick={() => approveMutation.mutate(inspecting.id)}
                          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          <span>{approveMutation.isPending ? 'Activating...' : 'Approve & Activate Plan'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowRejectBox(true)}
                          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-destructive/40 bg-destructive/10 px-4 text-xs font-bold text-destructive hover:bg-destructive/20"
                        >
                          <XCircle className="h-4 w-4" />
                          <span>Reject Payment</span>
                        </button>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3.5 space-y-2.5">
                        <label className="block text-[13px] font-bold text-destructive">
                          Reason for Rejection (visible to company owner):
                        </label>
                        <textarea
                          rows={2}
                          value={rejectionReason}
                          onChange={(e) => setRejectionReason(e.target.value)}
                          placeholder="e.g., TID not found in JazzCash statement or amount mismatch"
                          className="w-full rounded-lg border border-border bg-background p-2 text-xs"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setShowRejectBox(false)}
                            className="rounded-lg border border-border px-3 py-1.5 text-xs font-bold"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={!rejectionReason.trim() || rejectMutation.isPending}
                            onClick={() =>
                              rejectMutation.mutate({ id: inspecting.id, reason: rejectionReason.trim() })
                            }
                            className="rounded-lg bg-destructive px-3.5 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                          >
                            {rejectMutation.isPending ? 'Rejecting...' : 'Confirm Rejection'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-border bg-muted/30 p-3.5 space-y-1">
                    <p className="font-bold text-foreground">
                      Status: <span className="uppercase">{inspecting.status}</span>
                    </p>
                    {inspecting.reviewedByName && (
                      <p className="text-[13px] text-muted-foreground">
                        Reviewed by {inspecting.reviewedByName}{' '}
                        {inspecting.reviewedAt ? `on ${new Date(inspecting.reviewedAt).toLocaleString()}` : ''}
                      </p>
                    )}
                    {inspecting.rejectionReason && (
                      <p className="text-[13px] font-semibold text-destructive">
                        Rejection Reason: {inspecting.rejectionReason}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
