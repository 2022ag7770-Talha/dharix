'use client';

import { useContext, useEffect, useState } from 'react';
import { ThemeContext } from '@/app/providers';
import { cn } from '@/lib/utils';

export function ThemeToggle({ className = '' }: { className?: string }) {
  const [mounted, setMounted] = useState(false);
  const themeCtx = useContext(ThemeContext);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!themeCtx) return null;

  const { theme, setTheme } = themeCtx;
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      className={cn(
        'inline-flex items-center justify-center h-9 w-9 rounded-xl border border-border bg-card text-foreground shadow-sm transition-all hover:bg-muted hover:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/20',
        className,
      )}
      aria-label="Toggle theme"
      title={mounted ? `Switch to ${isDark ? 'light' : 'dark'} mode` : 'Toggle theme'}
    >
      {!mounted ? (
        <span className="w-4 h-4 block" />
      ) : isDark ? (
        // Sun Icon for Dark Mode (click to switch to light)
        <svg className="w-4 h-4 text-amber-400 transition-transform duration-300 rotate-0 hover:rotate-90" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="currentColor" fillOpacity="0.2" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
        </svg>
      ) : (
        // Moon Icon for Light Mode (click to switch to dark)
        <svg className="w-4 h-4 text-slate-700 transition-transform duration-300 rotate-0 hover:-rotate-12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" fill="currentColor" fillOpacity="0.1" />
        </svg>
      )}
    </button>
  );
}
