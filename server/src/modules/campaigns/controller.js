import { prisma } from '../../db/prisma.js';
import { parseBody, parsePatch, toInt, notFound, badRequest, forbidden } from '../../utils/http.js';
import { listParams, paged, enumFilter, intOrUndef, num, round2 } from '../../utils/query.js';
import { logActivity, notify } from '../../utils/activity.js';
import { campaignWhere, and, isManager, canSeeCampaignBudget } from '../../services/scope.js';
import { spendByCampaign, presentCampaign, getWarningThreshold } from '../../services/finance.js';
import { hasPerm } from '../../middleware/auth.js';
import { removeStored, sendStored } from '../../middleware/upload.js';
import { createSchema, updateSchema, metricSchema, CAMPAIGN_STATUSES, CAMPAIGN_TYPES, PLATFORMS } from './schema.js';

const userBrief = { select: { id: true, fullName: true, email: true, jobTitle: true, avatarPath: true } };

export async function getScopedCampaign(user, id, extra = {}) {
  const c = await prisma.campaign.findFirst({ where: and(campaignWhere(user), { id }), ...extra });
  if (!c) throw notFound('Campaign');
  return c;
}

export function buildCampaignFilter(user, q) {
  const where = [campaignWhere(user)];
  const status = enumFilter(q.status, CAMPAIGN_STATUSES);
  if (status) where.push({ status });
  const type = enumFilter(q.type, CAMPAIGN_TYPES);
  if (type) where.push({ type });
  const platform = enumFilter(q.platform, PLATFORMS);
  if (platform) where.push({ platform });
  if (intOrUndef(q.clientId)) where.push({ clientId: intOrUndef(q.clientId) });
  if (intOrUndef(q.teamId)) where.push({ teamId: intOrUndef(q.teamId) });
  if (intOrUndef(q.assigneeId)) where.push({ assignments: { some: { userId: intOrUndef(q.assigneeId) } } });
  if (intOrUndef(q.audienceId)) where.push({ audiences: { some: { audienceId: intOrUndef(q.audienceId) } } });
  if (q.from) where.push({ OR: [{ endDate: null }, { endDate: { gte: new Date(q.from) } }] });
  if (q.to) where.push({ OR: [{ startDate: null }, { startDate: { lte: new Date(q.to) } }] });
  if (q.search) {
    const s = String(q.search).trim().slice(0, 100);
    where.push({ OR: [{ name: { contains: s } }, { description: { contains: s } }, { objective: { contains: s } }, { client: { name: { contains: s } } }] });
  }
  return and(...where);
}

export async function list(req, res) {
  const p = listParams(req.query, { sortable: ['createdAt', 'name', 'startDate', 'endDate', 'budget', 'progress', 'status', 'updatedAt'] });
  const where = buildCampaignFilter(req.user, req.query);
  const [items, total] = await Promise.all([
    prisma.campaign.findMany({
      where, skip: p.skip, take: p.take, orderBy: p.orderBy,
      include: {
        client: { select: { id: true, name: true } },
        team: { select: { id: true, name: true, color: true } },
        assignments: { include: { user: userBrief } },
        _count: { select: { tasks: true, contents: true, audiences: true } },
      },
    }),
    prisma.campaign.count({ where }),
  ]);
  const [spend, threshold] = await Promise.all([spendByCampaign(items.map((c) => c.id)), getWarningThreshold()]);
  res.json(paged(items.map((c) => presentCampaign(c, req.user, spend.get(c.id), threshold)), total, p));
}

