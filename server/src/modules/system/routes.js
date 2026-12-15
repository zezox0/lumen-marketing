import { Router } from 'express';
import { uniqueJoinCode } from '../../services/company.js';
import { tenant } from '../../db/tenant.js';
import { z } from 'zod';
import { prisma } from '../../db/prisma.js';
import { requirePermission, requireStaff, hasPerm } from '../../middleware/auth.js';
import { campaignWhere, clientWhere, audienceWhere, taskWhere, userWhere, and, isManager } from '../../services/scope.js';
import { parseBody, toInt, notFound } from '../../utils/http.js';
import { listParams, paged, intOrUndef, zOptStr, zOptHttpUrl } from '../../utils/query.js';
import { logActivity } from '../../utils/activity.js';
import { diskUpload, verifyUploads, removeStored, sendStored } from '../../middleware/upload.js';
import { aiStatus } from '../../ai/index.js';
import { integrationEnvStatus } from '../../integrations/index.js';

// ── Global search ───────────────────────────────────────────────────────────
export const searchRouter = Router();
searchRouter.get('/', async (req, res) => {
  const q = String(req.query.q ?? '').trim().slice(0, 80);
  if (q.length < 2) return res.json({ results: [] });
  const u = req.user;
  const take = 5;
  const [campaigns, clients, audiences, tasks, users] = await Promise.all([
    prisma.campaign.findMany({ where: and(campaignWhere(u), { OR: [{ name: { contains: q } }, { objective: { contains: q } }] }), select: { id: true, name: true, status: true }, take }),
    u.role !== 'CLIENT' && hasPerm(u, 'view_clients') ? prisma.client.findMany({ where: and(clientWhere(u), { OR: [{ name: { contains: q } }, { companyName: { contains: q } }, { email: { contains: q } }] }), select: { id: true, name: true, industry: true }, take }) : [],
    u.role !== 'CLIENT' && hasPerm(u, 'view_audiences') ? prisma.audience.findMany({ where: and(audienceWhere(u), { name: { contains: q } }), select: { id: true, name: true, segmentType: true }, take }) : [],
    u.role !== 'CLIENT' ? prisma.task.findMany({ where: and(taskWhere(u), { title: { contains: q } }), select: { id: true, title: true, status: true }, take }) : [],
    hasPerm(u, 'manage_employees') ? prisma.user.findMany({ where: and(userWhere(u), { OR: [{ fullName: { contains: q } }, { email: { contains: q } }] }), select: { id: true, fullName: true, jobTitle: true }, take }) : [],
  ]);
  res.json({
    results: [
      ...campaigns.map((c) => ({ type: 'campaign', id: c.id, title: c.name, subtitle: c.status, link: u.role === 'CLIENT' ? `/portal/campaigns/${c.id}` : `/campaigns/${c.id}` })),
      ...clients.map((c) => ({ type: 'client', id: c.id, title: c.name, subtitle: c.industry, link: `/clients/${c.id}` })),
      ...audiences.map((a) => ({ type: 'audience', id: a.id, title: a.name, subtitle: a.segmentType, link: `/audiences/${a.id}` })),
      ...tasks.map((t) => ({ type: 'task', id: t.id, title: t.title, subtitle: t.status, link: `/tasks?open=${t.id}` })),
      ...users.map((x) => ({ type: 'employee', id: x.id, title: x.fullName, subtitle: x.jobTitle, link: `/employees/${x.id}` })),
    ],
  });
});

