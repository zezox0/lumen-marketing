import { z } from 'zod';
import { tenant } from '../../db/tenant.js';
import { prisma } from '../../db/prisma.js';
import { parseBody, parsePatch, toInt, notFound, badRequest } from '../../utils/http.js';
import { listParams, paged, enumFilter, intOrUndef, zOptStr, num, round2 } from '../../utils/query.js';
import { logActivity, notify } from '../../utils/activity.js';
import { expenseWhere, campaignWhere, and } from '../../services/scope.js';
import { spendByCampaign, financials, getWarningThreshold } from '../../services/finance.js';
import { removeStored, sendStored } from '../../middleware/upload.js';
import { env } from '../../config/env.js';
import { mailConfigured, sendMail } from '../../services/mail/mailer.js';
import { budgetAlertEmail } from '../../services/mail/templates.js';

export const EXPENSE_CATEGORIES = ['ADVERTISING', 'CONTENT_PRODUCTION', 'INFLUENCER', 'SOFTWARE', 'EVENTS', 'PRINTING', 'AGENCY_FEES', 'TRAVEL', 'OTHER'];

export const expenseSchema = z.object({
  campaignId: z.coerce.number().int().positive({ message: 'Campaign is required' }),
  category: z.enum(EXPENSE_CATEGORIES).default('OTHER'),
  amount: z.coerce.number({ message: 'Amount must be a number' }).finite().positive('Amount must be greater than 0').max(1e11).transform((n) => Math.round(n * 100) / 100),
  date: z.coerce.date({ message: 'Invalid date' }),
  vendor: zOptStr(160),
  description: zOptStr(255),
  notes: zOptStr(5000),
});

const include = { campaign: { select: { id: true, name: true, budget: true } }, createdBy: { select: { id: true, fullName: true } } };

function filter(user, q) {
  const w = [expenseWhere(user)];
  if (intOrUndef(q.campaignId)) w.push({ campaignId: intOrUndef(q.campaignId) });
  if (intOrUndef(q.clientId)) w.push({ campaign: { clientId: intOrUndef(q.clientId) } });
  const cat = enumFilter(q.category, EXPENSE_CATEGORIES);
  if (cat) w.push({ category: cat });
  if (q.from) w.push({ date: { gte: new Date(q.from) } });
  if (q.to) w.push({ date: { lte: new Date(q.to) } });
  if (q.search) {
    const s = String(q.search).slice(0, 100);
    w.push({ OR: [{ vendor: { contains: s } }, { description: { contains: s } }, { campaign: { name: { contains: s } } }] });
  }
  return and(...w);
}

export async function list(req, res) {
  const p = listParams(req.query, { sortable: ['date', 'amount', 'category', 'createdAt'], defaultSort: 'date' });
  const where = filter(req.user, req.query);
  const [items, total, sum] = await Promise.all([
    prisma.expense.findMany({ where, skip: p.skip, take: p.take, orderBy: [p.orderBy, { id: 'desc' }], include }),
    prisma.expense.count({ where }),
    prisma.expense.aggregate({ where, _sum: { amount: true } }),
  ]);
  res.json({
    ...paged(items.map((e) => ({ ...e, amount: num(e.amount), campaign: { ...e.campaign, budget: num(e.campaign.budget) }, hasReceipt: !!e.receiptStoredName, receiptStoredName: undefined })), total, p),
    filteredTotal: num(sum._sum.amount),
  });
}

async function assertCampaign(user, campaignId) {
  const c = await prisma.campaign.findFirst({ where: and(campaignWhere(user), { id: campaignId }), select: { id: true, name: true, budget: true, createdById: true } });
  if (!c) throw badRequest('Campaign not accessible', { fields: { campaignId: 'Unknown campaign' } });
  return c;
}

/** After any expense change, warn managers once a campaign crosses the threshold or goes over. */
async function checkBudgetAlert(req, campaign, prevSpent) {
  const threshold = await getWarningThreshold();
  const spent = (await spendByCampaign([campaign.id])).get(campaign.id) ?? 0;
  const before = financials(campaign.budget, prevSpent, threshold).budgetState;
  const after = financials(campaign.budget, spent, threshold);
  if (after.budgetState !== 'ok' && after.budgetState !== before) {
    const managers = await prisma.user.findMany({ where: { isActive: true, role: { key: { in: ['ADMIN', 'MANAGER'] } } }, select: { id: true, email: true, fullName: true, language: true } });
    await notify(managers.map((m) => m.id), {
      type: 'budget',
      title: after.budgetState === 'over' ? 'Campaign over budget' : 'Budget warning',
      body: `"${campaign.name}" has used ${after.utilization}% of its budget`,
      link: `/campaigns/${campaign.id}?tab=budget`,
    });
    emailBudgetAlert(managers, campaign, after); // fire-and-forget: never slows or fails the expense request
  }
}

// RFC 2606 / 6761 reserved domains can never receive mail (demo and test accounts use them): don't try.
const RESERVED_MAIL = /@(?:[^@]+\.)?(?:example\.(?:com|net|org)|example|test|invalid|localhost)$/i;

/** Emails each manager in their own language. Failures are logged, never thrown. */
function emailBudgetAlert(managers, campaign, f) {
  if (!mailConfigured()) return;
  (async () => {
    const s = await prisma.companySettings.findUnique({ where: { id: tenant.companyId() }, select: { companyName: true, currency: true } }).catch(() => null);
    const link = `${env.CLIENT_URL}/campaigns/${campaign.id}?tab=budget`;
    for (const m of managers.filter((x) => x.email && !RESERVED_MAIL.test(x.email))) {
      const mail = budgetAlertEmail({ name: m.fullName, campaign: campaign.name, state: f.budgetState, utilization: f.utilization, budget: f.budget, spent: f.spent, remaining: f.remaining, currency: s?.currency ?? 'USD', link, appName: s?.companyName || 'Lumen', lang: m.language });
      await sendMail({ to: m.email, ...mail }).catch((err) => console.error(`[mail] budget alert to user ${m.id} failed: ${err.message}`));
    }
  })().catch((err) => console.error('[mail] budget alert failed:', err.message));
}

