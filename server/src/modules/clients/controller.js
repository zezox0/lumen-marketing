import { z } from 'zod';
import { prisma } from '../../db/prisma.js';
import { parseBody, parsePatch, toInt, notFound, badRequest } from '../../utils/http.js';
import { listParams, paged, enumFilter, zOptStr, zOptHttpUrl, num, round2 } from '../../utils/query.js';
import { logActivity } from '../../utils/activity.js';
import { clientWhere, campaignWhere, and } from '../../services/scope.js';
import { spendByCampaign } from '../../services/finance.js';
import { hasPerm } from '../../middleware/auth.js';
import { removeStored, sendStored } from '../../middleware/upload.js';

export const CLIENT_STATUSES = ['ACTIVE', 'PROSPECT', 'INACTIVE'];

export const clientSchema = z.object({
  name: z.string().trim().min(2).max(128),
  companyName: zOptStr(160),
  email: z.preprocess((v) => (v === '' ? null : v), z.string().trim().email('Invalid email').max(191).nullable()).optional(),
  phone: zOptStr(32),
  industry: zOptStr(96),
  address: zOptStr(255),
  website: zOptHttpUrl(255),
  notes: zOptStr(10000),
  status: z.enum(CLIENT_STATUSES).default('ACTIVE'),
});

async function scoped(user, id, extra) {
  const c = await prisma.client.findFirst({ where: and(clientWhere(user), { id }), ...extra });
  if (!c) throw notFound('Client');
  return c;
}

export async function list(req, res) {
  const p = listParams(req.query, { sortable: ['createdAt', 'name', 'industry', 'status'] });
  const w = [clientWhere(req.user)];
  const st = enumFilter(req.query.status, CLIENT_STATUSES);
  if (st) w.push({ status: st });
  if (req.query.industry) w.push({ industry: String(req.query.industry) });
  if (req.query.search) {
    const s = String(req.query.search).slice(0, 100);
    w.push({ OR: [{ name: { contains: s } }, { companyName: { contains: s } }, { email: { contains: s } }, { industry: { contains: s } }] });
  }
  const where = and(...w);
  const [items, total] = await Promise.all([
    prisma.client.findMany({ where, skip: p.skip, take: p.take, orderBy: p.orderBy, include: { _count: { select: { campaigns: true } } } }),
    prisma.client.count({ where }),
  ]);
  const showMoney = hasPerm(req.user, 'view_budgets');
  let budgets = new Map();
  if (showMoney && items.length) {
    const rows = await prisma.campaign.groupBy({ by: ['clientId'], where: and(campaignWhere(req.user), { clientId: { in: items.map((i) => i.id) } }), _sum: { budget: true } });
    budgets = new Map(rows.map((r) => [r.clientId, num(r._sum.budget)]));
  }
  res.json(paged(items.map((c) => ({ ...c, totalBudget: showMoney ? budgets.get(c.id) ?? 0 : undefined })), total, p));
}

export async function industries(req, res) {
  const rows = await prisma.client.groupBy({ by: ['industry'], where: clientWhere(req.user), _count: true });
  res.json({ items: rows.filter((r) => r.industry).map((r) => ({ industry: r.industry, count: r._count })) });
}

