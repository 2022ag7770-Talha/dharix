'use client';

import {
  BadgeCheck,
  Barcode,
  BookOpen,
  Building2,
  Crown,
  Eye,
  EyeOff,
  Home,
  Lock,
  Mail,
  MapPin,
  Phone,
  Store,
  User,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { PasswordStrengthMeter } from '@/components/auth/password-strength-meter';
import { DharixLogo } from '@/components/brand/dharix-logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { useAuth } from '@/contexts/auth-context';

type PlanTierKey = 'TRIAL' | 'SIMPLE_SHOP' | 'BASIC' | 'PRO' | 'ENTERPRISE';
type BusinessTypeKey =
  | 'SUPERMARKET'
  | 'PHARMACY'
  | 'APPAREL'
  | 'ELECTRONICS'
  | 'BAKERY_GENERAL'
  | 'SIMPLE_SHOP';

interface PublicPlanOption {
  tier: PlanTierKey;
  displayName: string;
  name?: string;
  monthlyPricePkr: number;
  pricePkr?: number;
  trialDurationDays?: number;
  tagline?: string;
}

const FALLBACK_PLANS: PublicPlanOption[] = [
  { tier: 'TRIAL', displayName: '3-Day Free Trial', monthlyPricePkr: 0, trialDurationDays: 3 },
  { tier: 'SIMPLE_SHOP', displayName: 'Simple Shop (Express)', monthlyPricePkr: 1000 },
  { tier: 'BASIC', displayName: 'Basic Retail', monthlyPricePkr: 2500 },
  { tier: 'PRO', displayName: 'Pro Multi-Branch', monthlyPricePkr: 5500 },
  { tier: 'ENTERPRISE', displayName: 'Enterprise Chain', monthlyPricePkr: 12000 },
];

const BUSINESS_TYPES: Array<{ value: BusinessTypeKey; label: string }> = [
  { value: 'SUPERMARKET', label: 'Supermarket / Mart' },
  { value: 'PHARMACY', label: 'Pharmacy / Medical' },
  { value: 'APPAREL', label: 'Apparel / Footwear' },
  { value: 'ELECTRONICS', label: 'Mobile / Electronics' },
  { value: 'BAKERY_GENERAL', label: 'Bakery / General Store' },
  { value: 'SIMPLE_SHOP', label: 'Simple Karyana Shop' },
];

function formatPlanOptionLabel(plan: PublicPlanOption): string {
  const label = plan.displayName || plan.name || plan.tier;
  const price = Number(plan.monthlyPricePkr ?? plan.pricePkr ?? 0);
  if (plan.tier === 'TRIAL' || price <= 0) {
    return `${label} — Rs. 0`;
  }
  return `${label} — Rs. ${price.toLocaleString()}/mo`;
}

export default function RegisterPage() {
  const [plans, setPlans] = useState<PublicPlanOption[]>(FALLBACK_PLANS);
  const [selectedPlanTier, setSelectedPlanTier] = useState<PlanTierKey>('TRIAL');
  const [businessType, setBusinessType] = useState<BusinessTypeKey>('SUPERMARKET');
  const [companyName, setCompanyName] = useState('');
  const [branchCity, setBranchCity] = useState('Lahore');
  const [branchAddress, setBranchAddress] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [referredByManagerId, setReferredByManagerId] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const { login } = useAuth();
  const router = useRouter();

  useEffect(() => {
    let active = true;

    if (typeof window !== 'undefined') {
      const urlPlan = new URLSearchParams(window.location.search).get('plan')?.toUpperCase() as PlanTierKey | undefined;
      if (urlPlan && ['TRIAL', 'SIMPLE_SHOP', 'BASIC', 'PRO', 'ENTERPRISE'].includes(urlPlan)) {
        setSelectedPlanTier(urlPlan);
      }
      const urlRef = new URLSearchParams(window.location.search).get('ref');
      if (urlRef) setReferredByManagerId(urlRef);
    }

    fetch('/api/plans', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !Array.isArray(data) || data.length === 0) return;
        const normalized: PublicPlanOption[] = data
          .filter((p) => p && typeof p.tier === 'string')
          .map((p) => ({
            tier: p.tier as PlanTierKey,
            displayName: p.displayName || p.name || p.tier,
            monthlyPricePkr: Number(p.monthlyPricePkr ?? p.pricePkr ?? 0),
            trialDurationDays: Number(p.trialDurationDays ?? 3) || 3,
            tagline: p.tagline,
          }));
        if (normalized.length > 0) {
          setPlans(normalized);
        }
      })
      .catch(() => {
        // Keep fallback tiers if public plans endpoint is temporarily unreachable
      });

    return () => {
      active = false;
    };
  }, []);

  const selectedPlan = useMemo(
    () => plans.find((p) => p.tier === selectedPlanTier) ?? plans[0] ?? FALLBACK_PLANS[0],
    [plans, selectedPlanTier],
  );

  const submitButtonLabel = useMemo(() => {
    if (selectedPlan.tier === 'TRIAL') {
      const days = selectedPlan.trialDurationDays || 3;
      return `Start ${days}-Day Free Trial`;
    }
    return `Continue with ${selectedPlan.displayName}`;
  }, [selectedPlan]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!companyName.trim() || companyName.trim().length < 2) {
      setError('Please enter your Company / Store Name (at least 2 characters).');
      return;
    }
    if (!branchCity.trim()) {
      setError('Please enter your Branch City.');
      return;
    }
    if (!ownerName.trim() || ownerName.trim().length < 2) {
      setError('Please enter the Owner Full Name.');
      return;
    }

    setIsLoading(true);

    try {
      const payload: Record<string, string> = {
        companyName: companyName.trim(),
        businessName: companyName.trim(),
        branchCity: branchCity.trim(),
        city: branchCity.trim(),
        ownerName: ownerName.trim(),
        name: ownerName.trim(),
        email: email.trim(),
        password,
        businessType,
        selectedPlanTier,
      };
      if (branchAddress.trim()) payload.branchAddress = branchAddress.trim();
      if (phone.trim()) payload.phone = phone.trim();
      if (referredByManagerId.trim()) payload.referredByManagerId = referredByManagerId.trim();

      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        const msg = Array.isArray(data?.message)
          ? data.message.join(', ')
          : typeof data?.message === 'string' && data.message.trim()
            ? data.message
            : 'Registration failed. Please verify your details and try again.';
        throw new Error(msg);
      }

      login(data.accessToken, data.refreshToken, data.user);
      router.push(selectedPlanTier === 'TRIAL' ? '/dashboard' : '/subscription');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center px-4 sm:px-8 lg:px-12 py-8 bg-slate-50 dark:bg-[#070b14] text-slate-900 dark:text-slate-100 transition-colors duration-300 relative overflow-y-auto antialiased">
      <div className="absolute top-[-10%] left-[-5%] w-[45rem] h-[45rem] bg-blue-500/10 dark:bg-blue-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-5%] w-[45rem] h-[45rem] bg-blue-500/10 dark:bg-blue-600/15 rounded-full blur-3xl pointer-events-none" />

      <div className="absolute top-6 right-6 sm:top-8 sm:right-10 z-30">
        <ThemeToggle className="h-10 w-10 rounded-2xl shadow-xs border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xs hover:scale-105 transition-transform" />
      </div>

      <div className="w-full max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center relative z-10">
        {/* Left Column: Business Setup & Multi-Retail Architecture */}
        <div className="lg:col-span-6 xl:col-span-7 flex flex-col justify-center space-y-5 text-left order-2 lg:order-1">
          <div className="space-y-2.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-100/80 dark:bg-blue-950/70 border border-blue-200 dark:border-blue-800 text-[#1D4ED8] dark:text-blue-300 text-xs font-bold">
              <span className="h-2 w-2 rounded-full bg-[#1D4ED8] animate-pulse" />
              <span>Cloud Retail Setup</span>
            </div>

            <h1 className="text-3xl sm:text-4xl xl:text-5xl font-black tracking-tight text-slate-900 dark:text-white leading-[1.14]">
              Set up your retail store in{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#0B1E3B] via-[#1D4ED8] to-blue-600 dark:from-blue-400 dark:via-blue-400 dark:to-sky-300">
                less than 30 seconds.
              </span>
            </h1>

            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-xl leading-relaxed">
              Start issuing receipts, tracking supplier GRN stock, and managing customer udhaar khata immediately with zero hardware setup hassle.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-4 shadow-sm backdrop-blur-xs space-y-2">
              <div className="flex items-center gap-2 text-slate-800 dark:text-slate-200 font-bold text-xs sm:text-sm">
                <Barcode className="h-4 w-4 text-[#1D4ED8]" />
                <span>Multi-Counter POS</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Connect USB barcode scanners and 80mm ESC/POS thermal printers instantly with real-time stock sync.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-4 shadow-sm backdrop-blur-xs space-y-2">
              <div className="flex items-center gap-2 text-slate-800 dark:text-slate-200 font-bold text-xs sm:text-sm">
                <BookOpen className="h-4 w-4 text-amber-600" />
                <span>Customer Khata Engine</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Itemized udhaar ledgers, payment tracking, customer debt limits, and real-time cash flow audit trails.
              </p>
            </div>
          </div>

          {/* Business Sectors Covered */}
          <div className="space-y-2 pt-1 max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Covers all retail store sectors:
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center px-3 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 shadow-2xs">
                🛒 Supermarkets &amp; Marts
              </span>
              <span className="inline-flex items-center px-3 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 shadow-2xs">
                💊 Pharmacies &amp; Medical
              </span>
              <span className="inline-flex items-center px-3 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 shadow-2xs">
                👕 Apparel &amp; Footwear
              </span>
              <span className="inline-flex items-center px-3 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 shadow-2xs">
                ⚡ Mobile &amp; Electronics
              </span>
              <span className="inline-flex items-center px-3 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 shadow-2xs">
                🍞 Bakeries &amp; General Stores
              </span>
            </div>
          </div>
        </div>

        {/* Right Column: Upgraded Register Card */}
        <div className="lg:col-span-6 xl:col-span-5 w-full max-w-xl mx-auto order-1 lg:order-2">
          <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-xl shadow-slate-200/50 dark:shadow-none border border-slate-200 dark:border-slate-800 p-5 sm:p-7 space-y-3.5 transition-all duration-300">
            <div className="flex flex-col items-center text-center space-y-1">
              <Link href="/" className="inline-flex items-center group">
                <DharixLogo
                  size="lg"
                  markClassName="shadow-md transition-transform duration-300 group-hover:scale-105"
                />
              </Link>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Create your store account &amp; choose your plan
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 p-2.5 text-xs font-semibold text-[#DC2626] dark:text-red-200 bg-[#FEF2F2] dark:bg-red-950/40 border border-red-300 dark:border-red-900 rounded-xl"
              >
                <span className="shrink-0">⚠️</span>
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-2.5">
              {/* Row 1: Plan Selector & Business Type */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label
                    className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300"
                    htmlFor="selectedPlanTier"
                  >
                    Subscription Plan <span className="text-[#DC2626]">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#1D4ED8] dark:text-blue-400">
                      <Crown className="h-4 w-4" />
                    </div>
                    <select
                      id="selectedPlanTier"
                      value={selectedPlanTier}
                      onChange={(e) => setSelectedPlanTier(e.target.value as PlanTierKey)}
                      disabled={isLoading}
                      className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 text-slate-900 dark:text-white text-xs font-semibold shadow-xs transition-all focus:bg-white dark:focus:bg-slate-950 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-600/20"
                    >
                      {plans.map((p) => (
                        <option key={p.tier} value={p.tier}>
                          {formatPlanOptionLabel(p)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300"
                    htmlFor="businessType"
                  >
                    Store / Account Type <span className="text-[#DC2626]">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-600 dark:text-slate-400">
                      <Store className="h-4 w-4" />
                    </div>
                    <select
                      id="businessType"
                      value={businessType}
                      onChange={(e) => setBusinessType(e.target.value as BusinessTypeKey)}
                      disabled={isLoading}
                      className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 text-slate-900 dark:text-white text-xs font-semibold shadow-xs transition-all focus:bg-white dark:focus:bg-slate-950 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-600/20"
                    >
                      {BUSINESS_TYPES.map((bt) => (
                        <option key={bt.value} value={bt.value}>
                          {bt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Row 2: Company / Store Name & Branch City */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="space-y-1 sm:col-span-7">
                  <label
                    className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300"
                    htmlFor="companyName"
                  >
                    Company / Store Name <span className="text-[#DC2626]">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                      <Building2 className="h-4 w-4" />
                    </div>
                    <input
                      id="companyName"
                      type="text"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="e.g. Al-Madina Mart"
                      required
                      disabled={isLoading}
                      className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 text-slate-900 dark:text-white text-sm shadow-xs transition-all focus:bg-white dark:focus:bg-slate-950 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-600/20 placeholder:text-slate-500"
                    />
                  </div>
                </div>

                <div className="space-y-1 sm:col-span-5">
                  <label
                    className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300"
                    htmlFor="branchCity"
                  >
                    Branch City <span className="text-[#DC2626]">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                      <MapPin className="h-4 w-4" />
                    </div>
                    <input
                      id="branchCity"
                      type="text"
                      value={branchCity}
                      onChange={(e) => setBranchCity(e.target.value)}
                      placeholder="Lahore"
                      required
                      disabled={isLoading}
                      className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 text-slate-900 dark:text-white text-sm shadow-xs transition-all focus:bg-white dark:focus:bg-slate-950 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-600/20 placeholder:text-slate-500"
                    />
                  </div>
                </div>
              </div>

              {/* Row 3: Full Branch Address */}
              <div className="space-y-1">
                <label
                  className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300"
                  htmlFor="branchAddress"
                >
                  Full Branch Address <span className="text-[#DC2626]">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <Home className="h-4 w-4" />
                  </div>
                  <input
                    id="branchAddress"
                    type="text"
                    value={branchAddress}
                    onChange={(e) => setBranchAddress(e.target.value)}
                    placeholder="e.g. Shop #12, Main Boulevard, Gulberg III"
                    required
                    disabled={isLoading}
                    className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 text-slate-900 dark:text-white text-sm shadow-xs transition-all focus:bg-white dark:focus:bg-slate-950 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-600/20 placeholder:text-slate-500"
                  />
                </div>
              </div>

              {/* Row 4: Owner Full Name & Phone / WhatsApp */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label
                    className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300"
                    htmlFor="ownerName"
                  >
                    Owner Full Name <span className="text-[#DC2626]">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                      <User className="h-4 w-4" />
                    </div>
                    <input
                      id="ownerName"
                      type="text"
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="e.g. Tariq Mehmood"
                      required
                      disabled={isLoading}
                      className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 text-slate-900 dark:text-white text-sm shadow-xs transition-all focus:bg-white dark:focus:bg-slate-950 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-600/20 placeholder:text-slate-500"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300"
                    htmlFor="phone"
                  >
                    Phone / WhatsApp <span className="text-[#DC2626]">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                      <Phone className="h-4 w-4" />
                    </div>
                    <input
                      id="phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="0300-1234567"
                      required
                      disabled={isLoading}
                      className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 text-slate-900 dark:text-white text-sm shadow-xs transition-all focus:bg-white dark:focus:bg-slate-950 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-600/20 placeholder:text-slate-500"
                    />
                  </div>
                </div>
              </div>

              {/* Row 5: Email Address */}
              <div className="space-y-1">
                <label
                  className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300"
                  htmlFor="email"
                >
                  Email Address <span className="text-[#DC2626]">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <Mail className="h-4 w-4" />
                  </div>
                  <input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@business.pk"
                    required
                    disabled={isLoading}
                    className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 text-slate-900 dark:text-white text-sm shadow-xs transition-all focus:bg-white dark:focus:bg-slate-950 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-600/20 placeholder:text-slate-500"
                  />
                </div>
              </div>

              {/* Row 6: Password */}
              <div className="space-y-1">
                <label
                  className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300"
                  htmlFor="password"
                >
                  Password (Min. 8 characters) <span className="text-[#DC2626]">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <Lock className="h-4 w-4" />
                  </div>
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    minLength={8}
                    disabled={isLoading}
                    className="w-full h-10 pl-9 pr-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 text-slate-900 dark:text-white text-sm shadow-xs transition-all focus:bg-white dark:focus:bg-slate-950 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-600/20 placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition-colors"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <PasswordStrengthMeter password={password} />
              </div>

              {/* Row 7: Optional Dharix Manager Referral ID */}
              <div className="space-y-1">
                <label
                  className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300"
                  htmlFor="referredByManagerId"
                >
                  Referred by Manager ID <span className="font-normal normal-case text-slate-500">(Optional)</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <BadgeCheck className="h-4 w-4" />
                  </div>
                  <input
                    id="referredByManagerId"
                    type="text"
                    value={referredByManagerId}
                    onChange={(e) => setReferredByManagerId(e.target.value)}
                    placeholder="e.g. Manager ID or email (optional)"
                    disabled={isLoading}
                    className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 text-slate-900 dark:text-white text-sm shadow-xs transition-all focus:bg-white dark:focus:bg-slate-950 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-600/20 placeholder:text-slate-500"
                  />
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Enter a Dharix Manager ID if a representative referred you.
                </p>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full h-11 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] hover:brightness-110 text-white font-bold text-sm sm:text-base shadow-md shadow-blue-900/20 transition-all hover:scale-[1.01] active:scale-[0.99] disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer mt-1"
              >
                {isLoading ? (
                  <>
                    <svg className="animate-spin h-4 w-4 text-current" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                    </svg>
                    <span>Configuring Store...</span>
                  </>
                ) : (
                  <span>{submitButtonLabel}</span>
                )}
              </button>
            </form>

            <div className="pt-1 text-center text-xs text-slate-600 dark:text-slate-400">
              <span>Already have an account? </span>
              <Link href="/login" className="text-[#1D4ED8] dark:text-blue-400 font-bold hover:underline">
                Sign in to store →
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
