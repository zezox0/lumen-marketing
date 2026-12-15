/**
 * Row-level data scoping. EVERY read of tenant data (API, search, exports,
 * reports, AI context) goes through these helpers so that the same rules apply
 * everywhere:
 *   ADMIN / MANAGER → all records (subject to permissions)
 *   EMPLOYEE        → campaigns they are assigned to directly or via a team
 *   CLIENT          → their own client's campaigns flagged clientVisible
 */
import { hasPerm } from '../middleware/auth.js';

const NONE = { id: -1 };
export const isManager = (u) => u.role === 'ADMIN' || u.role === 'MANAGER';

function campaignWhereRule(u) {
  if (!hasPerm(u, 'view_campaigns')) return NONE;
  if (isManager(u)) return {};
  if (u.role === 'CLIENT') return u.clientId ? { clientId: u.clientId, clientVisible: true } : NONE;
  return {
    OR: [{ assignments: { some: { userId: u.id } } }, { team: { members: { some: { userId: u.id } } } }],
  };
}

function audienceWhereRule(u) {
  if (u.role === 'CLIENT' || !hasPerm(u, 'view_audiences')) return NONE;
  if (isManager(u)) return {};
  return { campaigns: { some: { campaign: campaignWhere(u) } } };
}

function clientWhereRule(u) {
  if (u.role === 'CLIENT') return u.clientId ? { id: u.clientId } : NONE;
  if (!hasPerm(u, 'view_clients')) return NONE;
  if (isManager(u)) return {};
  return { campaigns: { some: campaignWhere(u) } };
}

function taskWhereRule(u) {
  if (u.role === 'CLIENT') return NONE;
  if (isManager(u)) return {};
  const or = [{ assigneeId: u.id }];
  if (hasPerm(u, 'manage_tasks')) or.push({ campaign: campaignWhere(u) });
  return { OR: or };
}

function expenseWhereRule(u) {
  if (!hasPerm(u, 'view_budgets')) return NONE;
  if (isManager(u)) return {};
  if (u.role === 'CLIENT') return { campaign: { ...campaignWhere(u), budgetVisibleToClient: true } };
  return { campaign: campaignWhere(u) };
}

function contentWhereRule(u) {
  if (isManager(u)) return {};
  if (u.role === 'CLIENT') {
    return { status: { in: ['APPROVED', 'PUBLISHED'] }, campaign: campaignWhere(u) };
  }
  return { OR: [{ assigneeId: u.id }, { campaign: campaignWhere(u) }] };
}

function eventWhereRule(u) {
  if (isManager(u)) return {};
  return { OR: [{ campaignId: null, createdById: u.id }, { campaign: campaignWhere(u) }] };
}

function userWhereRule(u) {
  if (isManager(u) || hasPerm(u, 'manage_employees')) return { role: { key: { not: 'CLIENT' } } };
  return { id: u.id };
}

/** Clients may only see budget numbers on campaigns explicitly shared with them. */
/**
 * Every rule also pins the user's company. The tenant layer already filters top-level queries,
 * but these rules are also used inside relation filters (e.g. metrics "where campaign matches"),
 * which reach tables without their own companyId column.
 */
const inCompany = (rule) => (u) => {
  const w = rule(u);
  return w === NONE ? NONE : { companyId: u.companyId, ...w };
};
export const campaignWhere = inCompany(campaignWhereRule);
export const audienceWhere = inCompany(audienceWhereRule);
export const clientWhere = inCompany(clientWhereRule);
export const taskWhere = inCompany(taskWhereRule);
export const expenseWhere = inCompany(expenseWhereRule);
export const contentWhere = inCompany(contentWhereRule);
export const eventWhere = inCompany(eventWhereRule);
export const userWhere = inCompany(userWhereRule);

export const canSeeCampaignBudget = (u, campaign) =>
  hasPerm(u, 'view_budgets') && (u.role !== 'CLIENT' || campaign.budgetVisibleToClient);

export const and = (...wheres) => ({ AND: wheres.filter((w) => w && Object.keys(w).length) });
