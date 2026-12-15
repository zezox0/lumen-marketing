import { NavLink } from 'react-router-dom';
import { LayoutDashboard, Megaphone, Users2, Building2, PenTool, CalendarDays, UserCog, ListChecks, Wallet, FileBarChart, LineChart, Sparkles, Plug, History, Settings, ChevronsLeft, X, Globe2 } from 'lucide-react';
import clsx from 'clsx';
import { useAuth } from '../../context/AuthContext';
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
    ],
  },
  { section: 'AI', items: [{ to: '/assistant', label: 'AI Assistant', icon: Sparkles, perm: 'use_ai_assistant', badge: 'AI' }] },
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

export function Sidebar({ collapsed, onToggle, mobileOpen, onCloseMobile }) {
  const { can, company, user } = useAuth();
  const content = (mobile) => (
    <div className="flex flex-col h-full">
      <div className={clsx('flex items-center h-16 px-4 gap-3', collapsed && !mobile && 'justify-center px-0')}>
        {company?.logo ? <img src={company.logo} alt="" className="size-8 rounded-lg object-cover" /> : <img src="/favicon.svg" alt="" className="size-8" />}
        {(!collapsed || mobile) && (
          <div className="min-w-0">
            <div className="text-white font-extrabold tracking-tight leading-none truncate">{$t(company?.name ?? 'Lumen')}</div>
            <div className="text-[11px] text-sidebar-text mt-1">{$t("Marketing OS")}</div>
          </div>
        )}
        {mobile && <button onClick={onCloseMobile} className="ms-auto text-sidebar-text hover:text-white" aria-label={$t("Close menu")}><X className="size-5" /></button>}
      </div>
      <nav className="flex-1 overflow-y-auto px-3 pb-4 space-y-5 mt-2" aria-label={$t("Main")}>
        {NAV.map((g) => {
          const items = g.items.filter((i) => (!i.perm || can(i.perm)) && (!i.platformOnly || user?.isPlatformAdmin));
          if (!items.length) return null;
          return (
            <div key={g.section}>
              {(!collapsed || mobile) ? <div className="px-3 mb-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-sidebar-text/60">{$t(g.section)}</div> : <div className="mx-3 mb-2 h-px bg-white/5" />}
              <div className="space-y-0.5">
                {items.map((i) => (
                  <NavLink
                    key={i.to}
                    to={i.to}
                    end={i.end}
                    onClick={mobile ? onCloseMobile : undefined}
                    title={collapsed && !mobile ? $t(i.label) : undefined}
                    className={({ isActive }) => clsx(
                      'group relative flex items-center gap-3 h-9 rounded-xl text-[13.5px] font-medium transition-all',
                      collapsed && !mobile ? 'justify-center px-0' : 'px-3',
                      isActive ? 'bg-white/[0.08] text-white' : 'text-sidebar-text hover:text-white hover:bg-white/[0.04]',
                    )}
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && <span className="absolute start-0 top-2 bottom-2 w-[3px] rounded-full bg-gradient-to-b from-indigo-400 to-teal-400" />}
                        <i.icon className={clsx('size-[18px] shrink-0', isActive ? 'text-indigo-300' : 'text-sidebar-text group-hover:text-white')} />
                        {(!collapsed || mobile) && <span className="truncate">{$t(i.label)}</span>}
                        {(!collapsed || mobile) && i.badge && <span className="ms-auto text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-gradient-to-r from-indigo-500 to-teal-500 text-white">{i.badge}</span>}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          );
        })}
      </nav>
      {!mobile && (
        <button onClick={onToggle} className={clsx('m-3 flex items-center gap-2 h-9 rounded-xl text-[12.5px] text-sidebar-text hover:text-white hover:bg-white/[0.04] transition-colors', collapsed ? 'justify-center' : 'px-3')} aria-label={collapsed ? $t("Expand sidebar") : $t("Collapse sidebar")}>
          <ChevronsLeft className={clsx('size-4 transition-transform', collapsed && 'rotate-180')} />
          {!collapsed && $t("Collapse")}
        </button>
      )}
    </div>
  );
  return (
    <>
      <aside className={clsx('hidden lg:block fixed inset-y-0 start-0 z-30 bg-sidebar border-e border-white/5 transition-[width] duration-200', collapsed ? 'w-[72px]' : 'w-[248px]')}>
        <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_top_left,rgba(99,102,241,0.14),transparent_55%)]" />
        <div className="relative h-full">{content(false)}</div>
      </aside>
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-[70]">
          <div className="absolute inset-0 bg-black/50 animate-fade" onClick={onCloseMobile} />
          <aside className="absolute inset-y-0 start-0 w-[272px] bg-sidebar animate-slide">{content(true)}</aside>
        </div>
      )}
    </>
  );
}
