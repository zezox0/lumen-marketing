/**
 * Report engine. Each builder returns a format-neutral report object that the
 * API renders as JSON, and the IO layer renders as XLSX / CSV / PDF:
 *   { type, title, generatedAt, filters, summary: [{label, value, format}],
 *     columns: [{key, label, format}], rows: [...], chart?: {...}, notes: [] }
 * All data is scoped to the requesting user.
 */
import { prisma } from '../db/prisma.js';
import { campaignWhere, audienceWhere, clientWhere, and, canSeeCampaignBudget } from './scope.js';
import { spendByCampaign, financials, getWarningThreshold } from './finance.js';
import { hasPerm } from '../middleware/auth.js';
import { num, round2, intOrUndef } from '../utils/query.js';
import { forbidden, badRequest } from '../utils/http.js';

const pct = (a, b) => (b ? round2((a / b) * 100) : null);

function campaignFilters(user, f) {
  const w = [campaignWhere(user)];
  if (intOrUndef(f.clientId)) w.push({ clientId: intOrUndef(f.clientId) });
  if (intOrUndef(f.campaignId)) w.push({ id: intOrUndef(f.campaignId) });
  if (intOrUndef(f.audienceId)) w.push({ audiences: { some: { audienceId: intOrUndef(f.audienceId) } } });
  if (f.status) w.push({ status: { in: String(f.status).split(',') } });
  if (f.platform) w.push({ platform: { in: String(f.platform).split(',') } });
  if (f.from) w.push({ OR: [{ endDate: null }, { endDate: { gte: new Date(f.from) } }] });
  if (f.to) w.push({ OR: [{ startDate: null }, { startDate: { lte: new Date(f.to) } }] });
  return and(...w);
}

function metricDateFilter(f) {
  const d = {};
  if (f.from) d.gte = new Date(f.from);
  if (f.to) d.lte = new Date(f.to);
  return Object.keys(d).length ? { date: d } : {};
}

async function loadCampaigns(user, f, extraSelect = {}) {
  return prisma.campaign.findMany({
    where: campaignFilters(user, f),
    select: { id: true, name: true, status: true, type: true, platform: true, startDate: true, endDate: true, budget: true, progress: true, budgetVisibleToClient: true, client: { select: { id: true, name: true } }, ...extraSelect },
    orderBy: { startDate: 'desc' },
    take: 2000,
  });
}

async function metricsByCampaign(ids, f) {
  if (!ids.length) return new Map();
  const rows = await prisma.campaignMetric.groupBy({
    by: ['campaignId', 'source'],
    where: { campaignId: { in: ids }, ...metricDateFilter(f) },
    _sum: { impressions: true, reach: true, clicks: true, conversions: true, leads: true, engagement: true, spend: true, revenue: true },
  });
  const map = new Map();
  for (const r of rows) {
    const m = map.get(r.campaignId) ?? { impressions: 0, reach: 0, clicks: 0, conversions: 0, leads: 0, engagement: 0, spend: 0, revenue: 0, sources: new Set() };
    for (const k of ['impressions', 'reach', 'clicks', 'conversions', 'leads', 'engagement']) m[k] += r._sum[k] ?? 0;
    m.spend = round2(m.spend + num(r._sum.spend));
    m.revenue = round2(m.revenue + num(r._sum.revenue));
    m.sources.add(r.source);
    map.set(r.campaignId, m);
  }
  return map;
}

const sourceLabel = (set) => {
  if (!set || !set.size) return 'No data';
  const verified = [...set].filter((s) => ['GOOGLE_ADS', 'META_ADS', 'META_ORGANIC'].includes(s));
  const manual = [...set].filter((s) => s === 'MANUAL' || s === 'IMPORTED');
  if (verified.length && manual.length) return 'Mixed (verified + manual)';
  if (verified.length) return 'Verified (API)';
  return 'Manual / imported';
};

const DATA_NOTE = 'Performance metrics labelled "Manual / imported" were entered by your team and are not verified by an ad platform. Only "Verified (API)" values were synced from a connected integration.';

// ── Builders ────────────────────────────────────────────────────────────────

