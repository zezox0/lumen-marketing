import { prisma } from '../db/prisma.js';
import { campaignWhere, and } from './scope.js';
import { spendByCampaign, financials, getWarningThreshold } from './finance.js';
import { hasPerm } from '../middleware/auth.js';

const DAY = 86400000;

/**
 * Rule-based "needs attention" detection computed from real data. Used by the
 * dashboard, campaign list badges and the AI assistant's context tools.
 */
export async function campaignsNeedingAttention(user, { limit = 50 } = {}) {
  const now = new Date();
  const campaigns = await prisma.campaign.findMany({
    where: and(campaignWhere(user), { status: { in: ['ACTIVE', 'PLANNED', 'PAUSED'] } }),
    select: {
      id: true, name: true, status: true, startDate: true, endDate: true, progress: true, budget: true, budgetVisibleToClient: true,
      client: { select: { id: true, name: true } },
      _count: { select: { tasks: { where: { status: { not: 'COMPLETED' }, dueDate: { lt: now } } } } },
    },
    take: 500,
  });
  const threshold = await getWarningThreshold();
  const showMoney = hasPerm(user, 'view_budgets');
  const spend = showMoney ? await spendByCampaign(campaigns.map((c) => c.id)) : new Map();
  const out = [];
  for (const c of campaigns) {
    const reasons = [];
    let severity = 0;
    if (showMoney && (user.role !== 'CLIENT' || c.budgetVisibleToClient)) {
      const f = financials(c.budget, spend.get(c.id) ?? 0, threshold);
      if (f.budgetState === 'over') { reasons.push(`Over budget by ${Math.abs(f.remaining).toFixed(2)}`); severity += 3; }
      else if (f.budgetState === 'warning') { reasons.push(`${f.utilization}% of budget used`); severity += 1; }
    }
    if (c.status === 'ACTIVE' && c.endDate && c.endDate < now) { reasons.push('Past end date but still active'); severity += 2; }
    if (c.status === 'PLANNED' && c.startDate && c.startDate < now) { reasons.push('Start date passed but not yet active'); severity += 1; }
    if (c.status === 'ACTIVE' && c.startDate && c.endDate && c.endDate > c.startDate) {
      const elapsed = Math.min(100, Math.max(0, ((now - c.startDate) / (c.endDate - c.startDate)) * 100));
      if (elapsed - c.progress > 25) { reasons.push(`Progress ${c.progress}% vs ${Math.round(elapsed)}% of timeline elapsed`); severity += 1; }
    }
    if (c.endDate && c.endDate > now && c.endDate - now < 7 * DAY && c.progress < 70 && c.status === 'ACTIVE') {
      reasons.push(`Ends in ${Math.ceil((c.endDate - now) / DAY)} days at ${c.progress}% progress`); severity += 2;
    }
    if (c._count.tasks > 0) { reasons.push(`${c._count.tasks} overdue task${c._count.tasks > 1 ? 's' : ''}`); severity += 1; }
    if (reasons.length) out.push({ id: c.id, name: c.name, status: c.status, client: c.client, endDate: c.endDate, progress: c.progress, reasons, severity });
  }
  return out.sort((a, b) => b.severity - a.severity).slice(0, limit);
}