export async function detail(req, res) {
  const id = toInt(req.params.id);
  const c = await getScopedCampaign(req.user, id, {
    include: {
      client: { select: { id: true, name: true, companyName: true, email: true } },
      team: { include: { members: { include: { user: userBrief } } } },
      createdBy: { select: { id: true, fullName: true } },
      assignments: { include: { user: userBrief } },
      audiences: { include: { audience: true } },
      attachments: { orderBy: { createdAt: 'desc' } },
      _count: { select: { tasks: true, contents: true, expenses: true } },
    },
  });
  const [spend, threshold, taskStats] = await Promise.all([
    spendByCampaign([id]),
    getWarningThreshold(),
    prisma.task.groupBy({ by: ['status'], where: { campaignId: id }, _count: true }),
  ]);
  const out = presentCampaign(c, req.user, spend.get(id), threshold);
  out.taskStats = Object.fromEntries(taskStats.map((t) => [t.status, t._count]));
  if (req.user.role === 'CLIENT') out.audiences = [];
  out.permissions = {
    edit: req.user.role !== 'CLIENT' && hasPerm(req.user, 'edit_campaigns'),
    delete: req.user.role !== 'CLIENT' && hasPerm(req.user, 'delete_campaigns'),
    assign: req.user.role !== 'CLIENT' && hasPerm(req.user, 'assign_campaigns'),
    manageBudget: req.user.role !== 'CLIENT' && hasPerm(req.user, 'manage_budgets'),
  };
  res.json(out);
}

async function validateRefs(data) {
  if (data.clientId) {
    if (!(await prisma.client.findUnique({ where: { id: data.clientId }, select: { id: true } }))) throw badRequest('Client does not exist', { fields: { clientId: 'Unknown client' } });
  }
  if (data.teamId) {
    if (!(await prisma.team.findUnique({ where: { id: data.teamId }, select: { id: true } }))) throw badRequest('Team does not exist', { fields: { teamId: 'Unknown team' } });
  }
  if (data.assigneeIds?.length) {
    const n = await prisma.user.count({ where: { id: { in: data.assigneeIds }, isActive: true, role: { key: { not: 'CLIENT' } } } });
    if (n !== new Set(data.assigneeIds).size) throw badRequest('One or more assignees are invalid or inactive');
  }
  if (data.audienceIds?.length) {
    const n = await prisma.audience.count({ where: { id: { in: data.audienceIds } } });
    if (n !== new Set(data.audienceIds).size) throw badRequest('One or more audiences do not exist');
  }
}

function guardSensitiveFields(user, data) {
  if ((data.assigneeIds !== undefined) && !hasPerm(user, 'assign_campaigns')) throw forbidden('You cannot assign people to campaigns');
  if (data.budget !== undefined && !hasPerm(user, 'manage_budgets')) delete data.budget;
  if (!isManager(user)) { delete data.clientVisible; delete data.budgetVisibleToClient; }
}

export async function create(req, res) {
  const data = parseBody(createSchema, req.body);
  guardSensitiveFields(req.user, data);
  await validateRefs(data);
  const { assigneeIds = [], audienceIds = [], ...fields } = data;
  // Employees creating a campaign are auto-assigned so it stays within their scope.
  const assignees = new Set(assigneeIds);
  if (!isManager(req.user)) assignees.add(req.user.id);
  const c = await prisma.campaign.create({
    data: {
      ...fields,
      createdById: req.user.id,
      assignments: { create: [...assignees].map((userId) => ({ userId })) },
      audiences: { create: [...new Set(audienceIds)].map((audienceId) => ({ audienceId })) },
    },
  });
  await logActivity(req, { action: 'campaign_created', entityType: 'campaign', entityId: c.id, description: `Created campaign "${c.name}"` });
  await notify([...assignees].filter((u) => u !== req.user.id), { type: 'assignment', title: 'New campaign assignment', body: `You were assigned to "${c.name}"`, link: `/campaigns/${c.id}` });
  res.status(201).json(c);
}

