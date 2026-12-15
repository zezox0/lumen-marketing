/**
 * Declarative export & import definitions. The generic exporter/importer in
 * services/io/importer.js and modules/io use these, so adding a new entity is
 * a matter of describing its columns here.
 */
import { prisma } from '../../db/prisma.js';
import { formatEmployeeNo } from '../company.js';
import { campaignWhere, audienceWhere, clientWhere, taskWhere, expenseWhere, userWhere, and, isManager, canSeeCampaignBudget } from '../scope.js';
import { spendByCampaign, financials, getWarningThreshold } from '../finance.js';
import { buildCampaignFilter } from '../../modules/campaigns/controller.js';
import { CAMPAIGN_TYPES, CAMPAIGN_STATUSES, PLATFORMS } from '../../modules/campaigns/schema.js';
import { SEGMENTS } from '../../modules/audiences/controller.js';
import { CLIENT_STATUSES } from '../../modules/clients/controller.js';
import { TASK_STATUSES, PRIORITIES } from '../../modules/tasks/controller.js';
import { EXPENSE_CATEGORIES } from '../../modules/budget/controller.js';
import { num } from '../../utils/query.js';
import { hasPerm } from '../../middleware/auth.js';

// ── Exports ─────────────────────────────────────────────────────────────────

export const EXPORTS = {
  campaigns: {
    sheet: 'Campaigns',
    permission: 'view_campaigns',
    async load(user, q) {
      const cs = await prisma.campaign.findMany({
        where: buildCampaignFilter(user, q), orderBy: { startDate: 'desc' }, take: 10000,
        include: { client: { select: { name: true } }, team: { select: { name: true } }, assignments: { include: { user: { select: { fullName: true } } } } },
      });
      const [spend, t] = await Promise.all([spendByCampaign(cs.map((c) => c.id)), getWarningThreshold()]);
      return cs.map((c) => {
        const money = canSeeCampaignBudget(user, c);
        const f = money ? financials(c.budget, spend.get(c.id) ?? 0, t) : {};
        return { id: c.id, name: c.name, type: c.type, status: c.status, platform: c.platform, client: c.client?.name, objective: c.objective, startDate: c.startDate, endDate: c.endDate, budget: money ? f.budget : null, spent: money ? f.spent : null, remaining: money ? f.remaining : null, progress: c.progress, team: user.role === 'CLIENT' ? null : c.team?.name, assignees: user.role === 'CLIENT' ? null : c.assignments.map((a) => a.user.fullName).join(', '), createdAt: c.createdAt };
      });
    },
    columns: [
      { key: 'id', label: 'ID', format: 'number' }, { key: 'name', label: 'Campaign' }, { key: 'type', label: 'Type', format: 'enum' },
      { key: 'status', label: 'Status', format: 'enum' }, { key: 'platform', label: 'Platform', format: 'enum' }, { key: 'client', label: 'Client' },
      { key: 'objective', label: 'Objective' }, { key: 'startDate', label: 'Start date', format: 'date' }, { key: 'endDate', label: 'End date', format: 'date' },
      { key: 'budget', label: 'Budget', format: 'currency' }, { key: 'spent', label: 'Spent', format: 'currency' }, { key: 'remaining', label: 'Remaining', format: 'currency' },
      { key: 'progress', label: 'Progress', format: 'percent' }, { key: 'team', label: 'Team' }, { key: 'assignees', label: 'Assigned employees' },
      { key: 'createdAt', label: 'Created', format: 'date' },
    ],
  },
  audiences: {
    sheet: 'Audiences',
    permission: 'view_audiences',
    async load(user) {
      const rows = await prisma.audience.findMany({ where: audienceWhere(user), include: { client: { select: { name: true } }, _count: { select: { campaigns: true } } }, orderBy: { name: 'asc' } });
      return rows.map((a) => ({ ...a, client: a.client?.name, campaigns: a._count.campaigns }));
    },
    columns: [
      { key: 'id', label: 'ID', format: 'number' }, { key: 'name', label: 'Audience' }, { key: 'segmentType', label: 'Segment', format: 'enum' },
      { key: 'platform', label: 'Platform', format: 'enum' }, { key: 'ageMin', label: 'Age min', format: 'number' }, { key: 'ageMax', label: 'Age max', format: 'number' },
      { key: 'location', label: 'Location' }, { key: 'interests', label: 'Interests' }, { key: 'behaviors', label: 'Behaviors' },
      { key: 'customerCategory', label: 'Customer category' }, { key: 'estimatedSize', label: 'Estimated size', format: 'number' },
      { key: 'client', label: 'Client' }, { key: 'campaigns', label: 'Campaigns', format: 'number' }, { key: 'createdAt', label: 'Created', format: 'date' },
    ],
  },
  clients: {
    sheet: 'Clients',
    permission: 'view_clients',
    async load(user) {
      const rows = await prisma.client.findMany({ where: clientWhere(user), include: { _count: { select: { campaigns: true } } }, orderBy: { name: 'asc' } });
      return rows.map((c) => ({ ...c, campaigns: c._count.campaigns }));
    },
    columns: [
      { key: 'id', label: 'ID', format: 'number' }, { key: 'name', label: 'Client' }, { key: 'companyName', label: 'Company' }, { key: 'email', label: 'Email' },
      { key: 'phone', label: 'Phone' }, { key: 'industry', label: 'Industry' }, { key: 'website', label: 'Website' }, { key: 'address', label: 'Address' },
      { key: 'status', label: 'Status', format: 'enum' }, { key: 'campaigns', label: 'Campaigns', format: 'number' }, { key: 'createdAt', label: 'Created', format: 'date' },
    ],
  },
  employees: {
    sheet: 'Employees',
    permission: 'manage_employees',
    async load(user) {
      const rows = await prisma.user.findMany({ where: userWhere(user), include: { role: true, teamMemberships: { include: { team: true } } }, orderBy: { fullName: 'asc' } });
      return rows.map((u) => ({ staffNo: formatEmployeeNo(u.employeeNo) ?? '', fullName: u.fullName, email: u.email, username: u.username, phone: u.phone, jobTitle: u.jobTitle, department: u.department, role: u.role.key, isActive: u.isActive, teams: u.teamMemberships.map((m) => m.team.name).join(', '), joinedAt: u.joinedAt, lastLoginAt: u.lastLoginAt }));
    },
    columns: [
      { key: 'staffNo', label: 'Staff no.' }, { key: 'fullName', label: 'Full name' }, { key: 'email', label: 'Email' }, { key: 'username', label: 'Username' },
      { key: 'phone', label: 'Phone' }, { key: 'jobTitle', label: 'Job title' }, { key: 'department', label: 'Department' }, { key: 'role', label: 'Role', format: 'enum' },
      { key: 'isActive', label: 'Active', format: 'bool' }, { key: 'teams', label: 'Teams' }, { key: 'joinedAt', label: 'Joined', format: 'date' }, { key: 'lastLoginAt', label: 'Last login', format: 'datetime' },
    ],
  },
  tasks: {
    sheet: 'Tasks',
    staffOnly: true,
    async load(user) {
      const rows = await prisma.task.findMany({ where: taskWhere(user), include: { campaign: { select: { name: true } }, client: { select: { name: true } }, assignee: { select: { fullName: true } } }, orderBy: { dueDate: 'asc' } });
      return rows.map((t) => ({ ...t, campaign: t.campaign?.name, client: t.client?.name, assignee: t.assignee?.fullName, overdue: t.status !== 'COMPLETED' && t.dueDate && t.dueDate < new Date() }));
    },
    columns: [
      { key: 'id', label: 'ID', format: 'number' }, { key: 'title', label: 'Task' }, { key: 'campaign', label: 'Campaign' }, { key: 'client', label: 'Client' },
      { key: 'assignee', label: 'Assignee' }, { key: 'priority', label: 'Priority', format: 'enum' }, { key: 'status', label: 'Status', format: 'enum' },
      { key: 'dueDate', label: 'Due date', format: 'date' }, { key: 'overdue', label: 'Overdue', format: 'bool' }, { key: 'createdAt', label: 'Created', format: 'date' },
    ],
  },
  budgets: {
    sheet: 'Budgets',
    permission: 'view_budgets',
    async load(user) {
      const cs = (await prisma.campaign.findMany({ where: campaignWhere(user), include: { client: { select: { name: true } } } })).filter((c) => canSeeCampaignBudget(user, c));
      const [spend, t] = await Promise.all([spendByCampaign(cs.map((c) => c.id)), getWarningThreshold()]);
      return cs.map((c) => ({ name: c.name, client: c.client?.name, status: c.status, ...financials(c.budget, spend.get(c.id) ?? 0, t) }));
    },
    columns: [
      { key: 'name', label: 'Campaign' }, { key: 'client', label: 'Client' }, { key: 'status', label: 'Status', format: 'enum' },
      { key: 'budget', label: 'Budget', format: 'currency' }, { key: 'spent', label: 'Spent', format: 'currency' }, { key: 'remaining', label: 'Remaining', format: 'currency' },
      { key: 'utilization', label: 'Utilization', format: 'percent' }, { key: 'budgetState', label: 'State', format: 'enum' },
    ],
  },
  expenses: {
    sheet: 'Expenses',
    permission: 'view_budgets',
    async load(user) {
      const rows = await prisma.expense.findMany({ where: expenseWhere(user), include: { campaign: { select: { name: true } } }, orderBy: { date: 'desc' } });
      return rows.map((e) => ({ ...e, amount: num(e.amount), campaign: e.campaign.name }));
    },
    columns: [
      { key: 'id', label: 'ID', format: 'number' }, { key: 'date', label: 'Date', format: 'date' }, { key: 'campaign', label: 'Campaign' },
      { key: 'category', label: 'Category', format: 'enum' }, { key: 'vendor', label: 'Vendor' }, { key: 'description', label: 'Description' },
      { key: 'amount', label: 'Amount', format: 'currency' }, { key: 'notes', label: 'Notes' },
    ],
  },
};

