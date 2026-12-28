'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  BarChart3,
  Bot,
  Clock,
  FileText,
  Package,
  Receipt,
  RotateCw,
  ShoppingCart,
  TrendingUp,
  Truck,
  UserCog,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { PageContainer } from '@/components/layout/page-container';
import { useAuth } from '@/contexts/auth-context';
import { resources } from '@/lib/resources';
import { cn } from '@/lib/utils';

export function DashboardOverview() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const query = useQuery({
    queryKey: ['dashboard', user?.activeStoreId ?? 'default'],
    queryFn: resources.dashboard,
    staleTime: 0,
  });

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await queryClient.invalidateQueries();
    setTimeout(() => setIsRefreshing(false), 500);
  };

  if (query.isLoading) {
    return (
      <PageContainer>
        <div className="flex h-64 items-center justify-center">
          <div className="flex flex-col items-center gap-2">
            <RotateCw className="h-6 w-6 animate-spin text-primary" />
            <p className="text-xs text-muted-foreground font-medium">Loading retail workspace...</p>
          </div>
        </div>
      </PageContainer>
    );
  }

  if (query.isError || !query.data) {
    return (
      <PageContainer>
        <div className="p-8 text-center border border-destructive/20 bg-destructive/10 rounded-2xl">
          <p className="text-sm font-bold text-destructive">Store data could not be loaded.</p>
          <button
            onClick={handleRefresh}
            className="mt-3 px-4 py-2 bg-primary text-primary-foreground text-xs font-bold rounded-xl"
          >
            Retry Loading
          </button>
        </div>
      </PageContainer>
    );
  }

  const data = query.data;

  // Nimbus RMS Quick Action Tiles Grid
  const actionTiles = [
    {
      title: 'Item Definition',
      subtitle: 'Products & Barcodes',
      href: '/products',
      icon: Package,
      color: 'text-blue-500 bg-blue-500/10 border-blue-500/20',
    },
    {
      title: 'GRN (Stock In)',
      subtitle: 'Inventory Restock',
      href: '/inventory',
      icon: FileText,
      color: 'text-cyan-500 bg-cyan-500/10 border-cyan-500/20',
    },
    {
      title: 'Sale & Return',
      subtitle: 'POS Express Checkout',
      href: '/pos',
      icon: ShoppingCart,
      color: 'text-emerald-500 bg-emerald-500/10 border-emerald-500/20',
      badge: 'Counter POS',
    },
    {
      title: 'End of Day',
      subtitle: 'Daily Register Closing',
      href: '/reports',
      icon: Clock,
      color: 'text-amber-500 bg-amber-500/10 border-amber-500/20',
    },
    {
      title: 'Staff & Shifts',
      subtitle: 'Floor Duty & Cash Drawer',
      href: '/employees',
      icon: UserCog,
      color: 'text-blue-500 bg-blue-500/10 border-blue-500/20',
    },
    {
      title: 'Suppliers & GRN',
      subtitle: 'Vendors & Payable Khata',
      href: '/suppliers',
      icon: Truck,
      color: 'text-blue-500 bg-blue-500/10 border-blue-500/20',
    },
    {
      title: 'C-01 Report',
      subtitle: 'Sales Invoice History',
      href: '/sales',
      icon: TrendingUp,
      color: 'text-blue-600 bg-blue-600/10 border-blue-600/20',
    },
    {
      title: 'D-01 Report',
      subtitle: 'Daily Register Turnover',
      href: '/reports',
      icon: BarChart3,
      color: 'text-teal-500 bg-teal-500/10 border-teal-500/20',
    },
    {
      title: 'A-01 Report',
      subtitle: 'Customer Khata Ledger',
      href: '/customers',
      icon: Users,
      color: 'text-rose-500 bg-rose-500/10 border-rose-500/20',
    },
    {
      title: 'Dharix AI Reporting',
      subtitle: 'Automated Net Profit in PKR',
      href: '/reports',
      icon: Bot,
      color: 'text-blue-500 bg-blue-500/10 border-blue-500/20',
      badge: 'AI Insights',
    },
  ];

  const isSimpleShop = user?.company?.planTier === 'SIMPLE_SHOP';
  const visibleActionTiles = isSimpleShop
    ? actionTiles.filter((t) => !['Suppliers & GRN', 'Staff & Shifts'].includes(t.title))
    : actionTiles;

  // Calculate authoritative daily stats from backend dashboard summary (zero hardcoded fallbacks)
  type RecentSaleRow = {
    id: string;
    saleNumber: string;
    total?: number | string;
    customerName?: string | null;
    createdAt: string;
  };
  const recentSalesList: RecentSaleRow[] = data.recentSales ?? [];
  const totalRevenue = Number(data.todayRevenue ?? 0);
  const salesCount = Number(data.todaySaleCount ?? data.saleCount ?? 0);
  const totalKhataReceivable = Number(data.totalKhataReceivable ?? 0);
  const todayExpenses = Number(data.todayExpenses ?? 0);
  const monthlyExpenses = Number(data.monthlyExpenses ?? 0);
  const activeStoreName =
    data.storeName || user?.activeStore?.displayName || user?.activeStore?.name || user?.activeBusinessName || 'Store';
  const activeRegisterLabel = data.registerNumber || user?.activeStore?.registerNumber || 'Register #1';

  return (
    <PageContainer>
      {/* Top Enterprise Cloud Banner (Canonical Dharix Navy -> Royal Blue Gradient) */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] text-white shadow-sm border border-blue-800/40">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <span className="flex h-2 w-2 rounded-full bg-[#10B981] animate-pulse"></span>
          <span>
            ⚡ Dharix Cloud Live · {user?.company?.planTier === 'SIMPLE_SHOP' ? 'Simple Shop Express' : `${user?.company?.planTier || 'Retail'} Plan`} · Real-Time Sync Active (PKR)
          </span>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span className="hidden sm:inline text-blue-100">
            Store: {activeStoreName} ({activeRegisterLabel})
          </span>
          <Link
            href="/subscription"
            className="px-3 py-1 rounded-lg bg-white/15 hover:bg-white/25 border border-white/20 text-white font-bold text-xs shadow-xs transition-colors"
          >
            Manage Subscription →
          </Link>
        </div>
      </div>

      {/* Header with Title and Live Refresh Button */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-foreground">
            Retail Operations Home
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Nimbus-style high-speed navigation, quick modules, and live store indicators.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-card border border-border text-foreground hover:bg-muted font-bold text-xs shadow-xs transition-all active:scale-95"
          title="Refresh metrics"
        >
          <RotateCw className={cn('h-3.5 w-3.5 text-primary', isRefreshing && 'animate-spin')} />
          <span>Refresh</span>
        </button>
      </div>

      {/* 
        NIMBUS RMS QUICK ACTION TILES GRID
        Sleek, elevated cards with central icons and clear module labels
      */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-4 mb-6">
        {visibleActionTiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <Link
              key={tile.title}
              href={tile.href}
              className="group relative flex flex-col items-center justify-center p-5 rounded-2xl border border-border bg-card shadow-xs hover:shadow-md hover:border-primary/50 transition-all duration-200 text-center hover:scale-[1.02] active:scale-[0.98]"
            >
              {tile.badge && (
                <span className="absolute top-2.5 right-2.5 px-1.5 py-0.5 rounded text-xs font-bold uppercase tracking-wider bg-primary/10 text-primary border border-primary/20">
                  {tile.badge}
                </span>
              )}
              <div className={cn('flex h-12 w-12 items-center justify-center rounded-2xl mb-3 border transition-transform duration-200 group-hover:scale-110 shadow-xs', tile.color)}>
                <Icon className="h-6 w-6" />
              </div>
              <span className="text-sm sm:text-[15px] font-bold text-foreground group-hover:text-primary transition-colors leading-tight">
                {tile.title}
              </span>
              <span className="text-xs font-medium text-muted-foreground mt-1 line-clamp-1">
                {tile.subtitle}
              </span>
            </Link>
          );
        })}
      </div>

      {/* 
        NIMBUS RMS KPI SUMMARY STATS CARDS
        Row of summary cards with distinct colored top/side border accents
      */}
      <div className="mb-6">
        <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">
          Daily Store Financial Indicators (PKR)
        </h2>

        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
          {/* 1. Today's Sale Card (Cyan/Blue Accent) */}
          <div className="p-4 rounded-xl border border-border bg-card shadow-xs relative overflow-hidden border-t-4 border-t-cyan-500 min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Today&apos;s Sale</p>
            <p className="text-lg sm:text-xl font-black text-foreground mt-1 tabular-nums whitespace-nowrap">
              Rs. {Number(totalRevenue).toLocaleString()}
            </p>
            <p className="text-[13px] font-medium text-muted-foreground mt-1 flex items-center gap-1">
              <span className="font-bold text-foreground">{salesCount}</span> receipts issued
            </p>
          </div>

          {/* 2. Products / Items Count (Green Accent) */}
          <div className="p-4 rounded-xl border border-border bg-card shadow-xs relative overflow-hidden border-t-4 border-t-emerald-500 min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Catalog Items Count</p>
            <p className="text-lg sm:text-xl font-black text-foreground mt-1 tabular-nums">
              {Number(data.productCount).toLocaleString()}
            </p>
            <p className="text-[13px] text-emerald-700 dark:text-emerald-400 mt-1 font-semibold">
              {data.lowStockCount} below stock alert
            </p>
          </div>

          {/* 3. Customer Accounts & Khata (Pink/Rose Accent) */}
          <div className="p-4 rounded-xl border border-border bg-card shadow-xs relative overflow-hidden border-t-4 border-t-rose-500 min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Customer Khata (Receivable)</p>
            <p className="text-lg sm:text-xl font-black text-foreground mt-1 tabular-nums whitespace-nowrap">
              Rs. {totalKhataReceivable.toLocaleString()}
            </p>
            <p className="text-[13px] font-medium text-muted-foreground mt-1">
              {Number(data.customerCount).toLocaleString()} active ledger accounts
            </p>
          </div>

          {/* 4. Operating Expenses (Live DB Aggregate) */}
          <div className="p-4 rounded-xl border border-border bg-card shadow-xs relative overflow-hidden border-t-4 border-t-blue-500 min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Operating Expenses</p>
            <p className="text-lg sm:text-xl font-black text-foreground mt-1 tabular-nums whitespace-nowrap">
              Rs. {monthlyExpenses.toLocaleString()}
            </p>
            <p className="text-[13px] text-muted-foreground mt-1 tabular-nums">
              Today: Rs. {todayExpenses.toLocaleString()}
            </p>
          </div>

          {/* 5. Concurrency & Register Status (Amber Accent) */}
          <div className="p-4 rounded-xl border border-border bg-card shadow-xs relative overflow-hidden border-t-4 border-t-amber-500 min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Register Status</p>
            <p className="text-base sm:text-lg font-black text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
              Live Online
            </p>
            <p className="text-[13px] text-muted-foreground mt-1 truncate">
              {activeStoreName} · {activeRegisterLabel}
            </p>
          </div>
        </div>
      </div>

      {/* Recent Completed Transactions Feed */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-bold text-foreground">Recent Completed Sales Transactions</h3>
            <p className="text-xs text-muted-foreground">Latest invoices generated at the counter.</p>
          </div>
          <Link
            href="/sales"
            className="text-xs font-bold text-primary hover:underline flex items-center gap-1"
          >
            <span>View All Invoices</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        {recentSalesList.length === 0 ? (
          <p className="text-xs text-muted-foreground py-6 text-center">No sales completed today yet.</p>
        ) : (
          <div className="divide-y divide-border">
            {recentSalesList.slice(0, 5).map((sale) => (
              <div key={sale.id} className="flex items-center justify-between py-3 hover:bg-muted/30 px-2 rounded-xl transition-colors">
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary font-bold text-xs">
                    <Receipt className="h-4 w-4" />
                  </div>
                  <div>
                    <Link href={`/sales/${sale.id}`} className="text-xs font-bold font-mono text-foreground hover:text-primary transition-colors">
                      {sale.saleNumber}
                    </Link>
                    <p className="text-[13px] text-muted-foreground">
                      Customer: {sale.customerName ?? 'Walk-in Shopper'} · {new Date(sale.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <p className="text-xs font-black text-foreground">
                    Rs. {Number(sale.total).toLocaleString()}
                  </p>
                  <Link
                    href={`/sales/${sale.id}/receipt`}
                    className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border text-[13px] font-bold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                  >
                    Thermal Slip
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </PageContainer>
  );
}
