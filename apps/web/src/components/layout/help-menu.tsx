'use client';

import { BookOpen, HelpCircle, Keyboard, LifeBuoy, PlayCircle } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { triggerKeyboardShortcutsModal } from '@/components/pos/keyboard-shortcuts-modal';
import { cn } from '@/lib/utils';

export function HelpMenu() {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={menuRef} className="relative">
      <button className={cn('flex min-h-10 min-w-10 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground', open && 'bg-muted text-foreground')} type="button" aria-label="Help" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((currentOpen) => !currentOpen)}>
        <HelpCircle className="h-4 w-4" aria-hidden="true" />
      </button>
      {open ? (
        <div className="fixed left-4 right-4 top-16 z-50 w-auto rounded-lg border border-border bg-popover p-1.5 text-popover-foreground shadow-md sm:absolute sm:left-auto sm:right-0 sm:top-12 sm:w-72 sm:max-w-[calc(100vw-2rem)]" role="menu" aria-label="Help options">
          <div className="border-b border-border px-3 py-2.5">
            <p className="text-sm font-semibold">Help and support</p>
            <p className="mt-0.5 text-xs text-muted-foreground">Find guidance for your workspace.</p>
          </div>
          <Link className="flex min-h-10 items-center gap-3 rounded-md px-3 text-sm text-foreground hover:bg-muted" href="/help" role="menuitem" onClick={() => setOpen(false)}>
            <HelpCircle className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            Help center
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              triggerKeyboardShortcutsModal();
            }}
            className="flex min-h-10 w-full items-center justify-between gap-3 rounded-md px-3 text-left text-sm font-semibold text-foreground hover:bg-muted"
          >
            <span className="inline-flex items-center gap-3">
              <Keyboard className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              POS Keyboard Shortcuts
            </span>
            <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] font-bold text-muted-foreground">
              ? / F1
            </kbd>
          </button>
          <HelpMenuItem icon={<BookOpen className="h-4 w-4" />} label="Documentation" />
          <HelpMenuItem icon={<PlayCircle className="h-4 w-4" />} label="Tutorials" />
          <HelpMenuItem icon={<LifeBuoy className="h-4 w-4" />} label="Contact support" />
          <p className="px-3 pb-2 pt-2 text-[13px] leading-4 text-muted-foreground">WhatsApp and live support will be connected when support configuration is available.</p>
        </div>
      ) : null}
    </div>
  );
}

function HelpMenuItem({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <button className="flex min-h-10 w-full items-center gap-3 rounded-md px-3 text-left text-sm text-muted-foreground opacity-60" type="button" role="menuitem" aria-disabled="true" disabled>
      {icon}
      {label}
    </button>
  );
}