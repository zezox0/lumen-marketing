import { AlertTriangle, Inbox, Loader2, RotateCw, Lock } from 'lucide-react';
import clsx from 'clsx';
import { Button } from './Button';
import { t as $t } from '../../i18n';
import { tx } from '../../i18n';


export const Skeleton = ({ className }) => <div className={clsx('skeleton', className)} />;

export function SkeletonCards({ count = 4, className = 'grid gap-4 sm:grid-cols-2 xl:grid-cols-4', h = 'h-28' }) {
  return <div className={className}>{Array.from({ length: count }, (_, i) => <Skeleton key={i} className={clsx('rounded-2xl', h)} />)}</div>;
}

export function SkeletonRows({ rows = 6 }) {
  return (
    <div className="p-4 space-y-3">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4">
          <Skeleton className="size-9 rounded-full" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-4 w-24 hidden sm:block" />
          <Skeleton className="h-4 w-16" />
        </div>
      ))}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="space-y-6 animate-fade">
      <div className="space-y-2"><Skeleton className="h-7 w-56" /><Skeleton className="h-4 w-80" /></div>
      <SkeletonCards />
      <div className="grid gap-4 lg:grid-cols-3"><Skeleton className="h-72 rounded-2xl lg:col-span-2" /><Skeleton className="h-72 rounded-2xl" /></div>
    </div>
  );
}

export function EmptyState({ icon: Icon = Inbox, title, description, action, compact }) {
  return (
    <div className={clsx('flex flex-col items-center justify-center text-center', compact ? 'py-8 px-4' : 'py-16 px-6')}>
      <div className="relative mb-4">
        <div className="absolute inset-0 rounded-2xl bg-brand/15 blur-xl" />
        <div className="relative grid place-items-center size-12 rounded-2xl bg-gradient-to-br from-brand-soft to-accent-soft text-brand-ink border border-line"><Icon className="size-5" /></div>
      </div>
      <h3 className="font-bold text-ink text-[15px]">{tx(title)}</h3>
      {description && <p className="text-ink-3 text-[13px] mt-1 max-w-sm">{tx(description)}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry, compact }) {
  const forbidden = /permission|not available/i.test(message ?? '');
  return (
    <div className={clsx('flex flex-col items-center text-center', compact ? 'py-6' : 'py-14')}>
      <div className={clsx('grid place-items-center size-12 rounded-2xl mb-3', forbidden ? 'bg-amber-50 text-amber-600 dark:bg-amber-500/10' : 'bg-rose-50 text-rose-600 dark:bg-rose-500/10')}>
        {forbidden ? <Lock className="size-5" /> : <AlertTriangle className="size-5" />}
      </div>
      <h3 className="font-bold text-ink">{forbidden ? $t("Access restricted") : $t("Could not load this")}</h3>
      <p className="text-ink-3 text-[13px] mt-1 max-w-sm">{tx(message)}</p>
      {onRetry && !forbidden && <Button variant="secondary" size="sm" icon={RotateCw} className="mt-4" onClick={onRetry}>{$t("Try again")}</Button>}
    </div>
  );
}

export const Spinner = ({ className }) => <Loader2 className={clsx('animate-spin text-brand', className ?? 'size-5')} />;

/** Branded loading screen (styles in public/splash.css, the same one index.html shows before the app starts). */
export function FullScreenLoader({ message }) {
  return (
    <div className="ls" role="status" aria-live="polite" aria-label={$t('Loading…')}>
      <div className="ls-box">
        <div className="ls-mark"><span className="ls-ring" /><span className="ls-ring" /><img src="/favicon.svg" alt="" /></div>
        <div className="ls-name">Lumen</div>
        <div className="ls-tag">{tx(message ?? 'Preparing your workspace…')}</div>
        <div className="ls-bar" />
      </div>
    </div>
  );
}

/** Renders loading / error / empty / content consistently. */
export function AsyncBlock({ loading, error, onRetry, empty, emptyProps, skeleton, children }) {
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (loading) return skeleton ?? <SkeletonRows />;
  if (empty) return <EmptyState {...emptyProps} />;
  return children;
}