export async function create(req, res) {
  const d = parseBody(expenseSchema, req.body);
  const campaign = await assertCampaign(req.user, d.campaignId);
  const prev = (await spendByCampaign([campaign.id])).get(campaign.id) ?? 0;
  const e = await prisma.expense.create({ data: { ...d, createdById: req.user.id }, include });
  await logActivity(req, { action: 'expense_created', entityType: 'expense', entityId: e.id, description: `Recorded ${d.amount.toFixed(2)} ${d.category} expense on "${campaign.name}"`, metadata: { campaignId: campaign.id, amount: d.amount } });
  await checkBudgetAlert(req, campaign, prev);
  res.status(201).json({ ...e, amount: num(e.amount) });
}

async function scoped(user, id) {
  const e = await prisma.expense.findFirst({ where: and(expenseWhere(user), { id }), include });
  if (!e) throw notFound('Expense');
  return e;
}

export async function update(req, res) {
  const id = toInt(req.params.id);
  const before = await scoped(req.user, id);
  const d = parsePatch(expenseSchema.partial(), req.body);
  const campaign = await assertCampaign(req.user, d.campaignId ?? before.campaignId);
  const prev = (await spendByCampaign([campaign.id])).get(campaign.id) ?? 0;
  const e = await prisma.expense.update({ where: { id }, data: d, include });
  await logActivity(req, { action: 'expense_updated', entityType: 'expense', entityId: id, description: `Updated expense on "${campaign.name}" (${num(before.amount).toFixed(2)} → ${num(e.amount).toFixed(2)})` });
  await checkBudgetAlert(req, campaign, prev);
  res.json({ ...e, amount: num(e.amount) });
}

export async function remove(req, res) {
  const id = toInt(req.params.id);
  const e = await scoped(req.user, id);
  await prisma.expense.delete({ where: { id } });
  removeStored(e.receiptStoredName);
  await logActivity(req, { action: 'expense_deleted', entityType: 'expense', entityId: id, description: `Deleted ${num(e.amount).toFixed(2)} expense from "${e.campaign.name}"` });
  res.json({ ok: true });
}

export async function uploadReceipt(req, res) {
  const id = toInt(req.params.id);
  const e = await scoped(req.user, id);
  if (!req.file) throw badRequest('No file uploaded');
  await prisma.expense.update({ where: { id }, data: { receiptName: req.file.originalname.slice(0, 255), receiptStoredName: req.file.filename, receiptMime: req.file.mimetype } });
  removeStored(e.receiptStoredName);
  res.json({ ok: true });
}

export async function downloadReceipt(req, res) {
  const e = await scoped(req.user, toInt(req.params.id));
  if (!e.receiptStoredName) throw notFound('Receipt');
  sendStored(res, e.receiptStoredName, e.receiptName, e.receiptMime);
}

/** Budget overview: totals, utilisation, per-campaign comparison, category & monthly breakdown. */
export async function summary(req, res) {
  const w = [campaignWhere(req.user)];
  if (req.user.role === 'CLIENT') w.push({ budgetVisibleToClient: true });
  if (intOrUndef(req.query.clientId)) w.push({ clientId: intOrUndef(req.query.clientId) });
  if (req.query.status) w.push({ status: { in: String(req.query.status).split(',') } });
  const campaigns = await prisma.campaign.findMany({
    where: and(...w),
    select: { id: true, name: true, status: true, budget: true, client: { select: { id: true, name: true } }, startDate: true, endDate: true },
  });
  const ids = campaigns.map((c) => c.id);
  const threshold = await getWarningThreshold();
  const spend = await spendByCampaign(ids);
  const expWhere = { campaignId: { in: ids } };
  if (req.query.from) expWhere.date = { ...(expWhere.date ?? {}), gte: new Date(req.query.from) };
  if (req.query.to) expWhere.date = { ...(expWhere.date ?? {}), lte: new Date(req.query.to) };
  const [byCategory, expenses] = await Promise.all([
    prisma.expense.groupBy({ by: ['category'], where: expWhere, _sum: { amount: true }, _count: true }),
    prisma.expense.findMany({ where: expWhere, select: { date: true, amount: true } }),
  ]);
  const monthly = new Map();
  for (const e of expenses) {
    const k = e.date.toISOString().slice(0, 7);
    monthly.set(k, round2((monthly.get(k) ?? 0) + num(e.amount)));
  }
  const rows = campaigns.map((c) => ({ id: c.id, name: c.name, status: c.status, client: c.client, ...financials(c.budget, spend.get(c.id) ?? 0, threshold) }));
  const totalBudget = round2(rows.reduce((s, r) => s + r.budget, 0));
  const totalSpent = round2(rows.reduce((s, r) => s + r.spent, 0));
  res.json({
    threshold,
    totals: { budget: totalBudget, spent: totalSpent, remaining: round2(totalBudget - totalSpent), utilization: totalBudget ? round2((totalSpent / totalBudget) * 100) : 0, campaigns: rows.length },
    campaigns: rows.sort((a, b) => b.utilization - a.utilization),
    warnings: rows.filter((r) => r.budgetState !== 'ok'),
    byCategory: byCategory.map((c) => ({ category: c.category, amount: num(c._sum.amount), count: c._count })).sort((a, b) => b.amount - a.amount),
    monthly: [...monthly.entries()].sort().map(([month, amount]) => ({ month, amount })),
  });
}