async function campaignPerformance(user, f) {
  const cs = await loadCampaigns(user, f);
  const m = await metricsByCampaign(cs.map((c) => c.id), f);
  const rows = cs.map((c) => {
    const x = m.get(c.id) ?? { impressions: 0, clicks: 0, conversions: 0, reach: 0, leads: 0, spend: 0, revenue: 0 };
    const money = canSeeCampaignBudget(user, c);
    return {
      name: c.name, client: c.client?.name ?? '—', platform: c.platform, status: c.status,
      impressions: x.impressions, reach: x.reach, clicks: x.clicks, conversions: x.conversions, leads: x.leads,
      ctr: pct(x.clicks, x.impressions), conversionRate: pct(x.conversions, x.clicks),
      adSpend: money ? x.spend : null, cpc: money && x.clicks ? round2(x.spend / x.clicks) : null,
      dataSource: sourceLabel(x.sources),
    };
  });
  const t = rows.reduce((a, r) => ({ impressions: a.impressions + r.impressions, clicks: a.clicks + r.clicks, conversions: a.conversions + r.conversions, reach: a.reach + r.reach }), { impressions: 0, clicks: 0, conversions: 0, reach: 0 });
  return {
    title: 'Campaign Performance Report',
    summary: [
      { label: 'Campaigns', value: rows.length, format: 'number' },
      { label: 'Impressions', value: t.impressions, format: 'number' },
      { label: 'Clicks', value: t.clicks, format: 'number' },
      { label: 'Conversions', value: t.conversions, format: 'number' },
      { label: 'Avg. CTR', value: pct(t.clicks, t.impressions), format: 'percent' },
    ],
    columns: [
      { key: 'name', label: 'Campaign' }, { key: 'client', label: 'Client' }, { key: 'platform', label: 'Platform', format: 'enum' },
      { key: 'status', label: 'Status', format: 'enum' }, { key: 'impressions', label: 'Impressions', format: 'number' },
      { key: 'reach', label: 'Reach', format: 'number' }, { key: 'clicks', label: 'Clicks', format: 'number' },
      { key: 'conversions', label: 'Conversions', format: 'number' }, { key: 'ctr', label: 'CTR', format: 'percent' },
      { key: 'conversionRate', label: 'Conv. rate', format: 'percent' }, { key: 'adSpend', label: 'Ad spend (metrics)', format: 'currency' },
      { key: 'cpc', label: 'CPC', format: 'currency' }, { key: 'dataSource', label: 'Data source' },
    ],
    rows,
    chart: { type: 'bar', xKey: 'name', series: [{ key: 'clicks', label: 'Clicks' }, { key: 'conversions', label: 'Conversions' }], data: rows.slice(0, 12) },
    notes: [DATA_NOTE],
  };
}

async function budgetReport(user, f) {
  if (!hasPerm(user, 'view_budgets')) throw forbidden('Budget reports require the view_budgets permission');
  const cs = (await loadCampaigns(user, f)).filter((c) => canSeeCampaignBudget(user, c));
  const [spend, threshold] = await Promise.all([spendByCampaign(cs.map((c) => c.id)), getWarningThreshold()]);
  const rows = cs.map((c) => {
    const fin = financials(c.budget, spend.get(c.id) ?? 0, threshold);
    return { name: c.name, client: c.client?.name ?? '—', status: c.status, budget: fin.budget, spent: fin.spent, remaining: fin.remaining, utilization: fin.utilization, state: fin.budgetState.toUpperCase() };
  });
  const tb = round2(rows.reduce((s, r) => s + r.budget, 0));
  const ts = round2(rows.reduce((s, r) => s + r.spent, 0));
  return {
    title: 'Budget Report',
    summary: [
      { label: 'Total budget', value: tb, format: 'currency' }, { label: 'Total spent', value: ts, format: 'currency' },
      { label: 'Remaining', value: round2(tb - ts), format: 'currency' }, { label: 'Utilization', value: pct(ts, tb) ?? 0, format: 'percent' },
      { label: 'Over budget', value: rows.filter((r) => r.state === 'OVER').length, format: 'number' },
    ],
    columns: [
      { key: 'name', label: 'Campaign' }, { key: 'client', label: 'Client' }, { key: 'status', label: 'Status', format: 'enum' },
      { key: 'budget', label: 'Budget', format: 'currency' }, { key: 'spent', label: 'Spent', format: 'currency' },
      { key: 'remaining', label: 'Remaining', format: 'currency' }, { key: 'utilization', label: 'Utilization', format: 'percent' },
      { key: 'state', label: 'Budget state', format: 'enum' },
    ],
    rows,
    chart: { type: 'bar', xKey: 'name', series: [{ key: 'budget', label: 'Budget' }, { key: 'spent', label: 'Spent' }], data: rows.slice(0, 12) },
    notes: [`Spending is the sum of recorded expenses. Warning threshold: ${threshold}% of budget.`],
  };
}

