'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  Eye,
  Gift,
  MessageCircle,
  Plus,
  Printer,
  Search,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { ExportToolbar } from '@/components/export/export-toolbar';
import { useAuth } from '@/contexts/auth-context';
import { encodeBarcode } from '@/lib/barcode';
import { resources, type GiftCardRecord } from '@/lib/resources';
import { buildWhatsAppUrl } from '@/lib/whatsapp';

function buildBarcodeSvgHtml(code: string): string {
  const encoded = encodeBarcode(code, 'CODE128');
  let x = 10;
  const rects: string[] = [];
  encoded.bars.forEach((w, idx) => {
    if (idx % 2 === 0) {
      rects.push(`<rect x="${x}" y="0" width="${w}" height="44" fill="#000"/>`);
    }
    x += w;
  });
  const totalW = x + 10;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} 44" style="width:100%;max-width:240px;height:44px;display:block;margin:0 auto">${rects.join('')}</svg>`;
}

function statusPillClass(status: string): string {
  switch (status) {
    case 'ACTIVE':
      return 'bg-emerald-100 text-emerald-800 border-emerald-300';
    case 'DEPLETED':
      return 'bg-slate-200 text-slate-700 border-slate-300';
    case 'VOIDED':
    case 'EXPIRED':
      return 'bg-rose-100 text-rose-800 border-rose-300';
    default:
      return 'bg-amber-100 text-amber-800 border-amber-300';
  }
}