// ── Imports ─────────────────────────────────────────────────────────────────

const campaignByName = async (user, name) =>
  prisma.campaign.findFirst({ where: and(campaignWhere(user), { name }), select: { id: true, clientId: true } });
const clientByName = async (_user, name) => prisma.client.findFirst({ where: { OR: [{ name }, { companyName: name }] }, select: { id: true } });
const userByEmail = async (_user, email) => prisma.user.findFirst({ where: { email: email.toLowerCase(), isActive: true, role: { key: { not: 'CLIENT' } } }, select: { id: true } });

export const IMPORTS = {
  campaigns: {
    permission: 'create_campaigns',
    fields: [
      { key: 'name', label: 'Campaign name', required: true, type: 'string', max: 160, aliases: ['campaign', 'name', 'title'] },
      { key: 'description', label: 'Description', type: 'string', max: 10000 },
      { key: 'type', label: 'Type', type: 'enum', values: CAMPAIGN_TYPES, default: 'OTHER', synonyms: { SOCIAL: 'SOCIAL_MEDIA', PAID: 'PAID_ADVERTISING', ADS: 'PAID_ADVERTISING', LAUNCH: 'PRODUCT_LAUNCH', EVENT: 'EVENTS' } },
      { key: 'status', label: 'Status', type: 'enum', values: CAMPAIGN_STATUSES, default: 'DRAFT' },
      { key: 'platform', label: 'Platform', type: 'enum', values: PLATFORMS, default: 'OTHER', synonyms: { META: 'FACEBOOK', 'GOOGLE_ADS': 'GOOGLE', TWITTER: 'X', IG: 'INSTAGRAM', FB: 'FACEBOOK' } },
      { key: 'objective', label: 'Objective', type: 'string', max: 255 },
      { key: 'client', label: 'Client (name)', type: 'ref', resolve: clientByName, target: 'clientId', aliases: ['client', 'client name'] },
      { key: 'startDate', label: 'Start date', type: 'date', aliases: ['start'] },
      { key: 'endDate', label: 'End date', type: 'date', aliases: ['end'] },
      { key: 'budget', label: 'Budget', type: 'money', default: 0 },
      { key: 'progress', label: 'Progress %', type: 'int', min: 0, max: 100, default: 0 },
      { key: 'expectedResults', label: 'Expected results', type: 'string', max: 5000 },
      { key: 'notes', label: 'Notes', type: 'string', max: 10000 },
    ],
    check: (d) => (d.startDate && d.endDate && d.endDate < d.startDate ? 'End date is before start date' : null),
    duplicateKey: (d) => d.name.toLowerCase(),
    async existingKeys(user, rows) {
      const names = rows.map((r) => r.name).filter(Boolean);
      const found = await prisma.campaign.findMany({ where: and(campaignWhere(user), { name: { in: names } }), select: { name: true } });
      return new Set(found.map((f) => f.name.toLowerCase()));
    },
    async create(user, d) {
      if (!hasPerm(user, 'manage_budgets')) d.budget = 0;
      return prisma.campaign.create({ data: { ...d, createdById: user.id, ...(isManager(user) ? {} : { assignments: { create: [{ userId: user.id }] } }) } });
    },
  },
  audiences: {
    permission: 'manage_audiences',
    fields: [
      { key: 'name', label: 'Audience name', required: true, type: 'string', max: 160, aliases: ['audience', 'name', 'segment name'] },
      { key: 'description', label: 'Description', type: 'string', max: 5000 },
      { key: 'segmentType', label: 'Segment type', type: 'enum', values: SEGMENTS, default: 'CUSTOM', aliases: ['segment', 'type'], synonyms: { POTENTIAL_CUSTOMERS: 'POTENTIAL', EXISTING_CUSTOMERS: 'EXISTING', RETURNING_CUSTOMERS: 'RETURNING', HIGH_VALUE_CUSTOMERS: 'HIGH_VALUE', FOLLOWERS: 'SOCIAL_FOLLOWERS', VISITORS: 'WEBSITE_VISITORS' } },
      { key: 'ageMin', label: 'Age min', type: 'int', min: 0, max: 120 },
      { key: 'ageMax', label: 'Age max', type: 'int', min: 0, max: 120 },
      { key: 'location', label: 'Location', type: 'string', max: 255, aliases: ['geo', 'country', 'region'] },
      { key: 'interests', label: 'Interests', type: 'string', max: 5000 },
      { key: 'behaviors', label: 'Behaviors', type: 'string', max: 5000 },
      { key: 'customerCategory', label: 'Customer category', type: 'string', max: 128, aliases: ['category'] },
      { key: 'platform', label: 'Platform', type: 'enum', values: PLATFORMS, synonyms: { META: 'FACEBOOK', TWITTER: 'X' } },
      { key: 'estimatedSize', label: 'Estimated size', type: 'int', min: 0, aliases: ['size', 'audience size'] },
      { key: 'client', label: 'Client (name)', type: 'ref', resolve: clientByName, target: 'clientId' },
      { key: 'notes', label: 'Notes', type: 'string', max: 5000 },
    ],
    check: (d) => (d.ageMin != null && d.ageMax != null && d.ageMax < d.ageMin ? 'Age max is below age min' : null),
    duplicateKey: (d) => d.name.toLowerCase(),
    async existingKeys(_u, rows) {
      const found = await prisma.audience.findMany({ where: { name: { in: rows.map((r) => r.name).filter(Boolean) } }, select: { name: true } });
      return new Set(found.map((f) => f.name.toLowerCase()));
    },
    create: (_u, d) => prisma.audience.create({ data: d }),
  },
  clients: {
    permission: 'manage_clients',
    fields: [
      { key: 'name', label: 'Client name', required: true, type: 'string', max: 128, aliases: ['client', 'name', 'contact'] },
      { key: 'companyName', label: 'Company', type: 'string', max: 160, aliases: ['company', 'organization'] },
      { key: 'email', label: 'Email', type: 'email' },
      { key: 'phone', label: 'Phone', type: 'string', max: 32 },
      { key: 'industry', label: 'Industry', type: 'string', max: 96 },
      { key: 'address', label: 'Address', type: 'string', max: 255 },
      { key: 'website', label: 'Website', type: 'url' },
      { key: 'status', label: 'Status', type: 'enum', values: CLIENT_STATUSES, default: 'ACTIVE' },
      { key: 'notes', label: 'Notes', type: 'string', max: 10000 },
    ],
    duplicateKey: (d) => (d.email ? `e:${d.email.toLowerCase()}` : `n:${d.name.toLowerCase()}`),
    async existingKeys(_u, rows) {
      const emails = rows.map((r) => r.email).filter(Boolean);
      const names = rows.map((r) => r.name).filter(Boolean);
      const found = await prisma.client.findMany({ where: { OR: [{ email: { in: emails } }, { name: { in: names } }] }, select: { email: true, name: true } });
      const s = new Set();
      found.forEach((f) => { if (f.email) s.add(`e:${f.email.toLowerCase()}`); s.add(`n:${f.name.toLowerCase()}`); });
      return s;
    },
    create: (_u, d) => prisma.client.create({ data: d }),
  },
  tasks: {
    permission: 'manage_tasks',
    fields: [
      { key: 'title', label: 'Task name', required: true, type: 'string', max: 200, aliases: ['task', 'title', 'name'] },
      { key: 'description', label: 'Description', type: 'string', max: 10000 },
      { key: 'campaign', label: 'Campaign (name)', type: 'ref', resolve: campaignByName, target: 'campaignId' },
      { key: 'assignee', label: 'Assignee (email)', type: 'ref', resolve: userByEmail, target: 'assigneeId', aliases: ['assignee', 'assigned to', 'owner', 'email'] },
      { key: 'priority', label: 'Priority', type: 'enum', values: PRIORITIES, default: 'MEDIUM' },
      { key: 'status', label: 'Status', type: 'enum', values: TASK_STATUSES, default: 'TODO', synonyms: { TO_DO: 'TODO', DONE: 'COMPLETED', REVIEW: 'IN_REVIEW', DOING: 'IN_PROGRESS' } },
      { key: 'dueDate', label: 'Due date', type: 'date', aliases: ['due', 'deadline'] },
    ],
    duplicateKey: (d) => `${d.title.toLowerCase()}|${d.campaignId ?? ''}`,
    async existingKeys(user, rows) {
      const found = await prisma.task.findMany({ where: and(taskWhere(user), { title: { in: rows.map((r) => r.title).filter(Boolean) } }), select: { title: true, campaignId: true } });
      return new Set(found.map((f) => `${f.title.toLowerCase()}|${f.campaignId ?? ''}`));
    },
    async create(user, d) {
      return prisma.task.create({ data: { ...d, createdById: user.id, completedAt: d.status === 'COMPLETED' ? new Date() : null } });
    },
  },
  expenses: {
    permission: 'manage_budgets',
    fields: [
      { key: 'campaign', label: 'Campaign (name)', required: true, type: 'ref', resolve: campaignByName, target: 'campaignId' },
      { key: 'amount', label: 'Amount', required: true, type: 'money', positive: true, aliases: ['cost', 'value', 'total'] },
      { key: 'date', label: 'Date', required: true, type: 'date', aliases: ['expense date', 'paid on'] },
      { key: 'category', label: 'Category', type: 'enum', values: EXPENSE_CATEGORIES, default: 'OTHER', synonyms: { ADS: 'ADVERTISING', CONTENT: 'CONTENT_PRODUCTION', PRODUCTION: 'CONTENT_PRODUCTION', FEES: 'AGENCY_FEES', TOOLS: 'SOFTWARE' } },
      { key: 'vendor', label: 'Vendor', type: 'string', max: 160, aliases: ['supplier', 'payee'] },
      { key: 'description', label: 'Description', type: 'string', max: 255 },
      { key: 'notes', label: 'Notes', type: 'string', max: 5000 },
    ],
    duplicateKey: (d) => `${d.campaignId}|${d.date?.toISOString().slice(0, 10)}|${d.amount}|${(d.vendor ?? '').toLowerCase()}`,
    async existingKeys(user, rows) {
      const ids = [...new Set(rows.map((r) => r.campaignId).filter(Boolean))];
      const found = await prisma.expense.findMany({ where: and(expenseWhere(user), { campaignId: { in: ids } }), select: { campaignId: true, date: true, amount: true, vendor: true } });
      return new Set(found.map((f) => `${f.campaignId}|${f.date.toISOString().slice(0, 10)}|${num(f.amount)}|${(f.vendor ?? '').toLowerCase()}`));
    },
    create: (user, d) => prisma.expense.create({ data: { ...d, createdById: user.id } }),
  },
};
