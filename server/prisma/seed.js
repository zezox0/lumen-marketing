/**
 * Seed: roles, permissions, company settings and the initial admin (from env).
 * With SEED_DEMO_DATA=true it also creates a demo workspace. Demo performance
 * metrics are stored with source MANUAL and a "Demo seed data" note, so they are
 * never presented as verified platform data.
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { prisma, basePrisma } from '../src/db/prisma.js';
import { tenant } from '../src/db/tenant.js';
import { uniqueJoinCode, takeEmployeeNo } from '../src/services/company.js';
import { PERMISSIONS, ROLE_DEFAULTS, ROLE_META } from '../src/config/permissions.js';

const DAY = 86400000;

async function seedAccessControl() {
  for (const p of PERMISSIONS) {
    await prisma.permission.upsert({ where: { key: p.key }, create: p, update: { name: p.name, group: p.group } });
  }
  const perms = await prisma.permission.findMany();
  const id = new Map(perms.map((p) => [p.key, p.id]));
  for (const [key, keys] of Object.entries(ROLE_DEFAULTS)) {
    const role = await prisma.role.upsert({ where: { key }, create: { key, ...ROLE_META[key] }, update: ROLE_META[key] });
    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    await prisma.rolePermission.createMany({ data: keys.map((k) => ({ roleId: role.id, permissionId: id.get(k) })) });
  }
}

/** The demo company: the seed admin's company, or "Lumen Marketing" created on first run. */
async function seedCompany() {
  const email = process.env.SEED_ADMIN_EMAIL?.toLowerCase();
  const admin = email ? await basePrisma.user.findUnique({ where: { email }, select: { companyId: true } }) : null;
  let company = admin ? await basePrisma.company.findUnique({ where: { id: admin.companyId } }) : null;
  // A fresh install: the companies migration already made company #1, so reuse it.
  company ??= await basePrisma.company.findFirst({ orderBy: { id: 'asc' } });
  company ??= await basePrisma.company.create({ data: { name: 'Lumen Marketing', joinCode: await uniqueJoinCode(), status: 'ACTIVE' } });
  await basePrisma.companySettings.upsert({ where: { id: company.id }, create: { id: company.id, companyName: company.name, currency: 'USD' }, update: {} });
  return company;
}

async function seedAdmin(company) {
  const email = process.env.SEED_ADMIN_EMAIL?.toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) {
    console.warn('SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set — skipping admin creation.');
    return null;
  }
  if (password.length < 10) throw new Error('SEED_ADMIN_PASSWORD must be at least 10 characters');
  const role = await prisma.role.findUnique({ where: { key: 'ADMIN' } });
  const existing = await basePrisma.user.findUnique({ where: { email } });
  if (existing) return existing; // never overwrite an existing admin's password
  const admin = await basePrisma.user.create({
    data: { companyId: company.id, employeeNo: await takeEmployeeNo(company.id), isPlatformAdmin: true, email, username: email.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '') || 'admin', fullName: process.env.SEED_ADMIN_NAME || 'Administrator', passwordHash: await bcrypt.hash(password, 12), roleId: role.id, jobTitle: 'Head of Marketing', department: 'Management' },
  });
  await basePrisma.company.update({ where: { id: company.id }, data: { ownerId: admin.id } });
  return admin;
}

// Deterministic PRNG so demo data is stable between resets.
let s = 42;
const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const int = (a, b) => Math.floor(a + rnd() * (b - a + 1));
const day = (offset) => { const d = new Date(Date.now() + offset * DAY); d.setUTCHours(0, 0, 0, 0); return d; };

