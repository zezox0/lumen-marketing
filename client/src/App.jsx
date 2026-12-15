import { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AppLayout, RequireAuth } from './components/layout/AppLayout';
import { PortalLayout } from './pages/portal/PortalLayout';
import { FullScreenLoader } from './components/ui';
import { useAuth } from './context/AuthContext';
import { t as $t } from './i18n';

const Login = lazy(() => import('./pages/auth/Login'));
const Register = lazy(() => import('./pages/auth/Register'));
const AcceptInvite = lazy(() => import('./pages/auth/AcceptInvite'));
const Platform = lazy(() => import('./pages/Platform'));
const Landing = lazy(() => import('./pages/Landing'));
const ForgotPassword = lazy(() => import('./pages/auth/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/auth/ResetPassword'));
const VerifyCode = lazy(() => import('./pages/auth/VerifyCode'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Campaigns = lazy(() => import('./pages/Campaigns'));
const CampaignDetail = lazy(() => import('./pages/CampaignDetail'));
const Audiences = lazy(() => import('./pages/Audiences'));
const AudienceDetail = lazy(() => import('./pages/AudienceDetail'));
const Clients = lazy(() => import('./pages/Clients'));
const ClientDetail = lazy(() => import('./pages/ClientDetail'));
const Content = lazy(() => import('./pages/Content'));
const Calendar = lazy(() => import('./pages/Calendar'));
const Employees = lazy(() => import('./pages/Employees'));
const EmployeeDetail = lazy(() => import('./pages/EmployeeDetail'));
const Tasks = lazy(() => import('./pages/Tasks'));
const Budget = lazy(() => import('./pages/Budget'));
const Reports = lazy(() => import('./pages/Reports'));
const Analytics = lazy(() => import('./pages/Analytics'));
const Assistant = lazy(() => import('./pages/Assistant'));
const Integrations = lazy(() => import('./pages/Integrations'));
const Activity = lazy(() => import('./pages/Activity'));
const Settings = lazy(() => import('./pages/Settings'));
const NotFound = lazy(() => import('./pages/NotFound'));
const PortalHome = lazy(() => import('./pages/portal/PortalHome'));
const PortalCampaign = lazy(() => import('./pages/portal/PortalCampaign'));

const TITLES = { '/': 'Dashboard', '/campaigns': 'Campaigns', '/audiences': 'Audiences', '/clients': 'Clients', '/content': 'Content Studio', '/calendar': 'Calendar', '/employees': 'Employees & Teams', '/tasks': 'Tasks', '/budget': 'Budget & Expenses', '/reports': 'Reports', '/analytics': 'Performance Analytics', '/assistant': 'AI Assistant', '/integrations': 'Integrations', '/activity': 'Activity Logs', '/platform': 'Platform admin', '/invite': 'Invitation', '/settings': 'Settings', '/portal': 'Client Portal', '/login': 'Sign in', '/welcome': 'Welcome', '/register': 'Create account' };

function TitleSync() {
  const { pathname } = useLocation();
  const { company } = useAuth();
  useEffect(() => {
    const base = TITLES[`/${pathname.split('/')[1]}`] ?? TITLES[pathname] ?? 'Marketing';
    document.title = `${$t(base)} · ${$t(company?.name ?? 'Lumen')}`;
  }, [pathname, company]);
  return null;
}

/** Redirects users away from pages their permissions don't allow (the API enforces it regardless). */
/** Platform admin page (temporary, for the demo). */
function PlatformGate({ children }) {
  const { user } = useAuth();
  return user?.isPlatformAdmin ? children : <Navigate to="/" replace />;
}

function Gate({ perm, children }) {
  const { can } = useAuth();
  return perm && !can(perm) ? <Navigate to="/" replace /> : children;
}

export default function App() {
  return (
    <Suspense fallback={<FullScreenLoader />}>
      <TitleSync />
      <Routes>
        <Route path="/welcome" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/invite/:token" element={<AcceptInvite />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/verify-code" element={<VerifyCode />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/portal" element={<RequireAuth><PortalLayout /></RequireAuth>}>
          <Route index element={<PortalHome />} />
          <Route path="campaigns/:id" element={<PortalCampaign />} />
          <Route path="calendar" element={<Calendar />} />
          <Route path="settings" element={<Settings portal />} />
        </Route>
        <Route element={<RequireAuth><AppLayout /></RequireAuth>}>
          <Route index element={<Dashboard />} />
          <Route path="campaigns" element={<Gate perm="view_campaigns"><Campaigns /></Gate>} />
          <Route path="campaigns/:id" element={<Gate perm="view_campaigns"><CampaignDetail /></Gate>} />
          <Route path="audiences" element={<Gate perm="view_audiences"><Audiences /></Gate>} />
          <Route path="audiences/:id" element={<Gate perm="view_audiences"><AudienceDetail /></Gate>} />
          <Route path="clients" element={<Gate perm="view_clients"><Clients /></Gate>} />
          <Route path="clients/:id" element={<Gate perm="view_clients"><ClientDetail /></Gate>} />
          <Route path="content" element={<Content />} />
          <Route path="calendar" element={<Calendar />} />
          <Route path="employees" element={<Gate perm="manage_employees"><Employees /></Gate>} />
          <Route path="employees/:id" element={<EmployeeDetail />} />
          <Route path="tasks" element={<Tasks />} />
          <Route path="budget" element={<Gate perm="view_budgets"><Budget /></Gate>} />
          <Route path="reports" element={<Gate perm="view_reports"><Reports /></Gate>} />
          <Route path="analytics" element={<Gate perm="view_reports"><Analytics /></Gate>} />
          <Route path="assistant" element={<Gate perm="use_ai_assistant"><Assistant /></Gate>} />
          <Route path="integrations" element={<Gate perm="manage_integrations"><Integrations /></Gate>} />
          <Route path="activity" element={<Gate perm="view_activity_logs"><Activity /></Gate>} />
          <Route path="settings" element={<Settings />} />
          <Route path="platform" element={<PlatformGate><Platform /></PlatformGate>} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
