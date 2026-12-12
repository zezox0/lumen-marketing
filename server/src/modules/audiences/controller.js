import { z } from 'zod';
import { prisma } from '../../db/prisma.js';
import { parseBody, parsePatch, toInt, notFound, badRequest } from '../../utils/http.js';
import { listParams, paged, enumFilter, intOrUndef, zOptStr, zOptInt } from '../../utils/query.js';
import { logActivity } from '../../utils/activity.js';
import { audienceWhere, campaignWhere, and } from '../../services/scope.js';
import { PLATFORMS } from '../campaigns/schema.js';

export const SEGMENTS = ['POTENTIAL', 'EXISTING', 'RETURNING', 'HIGH_VALUE', 'WEBSITE_VISITORS', 'SOCIAL_FOLLOWERS', 'CUSTOM'];

export const audienceBase = z
  .object({
    name: z.string().trim().min(2).max(160),
    description: zOptStr(5000),
    segmentType: z.enum(SEGMENTS).default('CUSTOM'),
    ageMin: zOptInt().refine((v) => v == null || (v >= 0 && v <= 120), 'Age must be 0–120'),
    ageMax: zOptInt().refine((v) => v == null || (v >= 0 && v <= 120), 'Age must be 0–120'),
    location: zOptStr(255),
    interests: zOptStr(5000),
    behaviors: zOptStr(5000),
    customerCategory: zOptStr(128),
    platform: z.preprocess((v) => (v === '' ? null : v), z.enum(PLATFORMS).nullable()).optional(),
    estimatedSize: zOptInt().refine((v) => v == null || v >= 0, 'Must be positive'),
    clientId: zOptInt(),
    notes: zOptStr(5000),
  })
;
export const audienceSchema = audienceBase.refine((d) => d.ageMin == null || d.ageMax == null || d.ageMax >= d.ageMin, { message: 'Max age must be ≥ min age', path: ['ageMax'] });

async function scoped(user, id, extra) {
  const a = await prisma.audience.findFirst({ where: and(audienceWhere(user), { id }), ...extra });
  if (!a) throw notFound('Audience');
  return a;
}

function filter(user, q) {
  const w = [audienceWhere(user)];
  const seg = enumFilter(q.segmentType, SEGMENTS);
  if (seg) w.push({ segmentType: seg });
  const pf = enumFilter(q.platform, PLATFORMS);
  if (pf) w.push({ platform: pf });
  if (intOrUndef(q.clientId)) w.push({ clientId: intOrUndef(q.clientId) });
  if (intOrUndef(q.campaignId)) w.push({ campaigns: { some: { campaignId: intOrUndef(q.campaignId) } } });
  if (q.search) {
    const s = String(q.search).slice(0, 100);
    w.push({ OR: [{ name: { contains: s } }, { location: { contains: s } }, { interests: { contains: s } }, { customerCategory: { contains: s } }] });
  }
  return and(...w);
}

export async function list(req, res) {
  const p = listParams(req.query, { sortable: ['createdAt', 'name', 'estimatedSize', 'segmentType'] });
  const where = filter(req.user, req.query);
  const [items, total] = await Promise.all([
    prisma.audience.findMany({
      where, skip: p.skip, take: p.take, orderBy: p.orderBy,
      include: { client: { select: { id: true, name: true } }, _count: { select: { campaigns: true } } },
    }),
    prisma.audience.count({ where }),
  ]);
  res.json(paged(items, total, p));
}

export async function detail(req, res) {
  const id = toInt(req.params.id);
  const a = await scoped(req.user, id, { include: { client: { select: { id: true, name: true } } } });
  const campaigns = await prisma.campaign.findMany({
    where: and(campaignWhere(req.user), { audiences: { some: { audienceId: id } } }),
    select: { id: true, name: true, status: true, platform: true, startDate: true, endDate: true, progress: true },
    orderBy: { startDate: 'desc' },
  });
  const metrics = await prisma.campaignMetric.aggregate({
    where: { campaignId: { in: campaigns.map((c) => c.id) } },
    _sum: { impressions: true, clicks: true, conversions: true, reach: true },
  });
  res.json({ ...a, campaigns, performance: metrics._sum });
}

async function validateClient(clientId) {
  if (clientId && !(await prisma.client.findUnique({ where: { id: clientId }, select: { id: true } }))) {
    throw badRequest('Client does not exist', { fields: { clientId: 'Unknown client' } });
  }
}

export async function create(req, res) {
  const data = parseBody(audienceSchema, req.body);
  await validateClient(data.clientId);
  const a = await prisma.audience.create({ data });
  await logActivity(req, { action: 'audience_created', entityType: 'audience', entityId: a.id, description: `Created audience "${a.name}"` });
  res.status(201).json(a);
}

