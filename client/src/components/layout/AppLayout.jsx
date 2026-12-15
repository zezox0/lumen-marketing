import { Suspense, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import clsx from 'clsx';
import { Sidebar } from './Sidebar';
import { Topbar, Breadcrumbs } from './Topbar';
import { FloatingAssistant } from '../ai/FloatingAssistant';
import { useAuth } from '../../context/AuthContext';
import { FullScreenLoader, PageSkeleton } from '../ui';
import { t as $t } from '../../i18n';


export function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <FullScreenLoader />;
  // Visitors landing on the root see the public introduction page; deep links go to sign-in.
  if (!user) return loc.pathname === '/' ? <Navigate to="/welcome" replace /> : <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  return children;
}

export function AppLayout() {
  const { isClient } = useAuth();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebar.collapsed') === '1');
  const [mobile, setMobile] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  if (isClient) return <Navigate to="/portal" replace />;
  const toggle = () => { localStorage.setItem('sidebar.collapsed', collapsed ? '0' : '1'); setCollapsed(!collapsed); };
  const fullBleed = pathname.startsWith('/assistant');
  return (
    <div className="min-h-screen overflow-x-clip">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:start-2 focus:z-[100] card px-3 py-2">{$t("Skip to content")}</a>
      <Sidebar collapsed={collapsed} onToggle={toggle} mobileOpen={mobile} onCloseMobile={() => setMobile(false)} />
      <div className={clsx('transition-[padding] duration-200', collapsed ? 'lg:ps-[72px]' : 'lg:ps-[232px]')}>
        <Topbar onOpenMobile={() => setMobile(true)} onOpenAssistant={() => setAiOpen(true)} />
        <main id="main" className={fullBleed ? '' : 'px-4 sm:px-6 lg:px-8 py-6 max-w-[1600px] mx-auto'}>
          {!fullBleed && <Breadcrumbs />}
          {/* Page-level suspense keeps the sidebar and top bar on screen while a page loads. */}
          <Suspense fallback={<PageSkeleton />}><div key={pathname} className={fullBleed ? undefined : 'page-in'}><Outlet /></div></Suspense>
        </main>
      </div>
      <FloatingAssistant open={aiOpen} setOpen={setAiOpen} />
    </div>
  );
}
