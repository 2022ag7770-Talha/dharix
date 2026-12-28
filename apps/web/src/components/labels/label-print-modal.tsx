'use client';

import {
  Barcode,
  Cpu,
  Grid,
  Plus,
  Printer,
  RefreshCw,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { encodeBarcode } from '@/lib/barcode';
import {
  LABEL_FORMAT_META,
  loadLabelPreferences,
  type LabelFormatId,
  type LabelPrintPreferences,
} from '@/lib/label-settings';
import { resources, type Product } from '@/lib/resources';

export type LabelQueueItem = {
  key: string;
  productId: string;
  name: string;
  sku: string;
  barcode?: string | null;
  salePrice: number;
  unit?: string;
  taxRate?: number;
  requiresSerial?: boolean;
  serialLabel?: string;
  capturedSerials?: string[];
  mode: 'SKU' | 'SERIAL';
  copies: number;
};

type ExpandedLabelCard = {
  id: string;
  name: string;
  sku: string;
  barcodeValue: string;
  humanReadableCode: string;
  isSerialBarcode: boolean;
  serialLabel: string;
  salePrice: number;
  unit: string;
  taxRate: number;
};

type LabelPrintModalProps = {
  isOpen: boolean;
  onClose: () => void;
  initialItems: LabelQueueItem[];
  initialFormat?: LabelFormatId;
  catalogProducts?: Product[];
  storeName?: string;
  scopeId?: string | null;
  title?: string;
};

export function BarcodeSvg({
  value,
  height = 34,
  className = 'w-full h-full',
}: {
  value: string;
  height?: number;
  className?: string;
}) {
  const encoded = useMemo(() => encodeBarcode(value, 'AUTO'), [value]);
  const quietZone = 8;
  const totalWidth = encoded.totalModules + quietZone * 2;

  const rects: Array<{ x: number; w: number }> = [];
  let cursor = quietZone;
  for (let i = 0; i < encoded.bars.length; i += 1) {
    const w = encoded.bars[i] ?? 1;
    if (i % 2 === 0) {
      rects.push({ x: cursor, w });
    }
    cursor += w;
  }

  return (
    <svg
      viewBox={`0 0 ${totalWidth} ${height}`}
      className={className}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      role="img"
      aria-label={`Barcode ${encoded.value}`}
    >
      <rect x={0} y={0} width={totalWidth} height={height} fill="#ffffff" />
      {rects.map((bar, idx) => (
        <rect key={idx} x={bar.x} y={0} width={bar.w} height={height} fill="#000000" />
      ))}
    </svg>
  );
}

function LabelStickerFace({
  card,
  format,
  prefs,
  storeName,
  isPrintMode = false,
}: {
  card: ExpandedLabelCard;
  format: LabelFormatId;
  prefs: LabelPrintPreferences;
  storeName: string;
  isPrintMode?: boolean;
}) {
  const taxText = card.taxRate > 0 ? `Incl. ${card.taxRate}% GST` : 'Tax Exempt';

  if (format === 'shelf-80x35') {
    return (
      <div
        className="bg-white text-black border border-slate-300 flex flex-col justify-between overflow-hidden"
        style={
          isPrintMode
            ? { width: '80mm', height: '35mm', padding: '2.2mm 3mm', border: '0.25mm solid #cbd5e1' }
            : { width: '280px', height: '122px', padding: '8px 10px' }
        }
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            {prefs.showStoreName && (
              <p className="text-[7px] font-black uppercase tracking-widest text-slate-500 truncate">
                {storeName}
              </p>
            )}
            <p className="text-[11px] font-black leading-tight text-black line-clamp-2">{card.name}</p>
            <div className="flex flex-wrap items-center gap-1 mt-0.5">
              <span className="inline-block rounded bg-slate-900 text-white px-1.5 py-0.2 text-[7px] font-bold uppercase">
                1 {card.unit}
              </span>
              {prefs.showTaxStatus && (
                <span className="inline-block rounded border border-slate-300 px-1 text-[7px] font-bold text-slate-700">
                  {taxText}
                </span>
              )}
            </div>
          </div>
          {prefs.showPrice && (
            <div className="text-right shrink-0 pl-1">
              <span className="block text-[7px] font-bold uppercase text-slate-500 leading-none">PKR</span>
              <span className="text-lg font-black font-mono leading-none text-black">
                Rs.{card.salePrice.toLocaleString()}
              </span>
            </div>
          )}
        </div>

        <div className="mt-auto pt-1 flex items-end justify-between gap-2">
          <div className="flex-1 min-w-0">
            <div style={{ height: isPrintMode ? '9.5mm' : '32px' }}>
              <BarcodeSvg value={card.barcodeValue} height={32} />
            </div>
            <p className="text-[8px] font-mono font-bold tracking-wider text-center text-black truncate leading-tight mt-0.5">
              {card.humanReadableCode}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Compact Thermal (50x25, 40x30) & A4 Die-Cut Sticker Cell
  const isThermal50 = format === 'thermal-50x25';
  const isThermal40 = format === 'thermal-40x30';
  const isA448 = format === 'a4-48up';

  const boxStyle: React.CSSProperties = isPrintMode
    ? isThermal50
      ? { width: '50mm', height: '25mm', padding: '1.2mm 2mm' }
      : isThermal40
        ? { width: '40mm', height: '30mm', padding: '1.5mm 1.8mm' }
        : { width: '100%', height: '100%', padding: isA448 ? '1.2mm 1.5mm' : '1.6mm 2mm' }
    : isThermal50
      ? { width: '210px', height: '105px', padding: '6px 8px' }
      : isThermal40
        ? { width: '172px', height: '130px', padding: '6px 8px' }
        : { width: '100%', height: isA448 ? '86px' : '98px', padding: '5px 7px' };

  const barcodeHeight = isPrintMode
    ? isThermal50
      ? '9mm'
      : isThermal40
        ? '11mm'
        : isA448
          ? '8mm'
          : '9.5mm'
    : isThermal40
      ? '42px'
      : isA448
        ? '28px'
        : '34px';

  return (
    <div
      className="bg-white text-black flex flex-col justify-between overflow-hidden"
      style={{
        ...boxStyle,
        border: isPrintMode ? 'none' : '1px dashed #94a3b8',
      }}
    >
      <div className="flex items-center justify-between gap-1 leading-none">
        {prefs.showStoreName ? (
          <span className="text-[7px] font-black uppercase tracking-wider text-slate-600 truncate">
            {storeName}
          </span>
        ) : (
          <span />
        )}
        {prefs.showPrice && (
          <span className="text-[10px] font-black font-mono text-black shrink-0">
            Rs.{card.salePrice.toLocaleString()}
          </span>
        )}
      </div>

      <p
        className="text-[9px] font-bold leading-tight text-black text-center line-clamp-2"
        style={{ fontSize: isA448 ? '7.5px' : '8.5px' }}
      >
        {card.name}
      </p>

      <div className="w-full" style={{ height: barcodeHeight }}>
        <BarcodeSvg value={card.barcodeValue} height={34} />
      </div>

      <div className="flex items-center justify-between gap-1 leading-none">
        <p
          className="w-full text-center font-mono font-bold text-black truncate"
          style={{ fontSize: isA448 ? '7px' : '7.5px' }}
        >
          {card.humanReadableCode}
        </p>
      </div>
    </div>
  );
}

export function LabelPrintModal({
  isOpen,
  onClose,
  initialItems,
  initialFormat,
  catalogProducts = [],
  storeName = 'DHARIX RETAIL',
  scopeId,
  title = 'Barcode Label & Shelf-Tag Print Studio',
}: LabelPrintModalProps) {
  const [queue, setQueue] = useState<LabelQueueItem[]>([]);
  const [prefs, setPrefs] = useState<LabelPrintPreferences>(() => loadLabelPreferences(scopeId));
  const [format, setFormat] = useState<LabelFormatId>('thermal-50x25');
  const [startPosition, setStartPosition] = useState<number>(1);
  const [addSearch, setAddSearch] = useState('');
  const [loadingSerialForKey, setLoadingSerialForKey] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const saved = loadLabelPreferences(scopeId);
    setPrefs(saved);
    setFormat(initialFormat ?? saved.defaultFormat);
    setStartPosition(1);
    setAddSearch('');
    setQueue(
      initialItems.map((item) => ({
        ...item,
        mode:
          item.mode === 'SERIAL' && !saved.showSerialBarcode
            ? 'SKU'
            : item.mode,
      })),
    );
  }, [isOpen, initialItems, initialFormat, scopeId]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const activeMeta = LABEL_FORMAT_META[format];
  const a4Capacity = activeMeta.category === 'a4' ? (activeMeta.cols ?? 3) * (activeMeta.rows ?? 10) : 1;

  // Expand queue into concrete sticker cards
  const expandedCards = useMemo<ExpandedLabelCard[]>(() => {
    const cards: ExpandedLabelCard[] = [];
    for (const item of queue) {
      const labelType = item.serialLabel || 'IMEI';
      if (item.mode === 'SERIAL' && prefs.showSerialBarcode && (item.capturedSerials?.length ?? 0) > 0) {
        for (const sn of item.capturedSerials ?? []) {
          cards.push({
            id: `${item.key}-sn-${sn}`,
            name: item.name,
            sku: item.sku,
            barcodeValue: sn,
            humanReadableCode: `${labelType}: ${sn}`,
            isSerialBarcode: true,
            serialLabel: labelType,
            salePrice: item.salePrice,
            unit: item.unit || 'pcs',
            taxRate: Number(item.taxRate ?? 0),
          });
        }
      } else {
        const copies = Math.max(0, Math.min(500, Math.floor(item.copies || 0)));
        const codeVal = (item.barcode || item.sku || '8960000000000').trim();
        for (let i = 0; i < copies; i += 1) {
          cards.push({
            id: `${item.key}-sku-${i}`,
            name: item.name,
            sku: item.sku,
            barcodeValue: codeVal,
            humanReadableCode: item.barcode ? `${item.barcode} · ${item.sku}` : item.sku,
            isSerialBarcode: false,
            serialLabel: labelType,
            salePrice: item.salePrice,
            unit: item.unit || 'pcs',
            taxRate: Number(item.taxRate ?? 0),
          });
        }
      }
    }
    return cards;
  }, [queue, prefs.showSerialBarcode]);

  // Build A4 paginated sheets with leading skipped positions
  const a4Pages = useMemo<Array<Array<ExpandedLabelCard | null>>>(() => {
    if (activeMeta.category !== 'a4') return [];
    const safeSkip = Math.max(0, Math.min(a4Capacity - 1, Math.floor(startPosition - 1)));
    const slots: Array<ExpandedLabelCard | null> = [
      ...Array.from({ length: safeSkip }, () => null),
      ...expandedCards,
    ];
    const pages: Array<Array<ExpandedLabelCard | null>> = [];
    for (let i = 0; i < slots.length; i += a4Capacity) {
      const chunk = slots.slice(i, i + a4Capacity);
      while (chunk.length < a4Capacity) chunk.push(null);
      pages.push(chunk);
    }
    if (pages.length === 0) {
      pages.push(Array.from({ length: a4Capacity }, () => null));
    }
    return pages;
  }, [activeMeta.category, a4Capacity, startPosition, expandedCards]);

  const handleToggleItemMode = async (itemKey: string, nextMode: 'SKU' | 'SERIAL') => {
    const target = queue.find((q) => q.key === itemKey);
    if (!target) return;

    if (nextMode === 'SERIAL' && (!target.capturedSerials || target.capturedSerials.length === 0)) {
      setLoadingSerialForKey(itemKey);
      try {
        const res = await resources.productSerialsInspector(target.productId);
        const available = res.serials
          .filter((s) => s.status === 'IN_STOCK' || s.status === 'RETURNED')
          .map((s) => s.serialNumber);
        setQueue((prev) =>
          prev.map((q) =>
            q.key === itemKey
              ? {
                  ...q,
                  mode: available.length > 0 ? 'SERIAL' : 'SKU',
                  capturedSerials: available,
                  copies: available.length > 0 ? available.length : q.copies,
                }
              : q,
          ),
        );
      } catch {
        setQueue((prev) => prev.map((q) => (q.key === itemKey ? { ...q, mode: 'SKU' } : q)));
      } finally {
        setLoadingSerialForKey(null);
      }
      return;
    }

    setQueue((prev) => prev.map((q) => (q.key === itemKey ? { ...q, mode: nextMode } : q)));
  };

  const addableProducts = useMemo(() => {
    const q = addSearch.trim().toLowerCase();
    const list = catalogProducts.filter((p) => !queue.some((item) => item.productId === p.id));
    if (!q) return list.slice(0, 6);
    return list
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode ?? '').toLowerCase().includes(q),
      )
      .slice(0, 6);
  }, [catalogProducts, queue, addSearch]);

  const handlePrint = () => {
    if (expandedCards.length === 0) return;

    const existingStyle = document.getElementById('dharix-label-page-style');
    if (existingStyle) existingStyle.remove();

    const styleEl = document.createElement('style');
    styleEl.id = 'dharix-label-page-style';
    if (activeMeta.category === 'a4') {
      styleEl.textContent = `@media print { @page { size: A4 portrait; margin: 0mm; } }`;
    } else {
      styleEl.textContent = `@media print { @page { size: ${activeMeta.widthMm}mm ${activeMeta.heightMm}mm; margin: 0mm; } }`;
    }
    document.head.appendChild(styleEl);
    document.body.classList.add('dharix-printing-labels');

    const cleanup = () => {
      document.body.classList.remove('dharix-printing-labels');
      const el = document.getElementById('dharix-label-page-style');
      if (el) el.remove();
      window.removeEventListener('afterprint', cleanup);
    };

    window.addEventListener('afterprint', cleanup);
    setTimeout(() => {
      window.print();
    }, 60);
    // Fallback cleanup for browsers that don't fire afterprint reliably
    setTimeout(cleanup, 60000);
  };

  if (!isOpen) return null;

  const printPortal =
    mounted && expandedCards.length > 0
      ? createPortal(
          <div id="dharix-label-print-sheet" className="hidden" aria-hidden="true">
            {activeMeta.category === 'a4' ? (
              a4Pages.map((pageSlots, pageIdx) => (
                <div
                  key={pageIdx}
                  className="dharix-a4-sheet-page bg-white"
                  style={{
                    width: '210mm',
                    height: '297mm',
                    paddingTop: `${prefs.a4MarginTopMm}mm`,
                    paddingLeft: `${prefs.a4MarginLeftMm}mm`,
                    paddingRight: `${prefs.a4MarginLeftMm}mm`,
                    paddingBottom: `${prefs.a4MarginTopMm}mm`,
                    display: 'grid',
                    gridTemplateColumns: `repeat(${activeMeta.cols ?? 3}, 1fr)`,
                    gridTemplateRows: `repeat(${activeMeta.rows ?? 10}, 1fr)`,
                    gap: '2mm',
                  }}
                >
                  {pageSlots.map((slot, slotIdx) => (
                    <div key={slotIdx} className="overflow-hidden">
                      {slot ? (
                        <LabelStickerFace
                          card={slot}
                          format={format}
                          prefs={prefs}
                          storeName={storeName}
                          isPrintMode
                        />
                      ) : null}
                    </div>
                  ))}
                </div>
              ))
            ) : (
              expandedCards.map((card) => (
                <div key={card.id} className="dharix-thermal-label-page">
                  <LabelStickerFace
                    card={card}
                    format={format}
                    prefs={prefs}
                    storeName={storeName}
                    isPrintMode
                  />
                </div>
              ))
            )}
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      {printPortal}
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 sm:p-5 backdrop-blur-xs print:hidden"
        onClick={onClose}
      >
        <div
          className="w-full max-w-6xl max-h-[92vh] flex flex-col rounded-2xl border border-border bg-card shadow-2xl overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Modal Header */}
          <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4 bg-muted/30 shrink-0">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
                <Barcode className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-foreground">{title}</h3>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  High-DPI ISO Code-128 &amp; EAN-13 SVG labels for Thermal Rolls, A4 Die-Cut Sheets, and Retail Shelf Tags
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Close label print studio"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Template Format Bar */}
          <div className="border-b border-border px-5 py-3 bg-card flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex flex-wrap items-center gap-1.5">
              {(Object.keys(LABEL_FORMAT_META) as LabelFormatId[]).map((fmtKey) => {
                const meta = LABEL_FORMAT_META[fmtKey];
                const active = format === fmtKey;
                return (
                  <button
                    key={fmtKey}
                    type="button"
                    onClick={() => {
                      setFormat(fmtKey);
                      setStartPosition(1);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-bold transition-all ${
                      active
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'border border-border bg-background text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {meta.category === 'a4' ? (
                      <Grid className="h-3.5 w-3.5" />
                    ) : meta.category === 'shelf' ? (
                      <Tag className="h-3.5 w-3.5" />
                    ) : (
                      <Barcode className="h-3.5 w-3.5" />
                    )}
                    <span>{meta.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-foreground">
                <input
                  type="checkbox"
                  checked={prefs.showStoreName}
                  onChange={(e) => setPrefs((p) => ({ ...p, showStoreName: e.target.checked }))}
                  className="h-3.5 w-3.5 rounded text-primary"
                />
                <span>Store Name</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-foreground">
                <input
                  type="checkbox"
                  checked={prefs.showPrice}
                  onChange={(e) => setPrefs((p) => ({ ...p, showPrice: e.target.checked }))}
                  className="h-3.5 w-3.5 rounded text-primary"
                />
                <span>Price (Rs.)</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-foreground">
                <input
                  type="checkbox"
                  checked={prefs.showTaxStatus}
                  onChange={(e) => setPrefs((p) => ({ ...p, showTaxStatus: e.target.checked }))}
                  className="h-3.5 w-3.5 rounded text-primary"
                />
                <span>Tax Status</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-foreground">
                <input
                  type="checkbox"
                  checked={prefs.showSerialBarcode}
                  onChange={(e) => setPrefs((p) => ({ ...p, showSerialBarcode: e.target.checked }))}
                  className="h-3.5 w-3.5 rounded text-primary"
                />
                <span>IMEI Barcodes</span>
              </label>
            </div>
          </div>

          {/* Main Split Pane: Left Queue & Calibration | Right Live Print Preview */}
          <div className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-[1.05fr_1fr] divide-y lg:divide-y-0 lg:divide-x divide-border">
            {/* LEFT: PRINT QUEUE */}
            <div className="overflow-y-auto p-4 space-y-4">
              {/* A4 Calibration Controls (only shown for A4 Die-Cut Sheets) */}
              {activeMeta.category === 'a4' && (
                <div className="rounded-xl border border-primary/25 bg-primary/5 p-3 grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                      Start Position # (1–{a4Capacity})
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={a4Capacity}
                      value={startPosition}
                      onWheel={(e) => (e.target as HTMLInputElement).blur()}
                      onChange={(e) =>
                        setStartPosition(
                          Math.max(1, Math.min(a4Capacity, Math.floor(Number(e.target.value) || 1))),
                        )
                      }
                      className="w-full h-8 rounded-lg border border-border bg-background px-2.5 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                      Top Margin (mm)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={40}
                      step={0.5}
                      value={prefs.a4MarginTopMm}
                      onWheel={(e) => (e.target as HTMLInputElement).blur()}
                      onChange={(e) =>
                        setPrefs((p) => ({
                          ...p,
                          a4MarginTopMm: Math.max(0, Math.min(40, Number(e.target.value) || 0)),
                        }))
                      }
                      className="w-full h-8 rounded-lg border border-border bg-background px-2.5 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                      Left Margin (mm)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      step={0.5}
                      value={prefs.a4MarginLeftMm}
                      onWheel={(e) => (e.target as HTMLInputElement).blur()}
                      onChange={(e) =>
                        setPrefs((p) => ({
                          ...p,
                          a4MarginLeftMm: Math.max(0, Math.min(30, Number(e.target.value) || 0)),
                        }))
                      }
                      className="w-full h-8 rounded-lg border border-border bg-background px-2.5 text-xs font-mono"
                    />
                  </div>
                </div>
              )}

              {/* Quick Add from Catalog */}
              {catalogProducts.length > 0 && (
                <div className="rounded-xl border border-border bg-muted/20 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      Add Item to Print Queue
                    </span>
                  </div>
                  <input
                    type="text"
                    value={addSearch}
                    onChange={(e) => setAddSearch(e.target.value)}
                    placeholder="Search catalog product by name, SKU, or barcode..."
                    className="w-full h-8 rounded-lg border border-border bg-background px-2.5 text-xs"
                  />
                  {addableProducts.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {addableProducts.map((prod) => (
                        <button
                          key={prod.id}
                          type="button"
                          onClick={() => {
                            setQueue((prev) => [
                              ...prev,
                              {
                                key: `added-${prod.id}-${Date.now()}`,
                                productId: prod.id,
                                name: prod.name,
                                sku: prod.sku,
                                barcode: prod.barcode,
                                salePrice: Number(prod.salePrice),
                                unit: prod.unit,
                                taxRate: Number(prod.taxRate ?? 0),
                                requiresSerial: Boolean(prod.requiresSerial || prod.trackSerials),
                                serialLabel: prod.serialLabel || 'IMEI',
                                capturedSerials: (prod.serials ?? [])
                                  .filter((s) => s.status === 'IN_STOCK' || s.status === 'RETURNED')
                                  .map((s) => s.serialNumber),
                                mode: 'SKU',
                                copies: 1,
                              },
                            ]);
                            setAddSearch('');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-semibold text-foreground hover:border-primary hover:bg-primary/5"
                        >
                          <Plus className="h-3 w-3 text-primary" />
                          <span className="truncate max-w-[160px]">{prod.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Queue Table */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black uppercase tracking-wider text-muted-foreground">
                    Print Queue ({queue.length} item{queue.length === 1 ? '' : 's'} · {expandedCards.length} label
                    {expandedCards.length === 1 ? '' : 's'})
                  </h4>
                </div>

                {queue.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                    Queue is empty. Add products above to preview and print labels.
                  </div>
                ) : (
                  queue.map((item) => {
                    const isSerialCapable = Boolean(
                      item.requiresSerial || (item.capturedSerials && item.capturedSerials.length > 0),
                    );
                    const labelType = item.serialLabel || 'IMEI';

                    return (
                      <div
                        key={item.key}
                        className="rounded-xl border border-border bg-background p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-foreground truncate">{item.name}</p>
                            <p className="text-[10px] font-mono text-muted-foreground">
                              {item.barcode || item.sku} · Rs. {item.salePrice.toLocaleString()}
                              {item.taxRate ? ` · ${item.taxRate}% GST` : ' · Exempt'}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {item.mode === 'SKU' ? (
                              <div className="flex items-center gap-1">
                                <span className="text-[10px] font-bold text-muted-foreground">Copies</span>
                                <input
                                  type="number"
                                  min={1}
                                  max={500}
                                  value={item.copies}
                                  onWheel={(e) => (e.target as HTMLInputElement).blur()}
                                  onChange={(e) => {
                                    const next = Math.max(1, Math.min(500, Math.floor(Number(e.target.value) || 1)));
                                    setQueue((prev) =>
                                      prev.map((q) => (q.key === item.key ? { ...q, copies: next } : q)),
                                    );
                                  }}
                                  className="w-16 h-7 rounded-lg border border-border bg-card px-2 text-xs font-bold text-center"
                                />
                              </div>
                            ) : (
                              <span className="rounded-lg bg-blue-500/10 border border-blue-500/20 px-2 py-1 text-[10px] font-black text-blue-700 dark:text-blue-400">
                                {item.capturedSerials?.length ?? 0} {labelType} Labels
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => setQueue((prev) => prev.filter((q) => q.key !== item.key))}
                              className="h-7 w-7 flex items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                              aria-label={`Remove ${item.name}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {isSerialCapable && (
                          <div className="pt-1.5 border-t border-border/60 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-muted-foreground">
                                <Cpu className="h-3 w-3 text-primary" />
                                Barcode Mode:
                              </span>
                              <div className="inline-flex rounded-lg border border-border bg-card p-0.5 text-[10px] font-bold">
                                <button
                                  type="button"
                                  onClick={() => handleToggleItemMode(item.key, 'SKU')}
                                  className={`rounded-md px-2 py-0.5 transition-colors ${
                                    item.mode === 'SKU'
                                      ? 'bg-primary text-primary-foreground'
                                      : 'text-muted-foreground hover:text-foreground'
                                  }`}
                                >
                                  Item SKU Barcode
                                </button>
                                <button
                                  type="button"
                                  disabled={loadingSerialForKey === item.key}
                                  onClick={() => handleToggleItemMode(item.key, 'SERIAL')}
                                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 transition-colors ${
                                    item.mode === 'SERIAL'
                                      ? 'bg-blue-600 text-white'
                                      : 'text-muted-foreground hover:text-foreground'
                                  }`}
                                >
                                  {loadingSerialForKey === item.key && (
                                    <RefreshCw className="h-2.5 w-2.5 animate-spin" />
                                  )}
                                  <span>Individual {labelType}s</span>
                                </button>
                              </div>
                            </div>

                            {item.mode === 'SERIAL' && (item.capturedSerials?.length ?? 0) > 0 && (
                              <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto">
                                {(item.capturedSerials ?? []).map((sn) => (
                                  <span
                                    key={sn}
                                    className="inline-flex items-center gap-1 rounded border border-blue-500/20 bg-blue-500/5 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-foreground"
                                  >
                                    <span>{sn}</span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setQueue((prev) =>
                                          prev.map((q) =>
                                            q.key === item.key
                                              ? {
                                                  ...q,
                                                  capturedSerials: (q.capturedSerials ?? []).filter(
                                                    (x) => x !== sn,
                                                  ),
                                                }
                                              : q,
                                          ),
                                        )
                                      }
                                      className="text-muted-foreground hover:text-destructive"
                                    >
                                      <X className="h-2.5 w-2.5" />
                                    </button>
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* RIGHT: LIVE VISUAL PRINT PREVIEW */}
            <div className="overflow-y-auto bg-muted/30 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-black uppercase tracking-wider text-foreground">
                    Live Print Preview · {activeMeta.label}
                  </h4>
                  <p className="text-[10px] text-muted-foreground">{activeMeta.description}</p>
                </div>
                <span className="rounded-full border border-border bg-card px-2.5 py-0.5 text-[10px] font-bold text-foreground">
                  {activeMeta.category === 'a4'
                    ? `${a4Pages.length} A4 Sheet${a4Pages.length === 1 ? '' : 's'}`
                    : `${expandedCards.length} Label${expandedCards.length === 1 ? '' : 's'}`}
                </span>
              </div>

              {expandedCards.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center text-xs text-muted-foreground">
                  No labels queued for preview.
                </div>
              ) : activeMeta.category === 'a4' ? (
                <div className="rounded-xl border border-border bg-white p-3 shadow-sm">
                  <div className="mb-2 flex items-center justify-between text-[10px] font-bold text-slate-500">
                    <span>
                      Sheet 1 Preview ({activeMeta.cols}×{activeMeta.rows} · Start Pos #{startPosition})
                    </span>
                    <span>
                      Margins: T {prefs.a4MarginTopMm}mm / L {prefs.a4MarginLeftMm}mm
                    </span>
                  </div>
                  <div
                    className="grid gap-1.5"
                    style={{
                      gridTemplateColumns: `repeat(${activeMeta.cols ?? 3}, minmax(0, 1fr))`,
                    }}
                  >
                    {(a4Pages[0] ?? []).slice(0, activeMeta.cols === 4 ? 16 : 12).map((slot, idx) => (
                      <div key={idx} className="min-h-[82px]">
                        {slot ? (
                          <LabelStickerFace
                            card={slot}
                            format={format}
                            prefs={prefs}
                            storeName={storeName}
                          />
                        ) : (
                          <div className="h-full min-h-[82px] rounded border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center text-[9px] font-semibold text-slate-400">
                            Skipped #{idx + 1}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  {(a4Pages[0]?.length ?? 0) > (activeMeta.cols === 4 ? 16 : 12) && (
                    <p className="mt-2 text-center text-[10px] text-slate-500">
                      Showing top rows of Sheet 1 — all {expandedCards.length} label(s) across {a4Pages.length}{' '}
                      sheet(s) will print at exact 210×297mm A4 scale.
                    </p>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap gap-3 justify-center sm:justify-start">
                  {expandedCards.slice(0, 12).map((card) => (
                    <div key={card.id} className="shadow-xs rounded-sm overflow-hidden">
                      <LabelStickerFace
                        card={card}
                        format={format}
                        prefs={prefs}
                        storeName={storeName}
                      />
                    </div>
                  ))}
                  {expandedCards.length > 12 && (
                    <p className="w-full text-[11px] font-semibold text-muted-foreground">
                      + {expandedCards.length - 12} more label(s) queued — all {expandedCards.length} will print.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Modal Footer */}
          <div className="border-t border-border px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-muted/20 shrink-0">
            <span className="text-[11px] text-muted-foreground">
              Isolated print mode: ONLY the label sheet prints — sidebar, header &amp; dialogs are excluded.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-border bg-card px-4 py-2 text-xs font-bold text-muted-foreground hover:text-foreground"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={expandedCards.length === 0}
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-45"
              >
                <Printer className="h-4 w-4" />
                <span>
                  Print {expandedCards.length} Label{expandedCards.length === 1 ? '' : 's'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
