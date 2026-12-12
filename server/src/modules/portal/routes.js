import { Router } from 'express';
import { prisma } from '../../db/prisma.js';
import { requireRole } from '../../middleware/auth.js';
import { campaignWhere, contentWhere } from '../../services/scope.js';
import { spendByCampaign, financials, getWarningThreshold } from '../../services/finance.js';

/** Restricted client workspace: only their own, explicitly shared data. */
const r = Router();
r.use(requireRole('CLIENT'));

r.get('/overview', async (req, res) => {
  const u = req.user;
  const campaigns = await prisma.campaign.findMany({
    where: campaignWhere(u),
    select: { id: true, name: true, status: true, type: true, platform: true, objective: true, startDate: true, endDate: true, progress: true, budget: true, budgetVisibleToClient: true },
    orderBy: { startDate: 'desc' },
  });
  const shared = campaigns.filter((c) => c.budgetVisibleToClient);
  const [spend, threshold, content, reports, client] = await Promise.all([
    spendByCampaign(shared.map((c) => c.id)),
    getWarningThreshold(),
    prisma.marketingContent.findMany({ where: contentWhere(u), orderBy: { publishDate: 'desc' }, take: 12, select: { id: true, title: true, type: true, status: true, platform: true, publishDate: true, caption: true, campaign: { select: { id: true, name: true } } } }),
    prisma.report.findMany({ where: { clientId: u.clientId ?? -1, clientVisible: true }, orderBy: { createdAt: 'desc' }, select: { id: true, title: true, type: true, summary: true, createdAt: true } }),
    prisma.client.findUnique({ where: { id: u.clientId ?? -1 }, select: { id: true, name: true, companyName: true } }),
  ]);
  res.json({
    client,
    campaigns: campaigns.map(({ budget, budgetVisibleToClient, ...c }) => ({ ...c, ...(budgetVisibleToClient ? financials(budget, spend.get(c.id) ?? 0, threshold) : { budgetHidden: true }) })),
    content,
    reports,
  });
});

export default r;