export async function update(req, res) {
  const id = toInt(req.params.id);
  const before = await getScopedCampaign(req.user, id);
  const data = parsePatch(updateSchema, req.body);
  guardSensitiveFields(req.user, data);
  const merged = { ...before, ...data };
  if (merged.startDate && merged.endDate && merged.endDate < merged.startDate) throw badRequest('End date must be on or after the start date', { fields: { endDate: 'Before start date' } });
  await validateRefs(data);
  const { assigneeIds, audienceIds, ...fields } = data;
  const c = await prisma.$transaction(async (tx) => {
    if (assigneeIds) await syncAssignments(tx, id, assigneeIds);
    if (audienceIds) {
      await tx.campaignAudience.deleteMany({ where: { campaignId: id } });
      await tx.campaignAudience.createMany({ data: [...new Set(audienceIds)].map((audienceId) => ({ campaignId: id, audienceId })) });
    }
    return tx.campaign.update({ where: { id }, data: fields });
  });
  const changed = Object.keys(fields).filter((k) => String(before[k]) !== String(fields[k]));
  if (changed.length) {
    await logActivity(req, {
      action: 'campaign_updated', entityType: 'campaign', entityId: id,
      description: `Updated "${c.name}" (${changed.join(', ')})`,
      metadata: { changed, ...(fields.status && fields.status !== before.status ? { statusFrom: before.status, statusTo: fields.status } : {}) },
    });
  }
  if (fields.budget !== undefined && num(before.budget) !== num(fields.budget)) {
    await logActivity(req, { action: 'budget_changed', entityType: 'campaign', entityId: id, description: `Budget for "${c.name}" changed from ${num(before.budget)} to ${num(fields.budget)}` });
  }
  res.json(c);
}

async function syncAssignments(tx, campaignId, userIds) {
  const existing = await tx.campaignAssignment.findMany({ where: { campaignId } });
  const want = new Set(userIds);
  const have = new Set(existing.map((e) => e.userId));
  await tx.campaignAssignment.deleteMany({ where: { campaignId, userId: { notIn: [...want] } } });
  const added = [...want].filter((u) => !have.has(u));
  if (added.length) await tx.campaignAssignment.createMany({ data: added.map((userId) => ({ campaignId, userId })) });
  return added;
}

export async function setAssignments(req, res) {
  const id = toInt(req.params.id);
  const c = await getScopedCampaign(req.user, id);
  const userIds = (req.body?.userIds ?? []).map((u) => toInt(u, 'userId'));
  await validateRefs({ assigneeIds: userIds });
  const added = await prisma.$transaction((tx) => syncAssignments(tx, id, userIds));
  await logActivity(req, { action: 'campaign_assigned', entityType: 'campaign', entityId: id, description: `Updated team on "${c.name}" (${userIds.length} people)`, metadata: { userIds } });
  await notify(added, { type: 'assignment', title: 'New campaign assignment', body: `You were assigned to "${c.name}"`, link: `/campaigns/${id}` });
  res.json({ ok: true });
}

export async function setAudiences(req, res) {
  const id = toInt(req.params.id);
  const c = await getScopedCampaign(req.user, id);
  const audienceIds = [...new Set((req.body?.audienceIds ?? []).map((a) => toInt(a, 'audienceId')))];
  await validateRefs({ audienceIds });
  await prisma.$transaction([
    prisma.campaignAudience.deleteMany({ where: { campaignId: id } }),
    prisma.campaignAudience.createMany({ data: audienceIds.map((audienceId) => ({ campaignId: id, audienceId })) }),
  ]);
  await logActivity(req, { action: 'campaign_audiences', entityType: 'campaign', entityId: id, description: `Updated audiences on "${c.name}"`, metadata: { audienceIds } });
  res.json({ ok: true });
}

export async function remove(req, res) {
  const id = toInt(req.params.id);
  const c = await getScopedCampaign(req.user, id, { include: { attachments: true } });
  await prisma.campaign.delete({ where: { id } });
  c.attachments.forEach((a) => removeStored(a.storedName));
  await logActivity(req, { action: 'campaign_deleted', entityType: 'campaign', entityId: id, description: `Deleted campaign "${c.name}"` });
  res.json({ ok: true });
}

