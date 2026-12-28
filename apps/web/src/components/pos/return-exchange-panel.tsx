'use client';

import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  PackageCheck,
  RotateCcw,
  Search,
  Smartphone,
  User,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { resources, type ReturnLookupItem, type ReturnLookupSale } from '@/lib/resources';

export type PreparedReturnDraft = {
  sale: ReturnLookupSale;
  returnReason: 'DEFECTIVE' | 'WRONG_ITEM' | 'CUSTOMER_CHANGED_MIND' | 'WARRANTY_CLAIM' | 'OTHER';
  refundMethod: 'CASH' | 'CARD' | 'EASYPAISA' | 'JAZZCASH' | 'KHATA_CREDIT';
  notes: string;
  selectedLines: Array<{
    item: ReturnLookupItem;
    quantityReturned: number;
    serialNumbers: string[];
    restockCondition: 'RESELLABLE' | 'DAMAGED_DEFECTIVE';
    lineRefundTotal: number;
    lineTaxRefunded: number;
    lineDiscountDeducted: number;
  }>;
  totalRefundCredit: number;
  totalTaxRefunded: number;
  totalDiscountDeducted: number;
};

type ReturnExchangePanelProps = {
  initialQuery?: string;
  isSubmitting: boolean;
  onExitReturnMode: () => void;
  onProcessRefundOnly: (draft: PreparedReturnDraft) => void;
  onStartExchange: (draft: PreparedReturnDraft) => void;
};

type LineSelectionState = {
  checked: boolean;
  quantity: number;
  serialNumbers: string[];
  restockCondition: 'RESELLABLE' | 'DAMAGED_DEFECTIVE';
};

function mapOriginalPaymentToRefundMethod(
  method: string,
  hasCustomer: boolean,
): 'CASH' | 'CARD' | 'EASYPAISA' | 'JAZZCASH' | 'KHATA_CREDIT' {
  const m = (method || '').toLowerCase();
  if (m === 'credit' && hasCustomer) return 'KHATA_CREDIT';
  if (m === 'easypaisa') return 'EASYPAISA';
  if (m === 'jazzcash') return 'JAZZCASH';
  if (m === 'card') return 'CARD';
  return 'CASH';
}