// ── Notifications ───────────────────────────────────────────────────────────
export const notificationsRouter = Router();
notificationsRouter.get('/', async (req, res) => {
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' }, take: 30 }),
    prisma.notification.count({ where: { userId: req.user.id, readAt: null } }),
  ]);
  res.json({ items, unread });
});
notificationsRouter.post('/read-all', async (req, res) => {
  await prisma.notification.updateMany({ where: { userId: req.user.id, readAt: null }, data: { readAt: new Date() } });
  res.json({ ok: true });
});
notificationsRouter.post('/:id/read', async (req, res) => {
  await prisma.notification.updateMany({ where: { id: toInt(req.params.id), userId: req.user.id }, data: { readAt: new Date() } });
  res.json({ ok: true });
});
notificationsRouter.delete('/:id', async (req, res) => {
  await prisma.notification.deleteMany({ where: { id: toInt(req.params.id), userId: req.user.id } });
  res.json({ ok: true });
});

// ── Activity logs ───────────────────────────────────────────────────────────
export const activityRouter = Router();
activityRouter.get('/', requireStaff, requirePermission('view_activity_logs'), async (req, res) => {
  const p = listParams(req.query, { sortable: ['createdAt'], pageSize: 50 });
  const w = [];
  if (intOrUndef(req.query.userId)) w.push({ userId: intOrUndef(req.query.userId) });
  if (req.query.entityType) w.push({ entityType: String(req.query.entityType) });
  if (req.query.entityId) w.push({ entityId: String(req.query.entityId) });
  if (req.query.action) w.push({ action: { in: String(req.query.action).split(',') } });
  if (req.query.from) w.push({ createdAt: { gte: new Date(req.query.from) } });
  if (req.query.to) w.push({ createdAt: { lte: new Date(`${req.query.to}T23:59:59Z`) } });
  if (p.search) w.push({ OR: [{ description: { contains: p.search } }, { user: { fullName: { contains: p.search } } }] });
  const where = and(...w);
  const [items, total, actions, types] = await Promise.all([
    prisma.activityLog.findMany({ where, skip: p.skip, take: p.take, orderBy: { createdAt: 'desc' }, include: { user: { select: { id: true, fullName: true, avatarPath: true } } } }),
    prisma.activityLog.count({ where }),
    prisma.activityLog.groupBy({ by: ['action'], _count: true }),
    prisma.activityLog.groupBy({ by: ['entityType'], _count: true }),
  ]);
  res.json({ ...paged(items, total, p), facets: { actions: actions.map((a) => a.action).sort(), entityTypes: types.map((t) => t.entityType).sort() } });
});

// ── Settings ────────────────────────────────────────────────────────────────
export const settingsRouter = Router();
const companySchema = z.object({
  companyName: z.string().trim().min(2).max(160),
  email: z.preprocess((v) => (v === '' ? null : v), z.string().email().nullable()).optional(),
  phone: zOptStr(32),
  website: zOptHttpUrl(255),
  address: zOptStr(255),
  currency: z.string().trim().length(3).toUpperCase(),
  timezone: z.string().trim().min(1).max(64),
  budgetWarningThreshold: z.coerce.number().int().min(50).max(100),
  allowSignup: z.boolean().optional(),
});

settingsRouter.get('/logo', async (_req, res) => {
  const s = await prisma.companySettings.findUnique({ where: { id: tenant.companyId() } });
  if (!s?.logoPath) throw notFound('Logo');
  res.setHeader('Cache-Control', 'private, max-age=300');
  sendStored(res, s.logoPath, 'logo', s.logoPath.endsWith('.png') ? 'image/png' : s.logoPath.endsWith('.webp') ? 'image/webp' : 'image/jpeg');
});

