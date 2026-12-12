import { z } from 'zod';
import { prisma } from '../../db/prisma.js';
import { parseBody, parsePatch, toInt, notFound, badRequest, forbidden } from '../../utils/http.js';
import { intOrUndef, zOptStr, zOptInt, zOptDate } from '../../utils/query.js';
import { logActivity } from '../../utils/activity.js';
import { campaignWhere, taskWhere, contentWhere, eventWhere, and, isManager } from '../../services/scope.js';
import { hasPerm } from '../../middleware/auth.js';

const EVENT_TYPES = ['EVENT', 'DEADLINE', 'MEETING', 'LAUNCH', 'OTHER'];

const eventSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: zOptStr(5000),
  type: z.enum(EVENT_TYPES).default('EVENT'),
  startAt: z.coerce.date({ message: 'Start is required' }),
  endAt: zOptDate(),
  allDay: z.boolean().default(true),
  campaignId: zOptInt(),
});

/**
 * Unified feed for the calendar: campaign start/end, task due dates, content
 * publishing dates and custom events — each scoped to what the viewer can see.
 */
export async function feed(req, res) {
  const from = req.query.from ? new Date(req.query.from) : new Date(Date.now() - 31 * 86400000);
  const to = req.query.to ? new Date(req.query.to) : new Date(Date.now() + 62 * 86400000);
  if (Number.isNaN(+from) || Number.isNaN(+to) || to - from > 400 * 86400000) throw badRequest('Invalid date range');
  const types = new Set(String(req.query.types || 'campaign,task,content,event').split(','));
  const campaignId = intOrUndef(req.query.campaignId);
  const assigneeId = intOrUndef(req.query.assigneeId);
  const u = req.user;
  const internal = u.role !== 'CLIENT';
  const items = [];

  if (types.has('campaign')) {
    const cs = await prisma.campaign.findMany({
      where: and(campaignWhere(u), campaignId ? { id: campaignId } : {}, assigneeId ? { assignments: { some: { userId: assigneeId } } } : {}, {
        OR: [{ startDate: { gte: from, lte: to } }, { endDate: { gte: from, lte: to } }],
      }),
      select: { id: true, name: true, status: true, startDate: true, endDate: true, platform: true },
    });
    for (const c of cs) {
      if (c.startDate >= from && c.startDate <= to) items.push({ id: `cs-${c.id}`, kind: 'campaign_start', title: `${c.name} starts`, date: c.startDate, status: c.status, link: `/campaigns/${c.id}`, campaignId: c.id });
      if (c.endDate && c.endDate >= from && c.endDate <= to) items.push({ id: `ce-${c.id}`, kind: 'campaign_end', title: `${c.name} ends`, date: c.endDate, status: c.status, link: `/campaigns/${c.id}`, campaignId: c.id });
    }
  }
  if (types.has('task') && internal) {
    const ts = await prisma.task.findMany({
      where: and(taskWhere(u), campaignId ? { campaignId } : {}, assigneeId ? { assigneeId } : {}, { dueDate: { gte: from, lte: to } }),
      select: { id: true, title: true, status: true, priority: true, dueDate: true, campaignId: true, assignee: { select: { fullName: true } } },
    });
    ts.forEach((t) => items.push({ id: `t-${t.id}`, kind: 'task', title: t.title, date: t.dueDate, status: t.status, priority: t.priority, assignee: t.assignee?.fullName, link: `/tasks?open=${t.id}`, campaignId: t.campaignId }));
  }
  if (types.has('content')) {
    const cs = await prisma.marketingContent.findMany({
      where: and(contentWhere(u), campaignId ? { campaignId } : {}, assigneeId ? { assigneeId } : {}, { publishDate: { gte: from, lte: to } }),
      select: { id: true, title: true, status: true, type: true, platform: true, publishDate: true, campaignId: true },
    });
    cs.forEach((c) => items.push({ id: `c-${c.id}`, kind: 'content', title: c.title, date: c.publishDate, status: c.status, contentType: c.type, platform: c.platform, link: internal ? `/content?open=${c.id}` : null, campaignId: c.campaignId }));
  }
  if (types.has('event')) {
    const es = await prisma.calendarEvent.findMany({
      where: and(eventWhere(u), campaignId ? { campaignId } : {}, { startAt: { gte: from, lte: to } }),
      include: { campaign: { select: { id: true, name: true } } },
    });
    es.forEach((e) => items.push({ id: `e-${e.id}`, eventId: e.id, kind: 'event', title: e.title, date: e.startAt, endAt: e.endAt, allDay: e.allDay, status: e.type, description: e.description, campaign: e.campaign, campaignId: e.campaignId }));
  }
  items.sort((a, b) => new Date(a.date) - new Date(b.date));
  res.json({ from, to, items });
}

async function assertEventAccess(user, id) {
  const e = await prisma.calendarEvent.findFirst({ where: and(eventWhere(user), { id }) });
  if (!e) throw notFound('Event');
  if (!isManager(user) && e.createdById !== user.id && !hasPerm(user, 'edit_campaigns')) throw forbidden();
  return e;
}

async function validateCampaign(user, campaignId) {
  if (campaignId && !(await prisma.campaign.findFirst({ where: and(campaignWhere(user), { id: campaignId }) }))) throw badRequest('Campaign not accessible');
}

export async function createEvent(req, res) {
  const d = parseBody(eventSchema, req.body);
  await validateCampaign(req.user, d.campaignId);
  if (d.endAt && d.endAt < d.startAt) throw badRequest('End must be after start', { fields: { endAt: 'Before start' } });
  const e = await prisma.calendarEvent.create({ data: { ...d, createdById: req.user.id } });
  await logActivity(req, { action: 'event_created', entityType: 'event', entityId: e.id, description: `Scheduled "${e.title}"` });
  res.status(201).json(e);
}

export async function updateEvent(req, res) {
  const id = toInt(req.params.id);
  await assertEventAccess(req.user, id);
  const d = parsePatch(eventSchema.partial(), req.body);
  await validateCampaign(req.user, d.campaignId);
  const e = await prisma.calendarEvent.update({ where: { id }, data: d });
  await logActivity(req, { action: 'event_updated', entityType: 'event', entityId: id, description: `Updated event "${e.title}"` });
  res.json(e);
}

export async function deleteEvent(req, res) {
  const id = toInt(req.params.id);
  const e = await assertEventAccess(req.user, id);
  await prisma.calendarEvent.delete({ where: { id } });
  await logActivity(req, { action: 'event_deleted', entityType: 'event', entityId: id, description: `Deleted event "${e.title}"` });
  res.json({ ok: true });
}
