import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, AlertTriangle } from 'lucide-react';
import clsx from 'clsx';
import { Button } from './Button';
import { t as $t } from '../../i18n';
import { tx } from '../../i18n';


function useEscape(open, onClose) {
  useEffect(() => {
    if (!open) return;
    const h = (e) => e.key === 'Escape' && onClose?.();
    document.addEventListener('keydown', h);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose]);
}

const WIDTHS = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' };

export function Modal({ open, onClose, title, subtitle, children, footer, size = 'md', icon: Icon }) {
  useEscape(open, onClose);
  const ref = useRef(null);
  useEffect(() => { if (open) setTimeout(() => ref.current?.querySelector('input,select,textarea,button:not([data-close])')?.focus(), 30); }, [open]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-[#060816]/55 backdrop-blur-[2px] animate-fade" onClick={onClose} />
      <div ref={ref} className={clsx('relative w-full card shadow-modal animate-pop flex flex-col max-h-[92vh] rounded-b-none sm:rounded-2xl', WIDTHS[size])}>
        <div className="flex items-start gap-3 px-5 pt-5 pb-4 border-b border-line">
          {Icon && <span className="grid place-items-center size-9 rounded-xl bg-brand-soft text-brand-ink shrink-0"><Icon className="size-[18px]" /></span>}
          <div className="flex-1 min-w-0">
            <h2 className="font-bold text-[16px] text-ink">{tx(title)}</h2>
            {subtitle && <p className="text-[13px] text-ink-3 mt-0.5">{tx(subtitle)}</p>}
          </div>
          <button data-close onClick={onClose} className="grid place-items-center size-8 rounded-lg text-ink-3 hover:bg-surface-3 hover:text-ink" aria-label={$t("Close")}><X className="size-4" /></button>
        </div>
        <div className="px-5 py-5 overflow-y-auto">{children}</div>
        {footer && <div className="px-5 py-4 border-t border-line bg-surface-2 rounded-b-2xl flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({ open, onClose, onConfirm, title = 'Are you sure?', description, confirmLabel = 'Confirm', danger = true, loading }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={title}
      footer={<><Button variant="secondary" onClick={onClose}>{$t("Cancel")}</Button><Button variant={danger ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>{confirmLabel}</Button></>}
    >
      <div className="flex gap-3">
        <span className={clsx('grid place-items-center size-10 rounded-xl shrink-0', danger ? 'bg-rose-50 text-rose-600 dark:bg-rose-500/10' : 'bg-brand-soft text-brand-ink')}><AlertTriangle className="size-5" /></span>
        <p className="text-[13.5px] text-ink-2">{tx(description)}</p>
      </div>
    </Modal>
  );
}

/** Hook for confirm flows: const [confirm, dialog] = useConfirm(); confirm({...}).then(ok => …) */
export function useConfirm() {
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(false);
  const confirm = (opts) => setState(opts);
  const dialog = (
    <ConfirmDialog
      open={!!state}
      {...(state ?? {})}
      loading={loading}
      onClose={() => !loading && setState(null)}
      onConfirm={async () => {
        setLoading(true);
        try { await state.onConfirm?.(); setState(null); } finally { setLoading(false); }
      }}
    />
  );
  return [confirm, dialog];
}

export function Drawer({ open, onClose, title, children, width = 'max-w-md' }) {
  useEscape(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[75]" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-[#060816]/40 animate-fade" onClick={onClose} />
      <div className={clsx('absolute end-0 top-0 bottom-0 w-full bg-surface border-s border-line shadow-modal animate-slide flex flex-col', width)}>
        <div className="flex items-center justify-between px-5 h-16 border-b border-line">
          <h2 className="font-bold text-ink">{tx(title)}</h2>
          <button onClick={onClose} className="grid place-items-center size-8 rounded-lg text-ink-3 hover:bg-surface-3" aria-label={$t("Close")}><X className="size-4" /></button>
        </div>
        <div className="flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/** Lightweight dropdown menu. items: [{label, icon, onClick, danger, hidden, divider}] */
export function Menu({ trigger, items, align = 'right', width = 'w-52' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const h = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const k = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k); };
  }, [open]);
  const visible = items.filter((i) => !i.hidden);
  if (!visible.length) return null;
  return (
    <div className="relative" ref={ref}>
      <span onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}>{trigger}</span>
      {open && (
        <div className={clsx('absolute z-50 mt-1.5 card shadow-pop p-1.5 animate-pop', width, align === 'right' ? 'end-0' : 'start-0')} role="menu">
          {visible.map((it, i) =>
            it.divider ? <div key={i} className="my-1 h-px bg-line" /> : (
              <button
                key={i}
                role="menuitem"
                onClick={(e) => { e.stopPropagation(); setOpen(false); it.onClick?.(); }}
                className={clsx('w-full flex items-center gap-2.5 px-2.5 h-9 rounded-lg text-[13px] font-medium text-start', it.danger ? 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10' : 'text-ink-2 hover:bg-surface-3 hover:text-ink')}
              >
                {it.icon && <it.icon className="size-4" />}
                {tx(it.label)}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
