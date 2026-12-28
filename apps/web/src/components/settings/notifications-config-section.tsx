'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCircle2, Copy, MessageCircle, Save, Send, Webhook } from 'lucide-react';
import { useEffect, useState } from 'react';
import { resources, type SystemNotificationRecord } from '@/lib/resources';
import { buildWhatsAppUrl } from '@/lib/whatsapp';

export function NotificationsConfigSection() {
  const queryClient = useQueryClient();
  const prefQuery = useQuery({
    queryKey: ['notification-preferences'],
    queryFn: () => resources.notificationPreferences(),
  });

  const [ownerWhatsAppNumber, setOwnerWhatsAppNumber] = useState('');
  const [ownerAlertEmail, setOwnerAlertEmail] = useState('');
  const [dailyClosingAutoTriggerOnZReport, setDailyClosingAutoTriggerOnZReport] = useState(true);
  const [dailyClosingScheduledTime, setDailyClosingScheduledTime] = useState('22:00');
  const [includeStaffCommissionsInClosing, setIncludeStaffCommissionsInClosing] = useState(true);
  const [lowStockAlertEnabled, setLowStockAlertEnabled] = useState(true);
  const [lowStockNotifyFrequency, setLowStockNotifyFrequency] = useState<'INSTANT_ON_SALE' | 'DAILY_DIGEST'>('INSTANT_ON_SALE');
  const [trialExpiryRemindersEnabled, setTrialExpiryRemindersEnabled] = useState(true);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastGeneratedAlert, setLastGeneratedAlert] = useState<SystemNotificationRecord | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!prefQuery.data) return;
    const p = prefQuery.data;
    setOwnerWhatsAppNumber(p.ownerWhatsAppNumber || '');
    setOwnerAlertEmail(p.ownerAlertEmail || '');
    setDailyClosingAutoTriggerOnZReport(Boolean(p.dailyClosingAutoTriggerOnZReport));
    setDailyClosingScheduledTime(p.dailyClosingScheduledTime || '22:00');
    setIncludeStaffCommissionsInClosing(Boolean(p.includeStaffCommissionsInClosing));
    setLowStockAlertEnabled(Boolean(p.lowStockAlertEnabled));
    setLowStockNotifyFrequency(
      p.lowStockNotifyFrequency === 'DAILY_DIGEST' ? 'DAILY_DIGEST' : 'INSTANT_ON_SALE',
    );
    setTrialExpiryRemindersEnabled(Boolean(p.trialExpiryRemindersEnabled));
    setWebhookUrl(p.webhookUrl || '');
  }, [prefQuery.data]);

  const saveMutation = useMutation({
    mutationFn: () =>
      resources.updateNotificationPreferences({
        ownerWhatsAppNumber: ownerWhatsAppNumber.trim() || null,
        ownerAlertEmail: ownerAlertEmail.trim() || null,
        dailyClosingAutoTriggerOnZReport,
        dailyClosingScheduledTime,
        includeStaffCommissionsInClosing,
        lowStockAlertEnabled,
        lowStockNotifyFrequency,
        trialExpiryRemindersEnabled,
        webhookUrl: webhookUrl.trim() || null,
      }),
    onSuccess: () => {
      setErrorMsg(null);
      setSavedMsg('Notification preferences & webhook configuration saved.');
      queryClient.invalidateQueries({ queryKey: ['notification-preferences'] });
      queryClient.invalidateQueries({ queryKey: ['system-notifications'] });
    },
    onError: (err: unknown) => {
      setSavedMsg(null);
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to save notification preferences.');
    },
  });

  const testMutation = useMutation({
    mutationFn: () => resources.sendTestNotification(),
    onSuccess: (notif) => {
      setErrorMsg(null);
      setLastGeneratedAlert(notif);
      setSavedMsg(`Test alert created (${notif.deliveryChannelStatus}). Check the top header Bell!`);
      queryClient.invalidateQueries({ queryKey: ['system-notifications'] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to send test alert.');
    },
  });

  const closingMutation = useMutation({
    mutationFn: () => resources.sendDailyClosingNow(),
    onSuccess: (notif) => {
      setErrorMsg(null);
      setLastGeneratedAlert(notif);
      setSavedMsg("Today's Daily Closing Summary generated and posted to the Bell feed!");
      queryClient.invalidateQueries({ queryKey: ['system-notifications'] });
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to generate daily closing summary.');
    },
  });

  if (prefQuery.isLoading) {
    return (
      <div className="rounded-2xl border border-border bg-card p-8 text-center text-xs text-muted-foreground">
        Loading notification preferences...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Bell className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-black text-foreground">Automated Notifications, Alerts &amp; Webhooks</h2>
              <p className="text-xs text-muted-foreground">
                Configure Owner WhatsApp closing digests, real-time low-stock reorder triggers, trial/renewal alerts, and
                external webhook integration (WhatsApp Business API / n8n / Make / SMS).
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={testMutation.isPending}
              onClick={() => testMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-bold text-foreground hover:bg-muted disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5 text-primary" />
              <span>{testMutation.isPending ? 'Sending...' : 'Send Test Alert'}</span>
            </button>
            <button
              type="button"
              disabled={closingMutation.isPending}
              onClick={() => closingMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>{closingMutation.isPending ? 'Building...' : "Send Today's Closing Summary Now"}</span>
            </button>
          </div>
        </div>

        {savedMsg && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{savedMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-800">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="text-[13px] font-bold uppercase text-muted-foreground">
              Owner WhatsApp Number (923XXXXXXXXX)
            </label>
            <input
              value={ownerWhatsAppNumber}
              onChange={(e) => setOwnerWhatsAppNumber(e.target.value)}
              placeholder="923001122334"
              className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 font-mono text-sm font-bold"
            />
            <p className="mt-1 text-xs text-muted-foreground">Used for 1-click WhatsApp Daily Closing &amp; Low-Stock alerts</p>
          </div>

          <div>
            <label className="text-[13px] font-bold uppercase text-muted-foreground">Owner Alert Email</label>
            <input
              type="email"
              value={ownerAlertEmail}
              onChange={(e) => setOwnerAlertEmail(e.target.value)}
              placeholder="owner@store.com"
              className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
            />
          </div>

          <div>
            <label className="text-[13px] font-bold uppercase text-muted-foreground">
              Daily Digest Scheduled Time
            </label>
            <input
              type="time"
              value={dailyClosingScheduledTime}
              onChange={(e) => setDailyClosingScheduledTime(e.target.value)}
              className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 font-mono text-sm font-bold"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/20 p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={dailyClosingAutoTriggerOnZReport}
              onChange={(e) => setDailyClosingAutoTriggerOnZReport(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-border text-primary"
            />
            <div>
              <p className="text-xs font-bold text-foreground">Auto-Trigger Daily Closing Summary on Z-Report</p>
              <p className="text-[13px] text-muted-foreground">
                Instantly alerts the Company Owner whenever any register shift is closed at the counter.
              </p>
            </div>
          </label>

          <label className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/20 p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={includeStaffCommissionsInClosing}
              onChange={(e) => setIncludeStaffCommissionsInClosing(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-border text-primary"
            />
            <div>
              <p className="text-xs font-bold text-foreground">Include Staff Commissions in Closing Summary</p>
              <p className="text-[13px] text-muted-foreground">
                Adds total salesperson commissions earned during the day to the owner digest.
              </p>
            </div>
          </label>

          <label className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/20 p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={lowStockAlertEnabled}
              onChange={(e) => setLowStockAlertEnabled(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-border text-primary"
            />
            <div>
              <p className="text-xs font-bold text-foreground">Real-Time Low-Stock &amp; Out-of-Stock Alerts</p>
              <p className="text-[13px] text-muted-foreground">
                Notifies Managers &amp; Owner when branch stock hits threshold (deduplicated every 24h).
              </p>
            </div>
          </label>

          <label className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/20 p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={trialExpiryRemindersEnabled}
              onChange={(e) => setTrialExpiryRemindersEnabled(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-border text-primary"
            />
            <div>
              <p className="text-xs font-bold text-foreground">3-Day Trial &amp; Paid Renewal Reminders</p>
              <p className="text-[13px] text-muted-foreground">
                Fires alerts at &lt;24h / &lt;3h before trial expiry and 7d / 3d / 1d before paid renewal.
              </p>
            </div>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-[13px] font-bold uppercase text-muted-foreground">Low-Stock Notification Frequency</label>
            <select
              value={lowStockNotifyFrequency}
              onChange={(e) =>
                setLowStockNotifyFrequency(e.target.value as 'INSTANT_ON_SALE' | 'DAILY_DIGEST')
              }
              className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-xs font-bold"
            >
              <option value="INSTANT_ON_SALE">Instant after POS Sale / Sync / Transfer (Recommended)</option>
              <option value="DAILY_DIGEST">Daily End-of-Day Digest Only</option>
            </select>
          </div>

          <div>
            <label className="text-[13px] font-bold uppercase text-muted-foreground inline-flex items-center gap-1">
              <Webhook className="h-3.5 w-3.5 text-primary" />
              <span>Optional Outbound Webhook URL (n8n / Make / WhatsApp API)</span>
            </label>
            <input
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://hooks.yourdomain.com/dharix-alerts"
              className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 font-mono text-xs"
            />
          </div>
        </div>

        {lastGeneratedAlert?.formattedWhatsAppText && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-black text-emerald-900 dark:text-emerald-200">
                WhatsApp Digest Preview ({lastGeneratedAlert.title})
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(lastGeneratedAlert.formattedWhatsAppText || '');
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-[13px] font-bold"
                >
                  <Copy className="h-3 w-3" />
                  <span>{copied ? 'Copied!' : 'Copy Report'}</span>
                </button>
                <a
                  href={buildWhatsAppUrl(ownerWhatsAppNumber, lastGeneratedAlert.formattedWhatsAppText)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-[13px] font-bold text-white hover:bg-emerald-700"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>Forward Summary on WhatsApp</span>
                </a>
              </div>
            </div>
            <pre className="whitespace-pre-wrap rounded-lg border border-border bg-background p-3 font-mono text-[13px] text-foreground">
              {lastGeneratedAlert.formattedWhatsAppText}
            </pre>
          </div>
        )}

        <div className="flex justify-end border-t border-border pt-4">
          <button
            type="button"
            disabled={saveMutation.isPending}
            onClick={() => saveMutation.mutate()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-5 py-2.5 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-95 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            <span>{saveMutation.isPending ? 'Saving...' : 'Save Notification Settings'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
