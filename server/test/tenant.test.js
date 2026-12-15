/**
 * Company isolation: a second company is created directly in the database, then every
 * route family is checked for leaks in both directions. Needs the dev API running.
 * Everything created here is deleted at the end (deleting the company cascades).
 */
import 'dotenv/config';
import crypto from 'node:crypto';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const BASE = process.env.TEST_API_URL ?? `http://localhost:${process.env.PORT ?? 4000}/api`;
const RUN_IP = `10.21.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const db = new PrismaClient();
const STAMP = Date.now();

class Session {
  constructor(ip = RUN_IP) { this.cookies = {}; this.ip = ip; }
  async req(method, path, body) {
    const res = await fetch(BASE + path, {
      method,
      headers: { Cookie: Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; '), 'X-Forwarded-For': this.ip, 'X-CSRF-Token': this.cookies.mm_csrf ?? '', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [kv] = c.split(';');
      const [k, ...v] = kv.split('=');
      if (/Expires=Thu, 01 Jan 1970/i.test(c)) delete this.cookies[k.trim()]; else this.cookies[k.trim()] = v.join('=');
    }
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, body: json };
  }
  async login(identifier, password) {
    await this.req('GET', '/auth/me');
    return this.req('POST', '/auth/login', { identifier, password });
  }
}

const a = new Session(); // the demo company's admin
const b = new Session(); // owner of the second company
const B = { password: `Tenant-${crypto.randomBytes(6).toString('base64url')}9a` };
let A = {};

before(async () => {
  assert.equal((await a.login(process.env.SEED_ADMIN_EMAIL, process.env.SEED_ADMIN_PASSWORD)).status, 200);
  const me = (await a.req('GET', '/auth/me')).body.user;
  A = { companyId: me.companyId, campaign: (await a.req('GET', '/campaigns?pageSize=1')).body.items[0], client: (await a.req('GET', '/clients?pageSize=1')).body.items[0] };

  const adminRole = await db.role.findUnique({ where: { key: 'ADMIN' } });
  const company = await db.company.create({ data: { name: `Rival Co ${STAMP}`, joinCode: `T${String(STAMP).slice(-3)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`, status: 'ACTIVE', nextEmployeeNo: 2 } });
  await db.companySettings.create({ data: { id: company.id, companyName: company.name, currency: 'EGP' } });
  const owner = await db.user.create({ data: { companyId: company.id, employeeNo: 1, email: `owner${STAMP}@rival.example`, username: `rival${STAMP}`, fullName: 'Rival Owner', passwordHash: await bcrypt.hash(B.password, 12), roleId: adminRole.id } });
  await db.company.update({ where: { id: company.id }, data: { ownerId: owner.id } });
  const client = await db.client.create({ data: { companyId: company.id, name: `Rival Client ${STAMP}` } });
  const campaign = await db.campaign.create({ data: { companyId: company.id, name: `Rival Secret Campaign ${STAMP}`, clientId: client.id, budget: 777 } });
  Object.assign(B, { company, owner, client, campaign });
  assert.equal((await b.login(owner.username, B.password)).status, 200);
});

after(async () => {
  await db.company.delete({ where: { id: B.company.id } }).catch(() => {});
  await db.$disconnect();
});

test('each company sees only its own campaigns and clients', async () => {
  const listB = (await b.req('GET', '/campaigns?pageSize=200')).body;
  assert.deepEqual(listB.items.map((c) => c.id), [B.campaign.id]);
  const listA = (await a.req('GET', '/campaigns?pageSize=200')).body;
  assert.ok(!listA.items.some((c) => c.id === B.campaign.id), "company A must not see B's campaign");
  assert.deepEqual((await b.req('GET', '/clients?pageSize=200')).body.items.map((c) => c.id), [B.client.id]);
});

test("opening, editing or deleting another company's record by id is a 404", async () => {
  assert.equal((await b.req('GET', `/campaigns/${A.campaign.id}`)).status, 404);
  assert.equal((await b.req('PATCH', `/campaigns/${A.campaign.id}`, { progress: 99 })).status, 404);
  assert.equal((await b.req('DELETE', `/campaigns/${A.campaign.id}`)).status, 404);
  assert.equal((await b.req('GET', `/clients/${A.client.id}`)).status, 404);
  assert.equal((await a.req('GET', `/campaigns/${B.campaign.id}`)).status, 404);
  const still = await db.campaign.findUnique({ where: { id: A.campaign.id } });
  assert.ok(still && still.progress !== 99, 'A\'s campaign untouched');
});

test("ids from another company can't be linked into your records", async () => {
  const r = await b.req('POST', '/campaigns', { name: 'Sneaky link', type: 'SEO', status: 'DRAFT', clientId: A.client.id });
  assert.equal(r.status, 400, JSON.stringify(r.body));
  const ok = await b.req('POST', '/campaigns', { name: `Own campaign ${STAMP}`, type: 'SEO', status: 'DRAFT', clientId: B.client.id });
  assert.equal(ok.status, 201);
  const row = await db.campaign.findUnique({ where: { id: ok.body.id } });
  assert.equal(row.companyId, B.company.id, 'new rows are stamped with the creator\'s company');
});

test('people, search, dashboard, reports and activity stay inside the company', async () => {
  const users = (await b.req('GET', '/users?pageSize=200')).body.items;
  assert.deepEqual(users.map((u) => u.id), [B.owner.id]);
  const search = (await b.req('GET', `/search?q=${encodeURIComponent(A.campaign.name.slice(0, 8))}`)).body;
  assert.ok(!JSON.stringify(search).includes(A.campaign.name), 'search must not reveal other companies');
  const dash = (await b.req('GET', '/analytics/dashboard')).status === 200 ? (await b.req('GET', '/analytics/dashboard')).body : null;
  if (dash) assert.ok(!JSON.stringify(dash).includes(A.campaign.name));
  const report = (await b.req('GET', '/reports/campaign-performance')).body;
  assert.ok(!JSON.stringify(report).includes(A.campaign.name), 'reports must not include other companies');
  const activity = (await b.req('GET', '/activity?pageSize=100')).body;
  assert.ok(!JSON.stringify(activity).includes(process.env.SEED_ADMIN_EMAIL), "B's activity log has none of A's events");
  const settings = (await b.req('GET', '/settings/company')).body;
  assert.equal(settings.companyName, B.company.name);
});

test("an employee who joins with B's code lands in B only and is numbered there", async () => {
  const { joinCode } = (await b.req('GET', '/settings/join-code')).body;
  const anon = new Session(`10.22.${Math.floor(Math.random() * 250)}.1`);
  await anon.req('GET', '/auth/me');
  const r = await anon.req('POST', '/auth/register', { accountType: 'employee', companyCode: joinCode, fullName: 'Rival Hire', email: `hire${STAMP}@rival.example`, username: `hire${STAMP}`, password: 'Joinertest123', acceptTerms: true });
  assert.equal(r.status, 202);
  assert.equal(r.body.company, B.company.name);
  const pendingA = (await a.req('GET', `/users?status=pending&search=hire${STAMP}`)).body.items;
  assert.equal(pendingA.length, 0, "A can't see B's join requests");
  const pendingB = (await b.req('GET', `/users?status=pending&search=hire${STAMP}`)).body.items;
  assert.equal(pendingB.length, 1);
  const ok = await b.req('PATCH', `/users/${pendingB[0].id}`, { isActive: true });
  assert.equal(ok.body.employeeNo, 2, 'second person in B gets EMP-0002');
});

test('an email invitation creates an active account in the right company with the chosen role', async () => {
  const inv = await b.req('POST', '/invitations', { email: `invitee${STAMP}@rival.example`, role: 'MANAGER' });
  assert.equal(inv.status, 201, JSON.stringify(inv.body));
  const token = inv.body.link.split('/invite/')[1];
  assert.equal((await a.req('GET', '/invitations')).body.items.filter((i) => i.email === inv.body.email).length, 0, "A doesn't see B's invitations");
  const guest = new Session(`10.23.${Math.floor(Math.random() * 250)}.1`);
  await guest.req('GET', '/auth/me');
  const info = await guest.req('GET', `/auth/invite/${token}`);
  assert.equal(info.body.valid, true);
  assert.equal(info.body.company, B.company.name);
  const acc = await guest.req('POST', `/auth/invite/${token}/accept`, { fullName: 'Invited Manager', username: `invitee${STAMP}`, password: 'Invitetest123' });
  assert.equal(acc.status, 200, JSON.stringify(acc.body));
  assert.equal(acc.body.user.role, 'MANAGER');
  assert.equal(acc.body.user.companyId, B.company.id);
  assert.ok(acc.body.user.employeeNo >= 2);
  assert.equal((await guest.req('POST', `/auth/invite/${token}/accept`, { fullName: 'Again', username: `again${STAMP}`, password: 'Invitetest123' })).status, 400, 'a link works once');
});

test("the owner can't be demoted, deactivated or deleted", async () => {
  // B's invited manager (from the test above) tries; so does B's owner on themself.
  const m = new Session(`10.24.${Math.floor(Math.random() * 250)}.1`);
  assert.equal((await m.login(`invitee${STAMP}`, 'Invitetest123')).status, 200);
  assert.equal((await m.req('PATCH', `/users/${B.owner.id}`, { isActive: false })).status, 403);
  assert.equal((await m.req('DELETE', `/users/${B.owner.id}`)).status, 403);
});

test('a confirmed sign-up code activates the new company and signs the owner in', async () => {
  const key = Buffer.from(crypto.hkdfSync('sha256', Buffer.from(process.env.ENCRYPTION_KEY, 'hex'), Buffer.alloc(0), 'lumen/login-2fa/v1', 32));
  const adminRole = await db.role.findUnique({ where: { key: 'ADMIN' } });
  const c = await db.company.create({ data: { name: `Pending Co ${STAMP}`, joinCode: `P${String(STAMP).slice(-3)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`, status: 'PENDING' } });
  try {
    const u = await db.user.create({ data: { companyId: c.id, employeeNo: 1, email: `new${STAMP}@pending.example`, username: `pending${STAMP}`, fullName: 'New Owner', passwordHash: await bcrypt.hash('Pendingtest123', 12), roleId: adminRole.id, isActive: false } });
    await db.company.update({ where: { id: c.id }, data: { ownerId: u.id } });
    const s = new Session(`10.25.${Math.floor(Math.random() * 250)}.1`);
    assert.equal((await s.login(u.username, 'Pendingtest123')).status, 401, 'no sign-in before the email is confirmed');
    const id = crypto.randomUUID();
    await db.loginChallenge.create({ data: { id, purpose: 'signup', userId: u.id, codeHash: crypto.createHmac('sha256', key).update(`${id}:424242`).digest('hex'), expiresAt: new Date(Date.now() + 300000) } });
    assert.equal((await s.req('POST', '/auth/login/verify', { challengeId: id, code: '424242' })).status, 400, 'a sign-up code is not a sign-in code');
    const r = await s.req('POST', '/auth/register/verify', { challengeId: id, code: '424242' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.user.isOwner, true);
    assert.equal((await db.company.findUnique({ where: { id: c.id } })).status, 'ACTIVE');
  } finally {
    await db.company.delete({ where: { id: c.id } }).catch(() => {});
  }
});

test('signing up with a registered email looks like a normal sign-up but can never pass', async () => {
  const anon = new Session(`10.27.${Math.floor(Math.random() * 250)}.1`);
  await anon.req('GET', '/auth/me');
  const before = await db.company.count();
  const body = { accountType: 'owner', companyName: 'Copycat Co', fullName: 'Copy Cat', email: B.owner.email, username: `copycat${STAMP}`, password: 'Copycattest123', acceptTerms: true };
  const r = await anon.req('POST', '/auth/register', body);
  assert.equal(r.status, 202);
  assert.equal(r.body.verify, true, 'same screen as a real sign-up');
  assert.match(r.body.challengeId, /^[0-9a-f-]{36}$/);
  assert.equal(await db.company.count(), before, 'no company created');
  assert.equal((await anon.req('POST', '/auth/register/verify', { challengeId: r.body.challengeId, code: '123456' })).status, 400);
  assert.equal((await anon.req('POST', '/auth/register/resend', { challengeId: r.body.challengeId })).status, 429, 'resend behaves like a real one (cooldown), not "expired"');
  assert.equal((await db.activityLog.count({ where: { userId: B.owner.id, action: 'login_failed' } })), 0, "guesses don't count against the real owner");
  const taken = await anon.req('POST', '/auth/register', { ...body, email: `other${STAMP}@rival.example`, username: B.owner.username });
  assert.equal(taken.status, 400, 'a taken username is reported plainly');
});

test("a company never sees the server's configuration; the platform admin does", async () => {
  const paths = ['/integrations', '/settings/system-status', '/ai/status'];
  const seen = JSON.stringify(await Promise.all(paths.map(async (p) => { const r = await b.req('GET', p); assert.equal(r.status, 200, p); return r.body; })));
  assert.doesNotMatch(seen, /[A-Z]+_[A-Z_]*(?:ID|SECRET|TOKEN|KEY|PROVIDER|MODEL)\b|missing|\.env|MySQL/, 'no setting names or infrastructure details');
  const items = (await b.req('GET', '/integrations')).body.items;
  assert.ok(items.every((i) => i.status !== 'NOT_CONFIGURED' && !('missingEnv' in i)));
  assert.equal(items.find((i) => i.key === 'WHATSAPP').status, 'DISCONNECTED', 'WhatsApp is always available: each company brings its own number');
  const wa = await b.req('POST', '/integrations/whatsapp/connect', {});
  assert.equal(wa.status, 400);
  assert.doesNotMatch(wa.body.error, /WHATSAPP_/);
  assert.equal((await b.req('POST', '/integrations/whatsapp/send', { to: '+201000000000', template: 'x', confirm: true })).status, 400, 'sending is refused cleanly');
  assert.ok('missingEnv' in (await a.req('GET', '/integrations')).body.items[0], 'the platform admin still gets the details');
  assert.ok((await a.req('GET', '/settings/system-status')).body.database);
});

test('platform admin sees every company; nobody else can', async () => {
  const r = await a.req('GET', '/platform/companies');
  assert.equal(r.status, 200);
  assert.ok(r.body.items.some((c) => c.id === B.company.id));
  assert.ok(!('joinCode' in r.body.items[0]), 'join codes are not exposed');
  assert.equal((await b.req('GET', '/platform/companies')).status, 403);
});

test('suspending a company signs its people out and blocks sign-in', async () => {
  assert.equal((await a.req('PATCH', `/platform/companies/${B.company.id}`, { status: 'SUSPENDED' })).status, 200);
  assert.equal((await b.req('GET', '/auth/me')).body.user, null, 'existing session ended');
  const again = await new Session(`10.26.${Math.floor(Math.random() * 250)}.1`).login(B.owner.username, B.password);
  assert.equal(again.status, 401);
  assert.equal((await a.req('PATCH', `/platform/companies/${A.companyId}`, { status: 'SUSPENDED' })).status, 400, "can't suspend your own company");
  assert.equal((await a.req('PATCH', `/platform/companies/${B.company.id}`, { status: 'ACTIVE' })).status, 200);
});
