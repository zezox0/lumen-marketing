import { Router } from 'express';
import { prisma } from '../../db/prisma.js';
import { buildDashboard } from '../../services/dashboard.js';
import { campaignWhere, and, canSeeCampaignBudget } from '../../services/scope.js';
import { requirePermission } from '../../middleware/auth.js';
import { intOrUndef, num, round2 } from '../../utils/query.js';

const r = Router();

r.get('/dashboard', async (req, res) => {
  res.json(await buildDashboard(req.user));
});

/**
 * Performance analytics over campaign_metrics. Every series is split by data
 * source so verified API numbers are never blended invisibly with manual input.
 */
r.get('/performance', requirePermission('view_reports'), async (req, res) => {
  const from = req.query.from ? new Date(req.query.from) : new Date(Date.now() - 90 * 86400000);
  const to = req.query.to ? new Date(req.query.to) : new Date();
  const cw = [campaignWhere(req.user)];
  if (intOrUndef(req.query.campaignId)) cw.push({ id: intOrUndef(req.query.campaignId) });
  if (intOrUndef(req.query.clientId)) cw.push({ clientId: intOrUndef(req.query.clientId) });
  if (req.query.platform) cw.push({ platform: { in: String(req.query.platform).split(',') } });
  const campaigns = await prisma.campaign.findMany({ where: and(...cw), select: { id: true, name: true, platform: true, budgetVisibleToClient: true } });
  const ids = campaigns.map((c) => c.id);
  const sourceFilter = req.query.source ? { source: { in: String(req.query.source).split(',') } } : {};
  const metrics = await prisma.campaignMetric.findMany({ where: { campaignId: { in: ids }, date: { gte: from, lte: to }, ...sourceFilter }, orderBy: { date: 'asc' } });
  const moneyOk = new Set(campaigns.filter((c) => canSeeCampaignBudget(req.user, c)).map((c) => c.id));
  const byId = new Map(campaigns.map((c) => [c.id, c]));

  const blank = () => ({ impressions: 0, reach: 0, clicks: 0, conversions: 0, leads: 0, engagement: 0, spend: 0, revenue: 0 });
  const add = (t, m) => {
    for (const k of ['impressions', 'reach', 'clicks', 'conversions', 'leads', 'engagement']) t[k] += m[k];
    if (moneyOk.has(m.campaignId)) { t.spend = round2(t.spend + num(m.spend)); t.revenue = round2(t.revenue + num(m.revenue)); }
  };
  const totals = blank();
  const series = new Map();
  const bySource = {};
  const byPlatform = {};
  const byCampaign = new Map();
  for (const m of metrics) {
    add(totals, m);
    const day = m.date.toISOString().slice(0, 10);
    const s = series.get(day) ?? { date: day, ...blank() };
    add(s, m);
    series.set(day, s);
    add((bySource[m.source] ??= blank()), m);
    add((byPlatform[byId.get(m.campaignId).platform] ??= blank()), m);
    const bc = byCampaign.get(m.campaignId) ?? { id: m.campaignId, name: byId.get(m.campaignId).name, ...blank() };
    add(bc, m);
    byCampaign.set(m.campaignId, bc);
  }
  const ratios = (t) => ({
    ...t,
    ctr: t.impressions ? round2((t.clicks / t.impressions) * 100) : null,
    conversionRate: t.clicks ? round2((t.conversions / t.clicks) * 100) : null,
    cpc: t.clicks && t.spend ? round2(t.spend / t.clicks) : null,
    cpa: t.conversions && t.spend ? round2(t.spend / t.conversions) : null,
  });
  res.json({
    from, to,
    hasData: metrics.length > 0,
    totals: ratios(totals),
    series: [...series.values()],
    bySource: Object.entries(bySource).map(([source, t]) => ({ source, verified: !['MANUAL', 'IMPORTED'].includes(source), ...ratios(t) })),
    byPlatform: Object.entries(byPlatform).map(([platform, t]) => ({ platform, ...ratios(t) })),
    byCampaign: [...byCampaign.values()].map(ratios).sort((a, b) => b.conversions - a.conversions),
  });
});

export default r;
