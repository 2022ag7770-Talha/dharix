'use client';

import { useId } from 'react';
import { cn } from '@/lib/utils';

type LogoSize = 'sm' | 'md' | 'lg';

const BOX_SIZE_CLASS: Record<LogoSize, string> = {
  sm: 'h-9 w-9 rounded-[10px]',
  md: 'h-10 w-10 rounded-[10px]',
  lg: 'h-11 w-11 rounded-xl',
};

const TITLE_SIZE_CLASS: Record<LogoSize, string> = {
  sm: 'text-base font-extrabold',
  md: 'text-xl font-extrabold',
  lg: 'text-2xl font-extrabold',
};

const SUBTITLE_SIZE_CLASS: Record<LogoSize, string> = {
  sm: 'text-[10px] font-bold tracking-[0.16em]',
  md: 'text-[10.5px] font-bold tracking-[0.18em]',
  lg: 'text-[11px] font-bold tracking-[0.18em]',
};

export interface DharixLogoMarkProps {
  size?: LogoSize;
  /** Optional single-letter override for white-label tenant stores without a logo image. Defaults to the official Dharix monogram. */
  letter?: string;
  /** Optional uploaded image URL for white-label tenant stores. */
  logoUrl?: string | null;
  alt?: string;
  className?: string;
}

/**
 * Custom geometric Dharix SVG brand mark (viewBox="0 0 40 40"):
 * - Rounded square with deep navy (#0B1E3B) -> royal-slate (#163A70 -> #1D4ED8) gradient + hairline inner highlight.
 * - Stylized geometric 'D' monogram: vertical left pillar + sweeping right D-arc + emerald (#34D399) accent dot.
 * - Optically & mathematically centered at (20, 20) with crisp vector edges at 24px, 36px, 40px, and 48px.
 */
export function DharixLogoMark({
  size = 'md',
  letter,
  logoUrl,
  alt = 'Dharix',
  className,
}: DharixLogoMarkProps) {
  const reactId = useId();
  const gradId = `dharix-grad-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  if (logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logoUrl}
        alt={alt}
        className={cn(
          BOX_SIZE_CLASS[size],
          'shrink-0 object-contain border border-border bg-white p-0.5 shadow-sm',
          className,
        )}
      />
    );
  }

  const normalizedLetter = letter?.trim().charAt(0).toUpperCase();
  const isOfficialD = !normalizedLetter || normalizedLetter === 'D';

  return (
    <span
      className={cn(
        BOX_SIZE_CLASS[size],
        'inline-flex shrink-0 items-center justify-center shadow-sm shadow-blue-950/20 select-none overflow-hidden',
        !isOfficialD && 'bg-[var(--store-primary,#0B1E3B)] text-white',
        className,
      )}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 40 40"
        className="h-full w-full block"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label={alt}
      >
        {isOfficialD ? (
          <>
            <defs>
              <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#0B1E3B" />
                <stop offset="55%" stopColor="#163A70" />
                <stop offset="100%" stopColor="#1D4ED8" />
              </linearGradient>
            </defs>
            {/* Gradient container with crisp inner hairline highlight */}
            <rect
              x="0.5"
              y="0.5"
              width="39"
              height="39"
              rx="10"
              fill={`url(#${gradId})`}
              stroke="rgba(255,255,255,0.18)"
              strokeWidth="1"
            />
            {/* Stylized Geometric D Monogram — x: 10.5..29.5 (center 20.0), y: 10..30 (center 20.0) */}
            {/* Left vertical pillar with clean chamfered top */}
            <rect x="10.5" y="10" width="4.3" height="13.5" rx="2.15" fill="#FFFFFF" />
            {/* Emerald momentum accent dot aligned cleanly at pillar base */}
            <circle cx="12.65" cy="27.85" r="2.25" fill="#34D399" />
            {/* Sweeping geometric right D-arc */}
            <path
              fill="#FFFFFF"
              d="M17.8 10H20.4C25.9 10 29.5 14.1 29.5 20C29.5 25.9 25.9 30 20.4 30H17.8V25.8H20.2C23.3 25.8 25.2 23.5 25.2 20C25.2 16.5 23.3 14.2 20.2 14.2H17.8V10Z"
            />
          </>
        ) : (
          <text
            x="20"
            y="20.6"
            textAnchor="middle"
            dominantBaseline="central"
            fill="currentColor"
            fontFamily="Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif"
            fontSize="21"
            fontWeight="800"
          >
            {normalizedLetter}
          </text>
        )}
      </svg>
    </span>
  );
}

export interface DharixLogoProps {
  size?: LogoSize;
  /** Primary brand name. Defaults to standardized 'Dharix'. */
  brandName?: string;
  /** Standard subtitle. Defaults to 'RETAIL ERP'. */
  subtitle?: string;
  /** Optional white-label image URL (authenticated tenant store mode). */
  logoUrl?: string | null;
  /** Show only the square icon mark without text lockup. */
  iconOnly?: boolean;
  /** Invert text colors for dark backgrounds. */
  inverted?: boolean;
  className?: string;
  markClassName?: string;
}

/**
 * Standardized Dharix brand lockup: custom geometric SVG mark + "Dharix" / "RETAIL ERP".
 * Supports white-label branch overrides inside authenticated store workspaces.
 */
export function DharixLogo({
  size = 'md',
  brandName = 'Dharix',
  subtitle = 'RETAIL ERP',
  logoUrl,
  iconOnly = false,
  inverted = false,
  className,
  markClassName,
}: DharixLogoProps) {
  const isCustomBrand = brandName !== 'Dharix';
  const markLetter = isCustomBrand ? brandName.trim().charAt(0).toUpperCase() : 'D';

  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2.5', className)}>
      <DharixLogoMark
        size={size}
        letter={markLetter}
        logoUrl={logoUrl}
        alt={brandName}
        className={markClassName}
      />
      {!iconOnly && (
        <span className="flex min-w-0 flex-col justify-center leading-tight text-left">
          <span
            className={cn(
              'truncate tracking-tight leading-none',
              TITLE_SIZE_CLASS[size],
              inverted ? 'text-white' : 'text-slate-900 dark:text-white',
            )}
          >
            {brandName}
          </span>
          {subtitle && (
            <span
              className={cn(
                'truncate uppercase leading-none mt-0.5',
                SUBTITLE_SIZE_CLASS[size],
                inverted
                  ? 'text-blue-200'
                  : isCustomBrand
                    ? 'text-slate-600 dark:text-slate-300'
                    : 'text-[#1D4ED8] dark:text-blue-400',
              )}
            >
              {subtitle}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
