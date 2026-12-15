import { Router } from 'express';
import { z } from 'zod';
import { basePrisma } from '../../db/prisma.js';
import { tenant } from '../../db/tenant.js';
import { requireAuth } from '../../middleware/auth.js';
import { parseBody, forbidden, notFound, badRequest, toInt } from '../../utils/http.js';
import { logActivity } from '../../utils/activity.js';
import { securityEvent } from '../../utils/security-log.js';

/**
 * Platform admin: every company on the platform, for whoever runs Lumen itself.
 * TEMPORARY — built for the graduation demo. To remove: delete this folder, its line in app.js,
 * client/src/pages/Platform.jsx, its route and sidebar link, and the User.isPlatformAdmin column.
 *
 * These are the only routes that read across companies, so they use the raw client on purpose.
 */
const r = Router();
r.use(requireAuth, (req, _res, next) => {
  if (!req.user.isPlatformAdmin) {
    securityEvent(req, 'permission_denied', { required: ['platform_admin'] });
    return next(forbidden());
  }
  next();
});

const DAY = 86400000;

r.get('/overview', async (_req, res) => {
  const since = new Date(Date.now() - 30 * DAY);
  const [companies, users, campaigns, budget, byStatus, newCompanies, recentLogins] = await Promise.all([
    basePrisma.company.count({ where: { status: { not: 'PENDING' } } }),
    basePrisma.user.count({ where: { isActive: true } }),
    basePrisma.campaign.count(),
    basePrisma.campaign.aggregate({ _sum: { budget: true } }),
    basePrisma.company.groupBy({ by: ['status'], _count: true }),
    basePrisma.company.findMany({ where: { createdAt: { gte: since }, status: { not: 'PENDING' } }, select: { createdAt: true } }),
    basePrisma.user.count({ where: { lastLoginAt: { gte: new Date(Date.now() - 7 * DAY) } } }),
  ]);
  // Sign-ups per day for the last 30 days.
  const days = Array.from({ length: 30 }, (_, i) => new Date(Date.now() - (29 - i) * DAY).toISOString().slice(0, 10));
  const perDay = Object.fromEntries(days.map((d) => [d, 0]));
  for (const c of newCompanies) { const k = c.createdAt.toISOString().slice(0, 10); if (k in perDay) perDay[k]++; }
  res.json({
    companies, activeUsers: users, campaigns, totalBudget: Number(budget._sum.budget ?? 0), activeLast7Days: recentLogins,
    byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])),
    signups: days.map((d) => ({ date: d, companies: perDay[d] })),
  });
});

r.get('/companies', async (req, res) => {
  const q = String(req.query.search ?? '').trim().slice(0, 100);
  const companies = await basePrisma.company.findMany({
    where: { status: { not: 'PENDING' }, ...(q ? { name: { contains: q } } : {}) },
    orderBy: { createdAt: 'desc' },
    take: 200,
    select: {
      id: true, name: true, status: true, joinCode: true, createdAt: true, ownerId: true,
      settings: { select: { currency: true, email: true } },
      _count: { select: { users: true, campaigns: true, clients: true } },
    },
  });
  const owners = new Map((await basePrisma.user.findMany({ where: { id: { in: companies.map((c) => c.ownerId).filter(Boolean) } }, select: { id: true, fullName: true, email: true, lastLoginAt: true } })).map((u) => [u.id, u]));
  const lastActive = await basePrisma.activityLog.groupBy({ by: ['companyId'], where: { companyId: { in: companies.map((c) => c.id) } }, _max: { createdAt: true } });
  const last = new Map(lastActive.map((a) => [a.companyId, a._max.createdAt]));
  res.json({
    items: companies.map(({ ownerId, joinCode: _hidden, ...c }) => ({ ...c, owner: owners.get(ownerId) ?? null, lastActivityAt: last.get(c.id) ?? null })),
  });
});

r.patch('/companies/:id', async (req, res) => {
  const id = toInt(req.params.id);
  const { status } = parseBody(z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']) }), req.body);
  if (id === req.user.companyId) throw badRequest('You cannot suspend your own company.');
  const c = await basePrisma.company.findUnique({ where: { id }, select: { id: true, name: true, status: true } });
  if (!c || c.status === 'PENDING') throw notFound('Company');
  await basePrisma.company.update({ where: { id }, data: { status } });
  // Suspending signs everyone in that company out immediately.
  if (status === 'SUSPENDED') await basePrisma.session.deleteMany({ where: { user: { companyId: id } } });
  await logActivity(req, { action: status === 'SUSPENDED' ? 'company_suspended' : 'company_reactivated', entityType: 'company', entityId: id, description: `${status === 'SUSPENDED' ? 'Suspended' : 'Reactivated'} the company "${c.name}"` });
  res.json({ ok: true, status });
});

/** Run every handler here outside any company filter. */
export default (req, res, next) => tenant.unscoped(() => r(req, res, next));
