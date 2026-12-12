/**
 * Read-only database tools exposed to the AI model. Every executor runs with the
 * *requesting user's* scope and permissions — the model can never see data the
 * user couldn't see in the UI. Tools the user lacks permission for are not even
 * offered to the model.
 */
import { prisma } from '../db/prisma.js';
import { campaignWhere, clientWhere, audienceWhere, taskWhere, expenseWhere, and, canSeeCampaignBudget } from '../services/scope.js';
import { spendByCampaign, financials, getWarningThreshold } from '../services/finance.js';
import { campaignsNeedingAttention } from '../services/insights.js';
import { buildReport } from '../services/reports.js';
import { hasPerm } from '../middleware/auth.js';
import { num, round2 } from '../utils/query.js';

const DAY = 86400000;
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const lim = (n, max = 25) => Math.min(max, Math.max(1, Number(n) || 10));

async function findCampaign(user, { campaignId, campaignName }) {
  const where = campaignId ? { id: Number(campaignId) } : campaignName ? { name: { contains: String(campaignName).slice(0, 100) } } : null;
  if (!where) return null;
  return prisma.campaign.findFirst({ where: and(campaignWhere(user), where) });
}

async function withMoney(user, campaigns) {
  const ok = campaigns.filter((c) => canSeeCampaignBudget(user, c));
  const [spend, t] = await Promise.all([spendByCampaign(ok.map((c) => c.id)), getWarningThreshold()]);
  return (c) => (canSeeCampaignBudget(user, c) ? financials(c.budget, spend.get(c.id) ?? 0, t) : { budget: 'not visible to this user' });
}

