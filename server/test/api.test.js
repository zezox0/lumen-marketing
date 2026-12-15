/**
 * End-to-end API tests against a running server with seeded demo data.
 *   npm run db:seed   (with SEED_DEMO_DATA=true)
 *   npm start         (in another terminal)
 *   npm test
 */
import 'dotenv/config';
import { test, before } from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.TEST_API_URL ?? `http://localhost:${process.env.PORT ?? 4000}/api`;

// Each run gets its own fake client IP so per-IP rate limits from earlier runs don't interfere.
const RUN_IP = `10.5.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;

class Session {
  constructor() { this.cookies = {}; }
  header() { return Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; '); }
  async req(method, path, body, { raw = false } = {}) {
    const res = await fetch(BASE + path, {
      method,
      headers: { Cookie: this.header(), 'X-Forwarded-For': RUN_IP, 'X-CSRF-Token': this.cookies.mm_csrf ?? '', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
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

const admin = new Session();
const employee = new Session();
const client = new Session();
let adminUser, employeeUser, clientUser;

before(async () => {
  adminUser = await admin.login(process.env.SEED_ADMIN_EMAIL, process.env.SEED_ADMIN_PASSWORD);
  employeeUser = await employee.login('liam.ortiz', process.env.SEED_DEMO_PASSWORD);
  clientUser = await client.login('client.northwind', process.env.SEED_DEMO_PASSWORD);
});

test('auth: unauthenticated and CSRF protection', async () => {
  const anon = new Session();
  assert.equal((await anon.req('GET', '/campaigns')).status, 401);
  const noCsrf = await fetch(`${BASE}/campaigns`, { method: 'POST', headers: { Cookie: admin.header(), 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(noCsrf.status, 403);
  const bad = await anon.req('POST', '/auth/login', { identifier: 'nobody@example.com', password: 'wrong' });
  assert.equal(bad.status, 401);
});

test('roles have expected permissions', () => {
  assert.equal(adminUser.role, 'ADMIN');
  assert.ok(adminUser.permissions.includes('manage_settings'));
  assert.equal(employeeUser.role, 'EMPLOYEE');
  assert.ok(!employeeUser.permissions.includes('delete_campaigns'));
  assert.equal(clientUser.role, 'CLIENT');
});

test('dashboard returns real computed KPIs', async () => {
  const r = await admin.req('GET', '/analytics/dashboard');
  assert.equal(r.status, 200);
  assert.ok(r.body.kpis.totalCampaigns >= 14);
  assert.equal(typeof r.body.kpis.totalBudget, 'number');
  assert.ok(Array.isArray(r.body.charts.performance));
});

test('campaign scoping: employee sees only assigned, client sees only shared own', async () => {
  const all = await admin.req('GET', '/campaigns?pageSize=100');
  const mine = await employee.req('GET', '/campaigns?pageSize=100');
  const theirs = await client.req('GET', '/campaigns?pageSize=100');
  assert.ok(mine.body.total < all.body.total);
  assert.ok(mine.body.items.every((c) => c.assignees.some((a) => a.id === employeeUser.id) || c.team));
  assert.ok(theirs.body.items.every((c) => c.client?.id === clientUser.clientId));
  assert.ok(theirs.body.items.every((c) => c.notes === undefined && c.assignees === undefined));
  const hidden = all.body.items.find((c) => !mine.body.items.some((m) => m.id === c.id));
  assert.equal((await employee.req('GET', `/campaigns/${hidden.id}`)).status, 404);
});

test('campaign CRUD, duplicate, validation and audit log', async () => {
  const bad = await admin.req('POST', '/campaigns', { name: 'X', startDate: '2026-05-10', endDate: '2026-05-01' });
  assert.equal(bad.status, 400);
  const c = await admin.req('POST', '/campaigns', { name: 'Test Campaign API', type: 'SEO', status: 'PLANNED', budget: 1000, startDate: '2026-12-01', endDate: '2026-12-31' });
  assert.equal(c.status, 201);
  const upd = await admin.req('PATCH', `/campaigns/${c.body.id}`, { progress: 40 });
  assert.equal(upd.body.status, 'PLANNED', 'PATCH must not reset unspecified fields to defaults');
  assert.equal(upd.body.progress, 40);
  const dup = await admin.req('POST', `/campaigns/${c.body.id}/duplicate`);
  assert.equal(dup.status, 201);
  assert.equal(dup.body.status, 'DRAFT');
  const exp = await admin.req('POST', '/budget/expenses', { campaignId: c.body.id, amount: 950, date: '2026-12-02', category: 'ADVERTISING' });
  assert.equal(exp.status, 201);
  const d = await admin.req('GET', `/campaigns/${c.body.id}`);
  assert.equal(d.body.spent, 950);
  assert.equal(d.body.remaining, 50);
  assert.equal(d.body.budgetState, 'warning');
  const logs = await admin.req('GET', `/activity?entityType=campaign&entityId=${c.body.id}`);
  assert.ok(logs.body.items.some((l) => l.action === 'campaign_created'));
  assert.equal((await employee.req('DELETE', `/campaigns/${c.body.id}`)).status, 403);
  assert.equal((await admin.req('DELETE', `/campaigns/${c.body.id}`)).status, 200);
  assert.equal((await admin.req('DELETE', `/campaigns/${dup.body.id}`)).status, 200);
});

test('client portal cannot reach internal endpoints', async () => {
  for (const p of ['/clients', '/audiences', '/tasks', '/users', '/budget/summary', '/activity', '/integrations']) {
    assert.equal((await client.req('GET', p)).status, 403, p);
  }
  const ov = await client.req('GET', '/portal/overview');
  assert.equal(ov.status, 200);
  assert.ok(ov.body.reports.length >= 1);
});

test('privilege escalation is blocked', async () => {
  const emp = await admin.req('GET', '/users?search=sara');
  const sara = emp.body.items[0];
  assert.equal((await employee.req('PUT', `/users/${sara.id}/permissions`, { permissions: ['manage_settings'] })).status, 403);
  assert.equal((await admin.req('PUT', `/users/${adminUser.id}/permissions`, { permissions: [] })).status, 403);
});

test('reports and exports produce files', async () => {
  const r = await admin.req('GET', '/reports/budget');
  assert.equal(r.status, 200);
  assert.ok(r.body.rows.length > 0);
  for (const [path, type] of [['/reports/budget/export?format=pdf', 'application/pdf'], ['/reports/campaign-performance/export?format=xlsx', 'spreadsheetml'], ['/io/export/campaigns?format=csv', 'text/csv']]) {
    const res = await admin.req('GET', path, null, { raw: true });
    assert.equal(res.status, 200, path);
    assert.ok(res.headers.get('content-type').includes(type), path);
    assert.ok((await res.arrayBuffer()).byteLength > 200);
  }
});

test('import validates, detects duplicates and commits', async () => {
  const rows = [
    { Name: 'Imported Client A', Email: 'a@import.example', Status: 'Active' },
    { Name: 'Imported Client A', Email: 'a@import.example', Status: 'Active' },
    { Name: '', Email: 'bad-email', Status: 'Weird' },
  ];
  const mapping = { name: 'Name', email: 'Email', status: 'Status' };
  const v = await admin.req('POST', '/io/import/clients/validate', { rows, mapping });
  assert.equal(v.status, 200);
  assert.equal(v.body.summary.invalid, 1);
  assert.equal(v.body.summary.duplicates, 1);
  const c = await admin.req('POST', '/io/import/clients/commit', { rows, mapping });
  assert.equal(c.body.created, 1);
  assert.equal(c.body.skipped, 1);
  const list = await admin.req('GET', '/clients?search=Imported%20Client%20A');
  for (const x of list.body.items) await admin.req('DELETE', `/clients/${x.id}?force=true`);
});

test('integrations never report connected without verification', async () => {
  const r = await admin.req('GET', '/integrations');
  assert.equal(r.status, 200);
  for (const i of r.body.items) if (i.missingEnv.length) assert.equal(i.status, 'NOT_CONFIGURED');
});

test('AI status is honest about configuration', async () => {
  const s = await admin.req('GET', '/ai/status');
  assert.equal(s.status, 200);
  if (!s.body.configured) {
    const conv = await admin.req('POST', '/ai/conversations', {});
    const m = await admin.req('POST', `/ai/conversations/${conv.body.id}/messages`, { content: 'hi' });
    assert.equal(m.status, 503);
    await admin.req('DELETE', `/ai/conversations/${conv.body.id}`);
  }
  assert.equal((await client.req('GET', '/ai/conversations')).status, 403, 'clients lack use_ai_assistant by default');
});

test('global search is scoped', async () => {
  const r = await client.req('GET', '/search?q=Bluepeak');
  assert.equal(r.body.results.length, 0);
  const a = await admin.req('GET', '/search?q=Bluepeak');
  assert.ok(a.body.results.length > 0);
});

test('joining with the company code creates a pending account that the owner approves', async () => {
  const anon = new Session();
  await anon.req('GET', '/auth/me');
  const pub = await anon.req('GET', '/auth/public');
  assert.equal(pub.status, 200);
  const { joinCode } = (await admin.req('GET', '/settings/join-code')).body;
  assert.match(joinCode, /^[A-Z0-9]{3,4}-[A-Z0-9]{4}$/);
  const look = await anon.req('GET', `/auth/company-code/${joinCode.toLowerCase().replace('-', ' ')}`);
  assert.equal(look.body.found, true, 'code is forgiving about case and separators');
  assert.equal((await anon.req('GET', '/auth/company-code/ZZZZ-ZZZZ')).status, 404);
  const stamp = Date.now();
  const body = { accountType: 'employee', companyCode: joinCode, fullName: 'Test Signup', email: `signup${stamp}@example.com`, username: `signup${stamp}`, password: 'Signuptest123', acceptTerms: true, language: 'ar' };
  assert.equal((await anon.req('POST', '/auth/register', { ...body, companyCode: 'ZZZZ-ZZZZ' })).status, 400, 'unknown company code');
  assert.equal((await anon.req('POST', '/auth/register', { ...body, accountType: undefined })).status, 400, 'must choose owner or employee');
  assert.equal((await anon.req('POST', '/auth/register', { ...body, password: 'weak' })).status, 400);
  assert.equal((await anon.req('POST', '/auth/register', { ...body, acceptTerms: false })).status, 400);
  { const r = await anon.req('POST', '/auth/register', body); assert.equal(r.status, 202, JSON.stringify(r.body)); }
  // Same email again gives the same answer (no account enumeration).
  assert.equal((await anon.req('POST', '/auth/register', body)).status, 202);
  const blocked = await anon.req('POST', '/auth/login', { identifier: body.username, password: body.password });
  assert.equal(blocked.status, 401);
  assert.match(blocked.body.error, /approval/i);

  const pending = await admin.req('GET', `/users?status=pending&search=${body.username}`);
  const u = pending.body.items[0];
  assert.ok(u?.signupPending);
  assert.equal(u.role.key, 'EMPLOYEE');
  assert.equal(u.employeeNo, null, 'no staff number until approved');
  const approved = await admin.req('PATCH', `/users/${u.id}`, { isActive: true });
  assert.equal(approved.status, 200);
  assert.ok(approved.body.employeeNo > 0, 'approval hands out the next staff number');
  const ok = await new Session().login(body.username, body.password);
  assert.equal(ok.language, 'ar');
  assert.ok(!ok.permissions.includes('create_campaigns'), 'self-registered users start read-only');
  assert.equal((await admin.req('DELETE', `/users/${u.id}`)).status, 200);
});

test('join requests can be closed by the owner', async () => {
  const { joinCode } = (await admin.req('GET', '/settings/join-code')).body;
  assert.equal((await admin.req('PATCH', '/settings/join-code', { allowSignup: false })).status, 200);
  const anon = new Session();
  await anon.req('GET', '/auth/me');
  const r = await anon.req('POST', '/auth/register', { accountType: 'employee', companyCode: joinCode, fullName: 'Closed', email: 'closed@example.com', username: 'closed.user', password: 'Signuptest123', acceptTerms: true });
  assert.equal(r.status, 400);
  assert.equal((await admin.req('PATCH', '/settings/join-code', { allowSignup: true })).status, 200);
});
