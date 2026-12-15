/** Page chunks, loaded on demand. Hovering a link fetches its page early, so the click feels instant. */
const pages = {
  '/': () => import('../pages/Dashboard'),
  '/campaigns': () => import('../pages/Campaigns'),
  '/audiences': () => import('../pages/Audiences'),
  '/clients': () => import('../pages/Clients'),
  '/content': () => import('../pages/Content'),
  '/calendar': () => import('../pages/Calendar'),
  '/employees': () => import('../pages/Employees'),
  '/tasks': () => import('../pages/Tasks'),
  '/budget': () => import('../pages/Budget'),
  '/reports': () => import('../pages/Reports'),
  '/analytics': () => import('../pages/Analytics'),
  '/assistant': () => import('../pages/Assistant'),
  '/integrations': () => import('../pages/Integrations'),
  '/activity': () => import('../pages/Activity'),
  '/settings': () => import('../pages/Settings'),
};

export const preloadPage = (path) => { pages[path]?.().catch(() => {}); };