export function ReturnExchangePanel({
  initialQuery = '',
  isSubmitting,
  onExitReturnMode,
  onProcessRefundOnly,
  onStartExchange,
}: ReturnExchangePanelProps) {
  const searchRef = useRef<HTMLInputElement>(null);
  const [queryText, setQueryText] = useState(initialQuery);
  const [selectedSaleId, setSelectedSaleId] = useState<string | null>(null);
  const [selections, setSelections] = useState<Record<string, LineSelectionState>>({});
  const [returnReason, setReturnReason] =
    useState<PreparedReturnDraft['returnReason']>('CUSTOMER_CHANGED_MIND');
  const [refundMethod, setRefundMethod] =
    useState<PreparedReturnDraft['refundMethod']>('CASH');
  const [notes, setNotes] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [serialScanDrafts, setSerialScanDrafts] = useState<Record<string, string>>({});
  const [serialScanErrors, setSerialScanErrors] = useState<Record<string, string | null>>({});

  useEffect(() => {
    if (initialQuery) {
      setQueryText(initialQuery);
    }
    setTimeout(() => searchRef.current?.focus(), 40);
  }, [initialQuery]);

  const lookupQuery = useQuery({
    queryKey: ['return-lookup', queryText],
    queryFn: () => resources.lookupReturnInvoices(queryText),
  });

  const invoices = useMemo(() => lookupQuery.data ?? [], [lookupQuery.data]);

  const selectedSale = useMemo(() => {
    if (selectedSaleId) {
      const found = invoices.find((inv) => inv.id === selectedSaleId);
      if (found) return found;
    }
    // Auto-select if searching by exact invoice/IMEI and 1 strong match returns
    if (queryText.trim() && invoices.length === 1) {
      return invoices[0];
    }
    return null;
  }, [invoices, selectedSaleId, queryText]);

  // Initialize per-item selections whenever a new invoice is picked
  useEffect(() => {
    if (!selectedSale) {
      setSelections({});
      return;
    }
    const next: Record<string, LineSelectionState> = {};
    for (const item of selectedSale.items) {
      if (item.remainingReturnable <= 0) continue;
      const preChecked = Boolean(item.isMatchedBySerial);
      const matchedSerial =
        preChecked && queryText.trim()
          ? item.returnableSerials.find((sn) => sn.toLowerCase().includes(queryText.trim().toLowerCase()))
          : undefined;
      next[item.id] = {
        checked: preChecked,
        quantity: 1,
        serialNumbers: matchedSerial
          ? [matchedSerial]
          : item.returnableSerials.length === 1 && preChecked
            ? [item.returnableSerials[0]!]
            : [],
        restockCondition: 'RESELLABLE',
      };
    }
    setSelections(next);
    setRefundMethod(mapOriginalPaymentToRefundMethod(selectedSale.paymentMethod, Boolean(selectedSale.customer)));
    setValidationError(null);
  }, [selectedSale, queryText]);

  const summary = useMemo(() => {
    if (!selectedSale) {
      return { lines: [], totalRefundCredit: 0, totalTaxRefunded: 0, totalDiscountDeducted: 0 };
    }
    const lines: PreparedReturnDraft['selectedLines'] = [];
    let totalRefundCredit = 0;
    let totalTaxRefunded = 0;
    let totalDiscountDeducted = 0;

    for (const item of selectedSale.items) {
      const sel = selections[item.id];
      if (!sel?.checked || item.remainingReturnable <= 0) continue;
      const qty = Math.min(item.remainingReturnable, Math.max(1, sel.quantity));
      const lineRefundTotal = Math.round(item.proportionalNetUnitPrice * qty * 100) / 100;
      const lineTaxRefunded = Math.round(item.proportionalUnitTax * qty * 100) / 100;
      const lineDiscountDeducted = Math.round(item.proportionalUnitDiscount * qty * 100) / 100;

      totalRefundCredit += lineRefundTotal;
      totalTaxRefunded += lineTaxRefunded;
      totalDiscountDeducted += lineDiscountDeducted;
      lines.push({
        item,
        quantityReturned: qty,
        serialNumbers: sel.serialNumbers,
        restockCondition: sel.restockCondition,
        lineRefundTotal,
        lineTaxRefunded,
        lineDiscountDeducted,
      });
    }

    return {
      lines,
      totalRefundCredit: Math.round(totalRefundCredit * 100) / 100,
      totalTaxRefunded: Math.round(totalTaxRefunded * 100) / 100,
      totalDiscountDeducted: Math.round(totalDiscountDeducted * 100) / 100,
    };
  }, [selectedSale, selections]);

  const buildValidatedDraft = (): PreparedReturnDraft | null => {
    if (!selectedSale) {
      setValidationError('Select an invoice to process a return or exchange.');
      return null;
    }
    if (summary.lines.length === 0) {
      setValidationError('Check at least one returnable item from the invoice.');
      return null;
    }
    for (const line of summary.lines) {
      if (line.item.originalSerials.length > 0) {
        if (line.serialNumbers.length !== line.quantityReturned) {
          setValidationError(
            `Select/verify all ${line.quantityReturned} exact ${line.item.serialLabel}(s) for "${line.item.productName}" before continuing.`,
          );
          return null;
        }
        const validSet = new Set(line.item.returnableSerials.map((s) => s.toLowerCase()));
        for (const sn of line.serialNumbers) {
          if (!validSet.has(sn.toLowerCase())) {
            setValidationError(
              `IMEI/Serial "${sn}" does not match the original invoice for "${line.item.productName}".`,
            );
            return null;
          }
        }
      }
    }
    setValidationError(null);
    return {
      sale: selectedSale,
      returnReason,
      refundMethod,
      notes,
      selectedLines: summary.lines,
      totalRefundCredit: summary.totalRefundCredit,
      totalTaxRefunded: summary.totalTaxRefunded,
      totalDiscountDeducted: summary.totalDiscountDeducted,
    };
  };

  const toggleSelectAll = () => {
    if (!selectedSale) return;
    const eligible = selectedSale.items.filter((i) => i.remainingReturnable > 0);
    const allChecked = eligible.every((i) => selections[i.id]?.checked);
    const next: Record<string, LineSelectionState> = { ...selections };
    for (const item of eligible) {
      next[item.id] = {
        checked: !allChecked,
        quantity: item.remainingReturnable,
        serialNumbers: !allChecked ? item.returnableSerials.slice(0, item.remainingReturnable) : [],
        restockCondition: next[item.id]?.restockCondition ?? 'RESELLABLE',
      };
    }
    setSelections(next);
  };

  return (
    <div className="rounded-2xl border border-amber-500/40 bg-card p-5 shadow-sm space-y-4">
      {/* Return Mode Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div>
          <h3 className="text-sm font-black text-foreground flex items-center gap-2">
            <RotateCcw className="h-4 w-4 text-amber-500" />
            <span>Return &amp; Same-Transaction Exchange</span>
          </h3>
          <p className="text-xs text-muted-foreground">
            Scan Receipt #, IMEI / Serial #, or search by Customer Phone / Name to locate the original purchase.
          </p>
        </div>
        <button
          type="button"
          onClick={onExitReturnMode}
          className="rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-bold text-muted-foreground hover:text-foreground"
        >
          ← Back to Sale Mode
        </button>
      </div>

      {/* Unified Smart Lookup Bar */}
      <div className="relative">
        <input
          ref={searchRef}
          value={queryText}
          onChange={(e) => {
            setQueryText(e.target.value);
            setSelectedSaleId(null);
          }}
          placeholder="Scan Invoice # (SALE-...), IMEI / Serial #, or Customer Phone / Name..."
          className="w-full h-11 rounded-xl border border-border bg-background pl-10 pr-4 text-xs sm:text-sm font-mono focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 outline-none"
        />
        <Search className="h-4 w-4 text-muted-foreground absolute left-3.5 top-3.5" />
      </div>

      {/* Invoice Picker (when no invoice locked yet or multiple matches) */}
      {!selectedSale ? (
        <div className="space-y-2 max-h-[54vh] overflow-y-auto pr-1">
          {lookupQuery.isLoading ? (
            <p className="py-8 text-center text-xs text-muted-foreground">Searching invoices, serials &amp; phones...</p>
          ) : invoices.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              No matching invoices found for &quot;{queryText}&quot;.
            </p>
          ) : (
            invoices.map((inv) => (
              <button
                key={inv.id}
                type="button"
                onClick={() => setSelectedSaleId(inv.id)}
                className="w-full text-left flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/20 hover:border-amber-500/60 hover:bg-amber-500/5 p-3 text-xs transition-all"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-black text-foreground">{inv.saleNumber}</span>
                    <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-bold uppercase text-muted-foreground">
                      {inv.status}
                    </span>
                    {inv.matchedSerial && (
                      <span className="inline-flex items-center gap-1 rounded bg-blue-500/15 px-1.5 py-0.5 font-mono text-xs font-bold text-blue-700 dark:text-blue-300">
                        <Smartphone className="h-2.5 w-2.5" />
                        <span>IMEI Match: {inv.matchedSerial}</span>
                      </span>
                    )}
                  </div>
                  <p className="text-[13px] text-muted-foreground">
                    {inv.customer ? `${inv.customer.name} (${inv.customer.phone || 'No phone'})` : 'Walk-in Customer'} ·{' '}
                    {new Date(inv.createdAt).toLocaleString()} · {inv.store?.name ?? 'Main Branch'}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono font-black text-foreground">Rs. {inv.total.toLocaleString()}</p>
                  <p className="text-xs text-muted-foreground uppercase">{inv.paymentMethod}</p>
                </div>
              </button>
            ))
          )}
        </div>
      ) : (
        /* Selected Invoice Return / Exchange Workbench */
        <div className="space-y-4">
          {/* Purchase Details Summary Strip */}
          <div className="rounded-xl border border-border bg-muted/30 p-3.5 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono font-black text-sm text-foreground">{selectedSale.saleNumber}</span>
                <span className="rounded bg-muted px-2 py-0.5 text-xs font-bold uppercase">
                  {selectedSale.status}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSaleId(null)}
                className="text-[13px] font-bold text-primary hover:underline"
              >
                Change Invoice
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[13px] text-muted-foreground pt-1 border-t border-border/60">
              <div>
                <span className="block text-xs uppercase font-bold">Date</span>
                <span className="text-foreground font-semibold">
                  {new Date(selectedSale.createdAt).toLocaleDateString()}
                </span>
              </div>
              <div>
                <span className="block text-xs uppercase font-bold">Branch / Cashier</span>
                <span className="text-foreground font-semibold">
                  {selectedSale.store?.name ?? 'Main'} · {selectedSale.cashier?.name ?? 'Counter'}
                </span>
              </div>
              <div>
                <span className="block text-xs uppercase font-bold">Customer / Khata</span>
                <span className="text-foreground font-semibold inline-flex items-center gap-1">
                  <User className="h-3 w-3" />
                  {selectedSale.customer ? selectedSale.customer.name : 'Walk-in'}
                </span>
              </div>
              <div>
                <span className="block text-xs uppercase font-bold">Paid ({selectedSale.paymentMethod})</span>
                <span className="font-mono text-foreground font-bold">
                  Rs. {selectedSale.total.toLocaleString()}
                  {selectedSale.discount > 0 ? ` (Disc -${selectedSale.discount})` : ''}
                </span>
              </div>
            </div>
          </div>

          {/* Eligible Line Items Selection */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-foreground">Select Items to Return or Exchange</span>
              {selectedSale.hasReturnableItems && (
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  className="text-[13px] font-bold text-primary hover:underline"
                >
                  Select / Deselect All
                </button>
              )}
            </div>

            {!selectedSale.hasReturnableItems ? (
              <p className="rounded-xl border border-border bg-muted/20 p-4 text-center text-xs text-muted-foreground">
                All units on this invoice have already been returned.
              </p>
            ) : (
              <div className="space-y-2 max-h-[34vh] overflow-y-auto pr-1">
                {selectedSale.items.map((item) => {
                  const sel = selections[item.id];
                  const disabled = item.remainingReturnable <= 0;

                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-3 text-xs space-y-2 transition-colors ${
                        item.isMatchedBySerial
                          ? 'border-blue-500 bg-blue-500/5'
                          : sel?.checked
                            ? 'border-amber-500/60 bg-amber-500/5'
                            : 'border-border bg-background'
                      } ${disabled ? 'opacity-50' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <label className="flex items-start gap-2.5 cursor-pointer min-w-0 flex-1">
                          <input
                            type="checkbox"
                            disabled={disabled}
                            checked={Boolean(sel?.checked)}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setSelections((prev) => ({
                                ...prev,
                                [item.id]: {
                                  checked,
                                  quantity: prev[item.id]?.quantity ?? 1,
                                  serialNumbers:
                                    checked && item.returnableSerials.length === 1
                                      ? [item.returnableSerials[0]!]
                                      : prev[item.id]?.serialNumbers ?? [],
                                  restockCondition: prev[item.id]?.restockCondition ?? 'RESELLABLE',
                                },
                              }));
                            }}
                            className="mt-0.5 h-4 w-4 rounded text-amber-500"
                          />
                          <div className="min-w-0">
                            <p className="font-bold text-foreground truncate">{item.productName}</p>
                            <p className="text-[13px] text-muted-foreground">
                              Purchased: {item.quantity} · Returned: {item.quantityReturned} · Eligible:{' '}
                              <span className="font-bold text-foreground">{item.remainingReturnable}</span> · Net
                              Refund/unit:{' '}
                              <span className="font-mono font-bold text-foreground">
                                Rs. {item.proportionalNetUnitPrice.toLocaleString()}
                              </span>
                            </p>
                          </div>
                        </label>

                        {sel?.checked && !disabled && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-xs text-muted-foreground">Qty:</span>
                            <input
                              type="number"
                              min={1}
                              max={item.remainingReturnable}
                              value={sel.quantity}
                              onChange={(e) => {
                                const nextQty = Math.min(
                                  item.remainingReturnable,
                                  Math.max(1, Number(e.target.value || 1)),
                                );
                                setSelections((prev) => ({
                                  ...prev,
                                  [item.id]: {
                                    ...prev[item.id]!,
                                    quantity: nextQty,
                                    serialNumbers: prev[item.id]!.serialNumbers.slice(0, nextQty),
                                  },
                                }));
                              }}
                              className="h-7 w-14 rounded-lg border border-border bg-card px-2 text-center font-mono text-xs font-bold"
                            />
                          </div>
                        )}
                      </div>

                      {sel?.checked && !disabled && (
                        <div className="pt-2 border-t border-border/60 space-y-2">
                          {/* Per-item Condition Toggle */}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold uppercase text-muted-foreground">
                              Item Condition:
                            </span>
                            <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs font-bold">
                              <button
                                type="button"
                                onClick={() =>
                                  setSelections((prev) => ({
                                    ...prev,
                                    [item.id]: { ...prev[item.id]!, restockCondition: 'RESELLABLE' },
                                  }))
                                }
                                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 transition-colors ${
                                  sel.restockCondition === 'RESELLABLE'
                                    ? 'bg-emerald-600 text-white'
                                    : 'text-muted-foreground hover:text-foreground'
                                }`}
                              >
                                <PackageCheck className="h-3 w-3" />
                                <span>Restock (Good)</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setSelections((prev) => ({
                                    ...prev,
                                    [item.id]: { ...prev[item.id]!, restockCondition: 'DAMAGED_DEFECTIVE' },
                                  }))
                                }
                                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 transition-colors ${
                                  sel.restockCondition === 'DAMAGED_DEFECTIVE'
                                    ? 'bg-destructive text-white'
                                    : 'text-muted-foreground hover:text-foreground'
                                }`}
                              >
                                <AlertTriangle className="h-3 w-3" />
                                <span>Damaged / Defective</span>
                              </button>
                            </div>
                          </div>

                          {/* Exact IMEI / Serial Verification for Serialized Items */}
                          {item.originalSerials.length > 0 && (
                            <div className="space-y-1.5">
                              <p className="text-xs font-bold text-blue-600 dark:text-blue-400 flex items-center gap-1">
                                <Smartphone className="h-3 w-3" />
                                <span>
                                  Verify Exact {item.serialLabel} ({sel.serialNumbers.length}/{sel.quantity} matched)
                                </span>
                              </p>
                              <div className="flex flex-wrap gap-1">
                                {item.returnableSerials.map((sn) => {
                                  const picked = sel.serialNumbers.includes(sn);
                                  return (
                                    <button
                                      key={sn}
                                      type="button"
                                      onClick={() => {
                                        setSerialScanErrors((prev) => ({ ...prev, [item.id]: null }));
                                        setSelections((prev) => {
                                          const cur = prev[item.id]!;
                                          const nextSerials = picked
                                            ? cur.serialNumbers.filter((s) => s !== sn)
                                            : [...cur.serialNumbers, sn].slice(0, cur.quantity);
                                          return {
                                            ...prev,
                                            [item.id]: { ...cur, serialNumbers: nextSerials },
                                          };
                                        });
                                      }}
                                      className={`rounded-md border px-2 py-0.5 font-mono text-xs transition-colors ${
                                        picked
                                          ? 'border-blue-600 bg-blue-600 text-white font-bold'
                                          : 'border-border bg-card text-foreground hover:border-blue-500'
                                      }`}
                                    >
                                      {picked ? '✓ ' : ''}
                                      {sn}
                                    </button>
                                  );
                                })}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={serialScanDrafts[item.id] ?? ''}
                                  onChange={(e) => {
                                    setSerialScanDrafts((prev) => ({ ...prev, [item.id]: e.target.value }));
                                    setSerialScanErrors((prev) => ({ ...prev, [item.id]: null }));
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key !== 'Enter') return;
                                    e.preventDefault();
                                    const scanned = (serialScanDrafts[item.id] ?? '').trim();
                                    if (!scanned) return;
                                    const exactMatch = item.returnableSerials.find(
                                      (s) => s.toLowerCase() === scanned.toLowerCase(),
                                    );
                                    if (!exactMatch) {
                                      setSerialScanErrors((prev) => ({
                                        ...prev,
                                        [item.id]: `Mismatched ${item.serialLabel} "${scanned}" — does not belong to this invoice.`,
                                      }));
                                      return;
                                    }
                                    setSelections((prev) => {
                                      const cur = prev[item.id]!;
                                      const nextSerials = cur.serialNumbers.includes(exactMatch)
                                        ? cur.serialNumbers
                                        : [...cur.serialNumbers, exactMatch].slice(0, cur.quantity);
                                      return { ...prev, [item.id]: { ...cur, serialNumbers: nextSerials } };
                                    });
                                    setSerialScanDrafts((prev) => ({ ...prev, [item.id]: '' }));
                                    setSerialScanErrors((prev) => ({ ...prev, [item.id]: null }));
                                  }}
                                  placeholder={`Scan or type ${item.serialLabel} & press Enter to verify...`}
                                  className="h-7 flex-1 rounded-lg border border-border bg-card px-2 font-mono text-xs"
                                />
                              </div>
                              {serialScanErrors[item.id] && (
                                <p className="text-xs font-bold text-destructive">
                                  {serialScanErrors[item.id]}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Reason, Refund Method, Notes & Proportional Math */}
          {summary.lines.length > 0 && (
            <div className="space-y-3 border-t border-border pt-3">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="text-[13px] font-bold text-foreground">
                  Return Reason
                  <select
                    value={returnReason}
                    onChange={(e) => setReturnReason(e.target.value as PreparedReturnDraft['returnReason'])}
                    className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-2.5 text-xs"
                  >
                    <option value="DEFECTIVE">Defective / Faulty</option>
                    <option value="WRONG_ITEM">Wrong Item Supplied</option>
                    <option value="CUSTOMER_CHANGED_MIND">Customer Changed Mind</option>
                    <option value="WARRANTY_CLAIM">Warranty Claim</option>
                    <option value="OTHER">Other</option>
                  </select>
                </label>

                <label className="text-[13px] font-bold text-foreground">
                  Refund Method
                  <select
                    value={refundMethod}
                    onChange={(e) => setRefundMethod(e.target.value as PreparedReturnDraft['refundMethod'])}
                    className="mt-1 block w-full h-9 rounded-xl border border-border bg-background px-2.5 text-xs"
                  >
                    <option value="CASH">Cash (Deducts from Active Shift Drawer)</option>
                    <option value="EASYPAISA">EasyPaisa Transfer</option>
                    <option value="JAZZCASH">JazzCash Transfer</option>
                    <option value="CARD">Card Reversal</option>
                    {selectedSale.customer && (
                      <option value="KHATA_CREDIT">Khata Credit Adjustment ({selectedSale.customer.name})</option>
                    )}
                  </select>
                </label>
              </div>

              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional notes (e.g. box opened, warranty seal checked)..."
                className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs"
              />

              {/* Proportional Refund Breakdown */}
              <div className="rounded-xl border border-border bg-muted/40 p-3 space-y-1 text-xs">
                {summary.totalDiscountDeducted > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Proportional Cart Discount Deducted</span>
                    <span className="font-mono">-Rs. {summary.totalDiscountDeducted.toLocaleString()}</span>
                  </div>
                )}
                {summary.totalTaxRefunded > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Proportional GST Refunded</span>
                    <span className="font-mono">+Rs. {summary.totalTaxRefunded.toLocaleString()}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-black pt-1 border-t border-border">
                  <span>Net Refundable Credit</span>
                  <span className="font-mono text-amber-600 dark:text-amber-400">
                    Rs. {summary.totalRefundCredit.toLocaleString()}
                  </span>
                </div>
              </div>

              {validationError && (
                <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">
                  {validationError}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    const draft = buildValidatedDraft();
                    if (draft) onProcessRefundOnly(draft);
                  }}
                  className="h-10 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-sm disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{isSubmitting ? 'Processing...' : 'Process Refund Only'}</span>
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    const draft = buildValidatedDraft();
                    if (draft) onStartExchange(draft);
                  }}
                  className="h-10 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs shadow-sm disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                >
                  <ArrowLeftRight className="h-4 w-4" />
                  <span>Exchange for New Item(s) →</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
