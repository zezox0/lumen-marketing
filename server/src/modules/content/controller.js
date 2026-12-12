import { z } from 'zod';
import { prisma } from '../../db/prisma.js';
import { parseBody, parsePatch, toInt, notFound, badRequest } from '../../utils/http.js';
import { listParams, paged, enumFilter, intOrUndef, zOptStr, zOptInt, zOptDate } from '../../utils/query.js';
import { logActivity, notify } from '../../utils/activity.js';
import { contentWhere, campaignWhere, and } from '../../services/scope.js';
import { removeStored, sendStored } from '../../middleware/upload.js';
import { PLATFORMS } from '../campaigns/schema.js';

export const CONTENT_TYPES = ['POST', 'VIDEO', 'STORY', 'REEL', 'AD', 'ARTICLE', 'EMAIL', 'CREATIVE'];
export const CONTENT_STATUSES = ['IDEA', 'DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED'];

const schema = z.object({
  title: z.string().trim().min(2).max(200),
  type: z.enum(CONTENT_TYPES).default('POST'),
  status: z.enum(CONTENT_STATUSES).default('IDEA'),
  platform: z.preprocess((v) => (v === '' ? null : v), z.enum(PLATFORMS).nullable()).optional(),
  campaignId: zOptInt(),
  clientId: zOptInt(),
  assigneeId: zOptInt(),
  publishDate: zOptDate(),
  caption: zOptStr(5000),
  description: zOptStr(10000),
});

const include = {
  campaign: { select: { id: true, name: true } },
  client: { select: { id: true, name: true } },
  assignee: { select: { id: true, fullName: true, avatarPath: true } },
  assets: { select: { id: true, fileName: true, mimeType: true, size: true, createdAt: true } },
};

async function scoped(user, id) {
  const c = await prisma.marketingContent.findFirst({ where: and(contentWhere(user), { id }), include });
  if (!c) throw notFound('Content');
  return c;
}

export async function list(req, res) {
  const p = listParams(req.query, { sortable: ['createdAt', 'publishDate', 'title', 'status', 'updatedAt'], maxPageSize: 500 });
  const w = [contentWhere(req.user)];
  const st = enumFilter(req.query.status, CONTENT_STATUSES);
  if (st) w.push({ status: st });
  const ty = enumFilter(req.query.type, CONTENT_TYPES);
  if (ty) w.push({ type: ty });
  const pf = enumFilter(req.query.platform, PLATFORMS);
  if (pf) w.push({ platform: pf });
  if (intOrUndef(req.query.campaignId)) w.push({ campaignId: intOrUndef(req.query.campaignId) });
  if (intOrUndef(req.query.clientId)) w.push({ clientId: intOrUndef(req.query.clientId) });
  if (intOrUndef(req.query.assigneeId)) w.push({ assigneeId: intOrUndef(req.query.assigneeId) });
  if (req.query.from) w.push({ publishDate: { gte: new Date(req.query.from) } });
  if (req.query.to) w.push({ publishDate: { lte: new Date(req.query.to) } });
  if (req.query.search) {
    const s = String(req.query.search).slice(0, 100);
    w.push({ OR: [{ title: { contains: s } }, { caption: { contains: s } }] });
  }
  const where = and(...w);
  const [items, total, counts] = await Promise.all([
    prisma.marketingContent.findMany({ where, skip: p.skip, take: p.take, orderBy: p.orderBy, include }),
    prisma.marketingContent.count({ where }),
    prisma.marketingContent.groupBy({ by: ['status'], where: contentWhere(req.user), _count: true }),
  ]);
  res.json({ ...paged(items, total, p), stats: Object.fromEntries(counts.map((c) => [c.status, c._count])) });
}

export const detail = async (req, res) => res.json(await scoped(req.user, toInt(req.params.id)));

async function validate(user, d) {
  if (d.campaignId) {
    const c = await prisma.campaign.findFirst({ where: and(campaignWhere(user), { id: d.campaignId }), select: { clientId: true } });
    if (!c) throw badRequest('Campaign not accessible', { fields: { campaignId: 'Unknown campaign' } });
    if (d.clientId === undefined && c.clientId) d.clientId = c.clientId;
  }
  if (d.assigneeId && !(await prisma.user.findFirst({ where: { id: d.assigneeId, isActive: true, role: { key: { not: 'CLIENT' } } } }))) {
    throw badRequest('Invalid assignee', { fields: { assigneeId: 'Invalid assignee' } });
  }
}

export async function create(req, res) {
  const d = parseBody(schema, req.body);
  await validate(req.user, d);
  const c = await prisma.marketingContent.create({ data: d, include });
  await logActivity(req, { action: 'content_created', entityType: 'content', entityId: c.id, description: `Created ${c.type.toLowerCase()} "${c.title}"` });
  if (c.assigneeId && c.assigneeId !== req.user.id) await notify([c.assigneeId], { type: 'content', title: 'Content assigned to you', body: c.title, link: `/content?open=${c.id}` });
  res.status(201).json(c);
}

export async function update(req, res) {
  const id = toInt(req.params.id);
  const before = await scoped(req.user, id);
  const d = parsePatch(schema.partial(), req.body);
  await validate(req.user, d);
  const c = await prisma.marketingContent.update({ where: { id }, data: d, include });
  await logActivity(req, {
    action: d.status && d.status !== before.status ? 'content_status' : 'content_updated', entityType: 'content', entityId: id,
    description: d.status && d.status !== before.status ? `Moved "${c.title}" from ${before.status} to ${d.status}` : `Updated content "${c.title}"`,
  });
  res.json(c);
}

export async function remove(req, res) {
  const id = toInt(req.params.id);
  const c = await scoped(req.user, id);
  const assets = await prisma.contentAsset.findMany({ where: { contentId: id } });
  await prisma.marketingContent.delete({ where: { id } });
  assets.forEach((a) => removeStored(a.storedName));
  await logActivity(req, { action: 'content_deleted', entityType: 'content', entityId: id, description: `Deleted content "${c.title}"` });
  res.json({ ok: true });
}

export async function uploadAssets(req, res) {
  const id = toInt(req.params.id);
  await scoped(req.user, id);
  const files = req.files ?? [];
  if (!files.length) throw badRequest('No files uploaded');
  await prisma.contentAsset.createMany({ data: files.map((f) => ({ contentId: id, fileName: f.originalname.slice(0, 255), storedName: f.filename, mimeType: f.mimetype, size: f.size })) });
  res.status(201).json({ ok: true });
}

export async function downloadAsset(req, res) {
  const id = toInt(req.params.id);
  await scoped(req.user, id);
  const a = await prisma.contentAsset.findFirst({ where: { id: toInt(req.params.assetId), contentId: id } });
  if (!a) throw notFound('Asset');
  sendStored(res, a.storedName, a.fileName, a.mimeType);
}

export async function deleteAsset(req, res) {
  const id = toInt(req.params.id);
  await scoped(req.user, id);
  const a = await prisma.contentAsset.findFirst({ where: { id: toInt(req.params.assetId), contentId: id } });
  if (!a) throw notFound('Asset');
  await prisma.contentAsset.delete({ where: { id: a.id } });
  removeStored(a.storedName);
  res.json({ ok: true });
}
