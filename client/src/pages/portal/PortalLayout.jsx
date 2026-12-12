import { Suspense } from 'react';
import { Navigate, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { LayoutDashboard, CalendarDays, LogOut, Settings, Sun, Moon } from 'lucide-react';
import clsx from 'clsx';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { Avatar, IconButton, PageSkeleton } from '../../components/ui';
import { LanguageSwitch } from '../../context/LanguageContext';
import { t as $t } from '../../i18n';


/** Separate, restricted workspace for CLIENT accounts. */
export function PortalLayout() {
  const { user, company, logout, isClient } = useAuth();
  const { resolved, setTheme } = useTheme();
  const nav = useNavigate();
  if (!isClient) return <Navigate to="/" replace />;
  const link = ({ isActive }) => clsx('inline-flex items-center gap-2 h-9 px-3 rounded-lg text-[13.5px] font-semibold', isActive ? 'bg-white/10 text-white' : 'text-sidebar-text hover:text-white');
  return (
    <div className="min-h-screen">
      <header className="bg-sidebar relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_10%_0%,rgba(99,102,241,0.3),transparent_50%),radial-gradient(ellipse_at_90%_100%,rgba(20,184,166,0.2),transparent_50%)]" />
        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center gap-4">
          {company?.logo ? <img src={company.logo} alt="" className="size-8 rounded-lg" /> : <img src="/favicon.svg" alt="" className="size-8" />}
          <div className="text-white font-extrabold hidden sm:block">{company?.name ?? $t("Lumen")} <span className="font-medium text-sidebar-text">{$t("· Client Portal")}</span></div>
          <nav className="flex gap-1 ms-2"><NavLink to="/portal" end className={link}><LayoutDashboard className="size-4" />{$t("Overview")}</NavLink><NavLink to="/portal/calendar" className={link}><CalendarDays className="size-4" /><span className="hidden sm:inline">{$t("Timeline")}</span></NavLink></nav>
          <div className="ms-auto flex items-center gap-1">
            <LanguageSwitch tone="dark" className="[&>span]:hidden sm:[&>span]:inline" />
            <IconButton icon={resolved === 'dark' ? Sun : Moon} label={$t("Toggle theme")} className="text-sidebar-text hover:text-white hover:bg-white/10" onClick={() => setTheme(resolved === 'dark' ? 'light' : 'dark')} />
            <IconButton icon={Settings} label={$t("Account settings")} className="text-sidebar-text hover:text-white hover:bg-white/10" onClick={() => nav('/portal/settings')} />
            <IconButton icon={LogOut} label={$t("Sign out")} className="text-sidebar-text hover:text-white hover:bg-white/10" onClick={async () => { await logout(); nav('/login'); }} />
            <span className="hidden sm:block ms-1"><Avatar user={user} size={32} /></span>
          </div>
        </div>
      </header>
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8"><Suspense fallback={<PageSkeleton />}><Outlet /></Suspense></main>
    </div>
  );
}
