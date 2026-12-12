import { z } from 'zod';
import { prisma } from '../../db/prisma.js';
import { parseBody, parsePatch, toInt, notFound, badRequest, forbidden } from '../../utils/http.js';
import { listParams, paged, enumFilter, intOrUndef, zOptStr, zOptInt, zOptDate } from '../../utils/query.js';
import { logActivity, notify } from '../../utils/activity.js';
import { taskWhere, campaignWhere, and } from '../../services/scope.js';
import { hasPerm } from '../../middleware/auth.js';

export const TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED'];
export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

export const taskSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: zOptStr(10000),
  campaignId: zOptInt(),
  clientId: zOptInt(),
  assigneeId: zOptInt(),
  priority: z.enum(PRIORITIES).default('MEDIUM'),
  status: z.enum(TASK_STATUSES).default('TODO'),
  dueDate: zOptDate(),
  position: z.coerce.number().int().optional(),
});

const include = {
  campaign: { select: { id: true, name: true } },
  client: { select: { id: true, name: true } },
  assignee: { select: { id: true, fullName: true, avatarPath: true } },
  createdBy: { select: { id: true, fullName: true } },
};

async function scoped(user, id) {
  const t = await prisma.task.findFirst({ where: and(taskWhere(user), { id }), include });
  if (!t) throw notFound('Task');
  return t;
}

export async function list(req, res) {
  const p = listParams(req.query, { sortable: ['createdAt', 'dueDate', 'priority', 'status', 'title', 'position'], maxPageSize: 500 });
  const w = [taskWhere(req.user)];
  const st = enumFilter(req.query.status, TASK_STATUSES);
  if (st) w.push({ status: st });
  const pr = enumFilter(req.query.priority, PRIORITIES);
  if (pr) w.push({ priority: pr });
  if (req.query.mine === 'true') w.push({ assigneeId: req.user.id });
  if (intOrUndef(req.query.assigneeId)) w.push({ assigneeId: intOrUndef(req.query.assigneeId) });
  if (intOrUndef(req.query.campaignId)) w.push({ campaignId: intOrUndef(req.query.campaignId) });
  if (intOrUndef(req.query.clientId)) w.push({ clientId: intOrUndef(req.query.clientId) });
  if (req.query.overdue === 'true') w.push({ status: { not: 'COMPLETED' }, dueDate: { lt: new Date() } });
  if (req.query.from) w.push({ dueDate: { gte: new Date(req.query.from) } });
  if (req.query.to) w.push({ dueDate: { lte: new Date(req.query.to) } });
  if (req.query.search) {
    const s = String(req.query.search).slice(0, 100);
    w.push({ OR: [{ title: { contains: s } }, { description: { contains: s } }] });
  }
  const where = and(...w);
  const [items, total, counts] = await Promise.all([
    prisma.task.findMany({ where, skip: p.skip, take: p.take, orderBy: [p.orderBy, { id: 'asc' }], include }),
    prisma.task.count({ where }),
    prisma.task.groupBy({ by: ['status'], where: taskWhere(req.user), _count: true }),
  ]);
  const overdue = await prisma.task.count({ where: and(taskWhere(req.user), { status: { not: 'COMPLETED' }, dueDate: { lt: new Date() } }) });
  res.json({ ...paged(items, total, p), stats: { ...Object.fromEntries(counts.map((c) => [c.status, c._count])), overdue } });
}

export async function detail(req, res) {
  res.json(await scoped(req.user, toInt(req.params.id)));
}

async function validateRefs(user, d) {
  if (d.campaignId) {
    const c = await prisma.campaign.findFirst({ where: and(campaignWhere(user), { id: d.campaignId }), select: { id: true, clientId: true } });
    if (!c) throw badRequest('Campaign not accessible', { fields: { campaignId: 'Unknown campaign' } });
    if (d.clientId === undefined && c.clientId) d.clientId = c.clientId;
  }
  if (d.assigneeId) {
    const u = await prisma.user.findFirst({ where: { id: d.assigneeId, isActive: true, role: { key: { not: 'CLIENT' } } } });
    if (!u) throw badRequest('Assignee is invalid or inactive', { fields: { assigneeId: 'Invalid assignee' } });
  }
  if (d.clientId && !(await prisma.client.findUnique({ where: { id: d.clientId }, select: { id: true } }))) throw badRequest('Client does not exist');
}

export async function create(req, res) {
  const d = parseBody(taskSchema, req.body);
  await validateRefs(req.user, d);
  const t = await prisma.task.create({ data: { ...d, createdById: req.user.id, completedAt: d.status === 'COMPLETED' ? new Date() : null }, include });
  await logActivity(req, { action: 'task_created', entityType: 'task', entityId: t.id, description: `Created task "${t.title}"${t.assignee ? ` for ${t.assignee.fullName}` : ''}` });
  if (t.assigneeId && t.assigneeId !== req.user.id) {
    await notify([t.assigneeId], { type: 'task', title: 'New task assigned', body: t.title, link: `/tasks?open=${t.id}` });
    await logActivity(req, { action: 'task_assigned', entityType: 'task', entityId: t.id, description: `Assigned "${t.title}" to ${t.assignee.fullName}` });
  }
  res.status(201).json(t);
}

export async function update(req, res) {
  const id = toInt(req.params.id);
  const before = await scoped(req.user, id);
  let d = parsePatch(taskSchema.partial(), req.body);
  if (!hasPerm(req.user, 'manage_tasks')) {
    // Employees with update_own_tasks may only move their own tasks along / edit the description.
    if (!hasPerm(req.user, 'update_own_tasks') || before.assigneeId !== req.user.id) throw forbidden('You can only update tasks assigned to you');
    const allowed = ['status', 'description', 'position'];
    const extra = Object.keys(d).filter((k) => !allowed.includes(k));
    if (extra.length) throw forbidden(`You cannot change: ${extra.join(', ')}`);
  }
  await validateRefs(req.user, d);
  if (d.status) d = { ...d, completedAt: d.status === 'COMPLETED' ? before.completedAt ?? new Date() : null };
  const t = await prisma.task.update({ where: { id }, data: d, include });
  if (d.assigneeId && d.assigneeId !== before.assigneeId) {
    await notify([d.assigneeId], { type: 'task', title: 'Task assigned to you', body: t.title, link: `/tasks?open=${t.id}` });
    await logActivity(req, { action: 'task_assigned', entityType: 'task', entityId: id, description: `Reassigned "${t.title}" to ${t.assignee?.fullName}` });
  }
  if (d.status && d.status !== before.status) {
    await logActivity(req, { action: 'task_status', entityType: 'task', entityId: id, description: `Moved "${t.title}" from ${before.status} to ${d.status}` });
    if (before.createdById && before.createdById !== req.user.id && d.status === 'COMPLETED') {
      await notify([before.createdById], { type: 'task', title: 'Task completed', body: t.title, link: `/tasks?open=${t.id}` });
    }
  } else if (Object.keys(d).some((k) => k !== 'position')) {
    await logActivity(req, { action: 'task_updated', entityType: 'task', entityId: id, description: `Updated task "${t.title}"` });
  }
  res.json(t);
}

export async function remove(req, res) {
  const id = toInt(req.params.id);
  const t = await scoped(req.user, id);
  await prisma.task.delete({ where: { id } });
  await logActivity(req, { action: 'task_deleted', entityType: 'task', entityId: id, description: `Deleted task "${t.title}"` });
  res.json({ ok: true });
}
