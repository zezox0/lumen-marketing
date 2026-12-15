import { prisma } from '../db/prisma.js';
import { tenant } from '../db/tenant.js';
import { num, round2 } from '../utils/query.js';
import { canSeeCampaignBudget, isManager } from './scope.js';

/** Actual spending is always derived from recorded expenses (single source of truth). */
export async function spendByCampaign(campaignIds) {
  if (!campaignIds.length) return new Map();
  const rows = await prisma.expense.groupBy({ by: ['campaignId'], where: { campaignId: { in: campaignIds } }, _sum: { amount: true } });
  return new Map(rows.map((r) => [r.campaignId, num(r._sum.amount)]));
}

export async function getWarningThreshold() {
  const s = await prisma.companySettings.findUnique({ where: { id: tenant.companyId() }, select: { budgetWarningThreshold: true } });
  return s?.budgetWarningThreshold ?? 80;
}

export function financials(budget, spent, threshold = 80) {
  const b = num(budget);
  const s = round2(spent ?? 0);
  const utilization = b > 0 ? round2((s / b) * 100) : s > 0 ? 100 : 0;
  return {
    budget: b,
    spent: s,
    remaining: round2(b - s),
    utilization,
    budgetState: s > b && b >= 0 && s > 0 ? 'over' : utilization >= threshold ? 'warning' : 'ok',
  };
}

const PRIVATE_FOR_CLIENT = ['notes', 'createdById', 'createdBy', 'teamId', 'team', 'assignments', 'externalId', 'externalSource'];

/** Strips fields a given viewer must not see, and adds computed finance values when allowed. */
export function presentCampaign(c, user, spent = 0, threshold = 80) {
  const out = { ...c };
  if (canSeeCampaignBudget(user, c)) Object.assign(out, financials(c.budget, spent, threshold));
  else {
    delete out.budget;
    out.budgetHidden = true;
  }
  if (out.budget !== undefined) out.budget = num(out.budget);
  if (user.role === 'CLIENT') for (const k of PRIVATE_FOR_CLIENT) delete out[k];
  if (out.assignments) {
    out.assignees = out.assignments.map((a) => ({ ...a.user, role: a.role }));
    delete out.assignments;
  }
  if (out.audiences) out.audiences = out.audiences.map((a) => a.audience ?? a);
  if (!isManager(user)) delete out.clientVisible;
  return out;
}

export const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);
