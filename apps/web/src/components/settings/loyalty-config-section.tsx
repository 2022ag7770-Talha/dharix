'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, CheckCircle2, Gift, Percent, Save } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { resources } from '@/lib/resources';

export function LoyaltyConfigSection() {
  const queryClient = useQueryClient();
  const configQuery = useQuery({
    queryKey: ['loyalty-config'],
    queryFn: resources.loyaltyConfig,
  });

  const [isEnabled, setIsEnabled] = useState(true);
  const [earnSpendUnitPkr, setEarnSpendUnitPkr] = useState('100');
  const [earnPointsPerUnit, setEarnPointsPerUnit] = useState('1');
  const [redeemPointValuePkr, setRedeemPointValuePkr] = useState('1');
  const [minPointsToRedeem, setMinPointsToRedeem] = useState('50');
  const [maxRedeemPercentOfBill, setMaxRedeemPercentOfBill] = useState('50');
  const [excludeTaxFromPointsCalc, setExcludeTaxFromPointsCalc] = useState(true);
  const [allowPointsOnKhataCredit, setAllowPointsOnKhataCredit] = useState(false);
  const [silverTierPoints, setSilverTierPoints] = useState('500');
  const [goldTierPoints, setGoldTierPoints] = useState('2000');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!configQuery.data) return;
    const c = configQuery.data;
    setIsEnabled(Boolean(c.isEnabled));
    setEarnSpendUnitPkr(String(c.earnSpendUnitPkr ?? 100));
    setEarnPointsPerUnit(String(c.earnPointsPerUnit ?? 1));
    setRedeemPointValuePkr(String(c.redeemPointValuePkr ?? 1));
    setMinPointsToRedeem(String(c.minPointsToRedeem ?? 50));
    setMaxRedeemPercentOfBill(String(c.maxRedeemPercentOfBill ?? 50));
    setExcludeTaxFromPointsCalc(Boolean(c.excludeTaxFromPointsCalc));
    setAllowPointsOnKhataCredit(Boolean(c.allowPointsOnKhataCredit));
    setSilverTierPoints(String(c.silverTierPoints ?? 500));
    setGoldTierPoints(String(c.goldTierPoints ?? 2000));
  }, [configQuery.data]);

  const saveMutation = useMutation({
    mutationFn: () =>
      resources.updateLoyaltyConfig({
        isEnabled,
        earnSpendUnitPkr: Math.max(1, Number(earnSpendUnitPkr) || 100),
        earnPointsPerUnit: Math.max(0, Number(earnPointsPerUnit) || 1),
        redeemPointValuePkr: Math.max(0.01, Number(redeemPointValuePkr) || 1),
        minPointsToRedeem: Math.max(0, Math.floor(Number(minPointsToRedeem) || 0)),
        maxRedeemPercentOfBill: Math.min(100, Math.max(0, Number(maxRedeemPercentOfBill) || 50)),
        excludeTaxFromPointsCalc,
        allowPointsOnKhataCredit,
        silverTierPoints: Math.max(1, Math.floor(Number(silverTierPoints) || 500)),
        goldTierPoints: Math.max(1, Math.floor(Number(goldTierPoints) || 2000)),
      }),
    onSuccess: () => {
      setErrorMsg(null);
      setSavedMsg('Loyalty reward points & redemption guardrails saved.');
      queryClient.invalidateQueries({ queryKey: ['loyalty-config'] });
      queryClient.invalidateQueries({ queryKey: ['loyalty-summary'] });
    },
    onError: (err: unknown) => {
      setSavedMsg(null);
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to save loyalty settings.');
    },
  });

  if (configQuery.isLoading) {
    return (
      <div className="rounded-2xl border border-border bg-card p-8 text-center text-xs text-muted-foreground">
        Loading loyalty program settings...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Award className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-black text-foreground">Customer Loyalty Reward Points Program</h2>
              <p className="text-xs text-muted-foreground">
                Configure earn rate, point redemption value, margin caps, and tier thresholds across all branches.
              </p>
            </div>
          </div>
          <label className="inline-flex items-center gap-2 rounded-xl border border-border bg-muted/30 px-3.5 py-2 text-xs font-bold cursor-pointer">
            <input
              type="checkbox"
              checked={isEnabled}
              onChange={(e) => setIsEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-border text-primary"
            />
            <span>{isEnabled ? 'Loyalty Program Enabled' : 'Loyalty Program Paused'}</span>
          </label>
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
              Spend Unit (Rs.) per Earn
            </label>
            <input
              type="number"
              min="1"
              step="1"
              value={earnSpendUnitPkr}
              onChange={(e) => setEarnSpendUnitPkr(e.target.value)}
              className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm font-bold"
            />
            <p className="mt-1 text-xs text-muted-foreground">e.g. Rs. 100 spent earns points below</p>
          </div>

          <div>
            <label className="text-[13px] font-bold uppercase text-muted-foreground">
              Points Earned per Spend Unit
            </label>
            <input
              type="number"
              min="0"
              step="0.5"
              value={earnPointsPerUnit}
              onChange={(e) => setEarnPointsPerUnit(e.target.value)}
              className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm font-bold"
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Currently: {earnPointsPerUnit || 0} pt per Rs. {earnSpendUnitPkr || 100} spent
            </p>
          </div>

          <div>
            <label className="text-[13px] font-bold uppercase text-muted-foreground">
              Redeem Value per Point (Rs.)
            </label>
            <input
              type="number"
              min="0.01"
              step="0.25"
              value={redeemPointValuePkr}
              onChange={(e) => setRedeemPointValuePkr(e.target.value)}
              className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm font-bold"
            />
            <p className="mt-1 text-xs text-muted-foreground">e.g. 1 point = Rs. 1.00 discount at POS</p>
          </div>

          <div>
            <label className="text-[13px] font-bold uppercase text-muted-foreground">
              Minimum Points to Redeem
            </label>
            <input
              type="number"
              min="0"
              step="1"
              value={minPointsToRedeem}
              onChange={(e) => setMinPointsToRedeem(e.target.value)}
              className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm font-bold"
            />
            <p className="mt-1 text-xs text-muted-foreground">Customer needs at least this balance</p>
          </div>

          <div>
            <label className="text-[13px] font-bold uppercase text-muted-foreground">
              Max Redemption Cap (% of Bill)
            </label>
            <input
              type="number"
              min="0"
              max="100"
              step="1"
              value={maxRedeemPercentOfBill}
              onChange={(e) => setMaxRedeemPercentOfBill(e.target.value)}
              className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm font-bold"
            />
            <p className="mt-1 text-xs text-muted-foreground">Protects cash margin (e.g. 50% max)</p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[13px] font-bold uppercase text-muted-foreground">Silver Tier (Pts)</label>
              <input
                type="number"
                min="1"
                value={silverTierPoints}
                onChange={(e) => setSilverTierPoints(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm font-bold"
              />
            </div>
            <div>
              <label className="text-[13px] font-bold uppercase text-muted-foreground">Gold Tier (Pts)</label>
              <input
                type="number"
                min="1"
                value={goldTierPoints}
                onChange={(e) => setGoldTierPoints(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm font-bold"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
          <label className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/20 p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={excludeTaxFromPointsCalc}
              onChange={(e) => setExcludeTaxFromPointsCalc(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-border text-primary"
            />
            <div>
              <p className="text-xs font-bold text-foreground">Exclude GST / Tax from Points Calculation</p>
              <p className="text-[13px] text-muted-foreground">
                Award points only on net merchandise subtotal (recommended for tax compliance).
              </p>
            </div>
          </label>

          <label className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/20 p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={allowPointsOnKhataCredit}
              onChange={(e) => setAllowPointsOnKhataCredit(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-border text-primary"
            />
            <div>
              <p className="text-xs font-bold text-foreground">Allow Earning Points on Khata Credit Sales</p>
              <p className="text-[13px] text-muted-foreground">
                Keep unchecked to reward cash, card, and digital wallet payments only.
              </p>
            </div>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/customers"
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-bold text-foreground hover:bg-muted"
            >
              <Percent className="h-3.5 w-3.5 text-primary" />
              <span>Manage Promo Coupons →</span>
            </Link>
            <Link
              href="/customers"
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-bold text-foreground hover:bg-muted"
            >
              <Gift className="h-3.5 w-3.5 text-primary" />
              <span>Manage Gift Cards →</span>
            </Link>
          </div>
          <button
            type="button"
            disabled={saveMutation.isPending}
            onClick={() => saveMutation.mutate()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-5 py-2.5 text-xs font-bold text-primary-foreground shadow-sm hover:opacity-95 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            <span>{saveMutation.isPending ? 'Saving...' : 'Save Loyalty Rules'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
