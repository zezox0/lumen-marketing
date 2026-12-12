import { Link } from 'react-router-dom';
import { TrendingUp, TrendingDown } from 'lucide-react';
import clsx from 'clsx';
import { TONE } from '../../lib/constants';
import { humanize, initials } from '../../lib/format';
import { tx } from '../../i18n';
import { t as $t } from '../../i18n';


export function Card({ className, children, padded = true, ...props }) {
  return <div className={clsx('card', padded && 'p-5', className)} {...props}>{children}</div>;
}

export function CardHeader({ title, subtitle, action, icon: Icon, className }) {
  return (
    <div className={clsx('flex flex-wrap items-start justify-between gap-3 mb-4', className)}>
      <div className="flex items-start gap-2.5 min-w-0">
        {Icon && <span className="mt-0.5 grid place-items-center size-7 rounded-lg bg-brand-soft text-brand-ink shrink-0"><Icon className="size-4" /></span>}
        <div className="min-w-0">
          <h3 className="font-bold text-[15px] text-ink leading-tight">{tx(title)}</h3>
          {subtitle && <p className="text-[12.5px] text-ink-3 mt-0.5">{tx(subtitle)}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

const TONES = {
  slate: 'bg-slate-100 text-slate-600 dark:bg-slate-500/15 dark:text-slate-300',
  sky: 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  rose: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
  brand: 'bg-brand-soft text-brand-ink',
  teal: 'bg-accent-soft text-accent',
};
const DOT = { slate: 'bg-slate-400', sky: 'bg-sky-500', emerald: 'bg-emerald-500', amber: 'bg-amber-500', rose: 'bg-rose-500', brand: 'bg-brand', teal: 'bg-accent' };

export function Badge({ tone, value, children, dot = true, className }) {
  const t = tone ?? TONE[value] ?? 'slate';
  return (
    <span className={clsx('inline-flex items-center gap-1.5 h-6 px-2 rounded-full text-[11.5px] font-semibold whitespace-nowrap', TONES[t], className)}>
      {dot && <span className={clsx('size-1.5 rounded-full', DOT[t])} />}
      {tx(children) ?? humanize(value)}
    </span>
  );
}

const AVATAR_BG = ['from-indigo-500 to-violet-500', 'from-teal-500 to-emerald-500', 'from-amber-500 to-orange-500', 'from-pink-500 to-rose-500', 'from-sky-500 to-blue-500'];
export function Avatar({ user, size = 32, className }) {
  if (!user) return null;
  const idx = (user.id ?? 0) % AVATAR_BG.length;
  const style = { width: size, height: size, fontSize: Math.max(10, size * 0.38) };
  if (user.avatarPath) return <img src={`/api/users/${user.id}/avatar`} alt={user.fullName} style={style} className={clsx('rounded-full object-cover ring-2 ring-surface', className)} />;
  return <span style={style} className={clsx('inline-grid place-items-center rounded-full bg-gradient-to-br text-white font-bold ring-2 ring-surface shrink-0', AVATAR_BG[idx], className)} title={user.fullName}>{initials(user.fullName)}</span>;
}

export function AvatarStack({ users = [], max = 4, size = 26 }) {
  const shown = users.slice(0, max);
  return (
    <div className="flex -space-x-2">
      {shown.map((u) => <Avatar key={u.id} user={u} size={size} />)}
      {users.length > max && <span style={{ width: size, height: size }} className="inline-grid place-items-center rounded-full bg-surface-3 text-[10px] font-bold text-ink-2 ring-2 ring-surface">+{users.length - max}</span>}
    </div>
  );
}

export function Progress({ value = 0, tone = 'brand', className, showLabel }) {
  const v = Math.max(0, Math.min(100, value));
  const color = { brand: 'bg-brand', emerald: 'bg-emerald-500', amber: 'bg-amber-500', rose: 'bg-rose-500', teal: 'bg-accent' }[tone];
  return (
    <div className={clsx('flex items-center gap-2', className)}>
      <div className="h-1.5 flex-1 rounded-full bg-surface-3 overflow-hidden" role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
        <div className={clsx('h-full rounded-full transition-all duration-500', color)} style={{ width: `${v}%` }} />
      </div>
      {showLabel && <span className="text-[12px] font-semibold text-ink-2 tabular-nums w-9 text-end">{Math.round(value)}%</span>}
    </div>
  );
}

export const budgetTone = (state) => (state === 'over' ? 'rose' : state === 'warning' ? 'amber' : 'emerald');

export function StatCard({ label, value, icon: Icon, tone = 'brand', hint, trend, to }) {
  const ring = { brand: 'bg-brand-soft text-brand-ink', teal: 'bg-accent-soft text-accent', amber: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300', rose: 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300', emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300', sky: 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300' }[tone];
  const body = (
    <div className="card p-4 h-full transition-all hover:shadow-pop hover:-translate-y-px group">
      <div className="flex items-center justify-between">
        <span className="text-[12.5px] font-semibold text-ink-3">{tx(label)}</span>
        {Icon && <span className={clsx('grid place-items-center size-8 rounded-xl', ring)}><Icon className="size-4" /></span>}
      </div>
      <div className="mt-2 text-[19px] sm:text-[24px] font-extrabold tracking-tight text-ink tabular-nums leading-none whitespace-nowrap">{value}</div>
      {(hint || trend != null) && (
        <div className="mt-2 flex items-center gap-1.5 text-[12px] text-ink-3">
          {trend != null && (trend >= 0 ? <TrendingUp className="size-3.5 text-emerald-500" /> : <TrendingDown className="size-3.5 text-rose-500" />)}
          {tx(hint)}
        </div>
      )}
    </div>
  );
  return to ? <Link to={to} className="block">{body}</Link> : body;
}

export function PageHeader({ title, subtitle, actions, eyebrow, children }) {
  return (
    <div className="mb-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          {eyebrow && <div className="eyebrow mb-1">{tx(eyebrow)}</div>}
          <h1 className="text-[24px] md:text-[26px] font-extrabold tracking-tight text-ink leading-tight">{tx(title)}</h1>
          {subtitle && <p className="text-ink-2 mt-1 text-[14px]">{tx(subtitle)}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export function Tabs({ tabs, value, onChange, className }) {
  return (
    <div className={clsx('flex gap-1 border-b border-line overflow-x-auto scrollbar-none', className)} role="tablist">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={clsx('relative inline-flex items-center gap-2 px-3.5 h-11 text-[13.5px] font-semibold whitespace-nowrap transition-colors', value === t.value ? 'text-brand-ink' : 'text-ink-3 hover:text-ink')}
        >
          {t.icon && <t.icon className="size-4" />}
          {tx(t.label)}
          {t.count != null && <span className="text-[11px] px-1.5 rounded-full bg-surface-3 text-ink-2">{t.count}</span>}
          {value === t.value && <span className="absolute start-2 end-2 -bottom-px h-0.5 rounded-full bg-brand" />}
        </button>
      ))}
    </div>
  );
}

export function KeyValue({ items, cols = 2 }) {
  return (
    <dl className={clsx('grid gap-x-6 gap-y-4', cols === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
      {items.filter(Boolean).map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="eyebrow">{tx(k)}</dt>
          <dd className="mt-1 text-[13.5px] text-ink break-words">{v ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SourceNote({ sources = [] }) {
  const verified = sources.some((s) => !['MANUAL', 'IMPORTED'].includes(s));
  const manual = sources.some((s) => ['MANUAL', 'IMPORTED'].includes(s));
  if (!sources.length) return null;
  return (
    <span className={clsx('inline-flex items-center gap-1.5 text-[11.5px] font-semibold px-2 h-6 rounded-full', verified && !manual ? TONES.emerald : TONES.amber)}>
      <span className={clsx('size-1.5 rounded-full', verified && !manual ? 'bg-emerald-500' : 'bg-amber-500')} />
      {verified && manual ? $t("Mixed: verified + manual data") : verified ? $t("Verified platform data") : $t("Manual / imported data (unverified)")}
    </span>
  );
}
