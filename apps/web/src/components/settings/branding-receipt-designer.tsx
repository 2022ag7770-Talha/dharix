'use client';

import { useMutation } from '@tanstack/react-query';
import {
  Check,
  FileText,
  Palette,
  Plus,
  Printer,
  QrCode,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  ConfigurableReceipt,
  SAMPLE_RECEIPT_DATA,
} from '@/components/receipts/configurable-receipt';
import { useAuth } from '@/contexts/auth-context';
import { resources } from '@/lib/resources';
import {
  applyStoreTheme,
  DEFAULT_STORE_RECEIPT_CONFIG,
  DEFAULT_TERMS_CLAUSES,
  normalizeTemplateId,
  RECEIPT_TEMPLATE_PRESETS,
  STORE_THEME_PRESETS,
  TERMS_CLAUSE_PRESETS,
  type ReceiptTemplateGroup,
  type StoreReceiptConfigData,
} from '@/lib/store-theme';

export function StoreBrandingAndReceiptDesigner({
  mode = 'both',
}: {
  mode?: 'branding' | 'invoice' | 'both';
}) {
  const { user, refetch } = useAuth();
  const activeStore = user?.activeStore ?? null;
  const isOwnerOrManager =
    user?.storeRole === 'COMPANY_OWNER' || user?.storeRole === 'STORE_MANAGER' || user?.isSuperAdmin;

  const [subTab, setSubTab] = useState<'branding' | 'receipt'>(mode === 'invoice' ? 'receipt' : 'branding');
  const activePanel: 'branding' | 'receipt' =
    mode === 'invoice' ? 'receipt' : mode === 'branding' ? 'branding' : subTab;
  const [templateFilter, setTemplateFilter] = useState<ReceiptTemplateGroup>('ALL');
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  // Branding state
  const [displayName, setDisplayName] = useState(activeStore?.displayName || activeStore?.name || '');
  const [tagline, setTagline] = useState(activeStore?.tagline || '');
  const [logoUrl, setLogoUrl] = useState<string | null>(activeStore?.logoUrl || null);
  const [themePreset, setThemePreset] = useState(activeStore?.themePreset || 'CLASSIC_NAVY');
  const [primaryColor, setPrimaryColor] = useState(activeStore?.primaryColor || '#11284B');
  const [accentColor, setAccentColor] = useState(activeStore?.accentColor || '#059669');
  const [showPoweredByDharix, setShowPoweredByDharix] = useState(
    activeStore?.showPoweredByDharix !== false,
  );

  // Receipt & FBR config state
  const [receiptCfg, setReceiptCfg] = useState<StoreReceiptConfigData>({
    ...DEFAULT_STORE_RECEIPT_CONFIG,
    ...(activeStore?.receiptConfig ?? {}),
    selectedTemplateId: normalizeTemplateId(
      activeStore?.receiptConfig?.selectedTemplateId || activeStore?.receiptConfig?.templateId,
    ),
    templateId: normalizeTemplateId(
      activeStore?.receiptConfig?.selectedTemplateId || activeStore?.receiptConfig?.templateId,
    ),
    termsClausesJson:
      Array.isArray(activeStore?.receiptConfig?.termsClausesJson) &&
      activeStore.receiptConfig.termsClausesJson.length > 0
        ? activeStore.receiptConfig.termsClausesJson
        : [...DEFAULT_TERMS_CLAUSES],
  });

  useEffect(() => {
    if (!activeStore) return;
    setDisplayName(activeStore.displayName || activeStore.name || '');
    setTagline(activeStore.tagline || '');
    setLogoUrl(activeStore.logoUrl || null);
    setThemePreset(activeStore.themePreset || 'CLASSIC_NAVY');
    setPrimaryColor(activeStore.primaryColor || '#11284B');
    setAccentColor(activeStore.accentColor || '#059669');
    setShowPoweredByDharix(activeStore.showPoweredByDharix !== false);
    const normalizedTpl = normalizeTemplateId(
      activeStore.receiptConfig?.selectedTemplateId || activeStore.receiptConfig?.templateId,
    );
    setReceiptCfg({
      ...DEFAULT_STORE_RECEIPT_CONFIG,
      ...(activeStore.receiptConfig ?? {}),
      templateId: normalizedTpl,
      selectedTemplateId: normalizedTpl,
      termsClausesJson:
        Array.isArray(activeStore.receiptConfig?.termsClausesJson) &&
        activeStore.receiptConfig.termsClausesJson.length > 0
          ? activeStore.receiptConfig.termsClausesJson
          : [...DEFAULT_TERMS_CLAUSES],
    });
  }, [activeStore]);

  const saveBrandingMutation = useMutation({
    mutationFn: async () => {
      if (!activeStore?.id) throw new Error('No active store selected');
      return resources.updateStoreBranding(activeStore.id, {
        displayName: displayName.trim() || activeStore.name,
        tagline: tagline.trim(),
        logoUrl,
        primaryColor,
        accentColor,
        themePreset,
        showPoweredByDharix,
      });
    },
    onSuccess: async () => {
      applyStoreTheme({ primaryColor, accentColor, themePreset });
      await refetch();
      setStatusMsg({ type: 'ok', text: `Saved white-label branding for "${displayName || activeStore?.name}".` });
    },
    onError: (err: unknown) => {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save store branding',
      });
    },
  });

  const saveReceiptMutation = useMutation({
    mutationFn: async () => {
      if (!activeStore?.id) throw new Error('No active store selected');
      const normalizedAccent =
        receiptCfg.receiptAccentColor && /^#[0-9a-fA-F]{6}$/.test(receiptCfg.receiptAccentColor.trim())
          ? receiptCfg.receiptAccentColor.trim()
          : '#0B1E3B';
      const payload: Record<string, unknown> = {
        templateId: receiptCfg.selectedTemplateId || receiptCfg.templateId,
        selectedTemplateId: receiptCfg.selectedTemplateId || receiptCfg.templateId,
        paperWidth: receiptCfg.paperSize || receiptCfg.paperWidth,
        paperSize: receiptCfg.paperSize || receiptCfg.paperWidth,
        invoiceTitle: (receiptCfg.invoiceTitle || 'SALES INVOICE').trim() || 'SALES INVOICE',
        headerStyle: receiptCfg.headerStyle,
        showStoreLogo: Boolean(receiptCfg.receiptShowLogo ?? receiptCfg.showStoreLogo),
        showStoreAddressAndPhone: Boolean(receiptCfg.showStoreAddressAndPhone),
        showNtnStrn: Boolean(receiptCfg.showNtnStrn),
        showRegisterAndCashier: Boolean(receiptCfg.receiptShowCashier ?? receiptCfg.showRegisterAndCashier),
        showSalesperson: Boolean(receiptCfg.receiptShowSalesperson ?? receiptCfg.showSalesperson),
        showCashierAndSalesperson: Boolean(
          (receiptCfg.receiptShowCashier ?? receiptCfg.showRegisterAndCashier) ||
            (receiptCfg.receiptShowSalesperson ?? receiptCfg.showSalesperson),
        ),
        showCustomerInfo: Boolean(receiptCfg.receiptShowCustomer ?? receiptCfg.showCustomerInfo),
        showCustomerAndKhataBalance: Boolean(
          receiptCfg.receiptShowKhataSummary ?? receiptCfg.showCustomerAndKhataBalance,
        ),
        showLoyaltyPoints: Boolean(receiptCfg.showLoyaltyPoints),
        showItemSku: Boolean(receiptCfg.showItemSku),
        showImeiSerials: Boolean(receiptCfg.receiptShowImeiSerial ?? receiptCfg.showImeiSerials),
        showTaxBreakdownTable: Boolean(receiptCfg.receiptShowTaxBreakdown ?? receiptCfg.showTaxBreakdownTable),
        showPaymentBreakdown: Boolean(receiptCfg.showPaymentBreakdown ?? true),
        enableDigitalInvoiceQr: Boolean(receiptCfg.enableDigitalInvoiceQr ?? receiptCfg.showPaymentQrCode),
        showPaymentQrCode: Boolean(receiptCfg.enableDigitalInvoiceQr ?? receiptCfg.showPaymentQrCode),
        showInvoiceBarcode: Boolean(receiptCfg.showInvoiceBarcode),
        fbrIntegrationEnabled: Boolean(receiptCfg.fbrIntegrationEnabled),
        showFbrFiscalBlock: Boolean(receiptCfg.showFbrFiscalBlock),
        fbrPosId: receiptCfg.fbrPosId?.trim() || null,
        ntnNumber: (receiptCfg.receiptNtn?.trim() || receiptCfg.ntnNumber?.trim()) || null,
        strnNumber: (receiptCfg.receiptStrn?.trim() || receiptCfg.strnNumber?.trim()) || null,
        fbrEnvironment: receiptCfg.fbrEnvironment || 'SANDBOX',
        fbrApiEndpoint: receiptCfg.fbrApiEndpoint?.trim() || null,
        fbrApiToken: receiptCfg.fbrApiToken?.trim() || null,
        showPoweredByFooter: Boolean(receiptCfg.showPoweredByFooter ?? true),
        customHeaderNote: receiptCfg.customHeaderNote?.trim() || null,
        customFooterPolicy: receiptCfg.customFooterPolicy?.trim() || '',
        termsClausesJson: Array.isArray(receiptCfg.termsClausesJson) ? receiptCfg.termsClausesJson : [],
        fontScale: receiptCfg.fontScale || 'NORMAL',
        receiptBusinessName: receiptCfg.receiptBusinessName?.trim() || null,
        receiptTagline: receiptCfg.receiptTagline?.trim() || null,
        receiptAddress: receiptCfg.receiptAddress?.trim() || null,
        receiptPhone: receiptCfg.receiptPhone?.trim() || null,
        receiptEmail: receiptCfg.receiptEmail?.trim() || null,
        receiptWebsite: receiptCfg.receiptWebsite?.trim() || null,
        receiptNtn: receiptCfg.receiptNtn?.trim() || null,
        receiptStrn: receiptCfg.receiptStrn?.trim() || null,
        receiptFooterNote: receiptCfg.receiptFooterNote?.trim() || null,
        receiptReturnPolicy: receiptCfg.receiptReturnPolicy?.trim() || null,
        receiptAccentColor: normalizedAccent,
        receiptShowLogo: Boolean(receiptCfg.receiptShowLogo ?? receiptCfg.showStoreLogo),
        receiptShowCashier: Boolean(receiptCfg.receiptShowCashier ?? receiptCfg.showRegisterAndCashier),
        receiptShowSalesperson: Boolean(receiptCfg.receiptShowSalesperson ?? receiptCfg.showSalesperson),
        receiptShowCustomer: Boolean(receiptCfg.receiptShowCustomer ?? receiptCfg.showCustomerInfo),
        receiptShowTaxBreakdown: Boolean(receiptCfg.receiptShowTaxBreakdown ?? receiptCfg.showTaxBreakdownTable),
        receiptShowKhataSummary: Boolean(
          receiptCfg.receiptShowKhataSummary ?? receiptCfg.showCustomerAndKhataBalance,
        ),
        receiptShowImeiSerial: Boolean(receiptCfg.receiptShowImeiSerial ?? receiptCfg.showImeiSerials),
      };
      return resources.updateStoreReceiptConfig(activeStore.id, payload);
    },
    onSuccess: async () => {
      await refetch();
      setStatusMsg({
        type: 'ok',
        text: 'Saved custom invoice design, business details, Digital QR & print settings.',
      });
    },
    onError: (err: unknown) => {
      const apiMsg = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
      const formatted = Array.isArray(apiMsg)
        ? apiMsg.join(', ')
        : typeof apiMsg === 'string'
          ? apiMsg
          : err instanceof Error
            ? err.message
            : 'Failed to save receipt configuration';
      setStatusMsg({ type: 'err', text: formatted });
    },
  });

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setStatusMsg({ type: 'err', text: 'Logo image must be under 2MB (.png, .jpg, .svg, .webp).' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoUrl(reader.result);
        setStatusMsg(null);
      }
    };
    reader.readAsDataURL(file);
  };

  if (!activeStore) return null;

  const monogram = (displayName || activeStore.name || 'D').trim().charAt(0).toUpperCase() || 'D';
  const activeTemplateId = normalizeTemplateId(receiptCfg.selectedTemplateId || receiptCfg.templateId);
  const filteredTemplates =
    templateFilter === 'ALL'
      ? RECEIPT_TEMPLATE_PRESETS
      : RECEIPT_TEMPLATE_PRESETS.filter((t) => t.group === templateFilter);

  const clauses = receiptCfg.termsClausesJson ?? [];

  const livePreviewData = {
    ...SAMPLE_RECEIPT_DATA,
    storeName: receiptCfg.receiptBusinessName?.trim() || displayName || activeStore.name,
    tagline: receiptCfg.receiptTagline?.trim() || tagline || activeStore.tagline || null,
    logoUrl,
    primaryColor:
      receiptCfg.receiptAccentColor && /^#[0-9a-fA-F]{6}$/.test(receiptCfg.receiptAccentColor.trim())
        ? receiptCfg.receiptAccentColor.trim()
        : primaryColor,
    accentColor,
    address: receiptCfg.receiptAddress?.trim() || activeStore.address || null,
    phone: receiptCfg.receiptPhone?.trim() || activeStore.phone || null,
    email: receiptCfg.receiptEmail?.trim() || null,
    website: receiptCfg.receiptWebsite?.trim() || null,
    registerNumber: activeStore.registerNumber || 'Register #1',
    ntn: receiptCfg.receiptNtn?.trim() || receiptCfg.ntnNumber?.trim() || null,
    strn: receiptCfg.receiptStrn?.trim() || receiptCfg.strnNumber?.trim() || null,
    fbrPosId: receiptCfg.fbrPosId?.trim() || null,
    showPoweredByDharix,
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-foreground flex items-center gap-2">
            {activePanel === 'receipt' ? (
              <FileText className="h-4 w-4 text-primary" />
            ) : (
              <Sparkles className="h-4 w-4 text-primary" />
            )}
            <span>
              {mode === 'invoice'
                ? 'Invoice Setup — Templates, Visibility, Digital QR & Clauses'
                : mode === 'branding'
                  ? 'Store Branding & White-Label Theme Engine'
                  : 'White-Label Store Branding & 15-Template Invoice Designer'}
            </span>
          </h2>
          <p className="text-xs text-muted-foreground">
            Active Branch: <strong className="text-foreground">{activeStore.name}</strong> ({activeStore.city})
            {mode === 'invoice'
              ? ' — focused invoice & receipt setup only. FBR POSID/NTN credentials are managed under Tax & FBR Compliance.'
              : mode === 'branding'
                ? ' — customize display name, tagline, store logo, and color theme presets.'
                : ' — customize logo, colors, 15 invoice templates, Digital E-Receipt QR & FBR POS integration.'}
          </p>
        </div>

        {mode === 'both' && (
          <div className="inline-flex rounded-xl border border-border bg-muted/40 p-1">
            <button
              type="button"
              onClick={() => setSubTab('branding')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                activePanel === 'branding'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Palette className="h-3.5 w-3.5" />
              <span>Store Branding &amp; Theme</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('receipt')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                activePanel === 'receipt'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Invoice Setup (15)</span>
            </button>
          </div>
        )}
      </div>

      {statusMsg && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            statusMsg.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:bg-rose-950/30 dark:text-rose-200'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* TAB 1: STORE BRANDING & THEME ENGINE                              */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {activePanel === 'branding' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-7 space-y-5 rounded-2xl border border-border bg-card p-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
                  Store Display Name
                </label>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  disabled={!isOwnerOrManager}
                  placeholder="e.g. Prince Store"
                  className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
              <div>
                <label className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
                  Store Tagline / Specialty
                </label>
                <input
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  disabled={!isOwnerOrManager}
                  placeholder="e.g. Premium Mobile & Electronics"
                  className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
            </div>

            {/* Logo Uploader */}
            <div className="rounded-xl border border-border bg-muted/20 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={logoUrl}
                      alt={displayName}
                      className="h-12 w-12 rounded-xl border border-border object-contain bg-white p-1 shrink-0"
                    />
                  ) : (
                    <span
                      className="h-12 w-12 rounded-xl flex items-center justify-center text-lg font-black text-white shrink-0"
                      style={{ backgroundColor: primaryColor }}
                    >
                      {monogram}
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-foreground">Store Logo (PNG / JPG / SVG)</p>
                    <p className="text-[13px] text-muted-foreground">
                      Max 2MB. Displays in sidebar, receipts, and public Digital E-Receipts.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/svg+xml,image/webp"
                    className="hidden"
                    onChange={handleLogoFileChange}
                  />
                  <button
                    type="button"
                    disabled={!isOwnerOrManager}
                    onClick={() => logoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-2 text-xs font-bold hover:bg-muted transition-all disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload Logo</span>
                  </button>
                  {logoUrl && (
                    <button
                      type="button"
                      disabled={!isOwnerOrManager}
                      onClick={() => setLogoUrl(null)}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 px-2.5 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50"
                      title="Remove logo"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* 6 Preset Theme Swatches */}
            <div>
              <label className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground block mb-2">
                One-Click Theme Presets
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {STORE_THEME_PRESETS.map((preset) => {
                  const active = themePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={!isOwnerOrManager}
                      onClick={() => {
                        setThemePreset(preset.id);
                        setPrimaryColor(preset.primaryColor);
                        setAccentColor(preset.accentColor);
                        applyStoreTheme({
                          primaryColor: preset.primaryColor,
                          accentColor: preset.accentColor,
                          themePreset: preset.id,
                        });
                      }}
                      className={`text-left rounded-xl border p-3 transition-all ${
                        active
                          ? 'border-primary ring-2 ring-primary/20 bg-primary/5'
                          : 'border-border bg-background hover:border-primary/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="h-5 w-5 rounded-full border border-black/10"
                            style={{ backgroundColor: preset.primaryColor }}
                          />
                          <span
                            className="h-5 w-5 rounded-full border border-black/10"
                            style={{ backgroundColor: preset.accentColor }}
                          />
                        </div>
                        {active && <Check className="h-4 w-4 text-primary" />}
                      </div>
                      <p className="text-xs font-bold text-foreground leading-tight">{preset.label}</p>
                      <p className="text-xs text-muted-foreground mt-0.5 leading-snug">{preset.subtitle}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Hex Pickers */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
                  Custom Primary Color
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="color"
                    value={primaryColor}
                    disabled={!isOwnerOrManager}
                    onChange={(e) => {
                      setPrimaryColor(e.target.value);
                      applyStoreTheme({ primaryColor: e.target.value, accentColor, themePreset });
                    }}
                    className="h-10 w-12 cursor-pointer rounded-lg border border-border bg-background p-1"
                  />
                  <input
                    value={primaryColor}
                    disabled={!isOwnerOrManager}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="flex-1 rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs font-bold uppercase"
                  />
                </div>
              </div>
              <div>
                <label className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
                  Custom Accent Color
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="color"
                    value={accentColor}
                    disabled={!isOwnerOrManager}
                    onChange={(e) => {
                      setAccentColor(e.target.value);
                      applyStoreTheme({ primaryColor, accentColor: e.target.value, themePreset });
                    }}
                    className="h-10 w-12 cursor-pointer rounded-lg border border-border bg-background p-1"
                  />
                  <input
                    value={accentColor}
                    disabled={!isOwnerOrManager}
                    onChange={(e) => setAccentColor(e.target.value)}
                    className="flex-1 rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs font-bold uppercase"
                  />
                </div>
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs font-semibold text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={showPoweredByDharix}
                disabled={!isOwnerOrManager}
                onChange={(e) => setShowPoweredByDharix(e.target.checked)}
                className="h-4 w-4 rounded border-border accent-primary"
              />
              <span>Show subtle &ldquo;Powered by Dharix&rdquo; footer on printed &amp; digital receipts</span>
            </label>

            {isOwnerOrManager && (
              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  disabled={saveBrandingMutation.isPending}
                  onClick={() => saveBrandingMutation.mutate()}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-95 disabled:opacity-60 transition-all"
                >
                  <Check className="h-4 w-4" />
                  <span>{saveBrandingMutation.isPending ? 'Saving...' : 'Save Store Branding & Theme'}</span>
                </button>
              </div>
            )}
          </div>

          {/* Live Brand Preview Card */}
          <div className="xl:col-span-5 rounded-2xl border border-border bg-card p-5 space-y-4">
            <p className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
              Live Brand &amp; POS Preview
            </p>
            <div className="rounded-2xl border border-border overflow-hidden bg-background shadow-sm">
              <div className="flex items-center gap-3 px-4 py-3 text-white" style={{ backgroundColor: primaryColor }}>
                {logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={logoUrl}
                    alt={displayName}
                    className="h-9 w-9 rounded-lg bg-white object-contain p-0.5 shrink-0"
                  />
                ) : (
                  <span className="h-9 w-9 rounded-lg bg-white/20 flex items-center justify-center font-black text-sm shrink-0">
                    {monogram}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-black truncate">{displayName || activeStore.name}</p>
                  <p className="text-[13px] text-white/80 truncate">{tagline || 'Retail ERP & POS'}</p>
                </div>
              </div>
              <div className="p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="rounded-lg px-3 py-1.5 text-xs font-bold text-white"
                    style={{ backgroundColor: primaryColor }}
                  >
                    Active Nav Pill
                  </span>
                  <span
                    className="rounded-lg px-3 py-1.5 text-xs font-bold text-white"
                    style={{ backgroundColor: accentColor }}
                  >
                    Accent Tag
                  </span>
                </div>
                <div className="rounded-xl border border-border p-3 bg-muted/20 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-foreground">iPhone 17 Pro Max 256GB</p>
                    <p className="text-[13px] text-muted-foreground font-mono">IMEI · 6 in stock</p>
                  </div>
                  <span className="font-mono text-sm font-black tabular-nums" style={{ color: primaryColor }}>
                    Rs. 449,999
                  </span>
                </div>
                <button
                  type="button"
                  className="w-full rounded-xl py-2.5 text-xs font-black text-white shadow-sm"
                  style={{ backgroundColor: primaryColor }}
                >
                  Complete Checkout &amp; Print Receipt
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* TAB 2: 15-TEMPLATE INVOICE & RECEIPT DESIGNER                     */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {activePanel === 'receipt' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left Configuration Column */}
          <div className="xl:col-span-7 space-y-5 rounded-2xl border border-border bg-card p-5">
            {/* 15-Template Visual Gallery Picker */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
                  Choose from 15 Professional Templates
                </label>
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      ['ALL', 'All (15)'],
                      ['80MM', '80mm Thermal (7)'],
                      ['58MM', '58mm Mini (3)'],
                      ['A4_A5', 'A4 / A5 Page (5)'],
                    ] as const
                  ).map(([grp, label]) => (
                    <button
                      key={grp}
                      type="button"
                      onClick={() => setTemplateFilter(grp)}
                      className={`rounded-lg px-2.5 py-1 text-[13px] font-bold transition-all ${
                        templateFilter === grp
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-muted/60 text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
                {filteredTemplates.map((tpl) => {
                  const selected = activeTemplateId === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      disabled={!isOwnerOrManager}
                      onClick={() =>
                        setReceiptCfg((prev) => ({
                          ...prev,
                          ...tpl.defaults,
                          ...(tpl.defaults.showStoreLogo !== undefined ? { receiptShowLogo: tpl.defaults.showStoreLogo } : {}),
                          ...(tpl.defaults.showRegisterAndCashier !== undefined ? { receiptShowCashier: tpl.defaults.showRegisterAndCashier } : {}),
                          ...(tpl.defaults.showSalesperson !== undefined ? { receiptShowSalesperson: tpl.defaults.showSalesperson } : {}),
                          ...(tpl.defaults.showCustomerInfo !== undefined ? { receiptShowCustomer: tpl.defaults.showCustomerInfo } : {}),
                          ...(tpl.defaults.showTaxBreakdownTable !== undefined ? { receiptShowTaxBreakdown: tpl.defaults.showTaxBreakdownTable } : {}),
                          ...(tpl.defaults.showCustomerAndKhataBalance !== undefined ? { receiptShowKhataSummary: tpl.defaults.showCustomerAndKhataBalance } : {}),
                          ...(tpl.defaults.showImeiSerials !== undefined ? { receiptShowImeiSerial: tpl.defaults.showImeiSerials } : {}),
                          templateId: tpl.id,
                          selectedTemplateId: tpl.id,
                          paperWidth: tpl.paperSize,
                          paperSize: tpl.paperSize,
                        }))
                      }
                      className={`text-left rounded-xl border p-3 transition-all flex flex-col justify-between ${
                        selected
                          ? 'border-primary ring-2 ring-primary/20 bg-primary/5'
                          : 'border-border bg-background hover:border-primary/40'
                      }`}
                    >
                      <div>
                        {/* Mini Visual Wireframe */}
                        <div className="mb-2 h-11 rounded-lg border border-border/80 bg-white p-1.5 flex flex-col justify-between overflow-hidden">
                          <div
                            className="h-1.5 w-full rounded-sm"
                            style={{
                              backgroundColor: tpl.id === 'MONO_INK_SAVER_80MM' ? '#111827' : primaryColor,
                            }}
                          />
                          <div className="space-y-0.5">
                            <div className="h-1 w-3/4 rounded bg-slate-200" />
                            <div className="h-1 w-1/2 rounded bg-slate-200" />
                          </div>
                          <div className="flex items-center justify-between">
                            <div className="h-1.5 w-1/3 rounded bg-slate-300" />
                            <div
                              className="h-2 w-2 rounded-xs"
                              style={{ backgroundColor: accentColor }}
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-bold text-foreground leading-tight">{tpl.name}</span>
                          {selected && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
                        </div>
                        <p className="text-xs text-muted-foreground mt-1 leading-snug line-clamp-2">
                          {tpl.description}
                        </p>
                      </div>
                      <span className="mt-2 inline-block self-start rounded bg-muted px-1.5 py-0.5 text-xs font-bold text-muted-foreground">
                        {tpl.badge}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Paper Size, Custom/Preset Invoice Title, Header Style, Font Scale */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-border">
              <div>
                <label className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
                  Invoice Title
                </label>
                <input
                  list="dharix-invoice-title-presets"
                  value={receiptCfg.invoiceTitle ?? 'SALES INVOICE'}
                  disabled={!isOwnerOrManager}
                  onChange={(e) => setReceiptCfg((p) => ({ ...p, invoiceTitle: e.target.value }))}
                  placeholder="SALES INVOICE"
                  className="mt-1 w-full rounded-xl border border-border bg-background px-2.5 py-2 text-xs font-semibold uppercase"
                />
                <datalist id="dharix-invoice-title-presets">
                  <option value="SALES INVOICE" />
                  <option value="TAX INVOICE" />
                  <option value="CASH MEMO" />
                  <option value="WARRANTY INVOICE" />
                  <option value="ESTIMATE" />
                  <option value="PROFORMA INVOICE" />
                </datalist>
              </div>
              <div>
                <label className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
                  Paper Size
                </label>
                <select
                  value={receiptCfg.paperSize || receiptCfg.paperWidth}
                  disabled={!isOwnerOrManager}
                  onChange={(e) =>
                    setReceiptCfg((p) => ({ ...p, paperSize: e.target.value, paperWidth: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-border bg-background px-2.5 py-2 text-xs font-semibold"
                >
                  <option value="80mm">80mm Thermal Roll</option>
                  <option value="58mm">58mm Mini Thermal</option>
                  <option value="A4">A4 Full Page</option>
                  <option value="A5">A5 Half Page</option>
                </select>
              </div>
              <div>
                <label className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
                  Header Style
                </label>
                <select
                  value={receiptCfg.headerStyle}
                  disabled={!isOwnerOrManager}
                  onChange={(e) => setReceiptCfg((p) => ({ ...p, headerStyle: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-border bg-background px-2.5 py-2 text-xs font-semibold"
                >
                  <option value="CENTERED_LOGO">Centered Logo</option>
                  <option value="LEFT_ALIGNED_PRO">Left-Aligned Pro</option>
                  <option value="BOXED_HEADER">Boxed Accent</option>
                </select>
              </div>
              <div>
                <label className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
                  Font Scale
                </label>
                <select
                  value={receiptCfg.fontScale}
                  disabled={!isOwnerOrManager}
                  onChange={(e) => setReceiptCfg((p) => ({ ...p, fontScale: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-border bg-background px-2.5 py-2 text-xs font-semibold"
                >
                  <option value="COMPACT">Compact</option>
                  <option value="NORMAL">Normal</option>
                  <option value="LARGE">Large</option>
                </select>
              </div>
            </div>

            {/* CUSTOM INVOICE CONTENT CARD (#0B1E3B / #1D4ED8) */}
            <div className="rounded-2xl border border-[#1D4ED8]/25 bg-gradient-to-b from-[#EFF6FF]/50 to-transparent dark:from-blue-950/20 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
                <div>
                  <h3 className="text-sm font-black text-[#0B1E3B] dark:text-blue-200 flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
                    <span>Custom Invoice Content</span>
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Edit your printed &amp; digital receipt details below — every change updates the live preview immediately.
                  </p>
                </div>
                <span className="rounded-md border border-[#1D4ED8]/30 bg-white dark:bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-[#1D4ED8] dark:text-blue-300">
                  Live Sync
                </span>
              </div>

              {/* 1. Header & Business Details */}
              <div className="space-y-2.5">
                <p className="text-xs font-black uppercase tracking-wider text-muted-foreground">
                  1. Header &amp; Business Details
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-foreground">Business Display Name</label>
                    <input
                      value={receiptCfg.receiptBusinessName ?? ''}
                      disabled={!isOwnerOrManager}
                      onChange={(e) => setReceiptCfg((p) => ({ ...p, receiptBusinessName: e.target.value }))}
                      placeholder={displayName || activeStore.name || 'e.g. Al-Madina Mart'}
                      className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-medium"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-foreground">Tagline / Subtitle</label>
                    <input
                      value={receiptCfg.receiptTagline ?? ''}
                      disabled={!isOwnerOrManager}
                      onChange={(e) => setReceiptCfg((p) => ({ ...p, receiptTagline: e.target.value }))}
                      placeholder="e.g. Authorized Apple & Mobile Accessories"
                      className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-medium"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-foreground">Full Branch Address</label>
                    <input
                      value={receiptCfg.receiptAddress ?? ''}
                      disabled={!isOwnerOrManager}
                      onChange={(e) => setReceiptCfg((p) => ({ ...p, receiptAddress: e.target.value }))}
                      placeholder={activeStore.address || 'e.g. Shop #12, Main Boulevard, Gulberg III, Lahore'}
                      className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-medium"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-foreground">Phone / WhatsApp</label>
                    <input
                      value={receiptCfg.receiptPhone ?? ''}
                      disabled={!isOwnerOrManager}
                      onChange={(e) => setReceiptCfg((p) => ({ ...p, receiptPhone: e.target.value }))}
                      placeholder={activeStore.phone || '0300-1234567'}
                      className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-foreground">Email Address</label>
                    <input
                      type="email"
                      value={receiptCfg.receiptEmail ?? ''}
                      disabled={!isOwnerOrManager}
                      onChange={(e) => setReceiptCfg((p) => ({ ...p, receiptEmail: e.target.value }))}
                      placeholder="billing@yourstore.pk"
                      className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-foreground">Website</label>
                    <input
                      value={receiptCfg.receiptWebsite ?? ''}
                      disabled={!isOwnerOrManager}
                      onChange={(e) => setReceiptCfg((p) => ({ ...p, receiptWebsite: e.target.value }))}
                      placeholder="www.yourstore.pk"
                      className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs font-bold text-foreground">NTN</label>
                      <input
                        value={receiptCfg.receiptNtn ?? receiptCfg.ntnNumber ?? ''}
                        disabled={!isOwnerOrManager}
                        onChange={(e) =>
                          setReceiptCfg((p) => ({
                            ...p,
                            receiptNtn: e.target.value,
                            ntnNumber: e.target.value,
                          }))
                        }
                        placeholder="42101-1234567-1"
                        className="mt-1 w-full rounded-xl border border-border bg-background px-2.5 py-2 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-foreground">STRN</label>
                      <input
                        value={receiptCfg.receiptStrn ?? receiptCfg.strnNumber ?? ''}
                        disabled={!isOwnerOrManager}
                        onChange={(e) =>
                          setReceiptCfg((p) => ({
                            ...p,
                            receiptStrn: e.target.value,
                            strnNumber: e.target.value,
                          }))
                        }
                        placeholder="3277876123456"
                        className="mt-1 w-full rounded-xl border border-border bg-background px-2.5 py-2 text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. Custom Footer & Policies + 3. Custom Accent Color */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2 border-t border-border">
                <div className="sm:col-span-5">
                  <label className="text-xs font-bold text-foreground">Thank-You / Footer Message</label>
                  <input
                    value={receiptCfg.receiptFooterNote ?? ''}
                    disabled={!isOwnerOrManager}
                    onChange={(e) => setReceiptCfg((p) => ({ ...p, receiptFooterNote: e.target.value }))}
                    placeholder="Thank you for shopping with us!"
                    className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="text-xs font-bold text-foreground">Return / Warranty Policy</label>
                  <input
                    value={receiptCfg.receiptReturnPolicy ?? ''}
                    disabled={!isOwnerOrManager}
                    onChange={(e) => setReceiptCfg((p) => ({ ...p, receiptReturnPolicy: e.target.value }))}
                    placeholder="7-day exchange with original box and receipt."
                    className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="text-xs font-bold text-foreground">Invoice Accent Color</label>
                  <div className="mt-1 flex items-center gap-1.5">
                    <input
                      type="color"
                      value={
                        receiptCfg.receiptAccentColor && /^#[0-9a-fA-F]{6}$/.test(receiptCfg.receiptAccentColor)
                          ? receiptCfg.receiptAccentColor
                          : '#0B1E3B'
                      }
                      disabled={!isOwnerOrManager}
                      onChange={(e) => setReceiptCfg((p) => ({ ...p, receiptAccentColor: e.target.value }))}
                      className="h-9 w-10 cursor-pointer rounded-lg border border-border bg-background p-0.5 shrink-0"
                    />
                    <input
                      value={receiptCfg.receiptAccentColor ?? '#0B1E3B'}
                      disabled={!isOwnerOrManager}
                      onChange={(e) => setReceiptCfg((p) => ({ ...p, receiptAccentColor: e.target.value }))}
                      placeholder="#0B1E3B"
                      className="w-full rounded-xl border border-border bg-background px-2 py-2 font-mono text-xs uppercase"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Digital E-Receipt QR + FBR POS Integration Settings */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-border">
              <div className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
                    <QrCode className="h-4 w-4 text-primary" />
                    <span>Digital E-Receipt QR Code</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(receiptCfg.enableDigitalInvoiceQr ?? receiptCfg.showPaymentQrCode)}
                    disabled={!isOwnerOrManager}
                    onChange={(e) =>
                      setReceiptCfg((p) => ({
                        ...p,
                        enableDigitalInvoiceQr: e.target.checked,
                        showPaymentQrCode: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded accent-primary"
                  />
                </div>
                <p className="text-[13px] text-muted-foreground leading-snug">
                  Prints a verified QR code linking to <code className="text-xs">/invoice/view/&lt;token&gt;</code> so customers can scan anytime to view IMEI warranty or save a PDF receipt without logging in.
                </p>
              </div>

              <div className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    <span>FBR POS Real-Time Integration</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(receiptCfg.fbrIntegrationEnabled)}
                    disabled={!isOwnerOrManager}
                    onChange={(e) =>
                      setReceiptCfg((p) => ({
                        ...p,
                        fbrIntegrationEnabled: e.target.checked,
                        showFbrFiscalBlock: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded accent-emerald-600"
                  />
                </div>
                <p className="text-[13px] text-muted-foreground leading-snug">
                  Enable only for FBR-registered shops. Automatically generates FBR Fiscal Invoice # &amp; QR block on checkout; hides cleanly when disabled.
                </p>
              </div>
            </div>

            {/* Expandable FBR Configuration Fields when enabled */}
            {receiptCfg.fbrIntegrationEnabled && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 space-y-3">
                <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                  FBR Fiscal POS Credentials &amp; Tax Registration (Store-Scoped)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="text-xs font-bold uppercase text-muted-foreground">FBR POS ID</label>
                    <input
                      value={receiptCfg.fbrPosId || ''}
                      disabled={!isOwnerOrManager}
                      onChange={(e) => setReceiptCfg((p) => ({ ...p, fbrPosId: e.target.value }))}
                      placeholder="145892"
                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold uppercase text-muted-foreground">NTN Number</label>
                    <input
                      value={receiptCfg.ntnNumber || ''}
                      disabled={!isOwnerOrManager}
                      onChange={(e) => setReceiptCfg((p) => ({ ...p, ntnNumber: e.target.value }))}
                      placeholder="42101-7845123-1"
                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold uppercase text-muted-foreground">STRN Number</label>
                    <input
                      value={receiptCfg.strnNumber || ''}
                      disabled={!isOwnerOrManager}
                      onChange={(e) => setReceiptCfg((p) => ({ ...p, strnNumber: e.target.value }))}
                      placeholder="3277876123456"
                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold uppercase text-muted-foreground">Environment</label>
                    <select
                      value={receiptCfg.fbrEnvironment || 'SANDBOX'}
                      disabled={!isOwnerOrManager}
                      onChange={(e) => setReceiptCfg((p) => ({ ...p, fbrEnvironment: e.target.value }))}
                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold"
                    >
                      <option value="SANDBOX">SANDBOX (Testing)</option>
                      <option value="PRODUCTION">PRODUCTION (Live)</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold uppercase text-muted-foreground">
                      FBR API Endpoint URL
                    </label>
                    <input
                      value={receiptCfg.fbrApiEndpoint || ''}
                      disabled={!isOwnerOrManager}
                      onChange={(e) => setReceiptCfg((p) => ({ ...p, fbrApiEndpoint: e.target.value }))}
                      placeholder="https://esp.fbr.gov.pk:8244/FBR/v1/api/Live/PostData"
                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-[13px]"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold uppercase text-muted-foreground">
                      FBR Bearer Token
                    </label>
                    <input
                      type="password"
                      value={receiptCfg.fbrApiToken || ''}
                      disabled={!isOwnerOrManager}
                      onChange={(e) => setReceiptCfg((p) => ({ ...p, fbrApiToken: e.target.value }))}
                      placeholder="••••••••••••"
                      className="mt-1 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-[13px]"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* 14 Granular Visibility Toggles */}
            <div className="pt-2 border-t border-border">
              <label className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground block mb-2">
                Visible Receipt Elements
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {(
                  [
                    ['receiptShowLogo', 'showStoreLogo', 'Show Logo'],
                    ['showStoreAddressAndPhone', null, 'Address & Phone'],
                    ['showNtnStrn', null, 'NTN / STRN'],
                    ['receiptShowCashier', 'showRegisterAndCashier', 'Show Cashier'],
                    ['receiptShowSalesperson', 'showSalesperson', 'Show Salesperson'],
                    ['receiptShowCustomer', 'showCustomerInfo', 'Show Customer Info'],
                    ['receiptShowKhataSummary', 'showCustomerAndKhataBalance', 'Show Khata Balance Summary'],
                    ['showLoyaltyPoints', null, 'Loyalty Points Summary'],
                    ['showItemSku', null, 'Item SKU Code'],
                    ['receiptShowImeiSerial', 'showImeiSerials', 'Show IMEI / Serial Numbers'],
                    ['receiptShowTaxBreakdown', 'showTaxBreakdownTable', 'Show Tax / GST Breakdown'],
                    ['showPaymentBreakdown', null, 'Payment Breakdown'],
                    ['enableDigitalInvoiceQr', 'showPaymentQrCode', 'Digital E-Receipt QR'],
                    ['showFbrFiscalBlock', null, 'FBR Fiscal Block'],
                    ['showInvoiceBarcode', null, 'Return Barcode'],
                    ['showPoweredByFooter', null, '"Powered by Dharix"'],
                  ] as const
                ).map(([key, aliasKey, label]) => {
                  const checked = Boolean(
                    receiptCfg[key] !== undefined
                      ? receiptCfg[key]
                      : aliasKey
                        ? receiptCfg[aliasKey]
                        : false,
                  );
                  return (
                    <label
                      key={key}
                      className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-2 text-[13px] font-semibold cursor-pointer hover:bg-muted/30"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!isOwnerOrManager}
                        onChange={(e) =>
                          setReceiptCfg((p) => ({
                            ...p,
                            [key]: e.target.checked,
                            ...(aliasKey ? { [aliasKey]: e.target.checked } : {}),
                          }))
                        }
                        className="h-3.5 w-3.5 rounded accent-[#1D4ED8]"
                      />
                      <span className="truncate">{label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Editable Numbered Terms & Warranty Clauses + 3 Presets */}
            <div className="space-y-2.5 pt-2 border-t border-border">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
                  Numbered Terms &amp; Warranty Clauses
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(Object.keys(TERMS_CLAUSE_PRESETS) as Array<keyof typeof TERMS_CLAUSE_PRESETS>).map((presetKey) => (
                    <button
                      key={presetKey}
                      type="button"
                      disabled={!isOwnerOrManager}
                      onClick={() =>
                        setReceiptCfg((p) => ({
                          ...p,
                          termsClausesJson: [...TERMS_CLAUSE_PRESETS[presetKey].clauses],
                        }))
                      }
                      className="rounded-lg border border-border bg-muted/40 px-2 py-1 text-xs font-bold text-foreground hover:bg-muted transition-colors"
                    >
                      {TERMS_CLAUSE_PRESETS[presetKey].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                {clauses.map((clause, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <span className="w-5 text-center font-mono text-[13px] font-bold text-muted-foreground">
                      {index + 1}.
                    </span>
                    <input
                      value={clause}
                      disabled={!isOwnerOrManager}
                      onChange={(e) => {
                        const next = [...clauses];
                        next[index] = e.target.value;
                        setReceiptCfg((p) => ({ ...p, termsClausesJson: next }));
                      }}
                      className="flex-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={!isOwnerOrManager}
                      onClick={() => {
                        const next = clauses.filter((_, i) => i !== index);
                        setReceiptCfg((p) => ({ ...p, termsClausesJson: next }));
                      }}
                      className="rounded-lg border border-border p-1.5 text-muted-foreground hover:text-rose-600"
                      title="Remove clause"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                {isOwnerOrManager && (
                  <button
                    type="button"
                    onClick={() => setReceiptCfg((p) => ({ ...p, termsClausesJson: [...clauses, ''] }))}
                    className="inline-flex items-center gap-1 rounded-lg border border-dashed border-border px-2.5 py-1 text-[13px] font-bold text-primary hover:bg-primary/5"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Clause</span>
                  </button>
                )}
              </div>

              <div>
                <label className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
                  Optional Header Banner Note
                </label>
                <input
                  value={receiptCfg.customHeaderNote || ''}
                  disabled={!isOwnerOrManager}
                  onChange={(e) => setReceiptCfg((p) => ({ ...p, customHeaderNote: e.target.value }))}
                  placeholder="e.g. PTA-Approved Mobiles · Official Brand Warranty"
                  className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-bold hover:bg-muted transition-all"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print Sample Receipt</span>
              </button>
              {isOwnerOrManager && (
                <button
                  type="button"
                  disabled={saveReceiptMutation.isPending}
                  onClick={() => saveReceiptMutation.mutate()}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] hover:brightness-110 px-5 py-2.5 text-xs font-bold text-white shadow-sm disabled:opacity-60 transition-all"
                >
                  <Check className="h-4 w-4" />
                  <span>{saveReceiptMutation.isPending ? 'Saving Invoice Design...' : 'Save Invoice Design'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Right Live Interactive Preview Pane */}
          <div className="xl:col-span-5 rounded-2xl border border-border bg-muted/30 p-4 space-y-3 overflow-x-auto">
            <div className="flex items-center justify-between gap-2 print:hidden">
              <p className="text-[13px] font-bold uppercase tracking-wider text-muted-foreground">
                Live Interactive Preview ({receiptCfg.paperSize || receiptCfg.paperWidth})
              </p>
              <span className="rounded-md bg-background border border-border px-2 py-0.5 text-xs font-mono font-bold text-foreground">
                {activeTemplateId}
              </span>
            </div>
            <ConfigurableReceipt data={livePreviewData} config={receiptCfg} />
          </div>
        </div>
      )}
    </section>
  );
}

export const BrandingReceiptDesigner = StoreBrandingAndReceiptDesigner;
