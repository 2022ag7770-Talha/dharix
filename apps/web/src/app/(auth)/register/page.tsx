'use client';

import {
  Barcode,
  BookOpen,
  Building2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  MapPin,
  User,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { PasswordStrengthMeter } from '@/components/auth/password-strength-meter';
import { DharixLogo } from '@/components/brand/dharix-logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { useAuth } from '@/contexts/auth-context';

export default function RegisterPage() {
  const [businessName, setBusinessName] = useState('');
  const [city, setCity] = useState('Lahore');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const { login } = useAuth();
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password, businessName, city }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.message || 'Registration failed. Please check your details and try again.');
      }

      const data = await response.json();
      login(data.accessToken, data.refreshToken, data.user);
      router.push('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen lg:h-screen lg:max-h-screen w-full flex items-center justify-center px-4 sm:px-8 lg:px-12 py-10 lg:py-3 bg-slate-50 dark:bg-[#070b14] text-slate-900 dark:text-slate-100 transition-colors duration-300 relative overflow-y-auto lg:overflow-hidden antialiased select-none">
      <div className="absolute top-[-10%] left-[-5%] w-[45rem] h-[45rem] bg-blue-500/10 dark:bg-blue-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-5%] w-[45rem] h-[45rem] bg-blue-500/10 dark:bg-blue-600/15 rounded-full blur-3xl pointer-events-none" />

      {/* Top right clean theme toggle button (no redundant text, comfortable margin from browser header) */}
      <div className="absolute top-7 right-8 sm:top-8 sm:right-12 z-30">
        <ThemeToggle className="h-10 w-10 rounded-2xl shadow-xs border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xs hover:scale-105 transition-transform" />
      </div>

      <div className="w-full max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center relative z-10">
        
        {/* Left Column: Business Setup & Multi-Retail Architecture */}
        <div className="lg:col-span-7 flex flex-col justify-center space-y-5 text-left order-2 lg:order-1">
          <div className="space-y-2.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-100/80 dark:bg-blue-950/70 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-bold">
              <span className="h-2 w-2 rounded-full bg-blue-600 animate-pulse"></span>
              <span>Cloud Retail Setup</span>
            </div>

            <h1 className="text-3xl sm:text-4xl xl:text-5xl font-black tracking-tight text-slate-900 dark:text-white leading-[1.14]">
              Set up your retail store in{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 via-blue-600 to-blue-700 dark:from-blue-400 dark:via-blue-400 dark:to-sky-300">
                less than 30 seconds.
              </span>
            </h1>

            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-xl leading-relaxed">
              Start issuing receipts, tracking supplier GRN stock, and managing customer udhaar khata immediately with zero hardware setup hassle.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-3.5 sm:p-4 shadow-sm backdrop-blur-xs space-y-2">
              <div className="flex items-center gap-2 text-slate-800 dark:text-slate-200 font-bold text-xs sm:text-sm">
                <Barcode className="h-4 w-4 text-blue-600" />
                <span>Multi-Counter POS</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Connect USB barcode scanners and 80mm ESC/POS thermal printers instantly with real-time stock sync.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-3.5 sm:p-4 shadow-sm backdrop-blur-xs space-y-2">
              <div className="flex items-center gap-2 text-slate-800 dark:text-slate-200 font-bold text-xs sm:text-sm">
                <BookOpen className="h-4 w-4 text-amber-600" />
                <span>Customer Khata Engine</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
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

        {/* Right Column: Register Card */}
        <div className="lg:col-span-5 w-full max-w-md xl:max-w-lg mx-auto order-1 lg:order-2">
          <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-xl shadow-slate-200/50 dark:shadow-none border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-3.5 transition-all duration-300">
            
            <div className="flex flex-col items-center text-center space-y-1">
              <Link href="/" className="inline-flex items-center group">
                <DharixLogo
                  size="lg"
                  markClassName="shadow-md transition-transform duration-300 group-hover:scale-105"
                />
              </Link>
            </div>

            {error && (
              <div className="flex items-start gap-2 p-2.5 text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-xl">
                <span>⚠️</span>
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="space-y-1 sm:col-span-7">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300" htmlFor="businessName">
                    Company / Store Name
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-600 dark:text-slate-500">
                      <Building2 className="h-4 w-4" />
                    </div>
                    <input
                      id="businessName"
                      type="text"
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="e.g. Al-Madina Mart"
                      required
                      disabled={isLoading}
                      className="w-full h-11 pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 text-slate-900 dark:text-white text-sm shadow-xs transition-all focus:bg-white dark:focus:bg-slate-950 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 placeholder:text-slate-600 dark:placeholder:text-slate-600"
                    />
                  </div>
                </div>

                <div className="space-y-1 sm:col-span-5">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300" htmlFor="city">
                    Branch City
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-600 dark:text-slate-500">
                      <MapPin className="h-4 w-4" />
                    </div>
                    <input
                      id="city"
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Lahore"
                      required
                      disabled={isLoading}
                      className="w-full h-11 pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 text-slate-900 dark:text-white text-sm shadow-xs transition-all focus:bg-white dark:focus:bg-slate-950 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 placeholder:text-slate-600 dark:placeholder:text-slate-600"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300" htmlFor="name">
                  Owner Full Name
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-600 dark:text-slate-500">
                    <User className="h-4 w-4" />
                  </div>
                  <input
                    id="name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Tariq Mehmood"
                    required
                    disabled={isLoading}
                    className="w-full h-11 pl-11 pr-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 text-slate-900 dark:text-white text-sm shadow-xs transition-all focus:bg-white dark:focus:bg-slate-950 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 placeholder:text-slate-600 dark:placeholder:text-slate-600"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300" htmlFor="email">
                  Email Address
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-600 dark:text-slate-500">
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
                    className="w-full h-11 pl-11 pr-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 text-slate-900 dark:text-white text-sm shadow-xs transition-all focus:bg-white dark:focus:bg-slate-950 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 placeholder:text-slate-600 dark:placeholder:text-slate-600"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300" htmlFor="password">
                  Password (Min. 8 characters)
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-600 dark:text-slate-500">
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
                    className="w-full h-11 pl-11 pr-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 text-slate-900 dark:text-white text-sm shadow-xs transition-all focus:bg-white dark:focus:bg-slate-950 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 placeholder:text-slate-600 dark:placeholder:text-slate-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-600 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 transition-colors"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <PasswordStrengthMeter password={password} />
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full h-11 sm:h-12 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] hover:brightness-110 text-white font-bold text-sm sm:text-base shadow-md shadow-blue-900/20 transition-all hover:scale-[1.01] active:scale-[0.99] disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer mt-1"
              >
                {isLoading ? (
                  <>
                    <svg className="animate-spin h-4 w-4 text-current" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"></path>
                    </svg>
                    <span>Configuring Store...</span>
                  </>
                ) : (
                  <span>Start 3-Day Free Trial</span>
                )}
              </button>
            </form>

            <div className="pt-1 text-center text-xs text-slate-600 dark:text-slate-400">
              <span>Already have an account? </span>
              <Link href="/login" className="text-blue-600 dark:text-blue-400 font-bold hover:underline">
                Sign in to store →
              </Link>
            </div>

          </div>
        </div>

      </div>
    </div>
  );
}
