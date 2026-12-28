'use client';

import { 
  Barcode, 
  ShoppingCart, 
  Package, 
  Users, 
  Boxes, 
  Receipt, 
  ShieldCheck, 
  Terminal,
  ArrowRight
} from 'lucide-react';
import Link from 'next/link';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export default function HelpPage() {
  const guides = [
    {
      title: 'High-Speed Point of Sale (POS)',
      icon: ShoppingCart,
      description: 'Scan barcodes directly with USB/wireless scanners or type product SKU/name. Items are instantly added to the cart with real-time stock verification.',
      link: '/pos',
      linkText: 'Open POS counter',
      badge: 'Core Feature'
    },
    {
      title: 'Barcode Scanner Ready',
      icon: Barcode,
      description: 'Plug-and-play support for 1D and 2D barcode scanners. Test with sample SKU "SF16422607X00462A0" or "358582915802891". The search bar stays focused automatically.',
      link: '/products',
      linkText: 'View catalog & SKUs',
      badge: 'Hardware Sync'
    },
    {
      title: 'Product Catalog & Pricing',
      icon: Package,
      description: 'Add and categorize items with cost price and sale price. Every sale automatically calculates true net margins in Pakistani Rupees (PKR).',
      link: '/products',
      linkText: 'Manage products',
      badge: 'Inventory'
    },
    {
      title: 'Customer Khata / Ledger (Udhaar)',
      icon: Users,
      description: 'Record customer sales on credit, track outstanding balances, and log payments or adjustments with a timestamped audit trail.',
      link: '/customers',
      linkText: 'Open customer ledger',
      badge: 'Accounting'
    },
    {
      title: 'Live Stock & Inventory Adjustments',
      icon: Boxes,
      description: 'Monitor stock on hand, set low-stock alert thresholds, and record traceable manual inventory increases or decreases.',
      link: '/inventory',
      linkText: 'Inspect stock',
      badge: 'Warehouse'
    },
    {
      title: 'Expense Tracker & Business Health',
      icon: Receipt,
      description: 'Log daily utility bills, shop rent, salaries, and operating expenses to calculate net business profit accurately.',
      link: '/expenses',
      linkText: 'Record expenses',
      badge: 'Finance'
    },
  ];

  return (
    <PageContainer>
      <PageHeader 
        title="Help & Operations Center" 
        description="Documentation, quick workflows, and hardware setup for Dharix Retail ERP." 
        eyebrow="Knowledge Base" 
      />

      {/* Demo Account Reference Card */}
      <div className="mt-6 rounded-2xl border border-primary/20 bg-gradient-to-r from-primary/10 via-background to-blue-500/10 p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground font-black shadow-md">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold text-foreground">Demo Store Credentials</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Username / Email: <code className="font-mono font-bold text-primary px-1.5 py-0.5 rounded bg-muted">admin</code> or <code className="font-mono font-bold text-primary px-1.5 py-0.5 rounded bg-muted">admin@dharix.pk</code> · Password: <code className="font-mono font-bold text-primary px-1.5 py-0.5 rounded bg-muted">admin</code>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
              Super Mart Active
            </span>
          </div>
        </div>
      </div>

      {/* Grid of operational guides */}
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {guides.map((guide) => {
          const Icon = guide.icon;
          return (
            <div 
              key={guide.title} 
              className="flex flex-col justify-between rounded-2xl border border-border bg-card p-5 shadow-sm transition-all duration-200 hover:border-primary/40 hover:shadow-md"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-muted text-primary">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-muted text-muted-foreground">
                    {guide.badge}
                  </span>
                </div>
                <h4 className="font-bold text-foreground text-base mb-1.5">{guide.title}</h4>
                <p className="text-xs text-muted-foreground leading-relaxed">{guide.description}</p>
              </div>

              <div className="mt-4 pt-4 border-t border-border">
                <Link 
                  href={guide.link} 
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline group"
                >
                  <span>{guide.linkText}</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                </Link>
              </div>
            </div>
          );
        })}
      </div>

      {/* Shortcuts & Terminal tips */}
      <div className="mt-8 rounded-2xl border border-border bg-card p-6 shadow-sm">
        <div className="flex items-center gap-2 mb-4">
          <Terminal className="h-5 w-5 text-primary" />
          <h3 className="font-bold text-foreground">Cashier & Barcode Scanner Shortcuts</h3>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          <div className="p-3 rounded-xl bg-muted/40 border border-border">
            <p className="font-semibold text-foreground">Immediate Scan & Enter</p>
            <p className="text-muted-foreground mt-1">Barcode scanners emit an Enter keystroke automatically. The POS auto-adds matching items immediately.</p>
          </div>
          <div className="p-3 rounded-xl bg-muted/40 border border-border">
            <p className="font-semibold text-foreground">Search Focus Lock</p>
            <p className="text-muted-foreground mt-1">Clicking anywhere on POS keeps the barcode search active so cashiers never miss a scanned product.</p>
          </div>
          <div className="p-3 rounded-xl bg-muted/40 border border-border">
            <p className="font-semibold text-foreground">Receipt Thermal Printing</p>
            <p className="text-muted-foreground mt-1">Completed sales generate an 80mm/58mm thermal slip preview with tax and change calculation.</p>
          </div>
        </div>
      </div>
    </PageContainer>
  );
}
