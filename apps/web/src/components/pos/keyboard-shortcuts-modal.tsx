'use client';

import { Keyboard, X } from 'lucide-react';
import { useEffect, useState } from 'react';

const POS_SHORTCUTS = [
  { keys: ['F2'], label: 'Focus Barcode / Product Search', scope: 'POS Counter' },
  { keys: ['F4'], label: 'Park Active Cart / Open Saved Carts', scope: 'POS Counter' },
  { keys: ['F8'], label: 'Open Payment & Checkout Focus', scope: 'POS Counter' },
  { keys: ['F9'], label: 'Open Quick Add New Item Modal', scope: 'POS Counter' },
  { keys: ['Esc'], label: 'Close Active Modal or Drawer', scope: 'Global' },
  { keys: ['F1', '?'], label: 'Open Keyboard Shortcuts Guide', scope: 'Global' },
];

export const OPEN_SHORTCUTS_EVENT = 'dharix:open-shortcuts-modal';

export function triggerKeyboardShortcutsModal() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_SHORTCUTS_EVENT));
  }
}

export function KeyboardShortcutsModal() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'F1') {
        e.preventDefault();
        setOpen((prev) => !prev);
        return;
      }
      if (e.key === '?' && !isEditable && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setOpen((prev) => !prev);
        return;
      }
      if (e.key === 'Escape' && open) {
        setOpen(false);
      }
    };

    window.addEventListener(OPEN_SHORTCUTS_EVENT, onOpen);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener(OPEN_SHORTCUTS_EVENT, onOpen);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      onClick={() => setOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="POS Keyboard Shortcuts"
    >
      <div
        className="w-full max-w-md rounded-2xl border border-border bg-card shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border bg-[#0B1E3B] px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 border border-white/15">
              <Keyboard className="h-4 w-4 text-blue-200" />
            </span>
            <div>
              <h2 className="text-sm font-black tracking-tight">POS Keyboard Shortcuts</h2>
              <p className="text-[11px] text-slate-300">Fast counter checkout without lifting your hands</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close shortcuts guide"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 divide-y divide-border">
          {POS_SHORTCUTS.map((item) => (
            <div key={item.label} className="flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-1">
              <div className="min-w-0">
                <p className="text-xs font-bold text-foreground">{item.label}</p>
                <p className="text-[11px] text-muted-foreground">{item.scope}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {item.keys.map((k, idx) => (
                  <span key={k} className="inline-flex items-center gap-1">
                    {idx > 0 && <span className="text-[10px] text-muted-foreground">/</span>}
                    <kbd className="inline-flex min-w-[28px] items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 bg-muted px-2 py-1 font-mono text-xs font-black text-foreground shadow-2xs">
                      {k}
                    </kbd>
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="border-t border-border bg-muted/30 px-5 py-3 flex items-center justify-between text-[11px] text-muted-foreground">
          <span>Press <strong className="text-foreground">?</strong> or <strong className="text-foreground">F1</strong> anytime to toggle</span>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary/90"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