export async function detail(req, res) {
  const id = toInt(req.params.id);
  const c = await scoped(req.user, id, { include: { documents: { orderBy: { createdAt: 'desc' } } } });
  const campaigns = await prisma.campaign.findMany({
    where: and(campaignWhere(req.user), { clientId: id }),
    select: { id: true, name: true, status: true, type: true, platform: true, startDate: true, endDate: true, budget: true, progress: true, budgetVisibleToClient: true },
    orderBy: { startDate: 'desc' },
  });
  const showMoney = hasPerm(req.user, 'view_budgets');
  const spend = showMoney ? await spendByCampaign(campaigns.map((x) => x.id)) : new Map();
  let totalBudget = 0;
  let totalSpent = 0;
  const rows = campaigns.map((x) => {
    const visible = showMoney && (req.user.role !== 'CLIENT' || x.budgetVisibleToClient);
    if (!visible) return { ...x, budget: undefined, budgetVisibleToClient: undefined };
    const spent = spend.get(x.id) ?? 0;
    totalBudget += num(x.budget);
    totalSpent += spent;
    return { ...x, budget: num(x.budget), spent, remaining: round2(num(x.budget) - spent), budgetVisibleToClient: undefined };
  });
  const byStatus = {};
  campaigns.forEach((x) => (byStatus[x.status] = (byStatus[x.status] ?? 0) + 1));
  const out = {
    ...c,
    campaigns: rows,
    summary: { campaignCount: campaigns.length, byStatus, ...(showMoney ? { totalBudget: round2(totalBudget), totalSpent: round2(totalSpent), remaining: round2(totalBudget - totalSpent) } : {}) },
  };
  if (req.user.role === 'CLIENT') { delete out.notes; delete out.documents; }
  res.json(out);
}

export async function create(req, res) {
  const data = parseBody(clientSchema, req.body);
  const c = await prisma.client.create({ data });
  await logActivity(req, { action: 'client_created', entityType: 'client', entityId: c.id, description: `Created client "${c.name}"` });
  res.status(201).json(c);
}

export async function update(req, res) {
  const id = toInt(req.params.id);
  await scoped(req.user, id);
  const data = parsePatch(clientSchema.partial(), req.body);
  const c = await prisma.client.update({ where: { id }, data });
  await logActivity(req, { action: 'client_updated', entityType: 'client', entityId: id, description: `Updated client "${c.name}"`, metadata: { fields: Object.keys(data) } });
  res.json(c);
}

export async function remove(req, res) {
  const id = toInt(req.params.id);
  const c = await scoped(req.user, id, { include: { documents: true, _count: { select: { campaigns: true } } } });
  if (c._count.campaigns > 0 && req.query.force !== 'true') {
    throw badRequest(`This client has ${c._count.campaigns} campaign(s). Campaigns will be kept but unlinked. Confirm to continue.`, { requiresConfirmation: true });
  }
  await prisma.client.delete({ where: { id } });
  c.documents.forEach((d) => removeStored(d.storedName));
  await logActivity(req, { action: 'client_deleted', entityType: 'client', entityId: id, description: `Deleted client "${c.name}"` });
  res.json({ ok: true });
}

export async function uploadDocuments(req, res) {
  const id = toInt(req.params.id);
  const c = await scoped(req.user, id);
  const files = req.files ?? [];
  if (!files.length) throw badRequest('No files uploaded');
  await prisma.clientDocument.createMany({
    data: files.map((f) => ({ clientId: id, fileName: f.originalname.slice(0, 255), storedName: f.filename, mimeType: f.mimetype, size: f.size, uploadedById: req.user.id })),
  });
  await logActivity(req, { action: 'client_updated', entityType: 'client', entityId: id, description: `Uploaded ${files.length} document(s) for "${c.name}"` });
  res.status(201).json({ ok: true });
}

export async function downloadDocument(req, res) {
  const id = toInt(req.params.id);
  await scoped(req.user, id);
  const d = await prisma.clientDocument.findFirst({ where: { id: toInt(req.params.docId), clientId: id } });
  if (!d) throw notFound('Document');
  sendStored(res, d.storedName, d.fileName, d.mimeType);
}

export async function deleteDocument(req, res) {
  const id = toInt(req.params.id);
  await scoped(req.user, id);
  const d = await prisma.clientDocument.findFirst({ where: { id: toInt(req.params.docId), clientId: id } });
  if (!d) throw notFound('Document');
  await prisma.clientDocument.delete({ where: { id: d.id } });
  removeStored(d.storedName);
  res.json({ ok: true });
}