export async function update(req, res) {
  const id = toInt(req.params.id);
  await scoped(req.user, id);
  const data = parsePatch(audienceBase.partial(), req.body);
  await validateClient(data.clientId);
  const a = await prisma.audience.update({ where: { id }, data });
  await logActivity(req, { action: 'audience_updated', entityType: 'audience', entityId: id, description: `Updated audience "${a.name}"`, metadata: { fields: Object.keys(data) } });
  res.json(a);
}

export async function remove(req, res) {
  const id = toInt(req.params.id);
  const a = await scoped(req.user, id);
  await prisma.audience.delete({ where: { id } });
  await logActivity(req, { action: 'audience_deleted', entityType: 'audience', entityId: id, description: `Deleted audience "${a.name}"` });
  res.json({ ok: true });
}

export async function setCampaigns(req, res) {
  const id = toInt(req.params.id);
  const a = await scoped(req.user, id);
  const ids = [...new Set((req.body?.campaignIds ?? []).map((x) => toInt(x, 'campaignId')))];
  const allowed = await prisma.campaign.findMany({ where: and(campaignWhere(req.user), { id: { in: ids } }), select: { id: true } });
  if (allowed.length !== ids.length) throw badRequest('One or more campaigns are not accessible');
  // Only touch links to campaigns the user can see.
  const visible = await prisma.campaign.findMany({ where: campaignWhere(req.user), select: { id: true } });
  await prisma.$transaction([
    prisma.campaignAudience.deleteMany({ where: { audienceId: id, campaignId: { in: visible.map((v) => v.id) } } }),
    prisma.campaignAudience.createMany({ data: ids.map((campaignId) => ({ audienceId: id, campaignId })), skipDuplicates: true }),
  ]);
  await logActivity(req, { action: 'audience_updated', entityType: 'audience', entityId: id, description: `Linked "${a.name}" to ${ids.length} campaign(s)` });
  res.json({ ok: true });
}

export async function compare(req, res) {
  const ids = String(req.query.ids ?? '').split(',').map((x) => Number.parseInt(x, 10)).filter((n) => n > 0).slice(0, 4);
  if (ids.length < 2) throw badRequest('Select 2 to 4 audiences to compare');
  const audiences = await prisma.audience.findMany({
    where: and(audienceWhere(req.user), { id: { in: ids } }),
    include: { client: { select: { id: true, name: true } }, campaigns: { select: { campaignId: true } } },
  });
  const result = [];
  for (const a of audiences) {
    const cids = a.campaigns.map((c) => c.campaignId);
    const m = await prisma.campaignMetric.aggregate({ where: { campaignId: { in: cids } }, _sum: { impressions: true, clicks: true, conversions: true } });
    const s = m._sum;
    result.push({
      ...a,
      campaignCount: cids.length,
      impressions: s.impressions ?? 0,
      clicks: s.clicks ?? 0,
      conversions: s.conversions ?? 0,
      ctr: s.impressions ? Math.round(((s.clicks ?? 0) / s.impressions) * 10000) / 100 : null,
      campaigns: undefined,
    });
  }
  res.json({ items: result });
}

export async function analytics(req, res) {
  const where = audienceWhere(req.user);
  const [bySegment, byPlatform, totals, all] = await Promise.all([
    prisma.audience.groupBy({ by: ['segmentType'], where, _count: true, _sum: { estimatedSize: true } }),
    prisma.audience.groupBy({ by: ['platform'], where, _count: true, _sum: { estimatedSize: true } }),
    prisma.audience.aggregate({ where, _count: true, _sum: { estimatedSize: true } }),
    prisma.audience.findMany({ where, select: { createdAt: true, estimatedSize: true }, orderBy: { createdAt: 'asc' } }),
  ]);
  const growth = new Map();
  let cumCount = 0;
  let cumSize = 0;
  for (const a of all) {
    const k = a.createdAt.toISOString().slice(0, 7);
    cumCount += 1;
    cumSize += a.estimatedSize ?? 0;
    growth.set(k, { month: k, audiences: cumCount, reach: cumSize });
  }
  res.json({
    total: totals._count,
    totalEstimatedSize: totals._sum.estimatedSize ?? 0,
    bySegment: bySegment.map((s) => ({ segment: s.segmentType, count: s._count, size: s._sum.estimatedSize ?? 0 })),
    byPlatform: byPlatform.map((s) => ({ platform: s.platform ?? 'UNSPECIFIED', count: s._count, size: s._sum.estimatedSize ?? 0 })),
    growth: [...growth.values()],
  });
}
