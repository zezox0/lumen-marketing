import { useEffect, useState } from 'react';
import { Check, Mail, KeyRound, ShieldCheck } from 'lucide-react';
import clsx from 'clsx';
import { t as $t } from '../../i18n';

/**
 * Shared state and pieces for the 3-step password recovery flow:
 *   /forgot-password → /verify-code → /reset-password
 * Progress lives in sessionStorage (this tab only) so a refresh doesn't lose it.
 * The reset token is short-lived (10 min) and cleared as soon as it is used.
 */
const KEY = 'lumen.recovery';

export const recovery = {
  get() {
    try { return JSON.parse(sessionStorage.getItem(KEY)) ?? {}; } catch { return {}; }
  },
  set(patch) {
    const next = { ...recovery.get(), ...patch };
    try { sessionStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
    return next;
  },
  clear() {
    try { sessionStorage.removeItem(KEY); } catch { /* private mode */ }
  },
};

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Mirrors the server's passwordSchema (server/src/modules/auth/controller.js). */
export const PASSWORD_RULES = [
  { label: 'At least 10 characters', test: (p) => p.length >= 10 },
  { label: 'One uppercase letter', test: (p) => /[A-Z]/.test(p) },
  { label: 'One lowercase letter', test: (p) => /[a-z]/.test(p) },
  { label: 'One number', test: (p) => /\d/.test(p) },
];

export function strength(pw = '') {
  let s = 0;
  if (pw.length >= 10) s++;
  if (pw.length >= 14) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return s <= 2 ? ['Weak', 'bg-rose-500', 1] : s <= 3 ? ['Fair', 'bg-amber-500', 2] : ['Strong', 'bg-emerald-500', 3];
}

/** Seconds left until `until` (ms timestamp), ticking every second. */
export function useCountdown(until) {
  const calc = () => Math.max(0, Math.ceil(((until ?? 0) - Date.now()) / 1000));
  const [left, setLeft] = useState(calc);
  useEffect(() => {
    setLeft(calc());
    if (!until) return undefined;
    const id = setInterval(() => {
      const v = calc();
      setLeft(v);
      if (v <= 0) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [until]);
  return left;
}

export const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

const STEPS = [
  { icon: Mail, label: 'Email' },
  { icon: ShieldCheck, label: 'Verify' },
  { icon: KeyRound, label: 'New password' },
];

/** Progress indicator shown above each step. */
export function RecoverySteps({ current }) {
  return (
    <ol className="flex items-center gap-2 mb-7" aria-label={$t('Password recovery progress')}>
      {STEPS.map((s, i) => {
        const done = i < current;
        const active = i === current;
        const Icon = done ? Check : s.icon;
        return (
          <li key={s.label} className={clsx('flex items-center gap-2', i < STEPS.length - 1 && 'flex-1')} aria-current={active ? 'step' : undefined}>
            <span className={clsx(
              'grid place-items-center size-8 rounded-full border text-[12px] font-bold transition-all duration-300 shrink-0',
              done && 'bg-brand border-brand text-on-brand',
              active && 'border-brand text-brand bg-brand-soft ring-4 ring-[var(--ring)]',
              !done && !active && 'border-line text-ink-3 bg-surface',
            )}>
              <Icon className="size-4" />
            </span>
            <span className={clsx('text-[12px] font-semibold hidden sm:inline', active ? 'text-ink' : 'text-ink-3')}>{$t(s.label)}</span>
            {i < STEPS.length - 1 && (
              <span className="flex-1 h-0.5 rounded-full bg-line overflow-hidden min-w-4">
                <span className={clsx('block h-full bg-brand transition-all duration-500 ease-out', done ? 'w-full' : 'w-0')} />
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Inline alert used by all three steps. */
export function Notice({ tone = 'error', children, className }) {
  if (!children) return null;
  const tones = {
    error: 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-200/70 dark:border-rose-500/20',
    success: 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-200/70 dark:border-emerald-500/20',
    info: 'bg-brand-soft text-brand-ink border-transparent',
  };
  return <div className={clsx('animate-pop rounded-xl border px-3.5 py-2.5 text-[13px]', tones[tone], className)} role={tone === 'error' ? 'alert' : 'status'}>{children}</div>;
}