async function spendingReport(user, f) {
  if (!hasPerm(user, 'view_budgets')) throw forbidden('Spending reports require the view_budgets permission');
  const cs = (await loadCampaigns(user, f)).filter((c) => canSeeCampaignBudget(user, c));
  const where = { campaignId: { in: cs.map((c) => c.id) }, ...metricDateFilter(f) };
  const expenses = await prisma.expense.findMany({ where, include: { campaign: { select: { name: true } } }, orderBy: { date: 'desc' }, take: 5000 });
  const byCat = {};
  const byMonth = {};
  for (const e of expenses) {
    byCat[e.category] = round2((byCat[e.category] ?? 0) + num(e.amount));
    const k = e.date.toISOString().slice(0, 7);
    byMonth[k] = round2((byMonth[k] ?? 0) + num(e.amount));
  }
  const total = round2(expenses.reduce((s, e) => s + num(e.amount), 0));
  const top = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
  return {
    title: 'Spending Report',
    summary: [
      { label: 'Total spent', value: total, format: 'currency' }, { label: 'Expenses', value: expenses.length, format: 'number' },
      { label: 'Largest category', value: top ? `${top[0]} (${top[1].toFixed(2)})` : '—' },
      { label: 'Average expense', value: expenses.length ? round2(total / expenses.length) : 0, format: 'currency' },
    ],
    columns: [
      { key: 'date', label: 'Date', format: 'date' }, { key: 'campaign', label: 'Campaign' }, { key: 'category', label: 'Category', format: 'enum' },
      { key: 'vendor', label: 'Vendor' }, { key: 'description', label: 'Description' }, { key: 'amount', label: 'Amount', format: 'currency' },
    ],
    rows: expenses.map((e) => ({ date: e.date, campaign: e.campaign.name, category: e.category, vendor: e.vendor ?? '', description: e.description ?? '', amount: num(e.amount) })),
    chart: { type: 'line', xKey: 'month', series: [{ key: 'amount', label: 'Spending' }], data: Object.entries(byMonth).sort().map(([month, amount]) => ({ month, amount })) },
    breakdown: Object.entries(byCat).map(([category, amount]) => ({ category, amount })),
    notes: [],
  };
}

