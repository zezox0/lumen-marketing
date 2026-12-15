import { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../lib/api';

const ThemeContext = createContext(null);
const systemDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches;

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(() => localStorage.getItem('theme') || 'system');
  const [resolved, setResolved] = useState(() => (theme === 'system' ? (systemDark() ? 'dark' : 'light') : theme));

  useEffect(() => {
    const apply = () => {
      const r = theme === 'system' ? (systemDark() ? 'dark' : 'light') : theme;
      setResolved(r);
      const root = document.documentElement;
      if (root.classList.contains('dark') !== (r === 'dark')) {
        root.classList.add('theme-fade');
        setTimeout(() => root.classList.remove('theme-fade'), 320);
      }
      root.classList.toggle('dark', r === 'dark');
    };
    apply();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);

  /** Persists locally and (when signed in) to the user's profile. */
  const setTheme = (t, { persist = true } = {}) => {
    setThemeState(t);
    localStorage.setItem('theme', t);
    if (persist) api.patch('/auth/profile', { themePreference: t }).catch(() => {});
  };

  return <ThemeContext.Provider value={{ theme, resolved, setTheme }}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
