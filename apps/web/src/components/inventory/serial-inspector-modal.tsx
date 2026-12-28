'use client';

import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Package,
  RotateCcw,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { resources } from '@/lib/resources';

type SerialInspectorModalProps = {
  productId: string | null;
  productName?: string;
  onClose: () => void;
};

type StatusFilter = 'ALL' | 'IN_STOCK' | 'SOLD' | 'RETURNED' | 'DEFECTIVE';

export function SerialInspectorModal({ productId, productName, onClose }: SerialInspectorModalProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  const query = useQuery({
    queryKey: ['product-serials-inspector', productId],
    queryFn: () => resources.productSerialsInspector(productId as string),
    enabled: Boolean(productId),
  });

  useEffect(() => {
    if (!productId) return undefined;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [productId, onClose]);

  const filteredSerials = useMemo(() => {
    const list = query.data?.serials ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((unit) => {
      if (statusFilter !== 'ALL' && unit.status !== statusFilter) return false;
      if (!q) return true;
      return (
        unit.serialNumber.toLowerCase().includes(q) ||
        (unit.grnNumber ?? '').toLowerCase().includes(q) ||
        (unit.supplierName ?? '').toLowerCase().includes(q) ||
        (unit.saleNumber ?? '').toLowerCase().includes(q)
      );
    });
  }, [query.data?.serials, search, statusFilter]);

  if (!productId) return null;

  const data = query.data;
  const counts = data?.counts ?? { total: 0, inStock: 0, sold: 0, returned: 0, defective: 0 };

  const statusBadge = (status: string) => {
    switch (status) {
      case 'IN_STOCK':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-3 w-3" />
            IN STOCK
          </span>
        );
      case 'SOLD':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/10 border border-blue-500/20 px-2 py-0.5 text-xs font-bold text-blue-700 dark:text-blue-400">
            <ShoppingBag className="h-3 w-3" />
            SOLD
          </span>
        );
      case 'RETURNED':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 text-xs font-bold text-amber-700 dark:text-amber-400">
            <RotateCcw className="h-3 w-3" />
            RETURNED
          </span>
        );
      case 'DEFECTIVE':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 border border-destructive/20 px-2 py-0.5 text-xs font-bold text-destructive">
            <AlertTriangle className="h-3 w-3" />
            DEFECTIVE
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-bold text-muted-foreground">
            {status}
          </span>
        );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl border border-border bg-card shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4 bg-muted/30 shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-foreground">
                Serial / IMEI Stock Inspector — {data?.product.name ?? productName ?? 'Product'}
              </h3>
              <p className="text-[13px] text-muted-foreground mt-0.5">
                {data?.product.sku ? `SKU: ${data.product.sku} · ` : ''}
                Full hardware provenance from Supplier GRN intake to POS Sale &amp; Warranty Returns
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Close inspector"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Summary Counters + Filter Bar */}
        <div className="border-b border-border px-5 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0 bg-card">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: 'ALL', label: `All (${counts.total})` },
                { key: 'IN_STOCK', label: `In Stock (${counts.inStock})` },
                { key: 'SOLD', label: `Sold (${counts.sold})` },
                { key: 'RETURNED', label: `Returned (${counts.returned})` },
                { key: 'DEFECTIVE', label: `Defective (${counts.defective})` },
              ] as Array<{ key: StatusFilter; label: string }>
            ).map((pill) => (
              <button
                key={pill.key}
                type="button"
                onClick={() => setStatusFilter(pill.key)}
                className={`rounded-lg px-2.5 py-1 text-[13px] font-bold transition-colors ${
                  statusFilter === pill.key
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'border border-border bg-background text-muted-foreground hover:text-foreground'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[220px] flex-1 max-w-xs">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter IMEI, GRN #, supplier, invoice..."
              className="w-full h-8 rounded-lg border border-border bg-background pl-8 pr-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/25"
            />
          </div>
        </div>

        {/* Table Body */}
        <div className="flex-1 overflow-y-auto">
          {query.isLoading ? (
            <div className="p-12 text-center text-xs text-muted-foreground">Loading tracked IMEI / Serial units...</div>
          ) : query.isError ? (
            <div className="p-12 text-center text-xs text-destructive">Failed to load serial records.</div>
          ) : filteredSerials.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <Package className="h-8 w-8 text-muted-foreground mx-auto opacity-60" />
              <p className="text-xs font-bold text-foreground">No serialized units found</p>
              <p className="text-[13px] text-muted-foreground">
                Receive stock via GRN with Bulk IMEI Scan or adjust filters to inspect hardware units.
              </p>
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-muted/80 backdrop-blur-xs text-xs font-bold uppercase tracking-wider text-muted-foreground border-b border-border">
                <tr>
                  <th className="py-2.5 px-4">{data?.product.serialLabel || 'IMEI / Serial'}</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">GRN # &amp; Intake</th>
                  <th className="py-2.5 px-3">Supplier</th>
                  <th className="py-2.5 px-3">Branch</th>
                  <th className="py-2.5 px-4 text-right">Sale Invoice #</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredSerials.map((unit) => (
                  <tr key={unit.id} className="hover:bg-muted/30 transition-colors">
                    <td className="py-2.5 px-4 font-mono font-bold text-foreground">{unit.serialNumber}</td>
                    <td className="py-2.5 px-3">{statusBadge(unit.status)}</td>
                    <td className="py-2.5 px-3">
                      {unit.grnNumber ? (
                        <div>
                          <span className="font-mono font-semibold text-foreground">{unit.grnNumber}</span>
                          {unit.receivedAt && (
                            <p className="text-xs text-muted-foreground">
                              {new Date(unit.receivedAt).toLocaleDateString()}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">Opening / Manual</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-muted-foreground">{unit.supplierName || '—'}</td>
                    <td className="py-2.5 px-3 text-muted-foreground">{unit.storeName || 'Main Branch'}</td>
                    <td className="py-2.5 px-4 text-right">
                      {unit.saleNumber && unit.saleId ? (
                        <Link
                          href={`/sales/${unit.saleId}/receipt`}
                          className="inline-flex items-center gap-1 font-mono font-bold text-primary hover:underline"
                        >
                          <span>{unit.saleNumber}</span>
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-border px-5 py-3 flex items-center justify-between bg-muted/20 text-[13px] text-muted-foreground shrink-0">
          <span>
            Showing <strong className="text-foreground">{filteredSerials.length}</strong> of{' '}
            <strong className="text-foreground">{counts.total}</strong> tracked units
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-border bg-card px-4 py-1.5 text-xs font-bold text-foreground hover:bg-muted"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