async function comparisonReport(user, f) {
  const ids = String(f.ids ?? '').split(',').map((x) => Number.parseInt(x, 10)).filter((n) => n > 0).slice(0, 6);
  if (ids.length < 2) throw badRequest('Choose at least two campaigns to compare (ids=1,2)');
  const cs = await prisma.campaign.findMany({ where: and(campaignWhere(user), { id: { in: ids } }), select: { id: true, name: true, status: true, platform: true, budget: true, progress: true, budgetVisibleToClient: true, startDate: true, endDate: true } });
  const [m, spend] = await Promise.all([metricsByCampaign(cs.map((c) => c.id), f), spendByCampaign(cs.map((c) => c.id))]);
  const rows = cs.map((c) => {
    const x = m.get(c.id) ?? { impressions: 0, clicks: 0, conversions: 0, reach: 0, sources: new Set() };
    const money = canSeeCampaignBudget(user, c);
    const spent = spend.get(c.id) ?? 0;
    return {
      name: c.name, status: c.status, platform: c.platform, progress: c.progress,
      budget: money ? num(c.budget) : null, spent: money ? spent : null,
      impressions: x.impressions, clicks: x.clicks, conversions: x.conversions, ctr: pct(x.clicks, x.impressions),
      costPerConversion: money && x.conversions ? round2(spent / x.conversions) : null, dataSource: sourceLabel(x.sources),
    };
  });
  return {
    title: 'Campaign Comparison',
    summary: [{ label: 'Campaigns compared', value: rows.length, format: 'number' }],
    columns: [
      { key: 'name', label: 'Campaign' }, { key: 'status', label: 'Status', format: 'enum' }, { key: 'platform', label: 'Platform', format: 'enum' },
      { key: 'progress', label: 'Progress', format: 'percent' }, { key: 'budget', label: 'Budget', format: 'currency' }, { key: 'spent', label: 'Spent', format: 'currency' },
      { key: 'impressions', label: 'Impressions', format: 'number' }, { key: 'clicks', label: 'Clicks', format: 'number' },
      { key: 'conversions', label: 'Conversions', format: 'number' }, { key: 'ctr', label: 'CTR', format: 'percent' },
      { key: 'costPerConversion', label: 'Cost / conversion', format: 'currency' }, { key: 'dataSource', label: 'Data source' },
    ],
    rows,
    chart: { type: 'bar', xKey: 'name', series: [{ key: 'impressions', label: 'Impressions' }, { key: 'clicks', label: 'Clicks' }, { key: 'conversions', label: 'Conversions' }], data: rows },
    notes: [DATA_NOTE],
  };
}

async function progressReport(user, f) {
  const cs = await loadCampaigns(user, f, { _count: { select: { tasks: true } } });
  const taskDone = await prisma.task.groupBy({ by: ['campaignId'], where: { campaignId: { in: cs.map((c) => c.id) }, status: 'COMPLETED' }, _count: true });
  const done = new Map(taskDone.map((t) => [t.campaignId, t._count]));
  const now = Date.now();
  const rows = cs.map((c) => {
    const elapsed = c.startDate && c.endDate && c.endDate > c.startDate ? Math.min(100, Math.max(0, round2(((now - c.startDate) / (c.endDate - c.startDate)) * 100))) : null;
    return {
      name: c.name, client: c.client?.name ?? '—', status: c.status, startDate: c.startDate, endDate: c.endDate, progress: c.progress, timeElapsed: elapsed,
      tasks: c._count.tasks, tasksDone: done.get(c.id) ?? 0, onTrack: elapsed == null ? '—' : c.progress + 15 >= elapsed ? 'Yes' : 'Behind',
    };
  });
  return {
    title: 'Campaign Progress Report',
    summary: [
      { label: 'Campaigns', value: rows.length, format: 'number' },
      { label: 'Average progress', value: rows.length ? round2(rows.reduce((s, r) => s + r.progress, 0) / rows.length) : 0, format: 'percent' },
      { label: 'Behind schedule', value: rows.filter((r) => r.onTrack === 'Behind').length, format: 'number' },
    ],
    columns: [
      { key: 'name', label: 'Campaign' }, { key: 'client', label: 'Client' }, { key: 'status', label: 'Status', format: 'enum' },
      { key: 'startDate', label: 'Start', format: 'date' }, { key: 'endDate', label: 'End', format: 'date' },
      { key: 'progress', label: 'Progress', format: 'percent' }, { key: 'timeElapsed', label: 'Time elapsed', format: 'percent' },
      { key: 'tasksDone', label: 'Tasks done', format: 'number' }, { key: 'tasks', label: 'Tasks', format: 'number' }, { key: 'onTrack', label: 'On track' },
    ],
    rows,
    chart: { type: 'bar', xKey: 'name', series: [{ key: 'progress', label: 'Progress %' }, { key: 'timeElapsed', label: 'Time elapsed %' }], data: rows.slice(0, 12) },
    notes: ['"Behind" means progress trails the elapsed share of the timeline by more than 15 points.'],
  };
}

