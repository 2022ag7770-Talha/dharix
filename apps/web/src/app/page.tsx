'use client';

import Link from 'next/link';
import { useState, useEffect } from 'react';
import { DharixLogo } from '@/components/brand/dharix-logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { useAuth } from '@/contexts/auth-context';

export default function HomePage() {
  const { isAuthenticated } = useAuth();
  const [mounted, setMounted] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'checkout' | 'stock' | 'khata' | 'profit'>('checkout');

  useEffect(() => {
    setMounted(true);
  }, []);

  const interactiveFeatures = {
    checkout: {
      tag: 'Express Billing',
      title: 'Sub-Second Counter Checkout',
      description: 'Built for high-volume retail counters. Scan barcodes, search products with fuzzy autocomplete, select walk-in shoppers or khata customers, and print thermal receipts in under 3 seconds.',
      bullets: [
        'Instant SKU and Barcode keyboard shortcuts',
        'Automatic split-second change calculation',
        'Supports Cash, Card, Bank Transfer, and Udhaar balance',
        '80mm & 58mm thermal receipt printing',
      ],
      previewStats: [
        { label: 'Avg Checkout Speed', value: '1.8 sec' },
        { label: 'Input Modes', value: 'Barcode / Touch / Search' },
        { label: 'Receipt Format', value: 'Thermal (ESC/POS)' },
      ],
    },
    stock: {
      tag: 'Zero Overselling',
      title: 'Atomic Live Inventory Sync',
      description: 'Stock levels update atomically across all registers using optimistic locking. Low-stock thresholds alert you before popular items run out.',
      bullets: [
        'Multi-counter synchronized stock balance',
        'Automatic reduction upon sale confirmation',
        'Purchase orders & manual batch adjustments',
        'Defective goods and customer returns tracking',
      ],
      previewStats: [
        { label: 'Stock Latency', value: '< 15ms' },
        { label: 'Concurrency Engine', value: 'Optimistic Locking' },
        { label: 'Movement Logs', value: '100% Audited' },
      ],
    },
    khata: {
      tag: 'Udhaar Management',
      title: 'Digital Customer Credit Ledger',
      description: 'Replace paper khata notebooks with a secure, automated ledger. Keep track of trusted customers, credit limits, and historical repayments with zero discrepancies.',
      bullets: [
        'Automatic balance increase on credit sales',
        'Pre-set customizable credit limits per customer',
        'Partial payment recording with real-time balance update',
        'Itemized transaction history for every customer',
      ],
      previewStats: [
        { label: 'Ledger Type', value: 'Double-Entry Audit' },
        { label: 'Khata Disputes', value: '0% Discrepancies' },
        { label: 'Payment Logging', value: 'Partial / Full' },
      ],
    },
    profit: {
      tag: 'Financial Accuracy',
      title: 'Real-Time Net Profit & COGS',
      description: 'Know your exact daily profits. Every sale item preserves an immutable snapshot of wholesale cost at the moment of purchase, guaranteeing historic financial reports are never distorted.',
      bullets: [
        'Revenue - Cost of Goods Sold (COGS) = Gross Profit',
        'Operating shop expenses automatically deducted for Net Profit',
        'Daily, weekly, and monthly sales trend charts',
        'Category-wise revenue and margin breakdowns',
      ],
      previewStats: [
        { label: 'Currency', value: 'PKR (Pakistani Rupee)' },
        { label: 'Cost Basis', value: 'Frozen Snapshot' },
        { label: 'P&L Reports', value: 'Daily / Monthly' },
      ],
    },
  };

  const featureCards = [
    {
      icon: (
        <svg className="w-6 h-6 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
        </svg>
      ),
      title: 'Rapid Point of Sale (POS)',
      description: 'Blazing fast counter checkout with keyboard hotkeys, barcode scanning, custom discounts, and one-click receipt prints.',
      badge: 'Counter Sales',
    },
    {
      icon: (
        <svg className="w-6 h-6 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
        </svg>
      ),
      title: 'Live Inventory & Alerts',
      description: 'Real-time stock tracking with concurrency locks that prevent overselling across multiple cash registers.',
      badge: 'Zero Overselling',
    },
    {
      icon: (
        <svg className="w-6 h-6 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
        </svg>
      ),
      title: 'Customer Khata & Ledger',
      description: 'Built specifically for local credit habits. Track customer outstanding balances and partial payment histories automatically.',
      badge: 'Khata System',
    },
    {
      icon: (
        <svg className="w-6 h-6 text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
        </svg>
      ),
      title: 'Automatic Profit & Loss',
      description: 'Accurate gross and net profit accounting in PKR. Cost of goods sold is frozen at checkout time to preserve accounting history.',
      badge: 'Financial Clarity',
    },
    {
      icon: (
        <svg className="w-6 h-6 text-rose-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
        </svg>
      ),
      title: 'Expense Tracking',
      description: 'Record utility bills, shop rent, transport, salaries, and daily tea expenses to understand your exact monthly overhead.',
      badge: 'Cost Control',
    },
    {
      icon: (
        <svg className="w-6 h-6 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
        </svg>
      ),
      title: 'Print Thermal Receipts',
      description: 'Clean, printable receipts formatted for standard thermal POS printers (80mm & 58mm) and desktop printers.',
      badge: 'Print Ready',
    },
  ];

  const workflowSteps = [
    {
      step: '01',
      title: 'Setup Products & Prices',
      description: 'Add your product catalog, categories, barcodes, wholesale cost price, and retail sale price with default units.',
    },
    {
      step: '02',
      title: 'Ring Up Sales via POS',
      description: 'Cashiers scan or search items, select customer accounts or walk-ins, and checkout in seconds.',
    },
    {
      step: '03',
      title: 'Stock & Ledger Auto-Update',
      description: 'Available inventory decrements instantly, credit balances log to the customer khata ledger, and a payment receipt is issued.',
    },
    {
      step: '04',
      title: 'Review Profits & Trends',
      description: 'Check daily revenue, Net Profit, high-performing products, and categorized expenses right on your dashboard.',
    },
  ];

  const [livePublicPlans, setLivePublicPlans] = useState<
    Array<{
      tier: string;
      displayName: string;
      tagline: string;
      monthlyPricePkr: number;
      annualPricePkr: number;
      maxStores: number | null;
      maxUsersPerStore: number | null;
      trialDurationDays?: number;
      featuresList: string[];
    }>
  >([]);

  useEffect(() => {
    const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';
    fetch(`${apiBase}/subscriptions/public-plans`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          setLivePublicPlans(data);
        }
      })
      .catch(() => {});
  }, []);

  const fallbackPlans = [
    {
      name: 'Simple Shop (Express)',
      price: 'Rs. 1,000',
      period: 'per month',
      description: 'Ultra-fast cash register POS for bakeries, kiosks & general stores with instant item entry.',
      features: [
        '1 Store Branch & 2 Staff Seats',
        'Express Register Keypad Mode (direct Rs. billing)',
        '+ Quick Add Item right inside POS checkout',
        'Thermal slips, Khata & daily cash totals',
      ],
      highlighted: false,
      cta: 'Start Express Register',
      href: '/register',
    },
    {
      name: 'Basic Retail',
      price: 'Rs. 2,500',
      period: 'per month',
      description: 'Perfect for single-branch supermarkets, pharmacies, and retail counters across Pakistan.',
      features: [
        '1 Store Branch & 2 Staff Seats',
        'High-speed POS checkout & 80mm thermal receipts',
        'Real-time inventory & Khata ledger',
        'FBR POS & GST tax rules',
        'Bulk Excel (.xlsx) catalog import',
      ],
      highlighted: false,
      cta: 'Start Free Trial',
      href: '/register',
    },
    {
      name: 'Pro Multi-Branch',
      price: 'Rs. 5,500',
      period: 'per month',
      description: 'Designed for growing multi-city retail chains, mobile & electronics outlets, and busy marts.',
      features: [
        'Up to 3 City Branches & 5 Staff Seats / Store',
        'IMEI / Serial tracking & Manager PIN override',
        'Inter-branch stock transfers',
        'P&L reports, Z-Reports & Loyalty coupons',
        'Priority local onboarding support',
      ],
      highlighted: true,
      cta: 'Start 3-Day Free Trial',
      href: '/register',
    },
    {
      name: 'Enterprise Chain',
      price: 'Rs. 12,000',
      period: 'per month',
      description: 'For wholesale distributors, multi-branch supermarkets, and large retail networks across Pakistan.',
      features: [
        'Unlimited City Branches & Staff Seats',
        'Dedicated Dharix Account Manager',
        'Full JSON/CSV backups & custom invoice templates',
        'Centralized multi-branch consolidated P&L',
        'Custom FBR & ERP workflows',
      ],
      highlighted: false,
      cta: 'Get Enterprise Access',
      href: '/register',
    },
  ];

  const paidLivePlans = livePublicPlans.filter((p) => p.tier !== 'TRIAL');
  const trialLivePlan = livePublicPlans.find((p) => p.tier === 'TRIAL');
  const trialDays = trialLivePlan?.trialDurationDays ?? 3;

  const plans =
    paidLivePlans.length >= 4
      ? paidLivePlans.slice(0, 4).map((p) => ({
          name: p.displayName || p.tier,
          price: p.monthlyPricePkr > 0 ? `Rs. ${Number(p.monthlyPricePkr).toLocaleString()}` : 'Free',
          period: 'per month',
          description: p.tagline,
          features:
            p.featuresList?.length > 0
              ? p.featuresList
              : [
                  p.maxStores === null ? 'Unlimited Store Branches' : `Up to ${p.maxStores} Store Branch(es)`,
                  p.maxUsersPerStore === null
                    ? 'Unlimited Staff Seats / Store'
                    : `Up to ${p.maxUsersPerStore} Staff Seats per Store`,
                ],
          highlighted: p.tier === 'PRO',
          cta:
            p.tier === 'PRO'
              ? `Start ${trialDays}-Day Free Trial`
              : p.tier === 'ENTERPRISE'
                ? 'Get Enterprise Access'
                : p.tier === 'SIMPLE_SHOP'
                  ? 'Start Express Register'
                  : 'Get Started Free',
          href: '/register',
        }))
      : fallbackPlans;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-background text-foreground flex flex-col selection:bg-primary/20 transition-colors duration-200">
      {/* Flagship Sticky Frosted-Glass Navigation Bar */}
      <header className="sticky top-0 z-50 h-16 w-full bg-white/85 dark:bg-slate-950/85 backdrop-blur-md border-b border-slate-200/70 dark:border-slate-800/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-full flex items-center justify-between gap-4">
          {/* Standardized Dharix Geometric Logo Lockup */}
          <Link href="/" className="flex shrink-0 items-center group">
            <DharixLogo
              size="md"
              markClassName="transition-transform duration-300 group-hover:scale-105"
            />
          </Link>

          {/* Centered Floating Pill Navigation Track */}
          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-1 p-1 rounded-full bg-slate-100/80 dark:bg-slate-900/80 border border-slate-200/60 dark:border-slate-800"
          >
            <a
              href="#interactive-suite"
              className="px-3.5 py-1.5 rounded-full text-sm font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800 hover:shadow-sm transition-all"
            >
              Live Suite
            </a>
            <a
              href="#features"
              className="px-3.5 py-1.5 rounded-full text-sm font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800 hover:shadow-sm transition-all"
            >
              Modules
            </a>
            <a
              href="#how-it-works"
              className="px-3.5 py-1.5 rounded-full text-sm font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800 hover:shadow-sm transition-all"
            >
              Workflow
            </a>
            <a
              href="#pricing"
              className="px-3.5 py-1.5 rounded-full text-sm font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800 hover:shadow-sm transition-all"
            >
              Pricing
            </a>
            <a
              href="#specs"
              className="px-3.5 py-1.5 rounded-full text-sm font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800 hover:shadow-sm transition-all"
            >
              Tech Engine
            </a>
          </nav>

          {/* Desktop Action Group (Clean & Proportional) */}
          <div className="hidden lg:flex shrink-0 items-center gap-2">
            <ThemeToggle className="w-9 h-9 rounded-lg border-transparent bg-transparent shadow-none hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-transparent text-slate-600 dark:text-slate-300" />

            {mounted && isAuthenticated ? (
              <Link
                href="/dashboard"
                className="px-4 py-2 text-sm font-semibold text-white rounded-lg bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] hover:brightness-110 shadow-sm shadow-blue-900/20 inline-flex items-center gap-1.5 transition"
              >
                <span>Go to Dashboard</span>
                <span aria-hidden="true">→</span>
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="px-3.5 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:text-[#0B1E3B] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  className="px-4 py-2 text-sm font-semibold text-white rounded-lg bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] hover:brightness-110 shadow-sm shadow-blue-900/20 inline-flex items-center gap-1.5 transition"
                >
                  <span>Register Free</span>
                  <span aria-hidden="true">→</span>
                </Link>
              </>
            )}
          </div>

          {/* Mobile & Tablet Controls (< lg) */}
          <div className="lg:hidden flex items-center gap-1.5">
            <ThemeToggle className="w-9 h-9 rounded-lg border-transparent bg-transparent shadow-none hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-transparent text-slate-600 dark:text-slate-300" />
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                {mobileMenuOpen ? (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
                )}
              </svg>
            </button>
          </div>
        </div>

        {/* Smooth Mobile / Tablet Drawer (< lg) */}
        {mobileMenuOpen && (
          <div className="lg:hidden absolute left-0 right-0 top-16 z-50 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 pt-3 pb-5 space-y-1.5 shadow-xl">
            <a
              href="#interactive-suite"
              onClick={() => setMobileMenuOpen(false)}
              className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              Live Suite
            </a>
            <a
              href="#features"
              onClick={() => setMobileMenuOpen(false)}
              className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              Modules
            </a>
            <a
              href="#how-it-works"
              onClick={() => setMobileMenuOpen(false)}
              className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              Workflow
            </a>
            <a
              href="#pricing"
              onClick={() => setMobileMenuOpen(false)}
              className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              Pricing
            </a>
            <a
              href="#specs"
              onClick={() => setMobileMenuOpen(false)}
              className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              Tech Engine
            </a>
            <div className="pt-3 mt-2 border-t border-slate-200/70 dark:border-slate-800 flex flex-col gap-2">
              {mounted && isAuthenticated ? (
                <Link
                  href="/dashboard"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full text-center py-2.5 text-sm font-semibold text-white rounded-lg bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] shadow-sm"
                >
                  Go to Dashboard →
                </Link>
              ) : (
                <>
                  <Link
                    href="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full text-center py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                  >
                    Sign In
                  </Link>
                  <Link
                    href="/register"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full text-center py-2.5 text-sm font-semibold text-white rounded-lg bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] shadow-sm"
                  >
                    Register Free →
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Hero Section with Ambient Tech Glow & Interactive Mockup */}
      <section className="relative overflow-hidden pt-16 pb-20 md:pt-24 md:pb-32 bg-gradient-to-b from-primary/5 via-background to-background">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative z-10">
          {/* Eyebrow badge */}
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-primary/25 bg-primary/10 text-primary dark:text-blue-200 text-[13px] font-bold uppercase tracking-wider mb-6 backdrop-blur shadow-sm">
            <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
            Designed for Pakistani Retail Stores &amp; Supermarkets
          </div>

          {/* Main Headline */}
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-extrabold tracking-tight text-slate-900 dark:text-white max-w-4xl mx-auto leading-[1.15]">
            The Modern <span className="bg-gradient-to-r from-primary to-blue-600 bg-clip-text text-transparent">Retail ERP Platform</span> Built For High-Speed Stores
          </h1>

          {/* Subheading */}
          <p className="mt-6 text-lg sm:text-[21px] text-slate-700 dark:text-slate-200 font-medium max-w-2xl mx-auto leading-relaxed">
            Eliminate register shortages, lost customer credit (udhaar), and inventory blindspots. Dharix powers your counter POS, live stock balance, and daily net profit in PKR.
          </p>

          {/* CTA Buttons */}
          <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4 max-w-md mx-auto">
            <Link
              href="/register"
              className="w-full sm:w-auto inline-flex h-12 items-center justify-center rounded-xl bg-primary px-8 text-base font-bold text-white shadow-lg shadow-primary/25 hover:bg-primary/90 transition-all hover:scale-[1.03] active:scale-[0.98]"
            >
              Get Started Free →
            </Link>
            <Link
              href="/login"
              className="w-full sm:w-auto inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 dark:border-slate-700 bg-card px-8 text-base font-bold text-slate-900 dark:text-white shadow-sm hover:bg-muted hover:border-primary/40 transition-all"
            >
              Sign In to Store
            </Link>
          </div>

          {/* Trust badges */}
          <div className="mt-12 flex flex-wrap items-center justify-center gap-6 sm:gap-10 text-sm text-slate-700 dark:text-slate-200 font-semibold">
            <div className="flex items-center gap-2">
              <svg className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
              </svg>
              No credit card required
            </div>
            <div className="flex items-center gap-2">
              <svg className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
              </svg>
              Standard Currency: PKR (Rs.)
            </div>
            <div className="flex items-center gap-2">
              <svg className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
              </svg>
              Multi-Tenant Isolated Workspace
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Retail Suite Showcase (Tabbed Experience) */}
      <section id="interactive-suite" className="py-20 bg-muted/40 border-y border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-12">
            <h2 className="text-xs font-bold uppercase tracking-widest text-primary mb-3">Interactive Tour</h2>
            <p className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
              Built For Every Critical Retail Touchpoint
            </p>
            <p className="mt-4 text-muted-foreground text-base">
              Click through the modules below to see how Dharix unifies your counter checkout with real-time back-office bookkeeping.
            </p>
          </div>

          {/* Interactive Navigation Tabs */}
          <div className="flex flex-wrap justify-center gap-2 sm:gap-3 mb-10">
            <button
              onClick={() => setActiveTab('checkout')}
              className={`px-5 py-2.5 rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${
                activeTab === 'checkout'
                  ? 'bg-primary text-primary-foreground shadow-md scale-105'
                  : 'bg-card border border-border text-muted-foreground hover:text-foreground hover:bg-muted'
              }`}
            >
              <span>🛒</span> Point of Sale
            </button>
            <button
              onClick={() => setActiveTab('stock')}
              className={`px-5 py-2.5 rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${
                activeTab === 'stock'
                  ? 'bg-primary text-primary-foreground shadow-md scale-105'
                  : 'bg-card border border-border text-muted-foreground hover:text-foreground hover:bg-muted'
              }`}
            >
              <span>📦</span> Stock Inventory
            </button>
            <button
              onClick={() => setActiveTab('khata')}
              className={`px-5 py-2.5 rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${
                activeTab === 'khata'
                  ? 'bg-primary text-primary-foreground shadow-md scale-105'
                  : 'bg-card border border-border text-muted-foreground hover:text-foreground hover:bg-muted'
              }`}
            >
              <span>👥</span> Customer Khata Ledger
            </button>
            <button
              onClick={() => setActiveTab('profit')}
              className={`px-5 py-2.5 rounded-xl text-sm font-bold transition-all flex items-center gap-2 ${
                activeTab === 'profit'
                  ? 'bg-primary text-primary-foreground shadow-md scale-105'
                  : 'bg-card border border-border text-muted-foreground hover:text-foreground hover:bg-muted'
              }`}
            >
              <span>📊</span> Net Profit Analytics
            </button>
          </div>

          {/* Tab Content Display Card with Tech Shadow & Glow */}
          <div className="rounded-3xl border border-border bg-card p-6 sm:p-10 shadow-xl transition-all duration-300">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              {/* Left Column: Descriptions & Bullets */}
              <div className="lg:col-span-7 space-y-6">
                <span className="inline-flex items-center px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-bold uppercase tracking-wider">
                  {interactiveFeatures[activeTab].tag}
                </span>
                <h3 className="text-2xl sm:text-3xl font-extrabold text-foreground">
                  {interactiveFeatures[activeTab].title}
                </h3>
                <p className="text-muted-foreground text-base leading-relaxed">
                  {interactiveFeatures[activeTab].description}
                </p>

                <ul className="space-y-3">
                  {interactiveFeatures[activeTab].bullets.map((bullet, idx) => (
                    <li key={idx} className="flex items-center gap-3 text-sm font-medium text-foreground">
                      <div className="h-5 w-5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                        ✓
                      </div>
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>

                <div className="pt-4">
                  <Link
                    href="/register"
                    className="inline-flex h-10 items-center justify-center rounded-xl bg-primary px-6 text-sm font-semibold text-primary-foreground shadow hover:bg-primary/90 transition-transform hover:scale-105"
                  >
                    Try This in Your Store →
                  </Link>
                </div>
              </div>

              {/* Right Column: Architectural Live Stats & Preview Pill */}
              <div className="lg:col-span-5 bg-gradient-to-br from-slate-900 to-slate-950 text-slate-100 p-6 sm:p-8 rounded-2xl border border-white/10 shadow-2xl space-y-6">
                <div className="flex items-center justify-between pb-3 border-b border-white/10 text-xs text-slate-600 font-mono">
                  <span>DHARIX_ENGINE_V1</span>
                  <span className="flex items-center gap-1.5 text-emerald-400">
                    <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping"></span>
                    ACTIVE
                  </span>
                </div>

                <div className="space-y-4">
                  {interactiveFeatures[activeTab].previewStats.map((stat, sIdx) => (
                    <div key={sIdx} className="p-3.5 rounded-xl bg-white/5 border border-white/5 flex items-center justify-between">
                      <span className="text-xs text-slate-600 font-medium">{stat.label}</span>
                      <span className="text-sm font-bold text-white font-mono">{stat.value}</span>
                    </div>
                  ))}
                </div>

                <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/20 text-[13px] text-blue-200">
                  ⚡ All operations execute within a single ACID transaction boundary in PostgreSQL.
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Grid Section with Hover Lift Effects */}
      <section id="features" className="py-20 bg-background">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-xs font-bold uppercase tracking-widest text-primary mb-3">Complete Toolkit</h2>
            <p className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
              Engineered Specifically For Retail Operations
            </p>
            <p className="mt-4 text-muted-foreground text-base">
              No bloated enterprise configuration. Everything is pre-tuned for retail shops, supermarkets, pharmacies, and specialty stores.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {featureCards.map((feature, idx) => (
              <div
                key={idx}
                className="group rounded-2xl border border-border bg-card p-7 shadow-sm transition-all duration-300 hover:shadow-xl hover:border-primary/50 hover:-translate-y-1.5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-5">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-muted group-hover:bg-primary/10 transition-colors">
                      {feature.icon}
                    </div>
                    <span className="text-[13px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-primary/10 text-primary">
                      {feature.badge}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-foreground mb-2.5 group-hover:text-primary transition-colors">{feature.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{feature.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works Section */}
      <section id="how-it-works" className="py-20 bg-muted/30 border-y border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-xs font-bold uppercase tracking-widest text-primary mb-3">Straightforward Flow</h2>
            <p className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
              From Product Scan to Profit Accounting in 4 Steps
            </p>
            <p className="mt-4 text-muted-foreground text-base">
              Dharix takes care of all stock deduction and ledger math automatically on the server.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
            {workflowSteps.map((step, idx) => (
              <div
                key={idx}
                className="group relative rounded-2xl border border-border bg-card p-6 shadow-sm transition-all duration-300 hover:shadow-md hover:border-primary/40 hover:-translate-y-1"
              >
                <span className="text-3xl font-black text-primary/30 group-hover:text-primary transition-colors block mb-3">{step.step}</span>
                <h3 className="text-base font-bold text-foreground mb-2">{step.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{step.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Technical Engine & Data Integrity Showcase */}
      <section id="specs" className="py-20 bg-background">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-widest text-primary mb-3">Data Integrity</h2>
              <h3 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground mb-6">
                Built For Accuracy Where Money & Stock Are At Stake
              </h3>
              <p className="text-muted-foreground text-base leading-relaxed mb-6">
                Unlike simple spreadsheet or browser-only apps that risk corrupted numbers or lost udhaar data, Dharix enforces strict server-authoritative integrity:
              </p>

              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <div className="h-6 w-6 rounded-full bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5">
                    ✓
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-foreground">Atomic Database Transactions</h4>
                    <p className="text-xs text-muted-foreground mt-0.5">Stock deductions, ledger entries, payment allocations, and receipt creation succeed together or rollback completely.</p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="h-6 w-6 rounded-full bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5">
                    ✓
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-foreground">Historical Cost Price Freezing</h4>
                    <p className="text-xs text-muted-foreground mt-0.5">Sale items store immutable snapshots of unit costs at checkout time so yesterday’s profit remains accurate even if wholesale supplier rates change.</p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="h-6 w-6 rounded-full bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5">
                    ✓
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-foreground">Strict Tenant Isolation</h4>
                    <p className="text-xs text-muted-foreground mt-0.5">Every database query enforces strict <code>businessId</code> scoping verified through cryptographic JWT signatures.</p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="h-6 w-6 rounded-full bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5">
                    ✓
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-foreground">Optimistic Concurrency Control</h4>
                    <p className="text-xs text-muted-foreground mt-0.5">Simultaneous checkouts on the last unit are resolved cleanly without double-selling or negative inventory glitches.</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Architecture code card with realistic syntax highlighting */}
            <div className="rounded-2xl border border-border bg-slate-950 text-slate-100 p-6 shadow-2xl font-mono text-xs overflow-hidden">
              <div className="flex items-center gap-2 pb-4 mb-4 border-b border-slate-800 text-slate-600">
                <span className="h-3 w-3 rounded-full bg-rose-500"></span>
                <span className="h-3 w-3 rounded-full bg-amber-500"></span>
                <span className="h-3 w-3 rounded-full bg-emerald-500"></span>
                <span className="ml-2 text-[13px]">Dharix Atomic Transaction Pipeline</span>
              </div>
              <pre className="overflow-x-auto text-[13px] leading-relaxed text-slate-300">
{`// Atomic POS Checkout Flow
await prisma.$transaction(async (tx) => {
  1. Validate active items & tenant ownership
  2. Concurrency-check available inventory
  3. Compute subtotal, discount & outstanding
  4. Create Sale snapshot with frozen unit costs
  5. Atomically decrement stockQuantity
  6. Record InventoryMovement (DECREASE)
  7. If customer credit > 0:
     - Record CustomerLedgerEntry (invoice)
     - Update customer.outstandingBalance
  8. Return print-ready sale receipt
});`}
              </pre>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing Section with Hover & Selection Highlight */}
      <section id="pricing" className="py-20 bg-muted/30 border-y border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-xs font-bold uppercase tracking-widest text-primary mb-3">Transparent Plans</h2>
            <p className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
              Affordable Plans For Every Stage of Business
            </p>
            <p className="mt-4 text-muted-foreground text-base">
              Start free with no credit card required. Upgrade when your shop needs additional staff logins and advanced multi-counter tools.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
            {plans.map((plan, idx) => (
              <div
                key={idx}
                className={`rounded-2xl border p-8 flex flex-col justify-between transition-all duration-300 hover:shadow-xl hover:-translate-y-1.5 ${
                  plan.highlighted
                    ? 'border-primary ring-2 ring-primary/20 bg-card shadow-lg relative'
                    : 'border-border bg-card shadow-sm'
                }`}
              >
                {plan.highlighted && (
                  <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider py-1 px-3 rounded-full shadow">
                    Most Popular Choice
                  </span>
                )}

                <div>
                  <h3 className="text-xl font-bold text-foreground">{plan.name}</h3>
                  <div className="mt-4 flex items-baseline gap-1">
                    <span className="text-4xl font-extrabold text-foreground">{plan.price}</span>
                    <span className="text-xs text-muted-foreground font-medium">/{plan.period}</span>
                  </div>
                  <p className="mt-3 text-xs text-muted-foreground leading-relaxed">{plan.description}</p>

                  <ul className="mt-6 space-y-3 text-xs text-muted-foreground border-t border-border pt-6">
                    {plan.features.map((item, fIdx) => (
                      <li key={fIdx} className="flex items-center gap-2.5">
                        <svg className="w-4 h-4 text-primary shrink-0" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                        </svg>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8 pt-6 border-t border-border">
                  <Link
                    href={plan.href}
                    className={`w-full inline-flex h-11 items-center justify-center rounded-xl text-sm font-semibold transition-all ${
                      plan.highlighted
                        ? 'bg-primary text-primary-foreground shadow hover:bg-primary/90'
                        : 'border border-border bg-background hover:bg-muted text-foreground'
                    }`}
                  >
                    {plan.cta}
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Call to Action Banner */}
      <section className="py-16 bg-primary text-primary-foreground relative overflow-hidden">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative z-10">
          <h2 className="text-3xl sm:text-4xl font-black tracking-tight mb-4">
            Ready to Take Control of Your Retail Shop?
          </h2>
          <p className="text-primary-foreground/80 max-w-xl mx-auto text-base mb-8 leading-relaxed">
            Join store owners managing their sales, inventory, and customer ledgers without errors. Create your workspace in 30 seconds.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              href="/register"
              className="w-full sm:w-auto inline-flex h-12 items-center justify-center rounded-xl bg-background text-foreground px-8 font-bold text-sm shadow-lg hover:bg-muted transition-all hover:scale-105"
            >
              Create Free Shop Account
            </Link>
            <Link
              href="/login"
              className="w-full sm:w-auto inline-flex h-12 items-center justify-center rounded-xl border border-primary-foreground/30 px-8 font-semibold text-sm hover:bg-primary-foreground/10 transition-all"
            >
              Sign In Existing Store
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border bg-card py-12 text-sm text-slate-600 dark:text-slate-300">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="flex flex-wrap items-center gap-3">
            <DharixLogo size="sm" />
            <span className="text-slate-600 dark:text-slate-300 font-medium">— Pakistan SMB Retail Management Platform</span>
          </div>

          <div className="flex items-center gap-6 font-medium">
            <Link href="/login" className="hover:text-foreground transition-colors">Sign In</Link>
            <Link href="/register" className="hover:text-foreground transition-colors">Create Account</Link>
            <a href="#features" className="hover:text-foreground transition-colors">Features</a>
            <a href="#pricing" className="hover:text-foreground transition-colors">Pricing</a>
          </div>
        </div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-6 pt-6 border-t border-border/60 text-center text-xs font-medium text-slate-600 dark:text-slate-300">
          © {new Date().getFullYear()} Dharix Retail ERP. All rights reserved.
        </div>
      </footer>
    </div>
  );
}