const TOOLS = [
  {
    name: 'get_overview',
    description: 'High-level counts for the workspace the user can access: campaigns by status, clients, audiences, open/overdue tasks, and (if permitted) total budget vs spending. Use first for broad questions.',
    input_schema: { type: 'object', properties: {} },
    async run(user) {
      const cw = campaignWhere(user);
      const [byStatus, clients, audiences, open, overdue, campaigns] = await Promise.all([
        prisma.campaign.groupBy({ by: ['status'], where: cw, _count: true }),
        user.role === 'CLIENT' ? null : prisma.client.count({ where: clientWhere(user) }),
        user.role === 'CLIENT' ? null : prisma.audience.count({ where: audienceWhere(user) }),
        user.role === 'CLIENT' ? null : prisma.task.count({ where: and(taskWhere(user), { status: { not: 'COMPLETED' } }) }),
        user.role === 'CLIENT' ? null : prisma.task.count({ where: and(taskWhere(user), { status: { not: 'COMPLETED' }, dueDate: { lt: new Date() } }) }),
        hasPerm(user, 'view_budgets') ? prisma.campaign.findMany({ where: cw, select: { id: true, budget: true, budgetVisibleToClient: true } }) : [],
      ]);
      const money = campaigns.filter((c) => canSeeCampaignBudget(user, c));
      const spend = await spendByCampaign(money.map((c) => c.id));
      const tb = round2(money.reduce((s, c) => s + num(c.budget), 0));
      const ts = round2(money.reduce((s, c) => s + (spend.get(c.id) ?? 0), 0));
      return {
        today: iso(new Date()),
        campaignsByStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])),
        totalCampaigns: byStatus.reduce((s, x) => s + x._count, 0),
        clients, audiences, openTasks: open, overdueTasks: overdue,
        budget: hasPerm(user, 'view_budgets') ? { totalBudget: tb, totalSpent: ts, remaining: round2(tb - ts) } : 'not permitted',
      };
    },
  },
  {
    name: 'list_campaigns',
    description: 'List campaigns with optional filters. Returns id, name, status, client, platform, dates, progress, and budget/spent where permitted.',
    input_schema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['DRAFT', 'PLANNED', 'ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED'] },
        clientName: { type: 'string', description: 'Partial client name' },
        search: { type: 'string', description: 'Text in the campaign name or objective' },
        endingWithinDays: { type: 'integer', description: 'Only campaigns ending within N days from today' },
        sortBy: { type: 'string', enum: ['budget', 'endDate', 'startDate', 'progress', 'updated'] },
        limit: { type: 'integer', description: 'Max rows, default 10, max 25' },
      },
    },
    async run(user, a) {
      const w = [campaignWhere(user)];
      if (a.status) w.push({ status: a.status });
      if (a.clientName) w.push({ client: { name: { contains: String(a.clientName).slice(0, 80) } } });
      if (a.search) w.push({ OR: [{ name: { contains: String(a.search).slice(0, 80) } }, { objective: { contains: String(a.search).slice(0, 80) } }] });
      if (a.endingWithinDays) w.push({ endDate: { gte: new Date(), lte: new Date(Date.now() + Number(a.endingWithinDays) * DAY) } });
      const orderBy = { budget: { budget: 'desc' }, endDate: { endDate: 'asc' }, startDate: { startDate: 'desc' }, progress: { progress: 'desc' }, updated: { updatedAt: 'desc' } }[a.sortBy] ?? { updatedAt: 'desc' };
      const cs = await prisma.campaign.findMany({ where: and(...w), orderBy, take: lim(a.limit), include: { client: { select: { name: true } } } });
      const total = await prisma.campaign.count({ where: and(...w) });
      const money = await withMoney(user, cs);
      return {
        totalMatching: total,
        campaigns: cs.map((c) => ({ id: c.id, name: c.name, status: c.status, type: c.type, platform: c.platform, client: c.client?.name ?? null, startDate: iso(c.startDate), endDate: iso(c.endDate), progress: c.progress, objective: c.objective, ...money(c) })),
      };
    },
  },
  {
    name: 'get_campaign_details',
    description: 'Full details for one campaign: description, objective, audiences, team, tasks summary, budget/spending (if permitted) and performance totals by data source.',
    input_schema: { type: 'object', properties: { campaignId: { type: 'integer' }, campaignName: { type: 'string' } } },
    async run(user, a) {
      const c = await findCampaign(user, a);
      if (!c) return { error: 'No accessible campaign matches. It may not exist or the user may not have access.' };
      const internal = user.role !== 'CLIENT';
      const [full, tasks, metrics] = await Promise.all([
        prisma.campaign.findUnique({ where: { id: c.id }, include: { client: { select: { name: true } }, team: { select: { name: true } }, assignments: { include: { user: { select: { fullName: true } } } }, audiences: { include: { audience: { select: { name: true, segmentType: true, estimatedSize: true, location: true } } } } } }),
        internal ? prisma.task.groupBy({ by: ['status'], where: { campaignId: c.id }, _count: true }) : [],
        prisma.campaignMetric.groupBy({ by: ['source'], where: { campaignId: c.id }, _sum: { impressions: true, clicks: true, conversions: true, reach: true, spend: true } }),
      ]);
      const money = await withMoney(user, [c]);
      return {
        id: c.id, name: c.name, status: c.status, type: c.type, platform: c.platform, client: full.client?.name ?? null,
        objective: c.objective, description: c.description?.slice(0, 1500), expectedResults: c.expectedResults?.slice(0, 800),
        startDate: iso(c.startDate), endDate: iso(c.endDate), progress: c.progress, ...money(c),
        ...(internal ? {
          team: full.team?.name ?? null,
          assignees: full.assignments.map((x) => x.user.fullName),
          audiences: full.audiences.map((x) => x.audience),
          tasksByStatus: Object.fromEntries(tasks.map((t) => [t.status, t._count])),
          notes: c.notes?.slice(0, 800) ?? null,
        } : {}),
        performanceBySource: metrics.map((m) => ({
          source: m.source, verified: !['MANUAL', 'IMPORTED'].includes(m.source),
          impressions: m._sum.impressions, clicks: m._sum.clicks, conversions: m._sum.conversions, reach: m._sum.reach,
          ...(canSeeCampaignBudget(user, c) ? { adSpend: num(m._sum.spend) } : {}),
        })),
      };
    },
  },
  {
    name: 'get_campaigns_needing_attention',
    description: 'Campaigns flagged by rules: over budget, near budget limit, past end date but still active, behind schedule, ending soon with low progress, overdue tasks.',
    input_schema: { type: 'object', properties: {} },
    run: async (user) => ({ campaigns: (await campaignsNeedingAttention(user, { limit: 20 })).map((c) => ({ ...c, endDate: iso(c.endDate), client: c.client?.name })) }),
  },
  {
    name: 'get_budget_summary',
    description: 'Budget vs actual spending per campaign (spending = recorded expenses), with over-budget and warning flags.',
    requires: 'view_budgets',
    input_schema: { type: 'object', properties: { clientName: { type: 'string' }, onlyFlagged: { type: 'boolean', description: 'Only over-budget or warning campaigns' } } },
    async run(user, a) {
      const r = await buildReport(user, 'budget', {});
      let rows = r.rows;
      if (a.clientName) rows = rows.filter((x) => x.client?.toLowerCase().includes(String(a.clientName).toLowerCase()));
      if (a.onlyFlagged) rows = rows.filter((x) => x.state !== 'OK');
      return { summary: r.summary, campaigns: rows.slice(0, 40), note: r.notes[0] };
    },
  },
  {
    name: 'get_expense_breakdown',
    description: 'Expenses grouped by category and month, optionally for one campaign and/or date range.',
    requires: 'view_budgets',
    input_schema: { type: 'object', properties: { campaignId: { type: 'integer' }, from: { type: 'string', description: 'YYYY-MM-DD' }, to: { type: 'string', description: 'YYYY-MM-DD' } } },
    async run(user, a) {
      const w = [expenseWhere(user)];
      if (a.campaignId) w.push({ campaignId: Number(a.campaignId) });
      if (a.from) w.push({ date: { gte: new Date(a.from) } });
      if (a.to) w.push({ date: { lte: new Date(a.to) } });
      const ex = await prisma.expense.findMany({ where: and(...w), select: { amount: true, category: true, date: true, vendor: true, campaign: { select: { name: true } } }, take: 5000 });
      const byCategory = {};
      const byMonth = {};
      const byCampaign = {};
      ex.forEach((e) => {
        byCategory[e.category] = round2((byCategory[e.category] ?? 0) + num(e.amount));
        const m = e.date.toISOString().slice(0, 7);
        byMonth[m] = round2((byMonth[m] ?? 0) + num(e.amount));
        byCampaign[e.campaign.name] = round2((byCampaign[e.campaign.name] ?? 0) + num(e.amount));
      });
      return { count: ex.length, total: round2(ex.reduce((s, e) => s + num(e.amount), 0)), byCategory, byMonth, topCampaigns: Object.entries(byCampaign).sort((x, y) => y[1] - x[1]).slice(0, 10) };
    },
  },
  {
    name: 'compare_campaigns',
    description: 'Side-by-side comparison of 2–6 campaigns: status, progress, budget/spent, impressions, clicks, conversions, CTR, cost per conversion and data source.',
    input_schema: { type: 'object', properties: { campaignIds: { type: 'array', items: { type: 'integer' }, minItems: 2, maxItems: 6 } }, required: ['campaignIds'] },
    async run(user, a) {
      const ids = (a.campaignIds ?? []).map(Number).filter(Boolean).slice(0, 6);
      if (ids.length < 2) return { error: 'Provide at least two campaign ids (use list_campaigns to find them).' };
      const r = await buildReport(user, 'comparison', { ids: ids.join(',') });
      return { campaigns: r.rows, note: r.notes[0] };
    },
  },
  {
    name: 'get_performance',
    description: 'Performance metrics (impressions, clicks, conversions, CTR, etc.) per campaign with the data source of each figure. Manual/imported data is NOT verified by an ad platform.',
    requires: 'view_reports',
    input_schema: { type: 'object', properties: { from: { type: 'string', description: 'YYYY-MM-DD' }, to: { type: 'string', description: 'YYYY-MM-DD' }, clientName: { type: 'string' } } },
    async run(user, a) {
      let clientId;
      if (a.clientName) clientId = (await prisma.client.findFirst({ where: and(clientWhere(user), { name: { contains: String(a.clientName).slice(0, 80) } }), select: { id: true } }))?.id;
      const r = await buildReport(user, 'campaign-performance', { from: a.from, to: a.to, clientId });
      return { summary: r.summary, campaigns: r.rows.filter((x) => x.dataSource !== 'No data').slice(0, 30), campaignsWithoutData: r.rows.filter((x) => x.dataSource === 'No data').map((x) => x.name).slice(0, 30), note: r.notes[0] };
    },
  },
  {
    name: 'list_clients',
    description: 'List clients with campaign counts.',
    requires: 'view_clients',
    staffOnly: true,
    input_schema: { type: 'object', properties: { search: { type: 'string' }, limit: { type: 'integer' } } },
    async run(user, a) {
      const w = [clientWhere(user)];
      if (a.search) w.push({ OR: [{ name: { contains: String(a.search).slice(0, 80) } }, { companyName: { contains: String(a.search).slice(0, 80) } }, { industry: { contains: String(a.search).slice(0, 80) } }] });
      const cs = await prisma.client.findMany({ where: and(...w), take: lim(a.limit), select: { id: true, name: true, companyName: true, industry: true, status: true, _count: { select: { campaigns: true } } } });
      return { clients: cs.map((c) => ({ ...c, campaigns: c._count.campaigns, _count: undefined })) };
    },
  },
  {
    name: 'get_client_summary',
    description: 'One client profile with their campaigns, statuses and budget totals (if permitted).',
    requires: 'view_clients',
    staffOnly: true,
    input_schema: { type: 'object', properties: { clientId: { type: 'integer' }, clientName: { type: 'string' } } },
    async run(user, a) {
      const where = a.clientId ? { id: Number(a.clientId) } : a.clientName ? { name: { contains: String(a.clientName).slice(0, 80) } } : null;
      if (!where) return { error: 'Provide clientId or clientName' };
      const c = await prisma.client.findFirst({ where: and(clientWhere(user), where) });
      if (!c) return { error: 'No accessible client matches.' };
      const cs = await prisma.campaign.findMany({ where: and(campaignWhere(user), { clientId: c.id }), orderBy: { startDate: 'desc' } });
      const money = await withMoney(user, cs);
      return {
        client: { id: c.id, name: c.name, companyName: c.companyName, industry: c.industry, status: c.status, website: c.website },
        campaigns: cs.map((x) => ({ id: x.id, name: x.name, status: x.status, type: x.type, platform: x.platform, startDate: iso(x.startDate), endDate: iso(x.endDate), progress: x.progress, ...money(x) })),
      };
    },
  },
  {
    name: 'list_audiences',
    description: 'List audience segments with demographics, interests, platform and estimated size.',
    requires: 'view_audiences',
    staffOnly: true,
    input_schema: { type: 'object', properties: { search: { type: 'string' }, segmentType: { type: 'string', enum: ['POTENTIAL', 'EXISTING', 'RETURNING', 'HIGH_VALUE', 'WEBSITE_VISITORS', 'SOCIAL_FOLLOWERS', 'CUSTOM'] }, limit: { type: 'integer' } } },
    async run(user, a) {
      const w = [audienceWhere(user)];
      if (a.search) w.push({ OR: [{ name: { contains: String(a.search).slice(0, 80) } }, { interests: { contains: String(a.search).slice(0, 80) } }] });
      if (a.segmentType) w.push({ segmentType: a.segmentType });
      const as = await prisma.audience.findMany({ where: and(...w), take: lim(a.limit), include: { client: { select: { name: true } }, _count: { select: { campaigns: true } } } });
      return { audiences: as.map((x) => ({ id: x.id, name: x.name, segmentType: x.segmentType, ageRange: [x.ageMin, x.ageMax], location: x.location, interests: x.interests?.slice(0, 300), behaviors: x.behaviors?.slice(0, 300), platform: x.platform, estimatedSize: x.estimatedSize, client: x.client?.name, campaigns: x._count.campaigns })) };
    },
  },
  {
    name: 'list_tasks',
    description: 'List tasks the user can see, optionally only overdue, only theirs, by status, or due within N days.',
    staffOnly: true,
    input_schema: { type: 'object', properties: { status: { type: 'string', enum: ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED'] }, overdue: { type: 'boolean' }, mine: { type: 'boolean' }, dueWithinDays: { type: 'integer' }, limit: { type: 'integer' } } },
    async run(user, a) {
      const w = [taskWhere(user)];
      if (a.status) w.push({ status: a.status });
      if (a.mine) w.push({ assigneeId: user.id });
      if (a.overdue) w.push({ status: { not: 'COMPLETED' }, dueDate: { lt: new Date() } });
      if (a.dueWithinDays) w.push({ status: { not: 'COMPLETED' }, dueDate: { gte: new Date(), lte: new Date(Date.now() + Number(a.dueWithinDays) * DAY) } });
      const ts = await prisma.task.findMany({ where: and(...w), take: lim(a.limit), orderBy: { dueDate: 'asc' }, include: { campaign: { select: { name: true } }, assignee: { select: { fullName: true } } } });
      return { tasks: ts.map((t) => ({ id: t.id, title: t.title, status: t.status, priority: t.priority, dueDate: iso(t.dueDate), campaign: t.campaign?.name, assignee: t.assignee?.fullName })) };
    },
  },
];

export function toolsFor(user) {
  return TOOLS.filter((t) => (!t.requires || hasPerm(user, t.requires)) && !(t.staffOnly && user.role === 'CLIENT'));
}

export async function runTool(user, name, input) {
  const tool = toolsFor(user).find((t) => t.name === name);
  if (!tool) return { error: `Tool "${name}" is not available for this user.` };
  try {
    const out = await tool.run(user, input ?? {});
    const json = JSON.stringify(out);
    return json.length > 24000 ? { truncated: true, data: json.slice(0, 24000) } : out;
  } catch (err) {
    console.error(`AI tool ${name} failed`, err);
    return { error: 'The data lookup failed. Tell the user the information could not be retrieved.' };
  }
}
