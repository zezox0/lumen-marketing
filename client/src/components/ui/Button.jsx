import { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';
import clsx from 'clsx';
import { tx } from '../../i18n';

const VARIANTS = {
  primary: 'bg-brand text-on-brand hover:bg-brand-hover',
  secondary: 'bg-surface text-ink border border-line hover:bg-surface-2 hover:border-line-strong',
  ghost: 'text-ink-2 hover:bg-surface-3 hover:text-ink',
  soft: 'bg-brand-soft text-brand-ink hover:brightness-95',
  danger: 'bg-rose-600 text-white hover:bg-rose-700',
  'danger-ghost': 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10',
};
const SIZES = { xs: 'h-7 px-2 text-[12px] gap-1 rounded-lg', sm: 'h-8 px-3 text-[13px] gap-1.5 rounded-lg', md: 'h-9 px-3.5 text-[13.5px] gap-2 rounded-xl', lg: 'h-11 px-5 text-[14.5px] gap-2 rounded-xl' };

export const Button = forwardRef(function Button({ variant = 'primary', size = 'md', loading, icon: Icon, iconRight: IconRight, className, children, disabled, ...props }, ref) {
  return (
    <button
      ref={ref}
      type={props.type ?? 'button'}
      disabled={disabled || loading}
      className={clsx('inline-flex items-center justify-center font-semibold whitespace-nowrap select-none transition-[background-color,border-color,color,transform] duration-150 active:translate-y-px disabled:opacity-55 disabled:pointer-events-none', VARIANTS[variant], SIZES[size], className)}
      {...props}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : Icon && <Icon className={size === 'xs' ? 'size-3.5' : 'size-4'} />}
      {tx(children)}
      {IconRight && <IconRight className="size-4" />}
    </button>
  );
});

export function IconButton({ icon: Icon, label, className, size = 'md', ...props }) {
  return (
    <button type="button" aria-label={label} title={label} className={clsx('inline-grid place-items-center rounded-xl text-ink-2 hover:bg-surface-3 hover:text-ink transition-colors', size === 'sm' ? 'size-8' : 'size-10', className)} {...props}>
      <Icon className="size-[18px]" />
    </button>
  );
}
