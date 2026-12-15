import { prisma, basePrisma } from '../db/prisma.js';
import { tenant } from '../db/tenant.js';
import { env } from '../config/env.js';
import { loadUser } from '../middleware/auth.js';
import { campaignsNeedingAttention } from './insights.js';
import { getProvider, describeAiError } from '../ai/index.js';
import { mailConfigured, sendMail } from './mail/mailer.js';
import { weeklySummaryEmail } from './mail/templates.js';
import { notify } from '../utils/activity.js';

const DAY = 86400000;
const num = (v) => Number(v ?? 0);
const round2 = (n) => Math.round(n * 100) / 100;
/** RFC 2606 / 6761 reserved domains (demo and test accounts) can never receive mail. */
export const RESERVED_MAIL = /@(?:[^@]+\.)?(?:example\.(?:com|net|org)|example|test|invalid|localhost)$/i;

/**
 * The week in numbers, company-wide (the summary goes to admins and managers, who see everything).
 * Every figure comes straight from the database; the AI only writes the advice paragraph.
 */
export async function weeklyFacts(now = new Date()) {
  const from = new Date(+now - 7 * DAY);
  const prevFrom = new Date(+now - 14 * DAY);
  const [spendNow, spendPrev, byCampaign, created, completed, tasksDone, overdue, active, settings] = await Promise.all([
    prisma.expense.aggregate({ where: { date: { gte: from, lte: now } }, _sum: { amount: true } }),
    prisma.expense.aggregate({ where: { date: { gte: prevFrom, lt: from } }, _sum: { amount: true } }),
    prisma.expense.groupBy({ by: ['campaignId'], where: { date: { gte: from, lte: now } }, _sum: { amount: true }, orderBy: { _sum: { amount: 'desc' } }, take: 3 }),
    prisma.campaign.count({ where: { createdAt: { gte: from } } }),
    prisma.campaign.count({ where: { status: 'COMPLETED', updatedAt: { gte: from } } }),
    prisma.task.count({ where: { status: 'COMPLETED', completedAt: { gte: from } } }),
    prisma.task.count({ where: { status: { not: 'COMPLETED' }, dueDate: { lt: now } } }),
    prisma.campaign.count({ where: { status: 'ACTIVE' } }),
    prisma.companySettings.findUnique({ where: { id: tenant.companyId() }, select: { companyName: true, currency: true } }),
  ]);
  const names = new Map((await prisma.campaign.findMany({ where: { id: { in: byCampaign.map((b) => b.campaignId) } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]));
  const admin = await prisma.user.findFirst({ where: { isActive: true, role: { key: 'ADMIN' } }, select: { id: true } });
  const attention = admin ? await campaignsNeedingAttention(await loadUser(admin.id), { limit: 5 }) : [];
  return {
    from, to: now,
    company: settings?.companyName || 'Lumen',
    currency: settings?.currency ?? 'USD',
    spent: round2(num(spendNow._sum.amount)),
    spentPrev: round2(num(spendPrev._sum.amount)),
    topSpend: byCampaign.map((b) => ({ campaign: names.get(b.campaignId) ?? `#${b.campaignId}`, amount: round2(num(b._sum.amount)) })),
    activeCampaigns: active,
    newCampaigns: created,
    completedCampaigns: completed,
    tasksCompleted: tasksDone,
    overdueTasks: overdue,
    attention: attention.map((a) => ({ id: a.id, name: a.name, reasons: a.reasons })),
  };
}

/** Three or four short recommendations written by the AI from the facts above. Null when AI is off or fails. */
export async function weeklyAdvice(facts, lang = 'en') {
  const provider = getProvider();
  if (!provider) return null;
  const language = lang === 'ar' ? 'Arabic (Modern Standard, simple)' : 'English';
  try {
    const { text } = await provider.chat({
      system: `You are the marketing analyst for ${facts.company}. You write the advice part of a weekly email to the company's managers. Use only the numbers given; never invent figures. Money is in ${facts.currency}${lang === 'ar' && facts.currency === 'EGP' ? ' (write amounts like 1,250 ج.م)' : ''}.`,
      messages: [{ role: 'user', content: `Here is this week's data as JSON:\n${JSON.stringify({ ...facts, from: undefined, to: undefined })}\n\nWrite 3 or 4 short, concrete recommendations for next week in ${language}, as a bullet list ("- " at the start of each line), each one or two sentences, most important first. No heading, no greeting, nothing else.` }],
      tools: [],
      maxTurns: 1,
    });
    return text?.trim() || null;
  } catch (err) {
    console.error('[weekly] AI advice failed:', describeAiError(err) ?? err.message);
    return null;
  }
}

/** Who gets it: active admins and managers who have not turned it off. */
async function recipients(onlyUserId) {
  const users = await prisma.user.findMany({
    where: { isActive: true, role: { key: { in: ['ADMIN', 'MANAGER'] } }, ...(onlyUserId ? { id: onlyUserId } : {}) },
    select: { id: true, email: true, fullName: true, language: true, notificationPrefs: true },
  });
  return onlyUserId ? users : users.filter((u) => u.notificationPrefs?.weekly_summary !== false);
}

/**
 * Builds and sends the summary. `onlyUserId` sends just to that person (the "send me now" button)
 * and does not count as the scheduled weekly send.
 */
export async function sendWeeklySummary({ onlyUserId } = {}) {
  const facts = await weeklyFacts();
  const people = await recipients(onlyUserId);
  const advice = {};
  for (const lang of new Set(people.map((p) => (p.language === 'ar' ? 'ar' : 'en')))) advice[lang] = await weeklyAdvice(facts, lang);

  let emailed = 0;
  const skipped = [];
  if (mailConfigured()) {
    for (const p of people) {
      if (!p.email || RESERVED_MAIL.test(p.email)) { skipped.push(p.id); continue; }
      const lang = p.language === 'ar' ? 'ar' : 'en';
      const mail = weeklySummaryEmail({ name: p.fullName, facts, advice: advice[lang], link: `${env.CLIENT_URL}/`, appName: facts.company, lang });
      try { await sendMail({ to: p.email, ...mail }); emailed++; } catch (err) { console.error(`[weekly] email to user #${p.id} failed: ${err.code ?? ''} ${err.message}`); }
    }
  }
  await notify(people.map((p) => p.id), {
    type: 'weekly_summary',
    title: 'Your weekly summary is ready',
    body: `Spent ${facts.spent} ${facts.currency} this week · ${facts.attention.length} campaigns need attention`,
    link: '/',
  });
  await prisma.activityLog.create({
    data: {
      userId: onlyUserId ?? null,
      action: onlyUserId ? 'weekly_summary_requested' : 'weekly_summary_sent',
      entityType: 'system',
      description: `Weekly summary sent to ${people.length} ${people.length === 1 ? 'person' : 'people'} (${emailed} by email)`,
      metadata: { recipients: people.length, emailed, aiAdvice: Object.values(advice).some(Boolean) },
    },
  });
  return { facts, advice, recipients: people.length, emailed, skipped: skipped.length };
}

/** Checked hourly by the server: each active company gets its summary on its own Sunday morning. */
export async function maybeSendWeekly(now = new Date()) {
  const companies = await basePrisma.company.findMany({ where: { status: 'ACTIVE' }, select: { id: true } });
  let sent = 0;
  for (const c of companies) {
    try { if (await tenant.run({ companyId: c.id }, () => maybeSendWeeklyForCompany(now))) sent++; } catch (e) { console.error(`[weekly] company #${c.id} failed:`, e.message); }
  }
  return sent;
}

/** Sunday from 9:00 in the company's time zone (Settings → Company), once a week. */
async function maybeSendWeeklyForCompany(now) {
  const tz = (await prisma.companySettings.findUnique({ where: { id: tenant.companyId() }, select: { timezone: true } }))?.timezone || 'UTC';
  let fmt;
  try { fmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: 'numeric', hourCycle: 'h23' }); } catch { fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', hour: 'numeric', hourCycle: 'h23' }); }
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  if (parts.weekday !== 'Sun' || Number(parts.hour) < 9) return false;
  const recent = await prisma.activityLog.findFirst({ where: { action: 'weekly_summary_sent', createdAt: { gte: new Date(+now - 6 * DAY) } }, select: { id: true } });
  if (recent) return false;
  const r = await sendWeeklySummary();
  console.log(`[weekly] summary sent to ${r.recipients} people (${r.emailed} by email)`);
  return true;
}