async function workloadReport(user) {
  if (user.role === 'CLIENT' || !(hasPerm(user, 'manage_employees') || user.role === 'MANAGER' || user.role === 'ADMIN')) throw forbidden('Workload reports are for managers');
  const now = new Date();
  const users = await prisma.user.findMany({
    where: { isActive: true, role: { key: { not: 'CLIENT' } } },
    select: { id: true, fullName: true, jobTitle: true, department: true, _count: { select: { assignments: true } } },
    orderBy: { fullName: 'asc' },
  });
  const [open, overdue, completed30] = await Promise.all([
    prisma.task.groupBy({ by: ['assigneeId'], where: { status: { not: 'COMPLETED' } }, _count: true }),
    prisma.task.groupBy({ by: ['assigneeId'], where: { status: { not: 'COMPLETED' }, dueDate: { lt: now } }, _count: true }),
    prisma.task.groupBy({ by: ['assigneeId'], where: { status: 'COMPLETED', completedAt: { gte: new Date(now - 30 * 86400000) } }, _count: true }),
  ]);
  const m = (arr) => new Map(arr.map((r) => [r.assigneeId, r._count]));
  const [o, od, c30] = [m(open), m(overdue), m(completed30)];
  const rows = users.map((u) => ({ name: u.fullName, jobTitle: u.jobTitle ?? '', department: u.department ?? '', campaigns: u._count.assignments, openTasks: o.get(u.id) ?? 0, overdueTasks: od.get(u.id) ?? 0, completed30d: c30.get(u.id) ?? 0 }));
  return {
    title: 'Employee Workload Report',
    summary: [
      { label: 'Active employees', value: rows.length, format: 'number' },
      { label: 'Open tasks', value: rows.reduce((s, r) => s + r.openTasks, 0), format: 'number' },
      { label: 'Overdue tasks', value: rows.reduce((s, r) => s + r.overdueTasks, 0), format: 'number' },
    ],
    columns: [
      { key: 'name', label: 'Employee' }, { key: 'jobTitle', label: 'Job title' }, { key: 'department', label: 'Department' },
      { key: 'campaigns', label: 'Campaigns', format: 'number' }, { key: 'openTasks', label: 'Open tasks', format: 'number' },
      { key: 'overdueTasks', label: 'Overdue', format: 'number' }, { key: 'completed30d', label: 'Completed (30d)', format: 'number' },
    ],
    rows,
    chart: { type: 'bar', xKey: 'name', series: [{ key: 'openTasks', label: 'Open' }, { key: 'overdueTasks', label: 'Overdue' }], data: rows },
    notes: [],
  };
}

async function clientReport(user, f) {
  const clients = await prisma.client.findMany({ where: and(clientWhere(user), intOrUndef(f.clientId) ? { id: intOrUndef(f.clientId) } : {}), select: { id: true, name: true, industry: true, status: true } });
  const cs = await prisma.campaign.findMany({ where: and(campaignWhere(user), { clientId: { in: clients.map((c) => c.id) } }), select: { id: true, clientId: true, status: true, budget: true, budgetVisibleToClient: true } });
  const [spend, metrics] = await Promise.all([spendByCampaign(cs.map((c) => c.id)), metricsByCampaign(cs.map((c) => c.id), f)]);
  const showMoney = hasPerm(user, 'view_budgets');
  const rows = clients.map((cl) => {
    const mine = cs.filter((c) => c.clientId === cl.id);
    const money = mine.filter((c) => canSeeCampaignBudget(user, c));
    const sum = (fn) => mine.reduce((s, c) => s + fn(c), 0);
    return {
      name: cl.name, industry: cl.industry ?? '', status: cl.status, campaigns: mine.length, active: mine.filter((c) => c.status === 'ACTIVE').length,
      budget: showMoney ? round2(money.reduce((s, c) => s + num(c.budget), 0)) : null,
      spent: showMoney ? round2(money.reduce((s, c) => s + (spend.get(c.id) ?? 0), 0)) : null,
      conversions: sum((c) => metrics.get(c.id)?.conversions ?? 0), clicks: sum((c) => metrics.get(c.id)?.clicks ?? 0),
    };
  });
  return {
    title: 'Client Campaign Report',
    summary: [
      { label: 'Clients', value: rows.length, format: 'number' }, { label: 'Campaigns', value: cs.length, format: 'number' },
      ...(showMoney ? [{ label: 'Total budget', value: round2(rows.reduce((s, r) => s + (r.budget ?? 0), 0)), format: 'currency' }] : []),
    ],
    columns: [
      { key: 'name', label: 'Client' }, { key: 'industry', label: 'Industry' }, { key: 'status', label: 'Status', format: 'enum' },
      { key: 'campaigns', label: 'Campaigns', format: 'number' }, { key: 'active', label: 'Active', format: 'number' },
      { key: 'budget', label: 'Budget', format: 'currency' }, { key: 'spent', label: 'Spent', format: 'currency' },
      { key: 'clicks', label: 'Clicks', format: 'number' }, { key: 'conversions', label: 'Conversions', format: 'number' },
    ],
    rows,
    chart: { type: 'bar', xKey: 'name', series: [{ key: 'budget', label: 'Budget' }, { key: 'spent', label: 'Spent' }], data: rows.slice(0, 12) },
    notes: [DATA_NOTE],
  };
}

