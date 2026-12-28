'use client';

import { Printer, X } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '@/contexts/auth-context';
import type { StockTransferRecord } from '@/lib/resources';

export function TransferGatePassModal({
  transfer,
  onClose,
}: {
  transfer: StockTransferRecord | null;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const [format, setFormat] = useState<'A4' | '80mm'>('A4');

  if (!transfer) return null;

  const companyName = user?.activeBusinessName || 'DHARIX RETAIL';
  const primaryColor = user?.activeStore?.primaryColor || '#11284B';
  const fromName = transfer.fromStore.displayName || transfer.fromStore.name;
  const toName = transfer.toStore.displayName || transfer.toStore.name;

  const handlePrint = () => {
    const win = window.open('', '_blank', format === '80mm' ? 'width=420,height=720' : 'width=980,height=780');
    if (!win) {
      window.print();
      return;
    }

    const isThermal = format === '80mm';
    const itemsHtml = transfer.items
      .map((item, idx) => {
        const serialsBlock =
          item.dispatchedSerials.length > 0
            ? `<div class="imei">IMEI / Serials (${item.dispatchedSerials.length}): ${item.dispatchedSerials.join(', ')}</div>`
            : '';
        return isThermal
          ? `<div class="t-item">
               <div class="t-row"><strong>${idx + 1}. ${item.product.name}</strong><span>${item.dispatchedQty} ${item.product.unit}</span></div>
               <div class="t-sub">SKU: ${item.product.sku} · Cost: Rs. ${item.unitCost.toLocaleString()}</div>
               ${serialsBlock}
             </div>`
          : `<tr>
               <td>${idx + 1}</td>
               <td><strong>${item.product.name}</strong><div class="sub">SKU: ${item.product.sku}</div>${serialsBlock}</td>
               <td style="text-align:center;font-weight:800">${item.dispatchedQty} ${item.product.unit}</td>
               <td style="text-align:right">Rs. ${item.unitCost.toLocaleString()}</td>
               <td style="text-align:right;font-weight:800">Rs. ${(item.dispatchedQty * item.unitCost).toLocaleString()}</td>
             </tr>`;
      })
      .join('');

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Gate Pass ${transfer.transferNumber}</title>
  <style>
    @page { size: ${isThermal ? '80mm auto' : 'A4 portrait'}; margin: ${isThermal ? '4mm' : '14mm'}; }
    * { box-sizing: border-box; font-family: ${isThermal ? 'monospace' : '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'}; }
    body { margin: 0; color: #0f172a; font-size: ${isThermal ? '11px' : '12px'}; }
    .hdr { border-bottom: 2px solid ${primaryColor}; padding-bottom: 10px; margin-bottom: 12px; display: ${isThermal ? 'block' : 'flex'}; justify-content: space-between; text-align: ${isThermal ? 'center' : 'left'}; }
    .brand { font-size: ${isThermal ? '14px' : '18px'}; font-weight: 900; color: ${primaryColor}; text-transform: uppercase; }
    .badge { display: inline-block; background: ${primaryColor}; color: #fff; padding: 3px 8px; border-radius: 5px; font-weight: 800; font-size: 10px; letter-spacing: .5px; margin-top: 4px; }
    .grid { display: grid; grid-template-columns: ${isThermal ? '1fr' : '1fr 1fr'}; gap: 8px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; margin-bottom: 12px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    th { background: ${primaryColor}; color: #fff; font-size: 10px; text-transform: uppercase; padding: 7px 8px; text-align: left; }
    td { border: 1px solid #e2e8f0; padding: 7px 8px; vertical-align: top; }
    .sub { font-size: 10px; color: #64748b; }
    .imei { margin-top: 4px; background: #fffbeb; border: 1px solid #f59e0b; border-radius: 4px; padding: 3px 6px; font-family: monospace; font-size: 10px; font-weight: 700; color: #78350f; }
    .t-item { border-bottom: 1px dashed #94a3b8; padding: 6px 0; }
    .t-row { display: flex; justify-content: space-between; gap: 6px; }
    .t-sub { font-size: 9px; color: #475569; }
    .total { border-top: 2px solid #0f172a; padding-top: 8px; display: flex; justify-content: space-between; font-weight: 900; font-size: ${isThermal ? '12px' : '14px'}; margin-bottom: 24px; }
    .sigs { display: grid; grid-template-columns: ${isThermal ? '1fr' : '1fr 1fr 1fr'}; gap: 20px; margin-top: 28px; text-align: center; font-size: 10px; color: #475569; }
    .sig-line { border-top: 1px solid #64748b; padding-top: 5px; }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <div class="brand">${companyName}</div>
      <div class="badge">INTER-BRANCH DISPATCH GATE PASS / CHALLAN</div>
    </div>
    <div style="text-align:${isThermal ? 'center' : 'right'};margin-top:${isThermal ? '6px' : '0'}">
      <div style="font-family:monospace;font-size:14px;font-weight:900">${transfer.transferNumber}</div>
      <div class="sub">Status: ${transfer.status}</div>
      <div class="sub">Date: ${new Date(transfer.dispatchedAt || transfer.createdAt).toLocaleString()}</div>
    </div>
  </div>

  <div class="grid">
    <div>
      <div class="sub">FROM (SOURCE BRANCH)</div>
      <strong>${fromName} (${transfer.fromStore.city})</strong>
      ${transfer.fromStore.address ? `<div class="sub">${transfer.fromStore.address}</div>` : ''}
      ${transfer.fromStore.phone ? `<div class="sub">Tel: ${transfer.fromStore.phone}</div>` : ''}
    </div>
    <div>
      <div class="sub">TO (DESTINATION BRANCH)</div>
      <strong>${toName} (${transfer.toStore.city})</strong>
      ${transfer.toStore.address ? `<div class="sub">${transfer.toStore.address}</div>` : ''}
      ${transfer.toStore.phone ? `<div class="sub">Tel: ${transfer.toStore.phone}</div>` : ''}
    </div>
    ${
      transfer.courierOrDriverName || transfer.trackingOrVehicleRef
        ? `<div style="grid-column:1/-1;border-top:1px dashed #cbd5e1;padding-top:6px">
             <strong>Transit:</strong> ${transfer.courierOrDriverName || 'Internal Rider'}
             ${transfer.trackingOrVehicleRef ? ` · Ref/Tracking: <span style="font-family:monospace">${transfer.trackingOrVehicleRef}</span>` : ''}
           </div>`
        : ''
    }
  </div>

  ${
    isThermal
      ? `<div>${itemsHtml}</div>`
      : `<table>
           <thead><tr><th>#</th><th>Item &amp; Serial / IMEI Numbers</th><th style="text-align:center">Dispatched Qty</th><th style="text-align:right">Unit Cost</th><th style="text-align:right">Valuation</th></tr></thead>
           <tbody>${itemsHtml}</tbody>
         </table>`
  }

  <div class="total">
    <span>Total Transfer Valuation (Cost):</span>
    <span>Rs. ${transfer.totalCostValuation.toLocaleString()}</span>
  </div>

  ${transfer.notes ? `<p class="sub"><strong>Dispatch Notes:</strong> ${transfer.notes}</p>` : ''}

  <div class="sigs">
    <div class="sig-line">Dispatched By (${transfer.dispatchedBy?.name || 'Source Manager'})</div>
    <div class="sig-line">Courier / Rider (${transfer.courierOrDriverName || 'Signature'})</div>
    <div class="sig-line">Received &amp; Verified By (${transfer.receivedBy?.name || 'Destination Manager'})</div>
  </div>
  <script>window.onload = function () { window.focus(); window.print(); };</script>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-border bg-card shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-border px-5 py-4 bg-muted/20">
          <div>
            <h3 className="text-sm font-black text-foreground">
              Dispatch Gate Pass / Transfer Challan · {transfer.transferNumber}
            </h3>
            <p className="text-[13px] text-muted-foreground">
              {fromName} ({transfer.fromStore.city}) → {toName} ({transfer.toStore.city})
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-border bg-muted/40 p-1">
              <button
                type="button"
                onClick={() => setFormat('A4')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  format === 'A4' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                }`}
              >
                A4 Formal Challan
              </button>
              <button
                type="button"
                onClick={() => setFormat('80mm')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  format === '80mm' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                }`}
              >
                80mm Thermal Slip
              </button>
            </div>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-95"
            >
              <Printer className="h-4 w-4" />
              <span>Print {format} Gate Pass</span>
            </button>
          </div>

          <div className="rounded-xl border border-border bg-background p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-3 border-b border-border">
              <div>
                <p className="text-xs font-bold uppercase text-muted-foreground">Source Branch</p>
                <p className="font-bold text-foreground">{fromName} ({transfer.fromStore.city})</p>
              </div>
              <div>
                <p className="text-xs font-bold uppercase text-muted-foreground">Destination Branch</p>
                <p className="font-bold text-foreground">{toName} ({transfer.toStore.city})</p>
              </div>
              {(transfer.courierOrDriverName || transfer.trackingOrVehicleRef) && (
                <div className="sm:col-span-2 text-[13px] text-muted-foreground">
                  Courier/Rider: <strong className="text-foreground">{transfer.courierOrDriverName || '—'}</strong>
                  {transfer.trackingOrVehicleRef && (
                    <> · Ref: <strong className="font-mono text-foreground">{transfer.trackingOrVehicleRef}</strong></>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-2">
              {transfer.items.map((item) => (
                <div key={item.id} className="rounded-lg border border-border/80 bg-muted/20 p-2.5">
                  <div className="flex justify-between gap-2">
                    <div>
                      <p className="font-bold text-foreground">{item.product.name}</p>
                      <p className="font-mono text-xs text-muted-foreground">SKU: {item.product.sku}</p>
                    </div>
                    <div className="text-right font-mono">
                      <p className="font-black text-foreground">{item.dispatchedQty} {item.product.unit}</p>
                      <p className="text-xs text-muted-foreground">Rs. {(item.dispatchedQty * item.unitCost).toLocaleString()}</p>
                    </div>
                  </div>
                  {item.dispatchedSerials.length > 0 && (
                    <div className="mt-1.5 rounded bg-amber-50 border border-amber-300 px-2 py-1 font-mono text-xs font-bold text-amber-900">
                      IMEI / Serials ({item.dispatchedSerials.length}): {item.dispatchedSerials.join(', ')}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="flex justify-between pt-2 border-t border-border font-black text-sm">
              <span>Total Transfer Cost Valuation</span>
              <span className="font-mono">Rs. {transfer.totalCostValuation.toLocaleString()}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