export async function duplicate(req, res) {
  const id = toInt(req.params.id);
  const src = await getScopedCampaign(req.user, id, { include: { assignments: true, audiences: true } });
  const { id: _i, createdAt: _c, updatedAt: _u, externalId: _e, externalSource: _s, assignments, audiences, ...fields } = src;
  const copy = await prisma.campaign.create({
    data: {
      ...fields,
      name: `${src.name} (copy)`.slice(0, 160),
      status: 'DRAFT',
      progress: 0,
      createdById: req.user.id,
      assignments: { create: assignments.map((a) => ({ userId: a.userId, role: a.role })) },
      audiences: { create: audiences.map((a) => ({ audienceId: a.audienceId })) },
    },
  });
  await logActivity(req, { action: 'campaign_created', entityType: 'campaign', entityId: copy.id, description: `Duplicated "${src.name}" as "${copy.name}"` });
  res.status(201).json(copy);
}

export async function timeline(req, res) {
  const id = toInt(req.params.id);
  const c = await getScopedCampaign(req.user, id);
  const internal = req.user.role !== 'CLIENT';
  const [tasks, contents, events, logs] = await Promise.all([
    internal ? prisma.task.findMany({ where: { campaignId: id }, select: { id: true, title: true, dueDate: true, status: true, completedAt: true } }) : [],
    prisma.marketingContent.findMany({
      where: { campaignId: id, ...(internal ? {} : { status: { in: ['APPROVED', 'PUBLISHED'] } }) },
      select: { id: true, title: true, publishDate: true, status: true, type: true },
    }),
    prisma.calendarEvent.findMany({ where: { campaignId: id }, select: { id: true, title: true, startAt: true, type: true } }),
    internal && hasPerm(req.user, 'view_campaigns')
      ? prisma.activityLog.findMany({ where: { entityType: 'campaign', entityId: String(id) }, orderBy: { createdAt: 'desc' }, take: 100, include: { user: { select: { id: true, fullName: true } } } })
      : [],
  ]);
  const milestones = [];
  if (c.startDate) milestones.push({ kind: 'start', date: c.startDate, title: 'Campaign start' });
  if (c.endDate) milestones.push({ kind: 'end', date: c.endDate, title: 'Campaign end' });
  tasks.forEach((t) => t.dueDate && milestones.push({ kind: 'task', date: t.dueDate, title: t.title, status: t.status, refId: t.id }));
  contents.forEach((x) => x.publishDate && milestones.push({ kind: 'content', date: x.publishDate, title: x.title, status: x.status, refId: x.id }));
  events.forEach((e) => milestones.push({ kind: 'event', date: e.startAt, title: e.title, status: e.type, refId: e.id }));
  milestones.sort((a, b) => new Date(a.date) - new Date(b.date));
  res.json({ milestones, activity: logs });
}

// ── Performance metrics (manual entry or synced) ────────────────────────────

export async function performance(req, res) {
  const id = toInt(req.params.id);
  const c = await getScopedCampaign(req.user, id);
  const metrics = await prisma.campaignMetric.findMany({ where: { campaignId: id }, orderBy: { date: 'asc' } });
  const showSpend = canSeeCampaignBudget(req.user, c);
  const totals = {};
  const bySource = {};
  for (const m of metrics) {
    const s = (bySource[m.source] ??= { impressions: 0, reach: 0, clicks: 0, conversions: 0, leads: 0, engagement: 0, spend: 0, revenue: 0, days: 0 });
    for (const k of ['impressions', 'reach', 'clicks', 'conversions', 'leads', 'engagement']) s[k] += m[k];
    s.spend = round2(s.spend + num(m.spend));
    s.revenue = round2(s.revenue + num(m.revenue));
    s.days += 1;
  }
  for (const s of Object.values(bySource)) for (const [k, v] of Object.entries(s)) totals[k] = round2((totals[k] ?? 0) + v);
  const derive = (t) => ({
    ctr: t.impressions ? round2((t.clicks / t.impressions) * 100) : null,
    cpc: showSpend && t.clicks ? round2(t.spend / t.clicks) : null,
    cpa: showSpend && t.conversions ? round2(t.spend / t.conversions) : null,
    conversionRate: t.clicks ? round2((t.conversions / t.clicks) * 100) : null,
    roas: showSpend && t.spend ? round2(t.revenue / t.spend) : null,
  });
  const strip = (m) => (showSpend ? m : { ...m, spend: undefined, revenue: undefined });
  res.json({
    hasData: metrics.length > 0,
    sources: Object.keys(bySource),
    totals: strip({ ...totals, ...derive(totals) }),
    bySource: Object.fromEntries(Object.entries(bySource).map(([k, v]) => [k, strip({ ...v, ...derive(v) })])),
    series: metrics.map((m) => strip({ ...m, spend: num(m.spend), revenue: num(m.revenue) })),
  });
}

