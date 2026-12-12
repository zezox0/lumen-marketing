import { prisma } from '../db/prisma.js';
import { campaignWhere, audienceWhere, clientWhere, taskWhere, and, isManager, canSeeCampaignBudget } from './scope.js';
import { spendByCampaign, financials, getWarningThreshold } from './finance.js';
import { campaignsNeedingAttention } from './insights.js';
import { hasPerm } from '../middleware/auth.js';
import { num, round2 } from '../utils/query.js';

const DAY = 86400000;
const monthKey = (d) => d.toISOString().slice(0, 7);
function lastMonths(n) {
  const out = [];
  const d = new Date();
  d.setUTCDate(1);
  for (let i = n - 1; i >= 0; i--) out.push(monthKey(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1))));
  return out;
}

/** Every number here is computed from the database for the current viewer. */
export async function buildDashboard(user) {
  const now = new Date();
  const cw = campaignWhere(user);
  const months = lastMonths(12);
  const since = new Date(`${months[0]}-01T00:00:00Z`);
  const showMoney = hasPerm(user, 'view_budgets');
  const internal = user.role !== 'CLIENT';

  const [campaigns, clientCount, audienceCount, audiences, metrics, recentActivity, taskGroups, overdueTasks, upcomingTasks, attention, threshold] = await Promise.all([
    prisma.campaign.findMany({
      where: cw,
      select: { id: true, name: true, status: true, platform: true, type: true, startDate: true, endDate: true, budget: true, progress: true, budgetVisibleToClient: true, createdAt: true, updatedAt: true, client: { select: { id: true, name: true } } },
    }),
    internal ? prisma.client.count({ where: clientWhere(user) }) : 0,
    internal ? prisma.audience.count({ where: audienceWhere(user) }) : 0,
    internal ? prisma.audience.findMany({ where: audienceWhere(user), select: { createdAt: true, estimatedSize: true }, orderBy: { createdAt: 'asc' } }) : [],
    prisma.campaignMetric.findMany({ where: { campaign: cw, date: { gte: since } }, select: { date: true, impressions: true, clicks: true, conversions: true, campaignId: true, source: true } }),
    internal
      ? prisma.activityLog.findMany({
          where: isManager(user) ? { action: { notIn: ['login_failed'] } } : { userId: user.id },
          orderBy: { createdAt: 'desc' }, take: 12, include: { user: { select: { id: true, fullName: true, avatarPath: true } } },
        })
      : [],
    internal ? prisma.task.groupBy({ by: ['status'], where: taskWhere(user), _count: true }) : [],
    internal ? prisma.task.count({ where: and(taskWhere(user), { status: { not: 'COMPLETED' }, dueDate: { lt: now } }) }) : 0,
    internal
      ? prisma.task.findMany({
          where: and(taskWhere(user), { status: { not: 'COMPLETED' }, dueDate: { gte: now, lte: new Date(+now + 14 * DAY) } }),
          orderBy: { dueDate: 'asc' }, take: 8, select: { id: true, title: true, dueDate: true, priority: true, status: true, campaign: { select: { id: true, name: true } }, assignee: { select: { fullName: true } } },
        })
      : [],
    campaignsNeedingAttention(user, { limit: 8 }),
    getWarningThreshold(),
  ]);

  const ids = campaigns.map((c) => c.id);
  const spend = showMoney ? await spendByCampaign(ids) : new Map();
  const moneyCampaigns = showMoney ? campaigns.filter((c) => canSeeCampaignBudget(user, c)) : [];
  const totalBudget = round2(moneyCampaigns.reduce((s, c) => s + num(c.budget), 0));
  const totalSpent = round2(moneyCampaigns.reduce((s, c) => s + (spend.get(c.id) ?? 0), 0));
  const count = (st) => campaigns.filter((c) => c.status === st).length;
  const upcoming = campaigns.filter((c) => ['PLANNED', 'DRAFT'].includes(c.status) && c.startDate && c.startDate > now).length;

  // Charts
  const perf = Object.fromEntries(months.map((m) => [m, { month: m, impressions: 0, clicks: 0, conversions: 0 }]));
  const perCampaignMetrics = new Map();
  const sources = new Set();
  for (const m of metrics) {
    const k = monthKey(m.date);
    if (perf[k]) { perf[k].impressions += m.impressions; perf[k].clicks += m.clicks; perf[k].conversions += m.conversions; }
    const pc = perCampaignMetrics.get(m.campaignId) ?? { impressions: 0, clicks: 0, conversions: 0 };
    pc.impressions += m.impressions; pc.clicks += m.clicks; pc.conversions += m.conversions;
    perCampaignMetrics.set(m.campaignId, pc);
    sources.add(m.source);
  }
  const statusDist = ['DRAFT', 'PLANNED', 'ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED'].map((s) => ({ status: s, count: count(s) })).filter((s) => s.count);
  const platformMap = {};
  campaigns.forEach((c) => (platformMap[c.platform] = (platformMap[c.platform] ?? 0) + 1));

  const byBudget = [...moneyCampaigns].sort((a, b) => num(b.budget) - num(a.budget)).slice(0, 8);
  const monthlySpendRows = showMoney && moneyCampaigns.length
    ? await prisma.expense.findMany({ where: { campaignId: { in: moneyCampaigns.map((c) => c.id) }, date: { gte: since } }, select: { date: true, amount: true } })
    : [];
  const monthlySpend = Object.fromEntries(months.map((m) => [m, 0]));
  monthlySpendRows.forEach((e) => { const k = monthKey(e.date); if (k in monthlySpend) monthlySpend[k] = round2(monthlySpend[k] + num(e.amount)); });

  let cum = audiences.filter((a) => a.createdAt < since).length;
  let cumSize = audiences.filter((a) => a.createdAt < since).reduce((s, a) => s + (a.estimatedSize ?? 0), 0);
  const audienceGrowth = months.map((m) => {
    const inMonth = audiences.filter((a) => monthKey(a.createdAt) === m);
    cum += inMonth.length;
    cumSize += inMonth.reduce((s, a) => s + (a.estimatedSize ?? 0), 0);
    return { month: m, audiences: cum, reach: cumSize };
  });

  const activityRows = internal && isManager(user)
    ? await prisma.activityLog.findMany({ where: { createdAt: { gte: new Date(`${months[6]}-01T00:00:00Z`) } }, select: { createdAt: true } })
    : [];
  const monthlyActivity = months.slice(6).map((m) => ({
    month: m,
    campaignsCreated: campaigns.filter((c) => monthKey(c.createdAt) === m).length,
    actions: activityRows.filter((a) => monthKey(a.createdAt) === m).length,
  }));

  const topCampaigns = campaigns
    .map((c) => ({ id: c.id, name: c.name, status: c.status, platform: c.platform, progress: c.progress, client: c.client, ...(perCampaignMetrics.get(c.id) ?? { impressions: 0, clicks: 0, conversions: 0 }) }))
    .filter((c) => c.impressions || c.conversions)
    .sort((a, b) => b.conversions - a.conversions || b.clicks - a.clicks)
    .slice(0, 5)
    .map((c) => ({ ...c, ctr: c.impressions ? round2((c.clicks / c.impressions) * 100) : null }));

  const campaignsEnding = campaigns
    .filter((c) => c.endDate && c.endDate >= now && c.endDate <= new Date(+now + 14 * DAY) && ['ACTIVE', 'PLANNED'].includes(c.status))
    .sort((a, b) => a.endDate - b.endDate)
    .slice(0, 6)
    .map((c) => ({ kind: 'campaign', id: c.id, title: `${c.name} ends`, date: c.endDate, status: c.status }));

  const budgetAlerts = moneyCampaigns
    .map((c) => ({ id: c.id, name: c.name, ...financials(c.budget, spend.get(c.id) ?? 0, threshold) }))
    .filter((c) => c.budgetState !== 'ok')
    .sort((a, b) => b.utilization - a.utilization)
    .slice(0, 6);

  return {
    generatedAt: now,
    viewer: { role: user.role, showMoney },
    kpis: {
      totalCampaigns: campaigns.length,
      activeCampaigns: count('ACTIVE'),
      completedCampaigns: count('COMPLETED'),
      upcomingCampaigns: upcoming,
      totalClients: clientCount,
      totalAudiences: audienceCount,
      ...(showMoney ? { totalBudget, totalSpent, remainingBudget: round2(totalBudget - totalSpent), utilization: totalBudget ? round2((totalSpent / totalBudget) * 100) : 0 } : {}),
      needsAttention: attention.length,
    },
    charts: {
      performance: Object.values(perf),
      performanceSources: [...sources],
      statusDistribution: statusDist,
      platformDistribution: Object.entries(platformMap).map(([platform, count]) => ({ platform, count })).sort((a, b) => b.count - a.count),
      budgetVsSpend: byBudget.map((c) => ({ id: c.id, name: c.name, budget: num(c.budget), spent: spend.get(c.id) ?? 0 })),
      monthlySpend: Object.entries(monthlySpend).map(([month, amount]) => ({ month, amount })),
      campaignComparison: topCampaigns,
      audienceGrowth,
      monthlyActivity,
    },
    recentCampaigns: [...campaigns].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6).map((c) => ({ id: c.id, name: c.name, status: c.status, platform: c.platform, progress: c.progress, client: c.client, endDate: c.endDate })),
    upcomingDeadlines: [...upcomingTasks.map((t) => ({ kind: 'task', id: t.id, title: t.title, date: t.dueDate, status: t.status, priority: t.priority, campaign: t.campaign, assignee: t.assignee?.fullName })), ...campaignsEnding]
      .sort((a, b) => new Date(a.date) - new Date(b.date)).slice(0, 8),
    recentActivity,
    topCampaigns,
    attention,
    budgetAlerts,
    tasks: { ...Object.fromEntries(taskGroups.map((t) => [t.status, t._count])), overdue: overdueTasks },
  };
}
