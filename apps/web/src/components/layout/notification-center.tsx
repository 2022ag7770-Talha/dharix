'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  Copy,
  ExternalLink,
  MessageCircle,
  Settings,
  ShieldAlert,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/auth-context';
import { resources, type SystemNotificationRecord } from '@/lib/resources';
import { cn } from '@/lib/utils';
import { buildWhatsAppUrl } from '@/lib/whatsapp';

export type NotificationItem = {
  id: string;
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
};

type NotificationCenterProps = {
  notifications?: NotificationItem[];
};

type CategoryFilter = 'ALL' | 'DAILY_CLOSING_SUMMARY' | 'LOW_STOCK_ALERT' | 'TRIAL_EXPIRY_REMINDER';

const CATEGORY_TABS: Array<{ id: CategoryFilter; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'DAILY_CLOSING_SUMMARY', label: 'Daily Closing' },
  { id: 'LOW_STOCK_ALERT', label: 'Low Stock' },
  { id: 'TRIAL_EXPIRY_REMINDER', label: 'Billing & Trial' },
];

function severityDotClass(severity: string): string {
  if (severity === 'CRITICAL') return 'bg-rose-600';
  if (severity === 'WARNING') return 'bg-amber-500';
  return 'bg-primary';
}

export function NotificationCenter(_props: NotificationCenterProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<CategoryFilter>('ALL');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const centerRef = useRef<HTMLDivElement>(null);

  const isSalesperson = Boolean(
    user && user.storeRole === 'SALESPERSON' && !user.isSuperAdmin && !user.isDharixManager,
  );

  const query = useQuery({
    queryKey: ['system-notifications', user?.activeBusinessId, user?.activeStoreId, category],
    queryFn: () => resources.notifications({ category }),
    enabled: Boolean(user && user.activeBusinessId) && !isSalesperson,
    refetchInterval: 30_000,
    staleTime: 10_000,
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => resources.markNotificationRead(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['system-notifications'] });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: () => resources.markAllNotificationsRead(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['system-notifications'] });
    },
  });

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  const unreadCount = isSalesperson ? 0 : (query.data?.unreadCount ?? 0);
  const notifications = isSalesperson ? [] : (query.data?.notifications ?? []);
  const ownerWhatsApp = query.data?.ownerWhatsAppNumber || '';

  return (
    <div ref={centerRef} className="relative">
      <button
        className={cn(
          'relative flex min-h-10 min-w-10 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors',
          open && 'bg-muted text-foreground',
        )}
        type="button"
        aria-label={unreadCount > 0 ? `${unreadCount} unread notifications` : 'Notifications'}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((curr) => !curr)}
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 ? (
          <span
            className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-xs font-black text-white leading-none shadow-xs"
            aria-hidden="true"
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        ) : null}
      </button>

      {/* Slide-Over Notifications & Alerts Drawer */}
      {open ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs"
          onClick={() => setOpen(false)}
        >
          <section
            role="dialog"
            aria-label="Notifications and Alerts Drawer"
            className="w-full max-w-md h-full bg-card border-l border-border shadow-2xl flex flex-col text-card-foreground"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-border px-5 py-4 bg-muted/20 shrink-0">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-black text-foreground">Notifications &amp; Alerts</h2>
                  {unreadCount > 0 && (
                    <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-black text-white">
                      {unreadCount} unread
                    </span>
                  )}
                </div>
                <p className="text-[13px] text-muted-foreground mt-0.5">
                  Daily Closing Summaries, Low-Stock Reorders &amp; Trial/Renewal Alerts
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {!isSalesperson && unreadCount > 0 && (
                  <button
                    type="button"
                    disabled={markAllMutation.isPending}
                    onClick={() => markAllMutation.mutate()}
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[13px] font-bold text-foreground hover:bg-muted"
                    title="Mark all as read"
                  >
                    <CheckCheck className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Mark All Read</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Category Filter Pills */}
            {!isSalesperson && (
              <div className="flex flex-wrap items-center gap-1.5 border-b border-border px-4 py-2.5 bg-card shrink-0">
                {CATEGORY_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCategory(tab.id)}
                    className={cn(
                      'rounded-lg px-2.5 py-1 text-[13px] font-bold transition-colors',
                      category === tab.id
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted/50 text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {/* Feed */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {isSalesperson ? (
                <div className="rounded-xl border border-border bg-muted/20 p-6 text-center space-y-2">
                  <ShieldAlert className="h-7 w-7 mx-auto text-muted-foreground" />
                  <p className="text-xs font-bold text-foreground">Owner &amp; Manager Alerts Hidden</p>
                  <p className="text-[13px] text-muted-foreground leading-relaxed">
                    Financial closing summaries, supplier reorder notices, and subscription billing reminders are private
                    to Store Managers and Company Owners.
                  </p>
                </div>
              ) : query.isLoading ? (
                <p className="text-xs text-muted-foreground text-center py-10">Loading alerts...</p>
              ) : notifications.length === 0 ? (
                <div className="py-12 text-center space-y-1.5">
                  <Bell className="h-8 w-8 mx-auto text-muted-foreground/40" />
                  <p className="text-xs font-bold text-foreground">All caught up!</p>
                  <p className="text-[13px] text-muted-foreground">
                    No alerts in this category right now.
                  </p>
                </div>
              ) : (
                notifications.map((notif: SystemNotificationRecord) => {
                  const waHref = notif.formattedWhatsAppText
                    ? buildWhatsAppUrl(ownerWhatsApp, notif.formattedWhatsAppText)
                    : null;
                  return (
                    <article
                      key={notif.id}
                      className={cn(
                        'rounded-xl border p-3.5 space-y-2 transition-all',
                        notif.isRead
                          ? 'border-border bg-background/70 opacity-85'
                          : notif.severity === 'CRITICAL'
                            ? 'border-rose-300 bg-rose-50/50 dark:bg-rose-950/20'
                            : notif.severity === 'WARNING'
                              ? 'border-amber-300 bg-amber-50/40 dark:bg-amber-950/20'
                              : 'border-primary/30 bg-primary/5',
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          <span
                            className={cn(
                              'mt-1.5 h-2 w-2 rounded-full shrink-0',
                              notif.isRead ? 'bg-muted-foreground/40' : severityDotClass(notif.severity),
                            )}
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-black uppercase text-muted-foreground">
                                {notif.category.replace(/_/g, ' ')}
                              </span>
                              {notif.severity === 'CRITICAL' && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-rose-600 px-1.5 py-0.5 text-xs font-black text-white">
                                  <AlertTriangle className="h-2.5 w-2.5" />
                                  URGENT
                                </span>
                              )}
                              {notif.store && (
                                <span className="text-xs font-semibold text-muted-foreground">
                                  {notif.store.displayName || notif.store.name}
                                </span>
                              )}
                            </div>
                            <h3 className="mt-1 text-xs font-black text-foreground leading-snug">{notif.title}</h3>
                          </div>
                        </div>
                        {!notif.isRead && (
                          <button
                            type="button"
                            onClick={() => markReadMutation.mutate(notif.id)}
                            className="text-xs font-bold text-primary hover:underline shrink-0"
                          >
                            Read
                          </button>
                        )}
                      </div>

                      <p className="text-[13px] text-muted-foreground leading-relaxed">{notif.messageBody}</p>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-border/60">
                        <time className="text-xs text-muted-foreground">
                          {new Date(notif.createdAt).toLocaleString()}
                        </time>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {notif.formattedWhatsAppText && (
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(notif.formattedWhatsAppText || '');
                                setCopiedId(notif.id);
                                setTimeout(() => setCopiedId(null), 1800);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-xs font-bold text-foreground hover:bg-muted"
                              title="Copy summary text"
                            >
                              {copiedId === notif.id ? (
                                <Check className="h-3 w-3 text-emerald-600" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              <span>{copiedId === notif.id ? 'Copied' : 'Copy'}</span>
                            </button>
                          )}
                          {waHref && (
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-700"
                            >
                              <MessageCircle className="h-3 w-3" />
                              <span>WhatsApp</span>
                            </a>
                          )}
                          {notif.actionUrl && (
                            <Link
                              href={notif.actionUrl}
                              onClick={() => {
                                if (!notif.isRead) markReadMutation.mutate(notif.id);
                                setOpen(false);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-xs font-bold text-primary-foreground hover:opacity-95"
                            >
                              <span>Open</span>
                              <ExternalLink className="h-2.5 w-2.5" />
                            </Link>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            {/* Footer */}
            {!isSalesperson && (
              <div className="border-t border-border px-4 py-3 bg-muted/20 flex items-center justify-between text-xs shrink-0">
                <Link
                  href="/settings"
                  onClick={() => setOpen(false)}
                  className="inline-flex items-center gap-1.5 font-bold text-primary hover:underline"
                >
                  <Settings className="h-3.5 w-3.5" />
                  <span>Notification Settings &amp; Webhooks</span>
                </Link>
                <Link
                  href="/inventory?filter=low-stock"
                  onClick={() => setOpen(false)}
                  className="font-bold text-muted-foreground hover:text-foreground"
                >
                  Low Stock →
                </Link>
              </div>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