settingsRouter.get('/company', requireStaff, async (_req, res) => {
  res.json(await prisma.companySettings.upsert({ where: { id: tenant.companyId() }, create: {}, update: {} }));
});
// Settings writes: staff only (a CLIENT account can never reach these) + the admin-only permission.
settingsRouter.patch('/company', requireStaff, requirePermission('manage_settings'), async (req, res) => {
  const d = parseBody(companySchema, req.body);
  const s = await prisma.companySettings.upsert({ where: { id: tenant.companyId() }, create: { ...d }, update: d });
  await prisma.company.update({ where: { id: tenant.companyId() }, data: { name: d.companyName } });
  await logActivity(req, { action: 'settings_updated', entityType: 'settings', entityId: tenant.companyId(), description: 'Updated company settings', metadata: { fields: Object.keys(d) } });
  res.json(s);
});
settingsRouter.post('/company/logo', requireStaff, requirePermission('manage_settings'), diskUpload('images', { maxFiles: 1 }).single('logo'), verifyUploads, async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image uploaded' });
  const prev = await prisma.companySettings.findUnique({ where: { id: tenant.companyId() } });
  await prisma.companySettings.upsert({ where: { id: tenant.companyId() }, create: { logoPath: req.file.filename }, update: { logoPath: req.file.filename } });
  removeStored(prev?.logoPath);
  await logActivity(req, { action: 'settings_updated', entityType: 'settings', entityId: tenant.companyId(), description: 'Updated company logo' });
  res.json({ ok: true });
});
settingsRouter.delete('/company/logo', requireStaff, requirePermission('manage_settings'), async (req, res) => {
  const prev = await prisma.companySettings.findUnique({ where: { id: tenant.companyId() } });
  await prisma.companySettings.update({ where: { id: tenant.companyId() }, data: { logoPath: null } });
  removeStored(prev?.logoPath);
  res.json({ ok: true });
});

/** The code employees type to ask to join, and whether requests are accepted. */
settingsRouter.get('/join-code', requireStaff, requirePermission('manage_employees'), async (req, res) => {
  const [c, s] = await Promise.all([
    prisma.company.findUnique({ where: { id: tenant.companyId() }, select: { joinCode: true, name: true } }),
    prisma.companySettings.findUnique({ where: { id: tenant.companyId() }, select: { allowSignup: true } }),
  ]);
  res.json({ joinCode: c.joinCode, company: c.name, allowSignup: s?.allowSignup ?? true });
});
/** A new code: the old one stops working at once (e.g. it was shared too widely). */
settingsRouter.post('/join-code/regenerate', requireStaff, requirePermission('manage_settings'), async (req, res) => {
  const joinCode = await uniqueJoinCode();
  await prisma.company.update({ where: { id: tenant.companyId() }, data: { joinCode } });
  await logActivity(req, { action: 'join_code_changed', entityType: 'company', entityId: tenant.companyId(), description: 'Generated a new company join code' });
  res.json({ joinCode });
});
settingsRouter.patch('/join-code', requireStaff, requirePermission('manage_settings'), async (req, res) => {
  const { allowSignup } = parseBody(z.object({ allowSignup: z.boolean() }), req.body);
  await prisma.companySettings.upsert({ where: { id: tenant.companyId() }, create: { allowSignup }, update: { allowSignup } });
  await logActivity(req, { action: 'settings_updated', entityType: 'settings', entityId: tenant.companyId(), description: `Join requests ${allowSignup ? 'opened' : 'closed'}` });
  res.json({ allowSignup });
});

/**
 * Read-only status. Never returns secret values. The server's own configuration (database, AI
 * provider, which integration settings are missing) is only for the platform operator; a company's
 * managers get their data counts.
 */
settingsRouter.get('/system-status', requireStaff, async (req, res) => {
  const [counts, dbOk] = await Promise.all([
    isManager(req.user)
      ? Promise.all([prisma.campaign.count(), prisma.client.count(), prisma.user.count(), prisma.activityLog.count(), prisma.importJob.count(), prisma.exportJob.count()])
      : null,
    prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false),
  ]);
  res.json({
    ...(req.user.isPlatformAdmin ? { database: { connected: dbOk, provider: 'MySQL' }, ai: aiStatus(), integrations: integrationEnvStatus() } : {}),
    data: counts ? { campaigns: counts[0], clients: counts[1], users: counts[2], activityLogs: counts[3], imports: counts[4], exports: counts[5] } : null,
  });
});