export async function upsertMetric(req, res) {
  const id = toInt(req.params.id);
  const c = await getScopedCampaign(req.user, id);
  const d = parseBody(metricSchema, req.body);
  const date = new Date(Date.UTC(d.date.getUTCFullYear(), d.date.getUTCMonth(), d.date.getUTCDate()));
  const m = await prisma.campaignMetric.upsert({
    where: { campaignId_date_source: { campaignId: id, date, source: 'MANUAL' } },
    create: { ...d, date, campaignId: id, source: 'MANUAL' },
    update: { ...d, date },
  });
  await logActivity(req, { action: 'metrics_recorded', entityType: 'campaign', entityId: id, description: `Recorded manual metrics for "${c.name}" on ${date.toISOString().slice(0, 10)}` });
  res.status(201).json(m);
}

export async function deleteMetric(req, res) {
  const id = toInt(req.params.id);
  await getScopedCampaign(req.user, id);
  const m = await prisma.campaignMetric.findFirst({ where: { id: toInt(req.params.metricId), campaignId: id } });
  if (!m) throw notFound('Metric');
  if (m.source !== 'MANUAL' && m.source !== 'IMPORTED') throw badRequest('Synced metrics are managed by the integration and cannot be deleted manually');
  await prisma.campaignMetric.delete({ where: { id: m.id } });
  res.json({ ok: true });
}

// ── Attachments ─────────────────────────────────────────────────────────────

export async function uploadAttachments(req, res) {
  const id = toInt(req.params.id);
  const c = await getScopedCampaign(req.user, id);
  const files = req.files ?? [];
  if (!files.length) throw badRequest('No files uploaded');
  await prisma.campaignAttachment.createMany({
    data: files.map((f) => ({ campaignId: id, fileName: f.originalname.slice(0, 255), storedName: f.filename, mimeType: f.mimetype, size: f.size, uploadedById: req.user.id })),
  });
  await logActivity(req, { action: 'attachment_uploaded', entityType: 'campaign', entityId: id, description: `Uploaded ${files.length} file(s) to "${c.name}"` });
  res.status(201).json({ ok: true });
}

export async function downloadAttachment(req, res) {
  const id = toInt(req.params.id);
  await getScopedCampaign(req.user, id);
  const a = await prisma.campaignAttachment.findFirst({ where: { id: toInt(req.params.attachmentId), campaignId: id } });
  if (!a) throw notFound('Attachment');
  sendStored(res, a.storedName, a.fileName, a.mimeType);
}

export async function deleteAttachment(req, res) {
  const id = toInt(req.params.id);
  await getScopedCampaign(req.user, id);
  const a = await prisma.campaignAttachment.findFirst({ where: { id: toInt(req.params.attachmentId), campaignId: id } });
  if (!a) throw notFound('Attachment');
  await prisma.campaignAttachment.delete({ where: { id: a.id } });
  removeStored(a.storedName);
  res.json({ ok: true });
}