async function seedDemo(admin) {
  if (await prisma.campaign.count()) { console.log('Campaigns already exist — skipping demo data.'); return; }
  const pw = process.env.SEED_DEMO_PASSWORD;
  if (!pw) { console.warn('SEED_DEMO_PASSWORD not set — skipping demo users.'); return; }
  const hash = await bcrypt.hash(pw, 12);
  const roles = Object.fromEntries((await prisma.role.findMany()).map((r) => [r.key, r.id]));

  const clientsData = [
    ['Northwind Coffee', 'Northwind Coffee Co.', 'Food & Beverage', 'https://northwind.example'],
    ['Atlas Fitness', 'Atlas Fitness Group', 'Health & Fitness', 'https://atlasfit.example'],
    ['Bluepeak Software', 'Bluepeak Inc.', 'SaaS', 'https://bluepeak.example'],
    ['Verde Home', 'Verde Home Goods', 'Retail', 'https://verdehome.example'],
    ['Solace Clinics', 'Solace Health Ltd.', 'Healthcare', 'https://solace.example'],
    ['Orbit Travel', 'Orbit Travel Agency', 'Travel', 'https://orbittravel.example'],
  ];
  const clients = [];
  for (const [i, [name, companyName, industry, website]] of clientsData.entries()) {
    clients.push(await prisma.client.create({ data: { name, companyName, industry, website, email: `contact@${website.split('//')[1]}`, phone: `+1 555 01${10 + i}`, status: i === 5 ? 'PROSPECT' : 'ACTIVE', address: `${100 + i * 7} Market Street`, createdAt: day(-300 + i * 30) } }));
  }

  const people = [
    ['maya.chen', 'Maya Chen', 'Marketing Manager', 'Management', 'MANAGER'],
    ['liam.ortiz', 'Liam Ortiz', 'Campaign Manager', 'Campaigns', 'EMPLOYEE'],
    ['sara.haddad', 'Sara Haddad', 'Content Creator', 'Creative', 'EMPLOYEE'],
    ['noah.kim', 'Noah Kim', 'Media Buyer', 'Performance', 'EMPLOYEE'],
    ['ava.rossi', 'Ava Rossi', 'Social Media Specialist', 'Creative', 'EMPLOYEE'],
    ['omar.farouk', 'Omar Farouk', 'SEO Specialist', 'Performance', 'EMPLOYEE'],
  ];
  const users = [];
  for (const [username, fullName, jobTitle, department, role] of people) {
    users.push(await prisma.user.create({ data: { employeeNo: await takeEmployeeNo(tenant.companyId()), username, fullName, jobTitle, department, email: `${username}@example.com`, passwordHash: hash, roleId: roles[role], joinedAt: day(-int(90, 700)) } }));
  }
  // Explicit grants for employees (they are read-only by default).
  const perm = Object.fromEntries((await prisma.permission.findMany()).map((p) => [p.key, p.id]));
  const grant = (u, keys) => prisma.userPermission.createMany({ data: keys.map((k) => ({ userId: u.id, permissionId: perm[k], granted: true })) });
  await grant(users[1], ['update_own_tasks', 'edit_campaigns', 'manage_tasks', 'view_budgets', 'view_clients', 'export_reports']);
  await grant(users[2], ['update_own_tasks', 'manage_content']);
  await grant(users[3], ['update_own_tasks', 'view_budgets', 'manage_budgets']);
  await grant(users[4], ['update_own_tasks', 'manage_content']);
  await grant(users[5], ['update_own_tasks']);

  await prisma.user.create({ data: { username: 'client.northwind', fullName: 'Jordan Blake', email: 'jordan@northwind.example', passwordHash: hash, roleId: roles.CLIENT, clientId: clients[0].id, jobTitle: 'Brand Director' } });

  const teams = [];
  for (const [name, color, lead, members] of [['Performance', '#4f46e5', 3, [3, 5, 1]], ['Creative Studio', '#0d9488', 2, [2, 4]], ['Strategy', '#f59e0b', 0, [0, 1]]]) {
    teams.push(await prisma.team.create({ data: { name, color, leadId: users[lead].id, description: `${name} team`, members: { create: members.map((m) => ({ userId: users[m].id })) } } }));
  }

  const audienceDefs = [
    ['Urban coffee lovers 25–40', 'EXISTING', 25, 40, 'Seattle, Portland', 'specialty coffee, cafés, remote work', 'Visits cafés 3+ times a week', 'INSTAGRAM', 180000, 0],
    ['Lapsed loyalty members', 'RETURNING', 22, 55, 'US West Coast', 'coffee subscriptions', 'No purchase in 90 days', 'EMAIL', 24000, 0],
    ['New Year fitness starters', 'POTENTIAL', 20, 45, 'Austin, Dallas', 'weight loss, gym, healthy eating', 'Searches for gyms nearby', 'FACEBOOK', 320000, 1],
    ['Premium members', 'HIGH_VALUE', 28, 60, 'Texas', 'personal training, nutrition', 'Annual plan holders', 'EMAIL', 8200, 1],
    ['B2B IT decision makers', 'POTENTIAL', 30, 60, 'US, UK, DE', 'DevOps, cloud, security', 'Visited pricing page', 'LINKEDIN', 95000, 2],
    ['Trial users', 'WEBSITE_VISITORS', 24, 55, 'Global', 'productivity software', 'Started free trial', 'WEBSITE', 14000, 2],
    ['Eco-conscious homeowners', 'POTENTIAL', 28, 55, 'California', 'sustainability, interior design', 'Engages with home décor content', 'INSTAGRAM', 410000, 3],
    ['Instagram followers', 'SOCIAL_FOLLOWERS', 18, 45, 'US', 'home décor', 'Follows @verdehome', 'INSTAGRAM', 56000, 3],
    ['Local patients 35+', 'EXISTING', 35, 75, 'Boston metro', 'wellness, preventive care', 'Booked appointment in last year', 'GOOGLE', 30000, 4],
    ['Adventure travellers', 'CUSTOM', 22, 40, 'US, Canada', 'hiking, backpacking, adventure', 'Searched flights to Peru/Iceland', 'TIKTOK', 260000, 5],
  ];
  const audiences = [];
  for (const [i, [name, segmentType, ageMin, ageMax, location, interests, behaviors, platform, estimatedSize, ci]] of audienceDefs.entries()) {
    audiences.push(await prisma.audience.create({ data: { name, segmentType, ageMin, ageMax, location, interests, behaviors, platform, estimatedSize, clientId: clients[ci].id, customerCategory: segmentType === 'HIGH_VALUE' ? 'VIP' : 'Standard', createdAt: day(-330 + i * 32) } }));
  }

  // name, type, platform, status, startOffset, endOffset, budget, progress, client, team, assignees, audiences
  const defs = [
    ['Winter Blend Launch', 'PRODUCT_LAUNCH', 'INSTAGRAM', 'ACTIVE', -25, 20, 18000, 55, 0, 1, [2, 4], [0]],
    ['Loyalty Win-back Emails', 'EMAIL', 'EMAIL', 'ACTIVE', -40, 5, 4500, 70, 0, 2, [1], [1]],
    ['New Year, New You', 'PAID_ADVERTISING', 'FACEBOOK', 'PLANNED', 25, 75, 30000, 5, 1, 0, [3, 1], [2]],
    ['Premium Upsell Q4', 'EMAIL', 'EMAIL', 'ACTIVE', -60, -3, 6000, 60, 1, 2, [1], [3]],
    ['Bluepeak Lead Gen — LinkedIn', 'PAID_ADVERTISING', 'LINKEDIN', 'ACTIVE', -50, 40, 42000, 45, 2, 0, [3], [4]],
    ['Bluepeak SEO Content Hub', 'SEO', 'WEBSITE', 'ACTIVE', -120, 60, 15000, 50, 2, 0, [5], [5]],
    ['Verde Spring Collection', 'SOCIAL_MEDIA', 'INSTAGRAM', 'COMPLETED', -200, -120, 22000, 100, 3, 1, [2, 4], [6, 7]],
    ['Verde Influencer Program', 'INFLUENCER', 'INSTAGRAM', 'ACTIVE', -30, 30, 12000, 35, 3, 1, [4], [7]],
    ['Solace Local Search', 'PAID_ADVERTISING', 'GOOGLE', 'ACTIVE', -90, 30, 16000, 72, 4, 0, [3, 5], [8]],
    ['Solace Brand Refresh', 'BRANDING', 'MULTI', 'PAUSED', -70, 20, 9000, 30, 4, 2, [0, 2], []],
    ['Orbit Summer Adventures', 'SOCIAL_MEDIA', 'TIKTOK', 'DRAFT', 60, 150, 20000, 0, 5, 1, [4], [9]],
    ['Northwind Café Week', 'EVENTS', 'OFFLINE', 'COMPLETED', -160, -150, 7000, 100, 0, 2, [0, 1], [0]],
    ['Atlas Summer Shred', 'PAID_ADVERTISING', 'FACEBOOK', 'COMPLETED', -180, -100, 25000, 100, 1, 0, [3], [2]],
    ['Bluepeak Webinar Series', 'CONTENT', 'YOUTUBE', 'CANCELLED', -100, -40, 5000, 20, 2, 2, [1], [4]],
  ];
  const campaigns = [];
  for (const [name, type, platform, status, so, eo, budget, progress, ci, ti, as, aus] of defs) {
    const c = await prisma.campaign.create({
      data: {
        name, type, platform, status, startDate: day(so), endDate: day(eo), budget, progress, clientId: clients[ci].id, teamId: teams[ti].id,
        objective: { PRODUCT_LAUNCH: 'Drive awareness and first purchases', EMAIL: 'Re-engage and convert existing customers', PAID_ADVERTISING: 'Generate qualified leads at target CPA', SEO: 'Grow organic traffic', SOCIAL_MEDIA: 'Grow engagement and followers', INFLUENCER: 'Reach new audiences through creators', BRANDING: 'Refresh brand perception', EVENTS: 'Drive foot traffic', CONTENT: 'Educate prospects' }[type],
        description: `${name} for ${clients[ci].name}.`, expectedResults: 'See objective; KPIs tracked in Performance tab.',
        clientVisible: ci === 0 || rnd() > 0.5, budgetVisibleToClient: ci === 0 && name !== 'Northwind Café Week', createdById: admin?.id ?? users[0].id,
        assignments: { create: as.map((u) => ({ userId: users[u].id })) }, audiences: { create: aus.map((a) => ({ audienceId: audiences[a].id })) },
        createdAt: day(so - 14),
      },
    });
    campaigns.push(c);
  }

  // Expenses — sized so a couple of campaigns trip the warning / over-budget rules.
  const spendRatio = [0.62, 0.97, 0, 0.88, 0.48, 0.55, 1.04, 0.4, 0.83, 0.35, 0, 1, 0.93, 0.3];
  const cats = ['ADVERTISING', 'CONTENT_PRODUCTION', 'INFLUENCER', 'SOFTWARE', 'AGENCY_FEES', 'PRINTING', 'EVENTS'];
  for (const [i, c] of campaigns.entries()) {
    const target = Math.round(Number(c.budget) * spendRatio[i] * 100) / 100;
    if (!target) continue;
    const n = int(3, 7);
    let left = target;
    for (let k = 0; k < n; k++) {
      const amount = k === n - 1 ? left : Math.round((target / n) * (0.6 + rnd() * 0.8) * 100) / 100;
      left = Math.round((left - amount) * 100) / 100;
      const span = Math.max(1, (Math.min(Date.now(), +c.endDate) - +c.startDate) / DAY);
      await prisma.expense.create({ data: { campaignId: c.id, amount, category: c.type === 'INFLUENCER' && k === 0 ? 'INFLUENCER' : c.type === 'EVENTS' ? 'EVENTS' : pick(cats), date: new Date(+c.startDate + Math.floor(rnd() * span) * DAY), vendor: pick(['Meta Platforms', 'Google', 'Studio Nine', 'PrintHub', 'HubSpot', 'Creator Collective', 'LinkedIn']), description: 'Demo expense', createdById: users[3].id } });
    }
  }

  // Demo performance metrics (MANUAL, labelled) for campaigns that have run.
  for (const c of campaigns) {
    if (!['ACTIVE', 'COMPLETED', 'PAUSED'].includes(c.status)) continue;
    const start = +c.startDate;
    const end = Math.min(Date.now() - DAY, +c.endDate);
    const scale = Number(c.budget) / 1000;
    for (let t = start; t <= end; t += DAY) {
      const impressions = Math.round(scale * int(180, 420));
      const clicks = Math.round(impressions * (0.008 + rnd() * 0.025));
      const conversions = Math.round(clicks * (0.02 + rnd() * 0.07));
      await prisma.campaignMetric.create({ data: { campaignId: c.id, date: new Date(t), source: 'MANUAL', impressions, reach: Math.round(impressions * 0.7), clicks, conversions, leads: Math.round(conversions * 1.4), engagement: Math.round(clicks * 1.8), spend: Math.round(clicks * (0.6 + rnd()) * 100) / 100, revenue: Math.round(conversions * int(20, 90) * 100) / 100, notes: 'Demo seed data' } });
    }
  }

  const taskTitles = ['Draft creative brief', 'Design ad variations', 'Write ad copy', 'Set up tracking pixels', 'Build landing page', 'Schedule social posts', 'Weekly performance review', 'Client approval meeting', 'A/B test subject lines', 'Keyword research', 'Influencer outreach', 'Budget reallocation review'];
  const statuses = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED'];
  for (const c of campaigns) {
    const assigned = await prisma.campaignAssignment.findMany({ where: { campaignId: c.id } });
    for (let k = 0; k < int(2, 5); k++) {
      const status = c.status === 'COMPLETED' ? 'COMPLETED' : pick(statuses);
      await prisma.task.create({ data: { title: pick(taskTitles), campaignId: c.id, clientId: c.clientId, assigneeId: assigned.length ? pick(assigned).userId : users[1].id, priority: pick(['LOW', 'MEDIUM', 'MEDIUM', 'HIGH', 'URGENT']), status, dueDate: day(int(-20, 25)), completedAt: status === 'COMPLETED' ? day(-int(1, 30)) : null, description: 'Demo task', createdById: users[0].id } });
    }
  }

  const contentTypes = ['POST', 'REEL', 'STORY', 'AD', 'ARTICLE', 'EMAIL', 'VIDEO', 'CREATIVE'];
  for (const c of campaigns.filter((x) => x.status !== 'CANCELLED')) {
    for (let k = 0; k < int(1, 3); k++) {
      const type = c.platform === 'EMAIL' ? 'EMAIL' : pick(contentTypes);
      await prisma.marketingContent.create({ data: { title: `${c.name} — ${type.toLowerCase()} ${k + 1}`, type, status: c.status === 'COMPLETED' ? 'PUBLISHED' : pick(['IDEA', 'DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED']), platform: c.platform === 'MULTI' ? 'INSTAGRAM' : c.platform, campaignId: c.id, clientId: c.clientId, assigneeId: pick([users[2].id, users[4].id]), publishDate: day(int(-20, 30)), caption: 'Demo caption — replace with final copy.' } });
    }
  }

  for (const [title, type, off, ci] of [['Quarterly business review — Northwind', 'MEETING', 6, 0], ['Black Friday creative deadline', 'DEADLINE', 3, null], ['Atlas campaign kickoff', 'MEETING', 18, 2], ['Bluepeak product launch event', 'LAUNCH', 12, 4], ['Team planning day', 'EVENT', 9, null]]) {
    await prisma.calendarEvent.create({ data: { title, type, startAt: day(off), allDay: true, campaignId: ci != null ? campaigns[ci].id : null, createdById: users[0].id } });
  }

  await prisma.report.create({ data: { title: 'Northwind — monthly performance', type: 'campaign-performance', filters: { clientId: String(clients[0].id) }, clientId: clients[0].id, clientVisible: true, summary: 'Monthly overview of Northwind campaigns (demo).', createdById: users[0].id } });
  console.log(`Demo data created. Demo users share SEED_DEMO_PASSWORD: ${people.map((p) => p[0]).join(', ')}, client.northwind`);
}

