import { NavLink, useLocation } from 'react-router-dom';
import { LayoutDashboard, Megaphone, Users2, Building2, PenTool, CalendarDays, UserCog, ListChecks, Wallet, FileBarChart, LineChart, MessageSquareText, Plug, History, Settings, ChevronsLeft, X, Globe2 } from 'lucide-react';
import clsx from 'clsx';
import { useAuth } from '../../context/AuthContext';
import { useSlider } from '../../hooks/useSlider';
import { preloadPage } from '../../lib/pages';
import { t as $t } from '../../i18n';


export const NAV = [
  { section: 'Overview', items: [{ to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true }] },
  {
    section: 'Marketing',
    items: [
      { to: '/campaigns', label: 'Campaigns', icon: Megaphone, perm: 'view_campaigns' },
      { to: '/audiences', label: 'Audiences', icon: Users2, perm: 'view_audiences' },
      { to: '/clients', label: 'Clients', icon: Building2, perm: 'view_clients' },
      { to: '/content', label: 'Content Studio', icon: PenTool },
      { to: '/calendar', label: 'Marketing Calendar', icon: CalendarDays },
    ],
  },
  {
    section: 'Management',
    items: [
      { to: '/employees', label: 'Employees & Teams', icon: UserCog, perm: 'manage_employees' },
      { to: '/tasks', label: 'Tasks', icon: ListChecks },
      { to: '/budget', label: 'Budget & Expenses', icon: Wallet, perm: 'view_budgets' },
    ],
  },
  {
    section: 'Analytics',
    items: [
      { to: '/reports', label: 'Reports', icon: FileBarChart, perm: 'view_reports' },
      { to: '/analytics', label: 'Performance', icon: LineChart, perm: 'view_reports' },
      { to: '/assistant', label: 'Assistant', icon: MessageSquareText, perm: 'use_ai_assistant' },
    ],
  },
  {
    section: 'System',
    items: [
      { to: '/integrations', label: 'Integrations', icon: Plug, perm: 'manage_integrations' },
      { to: '/activity', label: 'Activity Logs', icon: History, perm: 'view_activity_logs' },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
  // Temporary, for the demo: only the platform operator sees it.
  { section: 'Platform', items: [{ to: '/platform', label: 'Platform admin', icon: Globe2, platformOnly: true }] },
];

function NavList({ mobile, collapsed, onNavigate }) {
  const { can, user } = useAuth();
  const { pathname } = useLocation();
  const slider = useSlider([pathname, collapsed, user?.id], 'y');
  const small = collapsed && !mobile;
  const groups = NAV.map((g) => ({ ...g, items: g.items.filter((i) => (!i.perm || can(i.perm)) && (!i.platformOnly || user?.isPlatformAdmin)) })).filter((g) => g.items.length);
  return (
    <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label={$t("Main")}>
      <div ref={slider.ref} className="relative">
        <span aria-hidden="true" className="slider absolute inset-x-0 top-0 rounded-lg bg-brand-soft" style={slider.style} />
        {groups.map((g, gi) => (
          <div key={g.section} role="group" aria-label={$t(g.section)} className={clsx(gi > 0 && 'mt-3 pt-3 border-t border-line')}>
            {g.items.map((i) => {
              const active = i.end ? pathname === i.to : pathname === i.to || pathname.startsWith(`${i.to}/`);
              return (
                <NavLink
                  key={i.to}
                  to={i.to}
                  end={i.end}
                  data-active={active}
                  onClick={onNavigate}
                  onPointerEnter={() => preloadPage(i.to)}
                  onFocus={() => preloadPage(i.to)}
                  title={small ? $t(i.label) : undefined}
                  className={clsx(
                    'relative flex items-center gap-3 h-9 rounded-lg text-[13.5px] transition-colors duration-150',
                    small ? 'justify-center' : 'px-3',
                    active ? 'text-brand-ink font-semibold' : 'text-ink-2 hover:text-ink hover:bg-surface-3/60',
                  )}
                >
                  <i.icon className="size-[17px] shrink-0" strokeWidth={1.75} />
                  {!small && <span className="truncate">{$t(i.label)}</span>}
                </NavLink>
              );
            })}
          </div>
        ))}
      </div>
    </nav>
  );
}

export function Sidebar({ collapsed, onToggle, mobileOpen, onCloseMobile }) {
  const { company } = useAuth();
  const content = (mobile) => {
    const small = collapsed && !mobile;
    return (
      <div className="flex flex-col h-full">
        <div className={clsx('flex items-center h-16 px-5 gap-3', small && 'justify-center px-0')}>
          <img src={company?.logo ?? '/favicon.svg'} alt="" className="size-7 rounded-md object-cover" />
          {!small && <div className="min-w-0 font-semibold text-[15px] text-ink truncate">{$t(company?.name ?? 'Lumen')}</div>}
          {mobile && <button onClick={onCloseMobile} className="ms-auto text-ink-3 hover:text-ink" aria-label={$t("Close menu")}><X className="size-5" /></button>}
        </div>
        <NavList mobile={mobile} collapsed={collapsed} onNavigate={mobile ? onCloseMobile : undefined} />
        {!mobile && (
          <button onClick={onToggle} className={clsx('m-3 flex items-center gap-2 h-9 rounded-lg text-[12.5px] text-ink-3 hover:text-ink transition-colors', collapsed ? 'justify-center' : 'px-3')} aria-label={collapsed ? $t("Expand sidebar") : $t("Collapse sidebar")}>
            <ChevronsLeft className={clsx('size-4 transition-transform', collapsed && 'rotate-180')} />
            {!collapsed && $t("Collapse")}
          </button>
        )}
      </div>
    );
  };
  return (
    <>
      <aside className={clsx('hidden lg:block fixed inset-y-0 start-0 z-30 bg-surface border-e border-line transition-[width] duration-200', collapsed ? 'w-[72px]' : 'w-[232px]')}>{content(false)}</aside>
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-[70]">
          <div className="absolute inset-0 bg-black/40 animate-fade" onClick={onCloseMobile} />
          <aside className="absolute inset-y-0 start-0 w-[272px] bg-surface animate-slide">{content(true)}</aside>
        </div>
      )}
    </>
  );
}
