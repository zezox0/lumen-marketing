import { forwardRef, useId } from 'react';
import { useSlider } from '../../hooks/useSlider';
import { CalendarDays, ChevronDown, Search } from 'lucide-react';
import clsx from 'clsx';
import { tx } from '../../i18n';
import { date as formatDate } from '../../lib/format';

export function Field({ label, error, hint, required, children, className, htmlFor }) {
  return (
    <div className={className}>
      {label && (
        <label htmlFor={htmlFor} className="label">
          {tx(label)} {required && <span className="text-rose-500">*</span>}
        </label>
      )}
      {children}
      {error ? <p className="mt-1 text-[12px] text-rose-500" role="alert">{tx(error)}</p> : hint ? <p className="mt-1 text-[12px] text-ink-3">{tx(hint)}</p> : null}
    </div>
  );
}

export const Input = forwardRef(function Input({ className, invalid, ...props }, ref) {
  // Controlled date fields show the date in the reader's language (8 ديسمبر 2026) instead of the browser's 12/08/2026.
  if (props.type === 'date' && 'value' in props) return <DateInput ref={ref} className={className} invalid={invalid} {...props} />;
  return <input ref={ref} className={clsx('input', invalid && 'input-invalid', className)} aria-invalid={invalid || undefined} {...props} />;
});

/**
 * A native date picker under a readable label. The real <input type="date"> sits on top (invisible), so
 * clicking, keyboard entry and the OS picker all still work and the value stays YYYY-MM-DD.
 */
export const DateInput = forwardRef(function DateInput({ className, invalid, value, onChange, placeholder, ...props }, ref) {
  return (
    <div className={clsx('relative', className)}>
      <input
        ref={ref}
        type="date"
        value={value ?? ''}
        onChange={onChange}
        onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* not allowed in this context */ } }}
        className="peer absolute inset-0 z-10 w-full h-full opacity-0 cursor-pointer"
        aria-invalid={invalid || undefined}
        {...props}
      />
      <div className={clsx('input flex items-center justify-between gap-2 peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40 peer-focus-visible:border-brand', invalid && 'input-invalid')} aria-hidden="true">
        <span className={clsx('truncate', !value && 'text-ink-3')}>{value ? formatDate(value) : tx(placeholder ?? 'Pick a date')}</span>
        <CalendarDays className="size-4 shrink-0 text-ink-3" />
      </div>
    </div>
  );
});

export const Textarea = forwardRef(function Textarea({ className, invalid, ...props }, ref) {
  return <textarea ref={ref} className={clsx('input', invalid && 'input-invalid', className)} aria-invalid={invalid || undefined} {...props} />;
});

export const Select = forwardRef(function Select({ className, invalid, options = [], placeholder, children, ...props }, ref) {
  return (
    <div className={clsx('relative', className)}>
      <select ref={ref} className={clsx('input appearance-none pe-9 cursor-pointer', invalid && 'input-invalid')} aria-invalid={invalid || undefined} {...props}>
        {placeholder !== undefined && <option value="">{tx(placeholder)}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{tx(o.label)}</option>)}
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 size-4 text-ink-3" />
    </div>
  );
});

export function SearchInput({ value, onChange, placeholder = 'Search…', className }) {
  return (
    <div className={clsx('relative', className)}>
      <Search className="absolute start-3 top-1/2 -translate-y-1/2 size-4 text-ink-3" />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={tx(placeholder)} className="input ps-9" aria-label={tx(placeholder)} />
    </div>
  );
}

export function Toggle({ checked, onChange, label, description, disabled }) {
  const id = useId();
  return (
    <label htmlFor={id} className={clsx('flex items-start gap-3 cursor-pointer select-none', disabled && 'opacity-50 pointer-events-none')}>
      <span className="relative mt-0.5 shrink-0">
        <input id={id} type="checkbox" className="peer sr-only" checked={!!checked} onChange={(e) => onChange(e.target.checked)} disabled={disabled} />
        <span className="block w-9 h-5 rounded-full bg-line-strong peer-checked:bg-brand transition-colors" />
        <span className="absolute top-0.5 start-0.5 size-4 rounded-full bg-white shadow transition-transform peer-checked:translate-x-4 rtl:peer-checked:-translate-x-4" />
      </span>
      {(label || description) && (
        <span>
          {label && <span className="block text-[13.5px] font-semibold text-ink">{tx(label)}</span>}
          {description && <span className="block text-[12.5px] text-ink-3">{tx(description)}</span>}
        </span>
      )}
    </label>
  );
}

export function Checkbox({ checked, onChange, label, className, ...props }) {
  return (
    <label className={clsx('inline-flex items-center gap-2 cursor-pointer select-none text-[13.5px]', className)}>
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} className="size-4 rounded accent-[var(--brand)]" {...props} />
      {tx(label)}
    </label>
  );
}

export function Segmented({ value, onChange, options, size = 'md' }) {
  const slider = useSlider([value, options.length]);
  return (
    <div ref={slider.ref} className="relative inline-flex max-w-full overflow-x-auto p-0.5 rounded-xl bg-surface-3" role="tablist">
      <span aria-hidden="true" className="slider absolute inset-y-0.5 rounded-lg bg-surface border border-line" style={slider.style} />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          data-active={value === o.value}
          onClick={() => onChange(o.value)}
          className={clsx('relative inline-flex items-center gap-1.5 rounded-lg font-medium transition-colors', size === 'sm' ? 'h-7 px-2.5 text-[12px]' : 'h-8 px-3 text-[13px]', value === o.value ? 'text-ink' : 'text-ink-3 hover:text-ink')}
        >
          {o.icon && <o.icon className="size-4" />}
          {tx(o.label)}
        </button>
      ))}
    </div>
  );
}