/**
 * A few small companies beside the demo one, so the platform admin page has something to show.
 * Their people can't sign in (random passwords) and nothing here touches the demo company.
 */
async function seedOtherCompanies() {
  if ((await basePrisma.company.count()) > 1) return;
  const role = Object.fromEntries((await basePrisma.role.findMany()).map((r) => [r.key, r.id]));
  const locked = await bcrypt.hash(randomUUID(), 12);
  const defs = [
    ['Nile Digital Agency', 'Yasmin Fawzy', 'EGP', 34, [['Ramadan Offers 2027', 'ACTIVE', 85000], ['Brand Awareness — Cairo', 'PLANNED', 40000]], 4],
    ['Delta Foods Co.', 'Karim Mansour', 'EGP', 21, [['New Juice Line Launch', 'ACTIVE', 120000], ['Summer Sampling', 'COMPLETED', 30000], ['Retail Promo Q1', 'DRAFT', 25000]], 6],
    ['Bright Smile Clinics', 'Dr. Laila Samir', 'SAR', 9, [['Free Check-up Week', 'ACTIVE', 18000]], 2],
  ];
  for (const [name, owner, currency, daysAgo, campaigns, staff] of defs) {
    const created = day(-daysAgo);
    const c = await basePrisma.company.create({ data: { name, joinCode: await uniqueJoinCode(), status: 'ACTIVE', createdAt: created, nextEmployeeNo: staff + 2 } });
    await basePrisma.companySettings.create({ data: { id: c.id, companyName: name, currency, timezone: 'Africa/Cairo' } });
    const slug = name.toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '');
    const o = await basePrisma.user.create({ data: { companyId: c.id, employeeNo: 1, fullName: owner, email: `owner@${slug}.example`, username: `owner.${slug}`, passwordHash: locked, roleId: role.ADMIN, jobTitle: 'Owner', createdAt: created, lastLoginAt: day(-int(0, 5)) } });
    await basePrisma.company.update({ where: { id: c.id }, data: { ownerId: o.id } });
    for (let i = 0; i < staff; i++) await basePrisma.user.create({ data: { companyId: c.id, employeeNo: i + 2, fullName: `Staff ${i + 1}`, email: `staff${i + 1}@${slug}.example`, username: `staff${i + 1}.${slug}`, passwordHash: locked, roleId: role.EMPLOYEE, createdAt: created } });
    const client = await basePrisma.client.create({ data: { companyId: c.id, name: `${name.split(' ')[0]} Retail`, status: 'ACTIVE' } });
    for (const [cname, status, budget] of campaigns) await basePrisma.campaign.create({ data: { companyId: c.id, name: cname, status, budget, clientId: client.id, createdById: o.id, startDate: day(-int(5, 30)), endDate: day(int(10, 60)) } });
    await basePrisma.activityLog.create({ data: { companyId: c.id, userId: o.id, action: 'company_created', entityType: 'company', entityId: String(c.id), description: `${owner} created the company workspace`, createdAt: created } });
  }
  console.log('Added 3 sample companies for the platform admin page.');
}

async function main() {
  await seedAccessControl();
  const company = await seedCompany();
  const admin = await seedAdmin(company);
  // Everything below is created inside the demo company (rows get its companyId automatically).
  if (process.env.SEED_DEMO_DATA === 'true' || process.argv.includes('--demo')) {
    await tenant.run({ companyId: company.id }, () => seedDemo(admin));
    await seedOtherCompanies();
  }
  console.log('Seed complete.');
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => basePrisma.$disconnect());
