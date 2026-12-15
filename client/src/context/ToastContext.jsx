import { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, X, XCircle } from 'lucide-react';
import clsx from 'clsx';
import { t as $t } from '../i18n';
import { tx } from '../i18n';


const ToastContext = createContext(null);
const ICON = { success: CheckCircle2, error: XCircle, warning: AlertTriangle, info: Info };
const TONE = { success: 'text-emerald-500', error: 'text-rose-500', warning: 'text-amber-500', info: 'text-brand' };

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  // opts.action = { label, onClick } adds a button (e.g. “Open campaign”) and keeps the toast up longer.
  const push = useCallback((type, title, description, opts = {}) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t.slice(-3), { id, type, title, description, action: opts.action }]);
    setTimeout(() => dismiss(id), type === 'error' || opts.action ? 6500 : 3800);
  }, [dismiss]);
  const toast = {
    success: (t, d, o) => push('success', t, d, o),
    error: (t, d, o) => push('error', t, d, o),
    warning: (t, d, o) => push('warning', t, d, o),
    info: (t, d, o) => push('info', t, d, o),
  };
  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="fixed z-[100] bottom-4 end-4 start-4 sm:start-auto flex flex-col gap-2 sm:w-[360px]" role="region" aria-live="polite" aria-label={$t("Notifications")}>
        {toasts.map((t) => {
          const Icon = ICON[t.type];
          return (
            <div key={t.id} className="card shadow-modal p-3.5 pe-10 flex gap-3 animate-pop relative">
              <Icon className={clsx('size-5 shrink-0 mt-0.5', TONE[t.type])} />
              <div className="min-w-0">
                <div className="font-semibold text-[13.5px]">{tx(t.title)}</div>
                {t.description && <div className="text-[13px] text-ink-2 mt-0.5 break-words">{tx(t.description)}</div>}
                {t.action && <button type="button" onClick={() => { t.action.onClick(); dismiss(t.id); }} className="mt-2 inline-flex items-center h-8 px-3 rounded-lg bg-brand text-on-brand text-[12.5px] font-semibold hover:opacity-90">{tx(t.action.label)}</button>}
              </div>
              <button onClick={() => dismiss(t.id)} className="absolute top-3 end-3 text-ink-3 hover:text-ink" aria-label={$t("Dismiss")}><X className="size-4" /></button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
