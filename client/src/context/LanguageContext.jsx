import { createContext, useContext, useState, Fragment } from 'react';
import { Languages } from 'lucide-react';
import clsx from 'clsx';
import { applyLang, getLang, LANGUAGES, t } from '../i18n';
import { api } from '../lib/api';

const LanguageContext = createContext(null);

/**
 * Holds the UI language. Changing it re-mounts the tree under the provider
 * (keyed fragment) so every component re-renders with the new strings and
 * direction; data hooks simply refetch.
 */
export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(getLang());
  const setLang = (next, { persist = true } = {}) => {
    if (next === lang) return;
    applyLang(next);
    setLangState(next);
    if (persist) api.patch('/auth/profile', { language: next }).catch(() => {}); // ignored when signed out
  };
  return (
    <LanguageContext.Provider value={{ lang, setLang, dir: lang === 'ar' ? 'rtl' : 'ltr' }}>
      <Fragment key={lang}>{children}</Fragment>
    </LanguageContext.Provider>
  );
}

export const useLanguage = () => useContext(LanguageContext);

/** Compact EN / ع switch used in the top bar, auth pages, landing page and portal. */
export function LanguageSwitch({ className, tone = 'default' }) {
  const { lang, setLang } = useLanguage();
  const next = lang === 'ar' ? 'en' : 'ar';
  const target = LANGUAGES.find((l) => l.code === next);
  return (
    <button
      type="button"
      onClick={() => setLang(next)}
      className={clsx(
        'inline-flex items-center gap-1.5 h-9 px-2.5 rounded-xl text-[13px] font-semibold transition-colors whitespace-nowrap',
        tone === 'dark' ? 'text-sidebar-text hover:text-white hover:bg-white/10' : 'text-ink-2 hover:bg-surface-3 hover:text-ink',
        className,
      )}
      aria-label={t('Switch language')}
      title={t('Switch language')}
      lang={next}
    >
      <Languages className="size-[18px]" />
      <span>{target.label}</span>
    </button>
  );
}