async function audienceReport(user, f) {
  const aud = await prisma.audience.findMany({
    where: and(audienceWhere(user), intOrUndef(f.audienceId) ? { id: intOrUndef(f.audienceId) } : {}, intOrUndef(f.clientId) ? { clientId: intOrUndef(f.clientId) } : {}),
    include: { client: { select: { name: true } }, campaigns: { select: { campaignId: true } } },
  });
  const allIds = [...new Set(aud.flatMap((a) => a.campaigns.map((c) => c.campaignId)))];
  const metrics = await metricsByCampaign(allIds, f);
  const rows = aud.map((a) => {
    const ids = a.campaigns.map((c) => c.campaignId);
    const agg = ids.reduce((s, id) => { const m = metrics.get(id); if (m) { s.impressions += m.impressions; s.clicks += m.clicks; s.conversions += m.conversions; } return s; }, { impressions: 0, clicks: 0, conversions: 0 });
    return {
      name: a.name, segment: a.segmentType, platform: a.platform ?? '—', client: a.client?.name ?? '—', location: a.location ?? '',
      ageRange: a.ageMin != null || a.ageMax != null ? `${a.ageMin ?? '?'}–${a.ageMax ?? '?'}` : '', estimatedSize: a.estimatedSize ?? 0,
      campaigns: ids.length, ...agg, ctr: pct(agg.clicks, agg.impressions),
    };
  });
  return {
    title: 'Audience Report',
    summary: [
      { label: 'Audiences', value: rows.length, format: 'number' },
      { label: 'Total estimated size', value: rows.reduce((s, r) => s + r.estimatedSize, 0), format: 'number' },
    ],
    columns: [
      { key: 'name', label: 'Audience' }, { key: 'segment', label: 'Segment', format: 'enum' }, { key: 'platform', label: 'Platform', format: 'enum' },
      { key: 'client', label: 'Client' }, { key: 'location', label: 'Location' }, { key: 'ageRange', label: 'Age' },
      { key: 'estimatedSize', label: 'Est. size', format: 'number' }, { key: 'campaigns', label: 'Campaigns', format: 'number' },
      { key: 'impressions', label: 'Impressions', format: 'number' }, { key: 'clicks', label: 'Clicks', format: 'number' },
      { key: 'conversions', label: 'Conversions', format: 'number' }, { key: 'ctr', label: 'CTR', format: 'percent' },
    ],
    rows,
    chart: { type: 'bar', xKey: 'name', series: [{ key: 'estimatedSize', label: 'Estimated size' }], data: rows.slice(0, 12) },
    notes: ['Audience performance aggregates metrics of all campaigns linked to the audience.', DATA_NOTE],
  };
}

