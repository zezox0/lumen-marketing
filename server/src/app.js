import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import { env, isProd } from './config/env.js';
import { attachUser, requireAuth } from './middleware/auth.js';
import { csrf, apiLimiter, heavyLimiter, originCheck, enforceHttps, apiHeaders, isAllowedOrigin } from './middleware/security.js';
import { securityEvent } from './utils/security-log.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import authRoutes from './modules/auth/routes.js';
import campaignRoutes from './modules/campaigns/routes.js';
import audienceRoutes from './modules/audiences/routes.js';
import clientRoutes from './modules/clients/routes.js';
import { usersRouter, teamsRouter } from './modules/users/routes.js';
import taskRoutes from './modules/tasks/routes.js';
import budgetRoutes from './modules/budget/routes.js';
import contentRoutes from './modules/content/routes.js';
import calendarRoutes from './modules/calendar/routes.js';
import reportRoutes from './modules/reports/routes.js';
import analyticsRoutes from './modules/analytics/routes.js';
import ioRoutes from './modules/io/routes.js';
import aiRoutes from './modules/ai/routes.js';
import portalRoutes from './modules/portal/routes.js';
import { integrationsRouter, webhooksRouter } from './modules/integrations/routes.js';
import weeklyRoutes from './modules/weekly/routes.js';
import demoRoutes from './modules/demo/routes.js';
import platformRoutes from './modules/platform/routes.js';
import { invitationsRouter } from './modules/invitations/routes.js';
import { searchRouter, notificationsRouter, activityRouter, settingsRouter } from './modules/system/routes.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', env.TRUST_PROXY);
  app.disable('x-powered-by');
  app.use(enforceHttps);

  app.use(helmet({
    // The SPA is only served by this app in production; in development Vite serves it.
    contentSecurityPolicy: isProd ? {
      useDefaults: true,
      directives: {
        defaultSrc: ["'self'"], imgSrc: ["'self'", 'data:', 'blob:'], styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'], scriptSrc: ["'self'"], connectSrc: ["'self'"],
        objectSrc: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"], frameAncestors: ["'none'"], upgradeInsecureRequests: [],
      },
    } : false,
    strictTransportSecurity: isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
    crossOriginResourcePolicy: { policy: 'same-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    frameguard: { action: 'deny' },
  }));
  app.use((_req, res, next) => { res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()'); next(); });
  // Only the SPA's own origin may call the API with credentials. Unknown origins get no CORS headers.
  app.use(cors({
    origin: (origin, cb) => cb(null, !origin || isAllowedOrigin(origin)),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
    maxAge: 600,
  }));
  app.use(express.json({ limit: '6mb', verify: (req, _res, buf) => { if (req.originalUrl.startsWith('/api/webhooks')) req.rawBody = Buffer.from(buf); } }));
  app.use(cookieParser());
  if (!isProd) app.use(morgan('dev', { skip: (req) => req.originalUrl.includes('/notifications') }));

  // Probes for leaked files / admin panels that do not exist here are worth recording.
  app.use((req, _res, next) => {
    if (/(^|\/)\.(env|git|svn|htaccess|aws|ssh)|wp-admin|wp-login|phpmyadmin|\.php$|\/server-status|\/actuator/i.test(req.path)) securityEvent(req, 'probe', { reason: 'scanner-style path' });
    next();
  });
  app.get('/api/health', (_req, res) => res.json({ ok: true, time: new Date() }));
  app.use('/api/webhooks', webhooksRouter); // signature-verified, no session/CSRF

  app.use('/api', apiHeaders, apiLimiter, originCheck, csrf(), attachUser);
  app.use('/api/auth', authRoutes);
  app.use('/api', requireAuth);
  // Uploads, imports, exports and PDFs share a tighter per-user budget.
  app.use('/api', (req, res, next) => (req.is('multipart/form-data') || req.path.startsWith('/io/export') || req.path.endsWith('/pdf') ? heavyLimiter(req, res, next) : next()));
  app.use('/api/campaigns', campaignRoutes);
  app.use('/api/audiences', audienceRoutes);
  app.use('/api/clients', clientRoutes);
  app.use('/api/users', usersRouter);
  app.use('/api/teams', teamsRouter);
  app.use('/api/tasks', taskRoutes);
  app.use('/api/budget', budgetRoutes);
  app.use('/api/content', contentRoutes);
  app.use('/api/calendar', calendarRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/io', ioRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/portal', portalRoutes);
  app.use('/api/integrations', integrationsRouter);
  app.use('/api/search', searchRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/activity', activityRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/weekly-summary', weeklyRoutes);
  app.use('/api/demo', demoRoutes);
  app.use('/api/invitations', invitationsRouter);
  app.use('/api/platform', platformRoutes); // temporary: demo-only platform admin
  app.use('/api', notFoundHandler);

  // In production, serve the built SPA from client/dist.
  // Resolved from this file, not the working directory, so `npm start` works from the repo root, server/ or a container.
  const dist = process.env.CLIENT_DIST ? path.resolve(process.env.CLIENT_DIST) : fileURLToPath(new URL('../../client/dist', import.meta.url));
  if (isProd && fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
