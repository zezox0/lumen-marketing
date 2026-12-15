/**
 * Requirement tests (chapter 5, cases TC-12 … TC-20).
 * Each test proves one functional requirement end to end against the running API and real database.
 * Everything a test creates is deleted again at the end.
 *   npm start   (in another terminal)
 *   npm test
 */
import 'dotenv/config';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { PrismaClient } from '@prisma/client';

const BASE = process.env.TEST_API_URL ?? `http://localhost:${process.env.PORT ?? 4000}/api`;
const RUN_IP = `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const db = new PrismaClient();
const TAG = `REQTEST-${Date.now()}`;

class Session {
  constructor(ip = RUN_IP) { this.cookies = {}; this.ip = ip; }
  header() { return Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; '); }
  async req(method, path, body, { raw = false, form } = {}) {
    const res = await fetch(BASE + path, {
      method,
      headers: { Cookie: this.header(), 'X-Forwarded-For': this.ip, 'X-CSRF-Token': this.cookies.mm_csrf ?? '', ...(body && !form ? { 'Content-Type': 'application/json' } : {}) },
      body: form ?? (body ? JSON.stringify(body) : undefined),
      redirect: 'manual',
    });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [kv] = c.split(';');
      const [k, ...v] = kv.split('=');
      this.cookies[k.trim()] = v.join('=');
    }
    if (raw) return res;
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, body: json };
  }
  async login(identifier, password) {
    await this.req('GET', '/auth/me');
    const r = await this.req('POST', '/auth/login', { identifier, password });
    assert.equal(r.status, 200, `login ${identifier}: ${JSON.stringify(r.body)}`);
    return r.body.user;
  }
}

const admin = new Session(), manager = new Session(), employee = new Session(), client = new Session();
let adminUser, managerUser, employeeUser, clientUser;
const cleanup = { campaigns: [] };

before(async () => {
  adminUser = await admin.login(process.env.SEED_ADMIN_EMAIL, process.env.SEED_ADMIN_PASSWORD);
  managerUser = await manager.login('maya.chen', process.env.SEED_DEMO_PASSWORD);
  employeeUser = await employee.login('liam.ortiz', process.env.SEED_DEMO_PASSWORD);
  clientUser = await client.login('client.northwind', process.env.SEED_DEMO_PASSWORD);
});

after(async () => {
  const ids = [...cleanup.campaigns, ...(await db.campaign.findMany({ where: { name: { startsWith: TAG } }, select: { id: true } })).map((c) => c.id)];
  if (ids.length) await db.campaign.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
});

const logged = (where) => db.activityLog.findFirst({ where, orderBy: { createdAt: 'desc' } });

test('TC-12 FR-02: editing an existing campaign saves the new values', async () => {
  const c = await admin.req('POST', '/campaigns', { name: `${TAG} edit`, type: 'SEO', status: 'PLANNED', budget: 500, startDate: '2026-12-10', endDate: '2026-12-20' });
  assert.equal(c.status, 201);
  cleanup.campaigns.push(c.body.id);
  const upd = await admin.req('PATCH', `/campaigns/${c.body.id}`, { name: `${TAG} edited`, budget: 750, status: 'ACTIVE' });
  assert.equal(upd.status, 200);
  const fresh = await admin.req('GET', `/campaigns/${c.body.id}`);
  assert.equal(fresh.body.name, `${TAG} edited`);
  assert.equal(fresh.body.budget, 750);
  assert.equal(fresh.body.status, 'ACTIVE');
  const row = await db.campaign.findUnique({ where: { id: c.body.id } });
  assert.equal(Number(row.budget), 750, 'stored in the database');
  assert.ok(await logged({ action: 'campaign_updated', entityId: String(c.body.id) }), 'edit recorded in activity log');
});

test('TC-13 FR-02: a user with delete permission deletes a campaign; it is gone', async () => {
  assert.ok(managerUser.permissions.includes('delete_campaigns'));
  const c = await manager.req('POST', '/campaigns', { name: `${TAG} delete`, type: 'SEO', status: 'DRAFT', budget: 100 });
  assert.equal(c.status, 201);
  const exp = await manager.req('POST', '/budget/expenses', { campaignId: c.body.id, amount: 40, date: '2026-12-09', category: 'ADVERTISING' });
  assert.equal(exp.status, 201);
  assert.equal((await manager.req('DELETE', `/campaigns/${c.body.id}`)).status, 200);
  assert.equal((await manager.req('GET', `/campaigns/${c.body.id}`)).status, 404);
  assert.equal(await db.campaign.count({ where: { id: c.body.id } }), 0, 'row removed');
  assert.equal(await db.expense.count({ where: { campaignId: c.body.id } }), 0, 'its expenses removed too (cascade)');
  assert.ok(await logged({ action: 'campaign_deleted', entityId: String(c.body.id) }), 'delete recorded in activity log');
});

test('TC-14 FR-05: Excel export downloads a real workbook whose rows match the database', async () => {
  const res = await admin.req('GET', '/io/export/campaigns?format=xlsx', null, { raw: true });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /spreadsheetml/);
  assert.match(res.headers.get('content-disposition') ?? '', /attachment/);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(await res.arrayBuffer()));
  const ws = wb.worksheets[0];
  const header = ws.getRow(1).values.slice(1).map(String);
  const col = (label) => header.indexOf(label) + 1;
  assert.ok(col('ID') > 0 && col('Campaign') > 0 && col('Budget') > 0, `header: ${header.join(', ')}`);
  const rows = [];
  ws.eachRow((r, i) => { if (i > 1 && Number(r.getCell(col('ID')).value)) rows.push(r); });
  // Exactly the admin's company: other companies' campaigns are never exported.
  assert.equal(rows.length, await db.campaign.count({ where: { companyId: adminUser.companyId } }), 'one row per campaign of this company');
  for (const r of rows.slice(0, 5)) {
    const dbRow = await db.campaign.findUnique({ where: { id: Number(r.getCell(col('ID')).value) } });
    assert.equal(dbRow.companyId, adminUser.companyId);
    assert.equal(r.getCell(col('Campaign')).value, dbRow.name);
    assert.equal(Number(r.getCell(col('Budget')).value), Number(dbRow.budget));
  }
  assert.ok(await logged({ action: 'export', userId: adminUser.id }), 'export recorded in activity log');
});

test('TC-15 FR-09: a correct OTP code lets the user set a new password and sign in with it', async () => {
  // Covered step by step in security.test.js ("reset OTP …"): correct code → reset token → new password
  // accepted → old password 401 → new password 200. Re-run here as a short, named requirement check.
  const crypto = await import('node:crypto');
  const key = Buffer.from(crypto.hkdfSync('sha256', Buffer.from(process.env.ENCRYPTION_KEY, 'hex'), Buffer.alloc(0), 'lumen/password-reset-otp/v1', 32));
  const u = await db.user.findUnique({ where: { username: 'jonas.weber' } }) ?? await db.user.findFirst({ where: { role: { key: 'EMPLOYEE' }, username: { not: 'liam.ortiz' } } });
  const original = u.passwordHash;
  try {
    await db.passwordResetOtp.deleteMany({ where: { userId: u.id } });
    await db.passwordResetOtp.create({ data: { userId: u.id, codeHash: crypto.createHmac('sha256', key).update(`${u.id}:246810`).digest('hex'), expiresAt: new Date(Date.now() + 5 * 60000) } });
    const anon = new Session(`10.10.${Math.floor(Math.random() * 250)}.1`);
    await anon.req('GET', '/auth/me');
    const v = await anon.req('POST', '/auth/verify-otp', { email: u.email, code: '246810' });
    assert.equal(v.status, 200);
    const newPassword = `Req-${crypto.randomBytes(9).toString('base64url')}7a`;
    assert.equal((await anon.req('POST', '/auth/reset-password', { token: v.body.resetToken, newPassword })).status, 200);
    const s = new Session(`10.11.${Math.floor(Math.random() * 250)}.1`);
    await s.req('GET', '/auth/me');
    assert.equal((await s.req('POST', '/auth/login', { identifier: u.username, password: process.env.SEED_DEMO_PASSWORD })).status, 401, 'old password refused');
    assert.equal((await s.req('POST', '/auth/login', { identifier: u.username, password: newPassword })).status, 200, 'new password works');
    assert.ok(await logged({ action: 'password_reset', userId: u.id }), 'reset recorded in activity log');
  } finally {
    await db.user.update({ where: { id: u.id }, data: { passwordHash: original } });
    await db.passwordResetOtp.deleteMany({ where: { userId: u.id } });
  }
});

test('TC-16 FR-06: campaigns import from a real CSV file; bad rows and duplicates are reported', async () => {
  const csv = [
    'Campaign name,Type,Status,Budget,Start date,End date',
    `${TAG} csv A,SEO,PLANNED,300,2026-12-10,2026-12-20`,
    `${TAG} csv A,SEO,PLANNED,300,2026-12-10,2026-12-20`,
    `${TAG} csv B,EMAIL,DRAFT,abc,2026-12-20,2026-12-10`,
    `,SEO,PLANNED,100,2026-12-10,2026-12-11`,
  ].join('\n');
  const form = new FormData();
  form.append('file', new Blob([csv], { type: 'text/csv' }), 'campaigns.csv');
  const parsed = await admin.req('POST', '/io/import/campaigns/parse', null, { form });
  assert.equal(parsed.status, 200, JSON.stringify(parsed.body));
  assert.equal(parsed.body.rows.length, 4);
  assert.equal(parsed.body.mapping.name, 'Campaign name', 'columns mapped automatically');
  const v = await admin.req('POST', '/io/import/campaigns/validate', { rows: parsed.body.rows, mapping: parsed.body.mapping });
  assert.equal(v.status, 200);
  assert.equal(v.body.summary.duplicates, 1, 'duplicate row detected');
  assert.equal(v.body.summary.invalid, 2, 'row with bad budget/dates and row without a name rejected');
  const c = await admin.req('POST', '/io/import/campaigns/commit', { rows: parsed.body.rows, mapping: parsed.body.mapping, fileName: 'campaigns.csv' });
  assert.equal(c.status, 200);
  assert.equal(c.body.created, 1);
  assert.equal(c.body.skipped, 1);
  assert.equal(c.body.failed, 2);
  assert.equal(await db.campaign.count({ where: { name: `${TAG} csv A` } }), 1, 'only the valid row saved, once');
  assert.ok(await logged({ action: 'import', entityType: 'campaigns', userId: adminUser.id }), 'import recorded in activity log');
});

test('TC-17 FR-10: sign-in, create, edit and export are all written to the activity log', async () => {
  const since = new Date(Date.now() - 1000);
  const s = new Session(`10.12.${Math.floor(Math.random() * 250)}.1`);
  await s.login('maya.chen', process.env.SEED_DEMO_PASSWORD);
  assert.ok(await logged({ action: 'login', userId: managerUser.id, createdAt: { gte: since } }), 'login logged');
  const c = await s.req('POST', '/campaigns', { name: `${TAG} log`, type: 'SEO', status: 'DRAFT', budget: 0 });
  await s.req('PATCH', `/campaigns/${c.body.id}`, { progress: 10 });
  await s.req('GET', '/io/export/campaigns?format=csv', null, { raw: true }).then((r) => r.arrayBuffer());
  const actions = (await db.activityLog.findMany({ where: { userId: managerUser.id, createdAt: { gte: since } }, select: { action: true } })).map((a) => a.action);
  for (const a of ['login', 'campaign_created', 'campaign_updated', 'export']) assert.ok(actions.includes(a), `${a} logged (got ${actions.join(', ')})`);
  const view = await admin.req('GET', `/activity?userId=${managerUser.id}&action=login,campaign_updated,export`);
  assert.equal(view.status, 200);
  assert.ok(view.body.items.length >= 3, 'visible on the activity log screen');
  assert.equal((await employee.req('GET', '/activity')).status, 403, 'employees cannot read the log');
});

test('TC-18 FR-01: each of the four roles gets exactly its own permissions', async () => {
  // ADMIN: everything, including system settings
  const settings = await admin.req('GET', '/settings/company');
  assert.equal(settings.status, 200);
  const { companyName, currency, timezone, budgetWarningThreshold } = settings.body;
  assert.equal((await admin.req('PATCH', '/settings/company', { companyName, currency, timezone, budgetWarningThreshold })).status, 200);
  assert.equal((await admin.req('GET', '/users')).status, 200);
  // MANAGER: runs the work (users, budget, delete) but not system settings
  assert.equal((await manager.req('GET', '/users')).status, 200);
  assert.equal((await manager.req('GET', '/budget/summary')).status, 200);
  assert.equal((await manager.req('PATCH', '/settings/company', { companyName, currency, timezone, budgetWarningThreshold })).status, 403);
  // EMPLOYEE: own campaigns and tasks only
  assert.equal((await employee.req('GET', '/campaigns')).status, 200);
  assert.equal((await employee.req('GET', '/users')).status, 403);
  // Budgets are not in the EMPLOYEE role; this employee has view_budgets granted individually (user_permissions).
  const granted = await db.userPermission.findFirst({ where: { userId: employeeUser.id, granted: true, permission: { key: 'view_budgets' } } });
  assert.equal((await employee.req('GET', '/budget/summary')).status, granted ? 200 : 403);
  const plain = await db.user.findFirst({ where: { role: { key: 'EMPLOYEE' }, isActive: true, permissionOverrides: { none: {} } } });
  if (plain) assert.ok(!(await db.rolePermission.findFirst({ where: { role: { key: 'EMPLOYEE' }, permission: { key: 'view_budgets' } } })), 'EMPLOYEE role has no budget access');
  assert.equal((await employee.req('PATCH', '/settings/company', { companyName, currency, timezone, budgetWarningThreshold })).status, 403);
  // CLIENT: portal only
  assert.equal((await client.req('GET', '/portal/overview')).status, 200);
  for (const p of ['/users', '/clients', '/budget/summary', '/activity']) assert.equal((await client.req('GET', p)).status, 403, p);
  assert.ok(await logged({ action: 'permission_denied', userId: employeeUser.id }) || await logged({ action: 'security_permission_denied', userId: employeeUser.id }), 'refusals are logged');
});

test('TC-19 FR-04: a client cannot open another client\'s campaign', async () => {
  const other = await db.campaign.findFirst({ where: { clientId: { not: clientUser.clientId, notIn: [] }, NOT: { clientId: null } } });
  assert.ok(other, 'seed has a campaign of another client');
  assert.ok([403, 404].includes((await client.req('GET', `/campaigns/${other.id}`)).status), 'direct link refused');
  assert.ok([403, 404].includes((await client.req('GET', `/portal/campaigns/${other.id}`)).status), 'portal link refused');
  const list = await client.req('GET', '/campaigns?pageSize=100');
  assert.ok(!list.body.items.some((c) => c.id === other.id), 'not in the client\'s own list');
  const pdf = await client.req('GET', `/io/campaign/${other.id}/pdf`, null, { raw: true });
  assert.ok([403, 404].includes(pdf.status), 'cannot export it either');
});