export function GiftCardsTab() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isSalesperson = user?.storeRole === 'SALESPERSON';

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [voucherCard, setVoucherCard] = useState<GiftCardRecord | null>(null);
  const [historyCardId, setHistoryCardId] = useState<string | null>(null);
  const [voucherWidth, setVoucherWidth] = useState<'80mm' | '58mm'>('80mm');

  // Issue form state
  const [cardCode, setCardCode] = useState('');
  const [amountPkr, setAmountPkr] = useState('2500');
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'CARD' | 'EASYPAISA' | 'JAZZCASH' | 'BANK_RAAST'>('CASH');
  const [notes, setNotes] = useState('');
  const [issueError, setIssueError] = useState<string | null>(null);

  const cardsQuery = useQuery({
    queryKey: ['gift-cards', search, statusFilter],
    queryFn: () => resources.giftCards({ search: search || undefined, status: statusFilter }),
  });

  const historyQuery = useQuery({
    queryKey: ['gift-card-history', historyCardId],
    queryFn: () => resources.giftCardHistory(historyCardId!),
    enabled: Boolean(historyCardId),
  });

  const issueMutation = useMutation({
    mutationFn: () =>
      resources.issueGiftCard({
        cardCode: cardCode.trim() || undefined,
        initialBalancePkr: Number(amountPkr),
        recipientName: recipientName.trim() || undefined,
        recipientPhone: recipientPhone.trim() || undefined,
        expiresAt: expiresAt || null,
        paymentMethod,
        notes: notes.trim() || undefined,
      }),
    onSuccess: (created) => {
      setShowIssueModal(false);
      setCardCode('');
      setRecipientName('');
      setRecipientPhone('');
      setNotes('');
      setIssueError(null);
      setVoucherCard(created);
      queryClient.invalidateQueries({ queryKey: ['gift-cards'] });
      queryClient.invalidateQueries({ queryKey: ['loyalty-summary'] });
      queryClient.invalidateQueries({ queryKey: ['current-register-shift'] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setIssueError(msg || 'Failed to issue gift card.');
    },
  });

  const voidMutation = useMutation({
    mutationFn: (id: string) => resources.voidGiftCard(id, 'Voided from Gift Cards management'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['gift-cards'] });
      queryClient.invalidateQueries({ queryKey: ['gift-card-history'] });
      queryClient.invalidateQueries({ queryKey: ['loyalty-summary'] });
    },
  });

  const cards = cardsQuery.data ?? [];
  const activeBalanceTotal = cards
    .filter((c) => c.status === 'ACTIVE')
    .reduce((acc, c) => acc + c.currentBalancePkr, 0);

  const storeDisplayName =
    user?.activeStore?.displayName || user?.activeStore?.name || user?.activeBusinessName || 'DHARIX RETAIL';

  const handlePrintVoucher = (card: GiftCardRecord) => {
    const win = window.open('', '_blank', 'width=420,height=640');
    if (!win) return;
    const barcodeSvg = buildBarcodeSvgHtml(card.cardCode);
    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Gift Voucher ${card.cardCode}</title>
  <style>
    @page { size: ${voucherWidth} auto; margin: 3mm; }
    * { box-sizing: border-box; font-family: monospace; }
    body { margin: 0; padding: 6px; color: #000; font-size: ${voucherWidth === '58mm' ? '10px' : '11px'}; text-align: center; }
    .box { border: 2px dashed #000; border-radius: 6px; padding: 10px 8px; }
    .store { font-size: 14px; font-weight: 900; text-transform: uppercase; }
    .tag { display: inline-block; background: #000; color: #fff; padding: 2px 8px; font-weight: 900; margin: 5px 0; font-size: 10px; letter-spacing: 1px; }
    .amt { font-size: 22px; font-weight: 900; margin: 8px 0 4px; }
    .code { font-size: 14px; font-weight: 900; letter-spacing: 1px; margin-top: 4px; }
    .meta { font-size: 10px; text-align: left; border-top: 1px dashed #666; margin-top: 8px; padding-top: 6px; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="box">
    <div class="store">${storeDisplayName}</div>
    <div class="tag">OFFICIAL STORE GIFT VOUCHER</div>
    <div class="amt">Rs. ${card.currentBalancePkr.toLocaleString()}</div>
    <div style="margin: 8px 0;">${barcodeSvg}</div>
    <div class="code">${card.cardCode}</div>
    <div class="meta">
      ${card.recipientName ? `<div><strong>Recipient:</strong> ${card.recipientName}</div>` : ''}
      ${card.recipientPhone ? `<div><strong>Phone:</strong> ${card.recipientPhone}</div>` : ''}
      <div><strong>Issued:</strong> ${new Date(card.createdAt).toLocaleDateString()}</div>
      <div><strong>Expires:</strong> ${card.expiresAt ? new Date(card.expiresAt).toLocaleDateString() : 'No Expiry'}</div>
      <div style="margin-top:6px;text-align:center;font-size:9px">Redeemable across all ${storeDisplayName} branches. Present barcode at checkout.</div>
    </div>
  </div>
  <script>window.onload=function(){window.print();}</script>
</body>
</html>`;
    win.document.write(html);
    win.document.close();
  };

  return (
    <div className="space-y-5">
      {/* Header & KPI Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 shadow-2xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Gift className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-sm font-black text-foreground">Store Gift Cards &amp; Redeemable Vouchers</h3>
            <p className="text-[13px] text-muted-foreground">
              {cards.filter((c) => c.status === 'ACTIVE').length} active voucher(s) · Outstanding Balance:{' '}
              <strong className="font-mono text-foreground">Rs. {activeBalanceTotal.toLocaleString()}</strong> (redeemable across all branches)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportToolbar
            reportTitle="Store Gift Cards & Voucher Balances Report"
            filePrefix="Store_Gift_Cards_Report"
            dateRangeLabel={`${cards.length} voucher(s)`}
            columns={[
              { key: 'cardCode', label: 'Card Code' },
              { key: 'recipient', label: 'Recipient' },
              { key: 'phone', label: 'Phone' },
              { key: 'issuedBranch', label: 'Issued Branch' },
              { key: 'initialBalance', label: 'Initial (Rs.)', align: 'right' },
              { key: 'currentBalance', label: 'Remaining (Rs.)', align: 'right' },
              { key: 'status', label: 'Status' },
              { key: 'expiresAt', label: 'Expiry' },
            ]}
            rows={cards.map((c) => ({
              cardCode: c.cardCode,
              recipient: c.recipientName || 'Bearer',
              phone: c.recipientPhone || '—',
              issuedBranch: c.issuedStore?.displayName || c.issuedStore?.name || 'Main Branch',
              initialBalance: c.initialBalancePkr,
              currentBalance: c.currentBalancePkr,
              status: c.status,
              expiresAt: c.expiresAt ? new Date(c.expiresAt).toLocaleDateString() : 'No Expiry',
            }))}
            summaryKpis={[
              { label: 'Active Cards', value: String(cards.filter((c) => c.status === 'ACTIVE').length) },
              { label: 'Total Unredeemed Liability', value: `Rs. ${activeBalanceTotal.toLocaleString()}` },
            ]}
          />
          <button
            type="button"
            onClick={() => {
              setIssueError(null);
              setShowIssueModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-95"
          >
            <Plus className="h-4 w-4" />
            <span>Issue / Sell Gift Card</span>
          </button>
        </div>
      </div>

      {/* Search & Status Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by GC-XXXX-XXXX code, recipient name, or phone..."
            className="h-9 w-full rounded-xl border border-border bg-card pl-8 pr-3 text-xs"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {['ALL', 'ACTIVE', 'DEPLETED', 'VOIDED'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                statusFilter === st
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-card border border-border text-muted-foreground hover:text-foreground'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Gift Cards Table */}
      <div className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-bold">Card Code</th>
                <th className="px-4 py-3 font-bold">Recipient</th>
                <th className="px-4 py-3 font-bold">Issued Branch</th>
                <th className="px-4 py-3 font-bold text-right">Initial Value</th>
                <th className="px-4 py-3 font-bold text-right">Remaining Balance</th>
                <th className="px-4 py-3 font-bold">Status &amp; Expiry</th>
                <th className="px-4 py-3 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {cards.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                    No gift cards match your filter.
                  </td>
                </tr>
              ) : (
                cards.map((c) => (
                  <tr key={c.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-mono font-black text-primary">{c.cardCode}</td>
                    <td className="px-4 py-3">
                      <p className="font-bold text-foreground">{c.recipientName || 'Bearer Voucher'}</p>
                      {c.recipientPhone && <p className="text-xs text-muted-foreground">{c.recipientPhone}</p>}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {c.issuedStore?.displayName || c.issuedStore?.name || 'Main Store'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-muted-foreground">
                      Rs. {c.initialBalancePkr.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-black text-emerald-700 dark:text-emerald-400">
                      Rs. {c.currentBalancePkr.toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full border px-2 py-0.5 text-xs font-black ${statusPillClass(c.status)}`}>
                        {c.status}
                      </span>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {c.expiresAt ? `Exp: ${new Date(c.expiresAt).toLocaleDateString()}` : 'No expiry'}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setHistoryCardId(c.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2 py-1 text-[13px] font-bold hover:bg-muted"
                        >
                          <Eye className="h-3 w-3" />
                          <span>History</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setVoucherCard(c)}
                          className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2 py-1 text-[13px] font-bold hover:bg-muted"
                          title="Print 80mm/58mm Voucher"
                        >
                          <Printer className="h-3 w-3 text-primary" />
                        </button>
                        {!isSalesperson && c.status === 'ACTIVE' && (
                          <button
                            type="button"
                            onClick={() => voidMutation.mutate(c.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2 py-1 text-[13px] font-bold text-rose-700 hover:bg-rose-100"
                            title="Void Gift Card"
                          >
                            <Ban className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Issue / Sell Gift Card Modal */}
      {showIssueModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-5 py-4 bg-muted/20">
              <div className="flex items-center gap-2">
                <Gift className="h-4 w-4 text-primary" />
                <h3 className="text-sm font-black text-foreground">Issue / Sell Store Gift Card</h3>
              </div>
              <button type="button" onClick={() => setShowIssueModal(false)} className="rounded-lg p-1 hover:bg-muted">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {issueError && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-800">
                  {issueError}
                </div>
              )}

              <div>
                <label className="text-xs font-bold uppercase text-muted-foreground">Voucher Amount (Rs.) *</label>
                <div className="mt-1.5 flex flex-wrap gap-1.5 mb-2">
                  {[1000, 2500, 5000, 10000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmountPkr(String(preset))}
                      className={`rounded-lg border px-3 py-1 font-mono text-xs font-bold ${
                        Number(amountPkr) === preset
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-foreground hover:bg-muted'
                      }`}
                    >
                      Rs. {preset.toLocaleString()}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min="100"
                  value={amountPkr}
                  onChange={(e) => setAmountPkr(e.target.value)}
                  className="h-9 w-full rounded-xl border border-border bg-background px-3 font-mono text-sm font-black"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold uppercase text-muted-foreground">
                    Card Code (Auto or Scan Physical)
                  </label>
                  <input
                    value={cardCode}
                    onChange={(e) => setCardCode(e.target.value.toUpperCase())}
                    placeholder="Leave blank to auto-generate GC-XXXX"
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold uppercase text-muted-foreground">Payment Collected Via</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as 'CASH' | 'CARD' | 'EASYPAISA' | 'JAZZCASH' | 'BANK_RAAST')
                    }
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-2.5 text-xs font-bold"
                  >
                    <option value="CASH">Cash (Adds to Active Register Shift)</option>
                    <option value="CARD">Card / POS Terminal</option>
                    <option value="EASYPAISA">EasyPaisa</option>
                    <option value="JAZZCASH">JazzCash</option>
                    <option value="BANK_RAAST">Bank / Raast Transfer</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold uppercase text-muted-foreground">Recipient Name</label>
                  <input
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder="Optional recipient name"
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold uppercase text-muted-foreground">Recipient Phone / WhatsApp</label>
                  <input
                    value={recipientPhone}
                    onChange={(e) => setRecipientPhone(e.target.value)}
                    placeholder="03XX-XXXXXXX"
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold uppercase text-muted-foreground">Expiry Date (Optional)</label>
                  <input
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold uppercase text-muted-foreground">Notes</label>
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Gift occasion or reference"
                    className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-border px-5 py-3.5 bg-muted/20">
              <button
                type="button"
                onClick={() => setShowIssueModal(false)}
                className="rounded-xl border border-border bg-background px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Number(amountPkr) < 100 || issueMutation.isPending}
                onClick={() => issueMutation.mutate()}
                className="rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-95 disabled:opacity-50"
              >
                {issueMutation.isPending ? 'Issuing...' : `Issue Rs. ${Number(amountPkr || 0).toLocaleString()} Voucher`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable 80mm / 58mm Gift Voucher Slip + WhatsApp Share Modal */}
      {voucherCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-foreground">Gift Card Voucher Slip</h3>
              <button type="button" onClick={() => setVoucherCard(null)} className="rounded-lg p-1 hover:bg-muted">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border-2 border-dashed border-primary/50 bg-background p-4 text-center space-y-2">
              <p className="text-xs font-black uppercase tracking-wider text-primary">{storeDisplayName}</p>
              <p className="text-2xl font-black font-mono text-foreground">
                Rs. {voucherCard.currentBalancePkr.toLocaleString()}
              </p>
              <div
                className="py-1"
                dangerouslySetInnerHTML={{ __html: buildBarcodeSvgHtml(voucherCard.cardCode) }}
              />
              <p className="font-mono text-sm font-black tracking-widest text-foreground">{voucherCard.cardCode}</p>
              {voucherCard.recipientName && (
                <p className="text-xs text-muted-foreground">For: {voucherCard.recipientName}</p>
              )}
              {voucherCard.shiftLinked && (
                <p className="text-xs font-bold text-emerald-700">✓ Cash logged to active Register Shift</p>
              )}
            </div>

            <div className="flex items-center justify-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setVoucherWidth('80mm')}
                className={`rounded-lg px-3 py-1 font-bold ${
                  voucherWidth === '80mm' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                }`}
              >
                80mm Thermal
              </button>
              <button
                type="button"
                onClick={() => setVoucherWidth('58mm')}
                className={`rounded-lg px-3 py-1 font-bold ${
                  voucherWidth === '58mm' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                }`}
              >
                58mm Compact
              </button>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handlePrintVoucher(voucherCard)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print Voucher</span>
              </button>
              <a
                href={buildWhatsAppUrl(
                  voucherCard.recipientPhone || '',
                  `🎁 *${storeDisplayName} Gift Voucher*\nCode: *${voucherCard.cardCode}*\nBalance: *Rs. ${voucherCard.currentBalancePkr.toLocaleString()}*${
                    voucherCard.recipientName ? `\nRecipient: ${voucherCard.recipientName}` : ''
                  }\nPresent this code at any ${storeDisplayName} counter to redeem!`,
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>WhatsApp</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Check Balance / Transaction History Drawer */}
      {historyCardId && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-card border-l border-border h-full flex flex-col shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div>
                <h3 className="text-sm font-black text-foreground">
                  Gift Card History ·{' '}
                  <span className="font-mono text-primary">{historyQuery.data?.cardCode || '...'}</span>
                </h3>
                <p className="text-[13px] text-muted-foreground">
                  Balance: Rs. {(historyQuery.data?.currentBalancePkr ?? 0).toLocaleString()} / Initial: Rs.{' '}
                  {(historyQuery.data?.initialBalancePkr ?? 0).toLocaleString()}
                </p>
              </div>
              <button type="button" onClick={() => setHistoryCardId(null)} className="rounded-lg p-1.5 hover:bg-muted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {historyQuery.isLoading ? (
                <p className="text-xs text-muted-foreground text-center py-8">Loading transactions...</p>
              ) : (historyQuery.data?.transactions ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-8">No transactions recorded.</p>
              ) : (
                (historyQuery.data?.transactions ?? []).map((tx) => (
                  <div key={tx.id} className="rounded-xl border border-border bg-background p-3 space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-black text-foreground">{tx.type}</span>
                      <span
                        className={`font-mono font-black ${
                          tx.type === 'REDEEMED' || tx.type === 'VOIDED'
                            ? 'text-rose-600'
                            : 'text-emerald-700'
                        }`}
                      >
                        {tx.type === 'REDEEMED' || tx.type === 'VOIDED' ? '-' : '+'}Rs.{' '}
                        {tx.amountPkr.toLocaleString()}
                      </span>
                    </div>
                    <p className="text-[13px] text-muted-foreground">
                      Balance After: <strong className="font-mono">Rs. {tx.balanceAfterPkr.toLocaleString()}</strong>
                      {tx.sale?.saleNumber ? ` · Invoice ${tx.sale.saleNumber}` : ''}
                      {tx.saleReturn?.returnReceiptNumber ? ` · Return ${tx.saleReturn.returnReceiptNumber}` : ''}
                    </p>
                    {tx.notes && <p className="text-xs text-muted-foreground">{tx.notes}</p>}
                    <p className="text-xs text-muted-foreground">{new Date(tx.createdAt).toLocaleString()}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