async function platformReport(user, f) {
  const cs = await loadCampaigns(user, f);
  const m = await metricsByCampaign(cs.map((c) => c.id), f);
  const spend = hasPerm(user, 'view_budgets') ? await spendByCampaign(cs.map((c) => c.id)) : new Map();
  const by = {};
  for (const c of cs) {
    const p = (by[c.platform] ??= { platform: c.platform, campaigns: 0, active: 0, impressions: 0, clicks: 0, conversions: 0, spent: 0, sources: new Set() });
    p.campaigns += 1;
    if (c.status === 'ACTIVE') p.active += 1;
    const x = m.get(c.id);
    if (x) { p.impressions += x.impressions; p.clicks += x.clicks; p.conversions += x.conversions; x.sources.forEach((s) => p.sources.add(s)); }
    if (canSeeCampaignBudget(user, c)) p.spent = round2(p.spent + (spend.get(c.id) ?? 0));
  }
  const showMoney = hasPerm(user, 'view_budgets');
  const rows = Object.values(by).map((p) => ({ ...p, spent: showMoney ? p.spent : null, ctr: pct(p.clicks, p.impressions), dataSource: sourceLabel(p.sources), sources: undefined }));
  return {
    title: 'Platform Performance Report',
    summary: [{ label: 'Platforms', value: rows.length, format: 'number' }, { label: 'Campaigns', value: cs.length, format: 'number' }],
    columns: [
      { key: 'platform', label: 'Platform', format: 'enum' }, { key: 'campaigns', label: 'Campaigns', format: 'number' }, { key: 'active', label: 'Active', format: 'number' },
      { key: 'impressions', label: 'Impressions', format: 'number' }, { key: 'clicks', label: 'Clicks', format: 'number' },
      { key: 'conversions', label: 'Conversions', format: 'number' }, { key: 'ctr', label: 'CTR', format: 'percent' },
      { key: 'spent', label: 'Spent (expenses)', format: 'currency' }, { key: 'dataSource', label: 'Data source' },
    ],
    rows,
    chart: { type: 'pie', nameKey: 'platform', valueKey: 'campaigns', data: rows },
    notes: [DATA_NOTE],
  };
}

async function statusReport(user, f) {
  const cs = await loadCampaigns(user, { ...f, status: undefined });
  const by = {};
  cs.forEach((c) => (by[c.status] = (by[c.status] ?? 0) + 1));
  const rows = cs.map((c) => ({ name: c.name, client: c.client?.name ?? '—', type: c.type, status: c.status, startDate: c.startDate, endDate: c.endDate, progress: c.progress }));
  return {
    title: 'Campaign Status Report',
    summary: Object.entries(by).map(([k, v]) => ({ label: k, value: v, format: 'number' })),
    columns: [
      { key: 'name', label: 'Campaign' }, { key: 'client', label: 'Client' }, { key: 'type', label: 'Type', format: 'enum' },
      { key: 'status', label: 'Status', format: 'enum' }, { key: 'startDate', label: 'Start', format: 'date' },
      { key: 'endDate', label: 'End', format: 'date' }, { key: 'progress', label: 'Progress', format: 'percent' },
    ],
    rows,
    chart: { type: 'pie', nameKey: 'status', valueKey: 'count', data: Object.entries(by).map(([status, count]) => ({ status, count })) },
    notes: [],
  };
}

export const REPORT_TYPES = {
  'campaign-performance': { label: 'Campaign performance', build: campaignPerformance },
  budget: { label: 'Budget', build: budgetReport },
  spending: { label: 'Spending', build: spendingReport },
  comparison: { label: 'Campaign comparison', build: comparisonReport },
  progress: { label: 'Campaign progress', build: progressReport },
  workload: { label: 'Employee workload', build: workloadReport, staffOnly: true },
  client: { label: 'Client campaigns', build: clientReport },
  audience: { label: 'Audiences', build: audienceReport, staffOnly: true },
  platform: { label: 'Platform performance', build: platformReport },
  status: { label: 'Campaign status', build: statusReport },
};

export async function buildReport(user, type, filters = {}) {
  const def = REPORT_TYPES[type];
  if (!def) throw badRequest(`Unknown report type "${type}"`);
  if (def.staffOnly && user.role === 'CLIENT') throw forbidden();
  const r = await def.build(user, filters);
  return { type, generatedAt: new Date().toISOString(), filters, ...r };
}
