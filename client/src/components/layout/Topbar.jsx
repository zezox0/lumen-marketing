import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Languages, Menu as MenuIcon, Search, Bell, Plus, MessageSquareText, Sun, Moon, Monitor, LogOut, User, Settings, Megaphone, Building2, Users2, ListChecks, UserCog, Command, CheckCheck } from 'lucide-react';
import clsx from 'clsx';
import { api } from '../../lib/api';
import { ago, humanize } from '../../lib/format';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useDebounce } from '../../hooks/useApi';
import { Avatar, Menu, IconButton, Button, Spinner } from '../ui';
import { LanguageSwitch, useLanguage } from '../../context/LanguageContext';
import { t as $t } from '../../i18n';


const TYPE_ICON = { campaign: Megaphone, client: Building2, audience: Users2, task: ListChecks, employee: UserCog };

function GlobalSearch() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const dq = useDebounce(q, 220);
  const nav = useNavigate();
  const ref = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    const k = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); inputRef.current?.focus(); setOpen(true); } };
    const m = (e) => !ref.current?.contains(e.target) && setOpen(false);
    document.addEventListener('keydown', k);
    document.addEventListener('mousedown', m);
    return () => { document.removeEventListener('keydown', k); document.removeEventListener('mousedown', m); };
  }, []);

  useEffect(() => {
    if (dq.trim().length < 2) { setResults([]); return; }
    let alive = true;
    setLoading(true);
    api.get('/search', { params: { q: dq } }).then((r) => alive && (setResults(r.data.results), setActive(0))).catch(() => alive && setResults([])).finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [dq]);

  const go = (r) => { nav(r.link); setOpen(false); setQ(''); inputRef.current?.blur(); };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(results.length - 1, a + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    if (e.key === 'Enter' && results[active]) go(results[active]);
    if (e.key === 'Escape') { setOpen(false); inputRef.current?.blur(); }
  };

  return (
    <div ref={ref} className="relative w-full max-w-md">
      <Search className="absolute start-3 top-1/2 -translate-y-1/2 size-4 text-ink-3" />
      <input
        ref={inputRef}
        value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKey}
        placeholder={$t("Search campaigns, clients, tasks…")}
        className="input h-9 ps-9 pe-14 bg-surface-2"
        aria-label={$t("Global search")}
        role="combobox"
        aria-expanded={open}
      />
      <kbd className="hidden md:flex absolute end-2.5 top-1/2 -translate-y-1/2 items-center gap-0.5 text-[10.5px] text-ink-3 border border-line rounded-md px-1.5 h-5 bg-surface"><Command className="size-3" />K</kbd>
      {open && q.trim().length >= 2 && (
        <div className="absolute start-0 end-0 mt-2 card shadow-pop p-1.5 z-50 animate-pop max-h-[60vh] overflow-y-auto" role="listbox">
          {loading && !results.length ? <div className="p-4 grid place-items-center"><Spinner /></div>
            : !results.length ? <div className="p-4 text-[13px] text-ink-3 text-center">{$t("No results for “")}{q}”</div>
            : results.map((r, i) => {
              const Icon = TYPE_ICON[r.type] ?? Search;
              return (
                <button key={`${r.type}-${r.id}`} onMouseEnter={() => setActive(i)} onClick={() => go(r)} className={clsx('w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-start', i === active ? 'bg-surface-3' : '')} role="option" aria-selected={i === active}>
                  <Icon className="size-4 text-ink-3 shrink-0" />
                  <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-semibold text-ink truncate">{r.title}</span><span className="block text-[11.5px] text-ink-3 capitalize">{r.type}{r.subtitle ? ` · ${humanize(r.subtitle)}` : ''}</span></span>
                </button>
              );
            })}
        </div>
      )}
    </div>
  );
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ items: [], unread: 0 });
  const ref = useRef(null);
  const nav = useNavigate();
  const load = () => api.get('/notifications').then((r) => setData(r.data)).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const m = (e) => !ref.current?.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', m);
    return () => document.removeEventListener('mousedown', m);
  }, []);
  const readAll = async () => { await api.post('/notifications/read-all'); load(); };
  const openItem = async (n) => { if (!n.readAt) await api.post(`/notifications/${n.id}/read`).catch(() => {}); setOpen(false); load(); if (n.link) nav(n.link); };
  return (
    <div ref={ref} className="relative">
      <IconButton icon={Bell} label={$t("Notifications")} onClick={() => { setOpen((o) => !o); if (!open) load(); }} />
      {data.unread > 0 && <span className="absolute top-1.5 end-1.5 min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold grid place-items-center ring-2 ring-surface pointer-events-none">{data.unread > 9 ? '9+' : data.unread}</span>}
      {open && (
        <div className="absolute end-0 mt-2 w-[min(380px,calc(100vw-24px))] card shadow-pop z-50 animate-pop overflow-hidden">
          <div className="flex items-center justify-between px-4 h-12 border-b border-line">
            <span className="font-bold">{$t("Notifications")}</span>
            {data.unread > 0 && <button onClick={readAll} className="text-[12px] font-semibold text-brand inline-flex items-center gap-1"><CheckCheck className="size-3.5" />{$t("Mark all read")}</button>}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {!data.items.length ? <div className="p-8 text-center text-[13px] text-ink-3">{$t("You're all caught up.")}</div> : data.items.map((n) => (
              <button key={n.id} onClick={() => openItem(n)} className={clsx('w-full text-start px-4 py-3 border-b border-line last:border-0 hover:bg-surface-2 flex gap-3', !n.readAt && 'bg-brand-soft/40')}>
                <span className={clsx('mt-1.5 size-2 rounded-full shrink-0', n.readAt ? 'bg-transparent' : 'bg-brand')} />
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold text-ink">{$t(n.title)}</span>
                  {n.body && <span className="block text-[12.5px] text-ink-2 truncate">{n.body}</span>}
                  <span className="block text-[11.5px] text-ink-3 mt-0.5">{ago(n.createdAt)}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const CRUMB_LABEL = { campaigns: 'Campaigns', audiences: 'Audiences', clients: 'Clients', content: 'Content Studio', calendar: 'Calendar', employees: 'Employees', tasks: 'Tasks', budget: 'Budget', reports: 'Reports', analytics: 'Performance', assistant: 'Assistant', integrations: 'Integrations', activity: 'Activity', settings: 'Settings', portal: 'Portal' };

export function Breadcrumbs() {
  const { pathname } = useLocation();
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  return (
    <nav aria-label={$t("Breadcrumb")} className="text-[12.5px] text-ink-3 mb-3 flex items-center gap-1.5">
      {parts.map((p, i) => {
        const to = `/${parts.slice(0, i + 1).join('/')}`;
        const label = $t(CRUMB_LABEL[p]) ?? (/^\d+$/.test(p) ? `#${p}` : humanize(p));
        return (
          <span key={to} className="flex items-center gap-1.5">
            {i > 0 && <span>/</span>}
            {i < parts.length - 1 ? <Link to={to} className="hover:text-ink">{label}</Link> : <span className="text-ink-2 font-semibold">{label}</span>}
          </span>
        );
      })}
    </nav>
  );
}

export function Topbar({ onOpenMobile, onOpenAssistant }) {
  const { user, logout, can, isClient } = useAuth();
  const { theme, setTheme } = useTheme();
  const { lang, setLang } = useLanguage();
  const nav = useNavigate();
  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;
  const quick = [
    { label: $t("New campaign"), icon: Megaphone, onClick: () => nav('/campaigns?new=1'), hidden: !can('create_campaigns') },
    { label: $t("New task"), icon: ListChecks, onClick: () => nav('/tasks?new=1'), hidden: !can('manage_tasks') },
    { label: $t("New client"), icon: Building2, onClick: () => nav('/clients?new=1'), hidden: !can('manage_clients') },
    { label: $t("New audience"), icon: Users2, onClick: () => nav('/audiences?new=1'), hidden: !can('manage_audiences') },
  ];
  return (
    <header className="sticky top-0 z-20 h-16 bg-surface border-b border-line">
      <div className="h-full flex items-center gap-2 px-3 sm:px-6">
        {!isClient && <IconButton icon={MenuIcon} label={$t("Open menu")} className="lg:hidden" onClick={onOpenMobile} />}
        <GlobalSearch />
        <div className="ms-auto flex items-center gap-1">
          {!isClient && <div className="hidden sm:block"><Menu trigger={<Button size="sm" variant="secondary" icon={Plus}>{$t("Create")}</Button>} items={quick} /></div>}
          {can('use_ai_assistant') && (
            <button onClick={onOpenAssistant} className="inline-flex items-center gap-1.5 h-8 px-2 sm:px-3 rounded-lg whitespace-nowrap text-[13px] font-medium text-ink-2 hover:bg-surface-3 hover:text-ink transition-colors" title={$t("Ask the assistant (Ctrl+J)")} aria-label={$t('Ask the assistant')}>
              <MessageSquareText className="size-[17px]" strokeWidth={1.75} /><span className="hidden md:inline">{$t('Ask the assistant')}</span>
            </button>
          )}
          <Menu
            trigger={<IconButton icon={ThemeIcon} label={$t("Theme")} />}
            width="w-40"
            items={[
              { label: $t("Light"), icon: Sun, onClick: () => setTheme('light') },
              { label: $t("Dark"), icon: Moon, onClick: () => setTheme('dark') },
              { label: $t("System"), icon: Monitor, onClick: () => setTheme('system') },
            ]}
          />
          <span className="hidden sm:block"><LanguageSwitch /></span>
          <Notifications />
          <Menu
            trigger={<button className="ms-1 flex items-center gap-2 rounded-xl p-1 pe-2 hover:bg-surface-3" aria-label={$t("Account menu")}><Avatar user={user} size={32} /><span className="hidden md:block text-start leading-tight"><span className="block text-[13px] font-semibold text-ink">{user.fullName}</span><span className="block text-[11px] text-ink-3">{humanize(user.role)}</span></span></button>}
            items={[
              { label: lang === 'ar' ? $t("English") : 'العربية', icon: Languages, onClick: () => setLang(lang === 'ar' ? 'en' : 'ar') },
              { label: $t("My profile"), icon: User, onClick: () => nav(isClient ? '/portal/settings' : '/settings?tab=profile') },
              { label: $t("Settings"), icon: Settings, onClick: () => nav('/settings'), hidden: isClient },
              { divider: true },
              { label: $t("Sign out"), icon: LogOut, danger: true, onClick: async () => { await logout(); nav('/login'); } },
            ]}
          />
        </div>
      </div>
    </header>
  );
}
