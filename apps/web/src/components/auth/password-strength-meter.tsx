'use client';

import { CheckCircle2, Circle } from 'lucide-react';

export interface PasswordStrengthResult {
  score: number; // 0-5
  valid: boolean;
  checks: {
    length: boolean;
    upper: boolean;
    lower: boolean;
    number: boolean;
    special: boolean;
  };
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const pwd = String(password || '');
  const checks = {
    length: pwd.length >= 8,
    upper: /[A-Z]/.test(pwd),
    lower: /[a-z]/.test(pwd),
    number: /[0-9]/.test(pwd),
    special: /[^A-Za-z0-9]/.test(pwd),
  };
  const score = Object.values(checks).filter(Boolean).length;
  return { score, valid: score === 5, checks };
}

export function PasswordStrengthMeter({ password }: { password: string }) {
  const { score, checks } = evaluatePasswordStrength(password);
  if (!password) return null;

  const barTone =
    score <= 2 ? 'bg-[#DC2626]' : score <= 4 ? 'bg-[#D97706]' : 'bg-[#059669]';
  const label =
    score <= 2 ? 'Weak' : score <= 4 ? 'Fair — keep going' : 'Strong password';

  const rules = [
    { ok: checks.length, text: '8+ chars' },
    { ok: checks.upper, text: '1 uppercase (A-Z)' },
    { ok: checks.lower, text: '1 lowercase (a-z)' },
    { ok: checks.number, text: '1 number (0-9)' },
    { ok: checks.special, text: '1 special (!@#$)' },
  ];

  return (
    <div className="rounded-xl border border-border bg-muted/30 p-2.5 space-y-2 text-[11px]">
      <div className="flex items-center justify-between">
        <span className="font-bold text-muted-foreground">Password Strength</span>
        <span
          className={`font-black ${
            score <= 2 ? 'text-[#DC2626]' : score <= 4 ? 'text-[#D97706]' : 'text-[#059669]'
          }`}
        >
          {label}
        </span>
      </div>
      <div className="grid grid-cols-5 gap-1">
        {[1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            className={`h-1.5 rounded-full transition-colors ${i <= score ? barTone : 'bg-border'}`}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {rules.map((r) => (
          <span
            key={r.text}
            className={`inline-flex items-center gap-1 font-medium ${
              r.ok ? 'text-[#059669]' : 'text-muted-foreground'
            }`}
          >
            {r.ok ? <CheckCircle2 className="h-3 w-3 shrink-0" /> : <Circle className="h-3 w-3 shrink-0 opacity-50" />}
            <span>{r.text}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
