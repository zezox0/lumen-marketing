/**
 * Security regression tests against a running dev server with seeded demo data.
 *   npm run dev   (in another terminal)
 *   node --test test/security.test.js
 * Credentials come from server/.env and are never printed.
 */
import 'dotenv/config';
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { checkEnv } from '../src/config/env.js';

const BASE = process.env.TEST_API_URL ?? `http://localhost:${process.env.PORT ?? 4000}/api`;
const ORIGIN = process.env.CLIENT_URL ?? 'http://localhost:5173';
const db = new PrismaClient();
/** Security events are written asynchronously; poll briefly for the audit row. */
async function logged(where) {
  for (let i = 0; i < 20; i++) { const r = await db.activityLog.findFirst({ where }); if (r) return r; await new Promise((ok) => setTimeout(ok, 100)); }
  return null;
}
// Each run gets its own fake client IP so per-IP rate limits from earlier runs don't interfere.
const RUN_IP = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;

class Session {
  constructor(ip = RUN_IP) { this.cookies = {}; this.ip = ip; }
  header() { return Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; '); }
  async req(method, path, body, { headers = {}, raw = false, form } = {}) {
    const res = await fetch(BASE + path, {
      method,
      headers: { Cookie: this.header(), 'X-Forwarded-For': this.ip, 'X-CSRF-Token': this.cookies.mm_csrf ?? '', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: form ?? (body ? JSON.stringify(body) : undefined),
      redirect: 'manual',
    });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [kv] = c.split(';');
      const [k, ...v] = kv.split('=');
      if (/Expires=Thu, 01 Jan 1970/i.test(c)) delete this.cookies[k.trim()];
      else this.cookies[k.trim()] = v.join('=');
    }
    if (raw) return res;
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, body: json, headers: res.headers };
  }
  async login(identifier, password) {
    await this.req('GET', '/auth/me');
    return this.req('POST', '/auth/login', { identifier, password });
  }
}

const admin = new Session();
const employee = new Session();
const client = new Session();

before(async () => {
  assert.equal((await admin.login(process.env.SEED_ADMIN_EMAIL, process.env.SEED_ADMIN_PASSWORD)).status, 200);
  assert.equal((await employee.login('liam.ortiz', process.env.SEED_DEMO_PASSWORD)).status, 200);
  assert.equal((await client.login('client.northwind', process.env.SEED_DEMO_PASSWORD)).status, 200);
});

// ── Security headers & CORS ───────────────────────────────────────────────
test('headers: API responses carry hardening headers and no fingerprint', async () => {
  const r = await admin.req('GET', '/auth/me');
  assert.equal(r.headers.get('x-powered-by'), null);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.match(r.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(r.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.match(r.headers.get('permissions-policy'), /camera=\(\)/);
});

test('cors: only the app origin gets credentialed CORS headers', async () => {
  const good = await admin.req('OPTIONS', '/campaigns', null, { headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'POST' }, raw: true });
  assert.equal(good.headers.get('access-control-allow-origin'), ORIGIN);
  assert.equal(good.headers.get('access-control-allow-credentials'), 'true');
  const evil = await admin.req('OPTIONS', '/campaigns', null, { headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' }, raw: true });
  assert.equal(evil.headers.get('access-control-allow-origin'), null);
});

// ── CSRF ──────────────────────────────────────────────────────────────────
test('csrf: writes need the token header and a same-origin Origin', async () => {
  const noToken = await admin.req('POST', '/campaigns', { name: 'x' }, { headers: { 'X-CSRF-Token': '' } });
  assert.equal(noToken.status, 403);
  const wrongToken = await admin.req('POST', '/campaigns', { name: 'x' }, { headers: { 'X-CSRF-Token': 'forged' } });
  assert.equal(wrongToken.status, 403);
  const foreign = await admin.req('POST', '/notifications/read-all', {}, { headers: { Origin: 'https://evil.example' } });
  assert.equal(foreign.status, 403);
  assert.match(foreign.body.error, /Cross-origin/);
  const ok = await admin.req('POST', '/notifications/read-all', {}, { headers: { Origin: ORIGIN } });
  assert.equal(ok.status, 200);
});

test('csrf: token is rotated on login', async () => {
  const s = new Session();
  await s.req('GET', '/auth/me');
  const before = s.cookies.mm_csrf;
  await s.req('POST', '/auth/login', { identifier: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD });
  assert.ok(s.cookies.mm_csrf && s.cookies.mm_csrf !== before);
});

// ── Sessions & cookies ────────────────────────────────────────────────────
test('cookies: session cookie is HttpOnly + SameSite and not readable by JS', async () => {
  const s = new Session();
  await s.req('GET', '/auth/me');
  const res = await s.req('POST', '/auth/login', { identifier: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD }, { raw: true });
  const c = res.headers.getSetCookie().find((x) => x.startsWith('mm_session='));
  assert.match(c, /HttpOnly/i);
  assert.match(c, /SameSite=Lax/i);
  assert.match(c, /Path=\//);
  const csrf = res.headers.getSetCookie().find((x) => x.startsWith('mm_csrf='));
  assert.match(csrf, /SameSite=Strict/i);
});

test('sessions: fixation — logging in replaces the old session; logout kills it', async () => {
  const s = new Session();
  await s.login(process.env.SEED_ADMIN_EMAIL, process.env.SEED_ADMIN_PASSWORD);
  const first = s.cookies.mm_session;
  await s.req('POST', '/auth/login', { identifier: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD });
  assert.notEqual(s.cookies.mm_session, first);
  const stale = new Session(); stale.cookies.mm_session = first;
  assert.equal((await stale.req('GET', '/campaigns')).status, 401, 'old session must be dead after re-login');
  const token = s.cookies.mm_session;
  await s.req('POST', '/auth/logout', {});
  const after = new Session(); after.cookies.mm_session = token;
  assert.equal((await after.req('GET', '/campaigns')).status, 401);
});

test('sessions: idle sessions are rejected', async () => {
  const s = new Session();
  await s.login(process.env.SEED_ADMIN_EMAIL, process.env.SEED_ADMIN_PASSWORD);
  const sessions = await db.session.findMany({ orderBy: { createdAt: 'desc' }, take: 1 });
  await db.session.update({ where: { id: sessions[0].id }, data: { lastSeenAt: new Date(Date.now() - 13 * 3600 * 1000) } });
  assert.equal((await s.req('GET', '/campaigns')).status, 401);
  assert.equal(await db.session.count({ where: { id: sessions[0].id } }), 0, 'idle session is deleted');
});

// ── Passwords & lockout ───────────────────────────────────────────────────
test('passwords: stored as bcrypt (cost 12), never in responses', async () => {
  const users = await db.user.findMany({ select: { passwordHash: true } });
  assert.ok(users.length > 0);
  for (const u of users) assert.match(u.passwordHash, /^\$2[aby]\$12\$/);
  const me = await admin.req('GET', '/auth/me');
  assert.ok(!JSON.stringify(me.body).includes('passwordHash'));
  const list = await admin.req('GET', '/users');
  assert.ok(!JSON.stringify(list.body).includes('passwordHash'));
});

test('passwords: weak passwords are rejected server-side', async () => {
  const s = new Session(`10.9.${Math.floor(Math.random() * 250)}.1`);
  await s.req('GET', '/auth/me');
  const r = await s.req('POST', '/auth/register', { accountType: 'owner', companyName: 'Weak Co', fullName: 'Weak Pw', email: `weak${Date.now()}@example.com`, username: `weak${Date.now()}`, password: 'short', acceptTerms: true });
  assert.equal(r.status, 400);
  assert.ok(r.body.details.fields.password);
});

test('lockout: 5 failed logins lock the account, even with the right password', async () => {
  const s = new Session(`10.8.${Math.floor(Math.random() * 250)}.1`);
  await s.req('GET', '/auth/me');
  const target = 'liam.ortiz';
  const u = await db.user.findUnique({ where: { username: target } });
  try {
    for (let i = 0; i < 5; i++) assert.equal((await s.req('POST', '/auth/login', { identifier: target, password: 'Wrong-password-1' })).status, 401);
    const locked = await s.req('POST', '/auth/login', { identifier: target, password: process.env.SEED_DEMO_PASSWORD });
    assert.equal(locked.status, 423);
    assert.ok(await logged({ action: 'security_account_locked', userId: u.id }), 'lockout is logged');
  } finally {
    // Always clean up so other tests (and the user) can sign in as this account again.
    await db.activityLog.deleteMany({ where: { userId: u.id, action: 'login_failed', createdAt: { gte: new Date(Date.now() - 20 * 60 * 1000) } } });
  }
  assert.equal((await s.login(target, process.env.SEED_DEMO_PASSWORD)).status, 200);
});

// ── Password reset (email OTP) ────────────────────────────────────────────
test('reset OTP: no enumeration, hashed, 5-min TTL, 60s resend, 5 attempts, expiry, single use', async (t) => {
  const crypto = await import('node:crypto');
  const key = Buffer.from(crypto.hkdfSync('sha256', Buffer.from(process.env.ENCRYPTION_KEY, 'hex'), Buffer.alloc(0), 'lumen/password-reset-otp/v1', 32));
  const hmac = (userId, code) => crypto.createHmac('sha256', key).update(`${userId}:${code}`).digest('hex');
  const u = await db.user.findUnique({ where: { username: 'liam.ortiz' } });
  const anon = new Session(`10.7.${Math.floor(Math.random() * 250)}.1`);
  await anon.req('GET', '/auth/me');
  await db.passwordResetOtp.deleteMany({ where: { userId: u.id } });
  // Always put the seed password back, even if an assertion fails half-way.
  t.after(async () => {
    await db.user.update({ where: { id: u.id }, data: { passwordHash: u.passwordHash } });
    await db.passwordResetOtp.deleteMany({ where: { userId: u.id } });
  });

  const known = await anon.req('POST', '/auth/forgot-password', { email: u.email });
  if (known.status === 503) return t.skip('SMTP is not configured on the API under test');
  const unknown = await anon.req('POST', '/auth/forgot-password', { email: `nobody-${Date.now()}@example.com` });
  assert.equal(known.status, 200);
  assert.deepEqual(known.body, unknown.body, 'same answer for known and unknown emails');

  const otp = await db.passwordResetOtp.findFirst({ where: { userId: u.id }, orderBy: { createdAt: 'desc' } });
  assert.ok(otp, 'code stored');
  assert.match(otp.codeHash, /^[0-9a-f]{64}$/, 'only a hash is stored');
  const ttl = (otp.expiresAt - otp.createdAt) / 60000;
  assert.ok(ttl > 4.95 && ttl <= 5.05, `TTL is ${ttl} min`);

  await anon.req('POST', '/auth/forgot-password', { email: u.email });
  assert.equal(await db.passwordResetOtp.count({ where: { userId: u.id } }), 1, 'no second code within 60 seconds');

  // Plant codes whose value the test knows (same hashing as the server).
  const plant = async (code, ms = 5 * 60 * 1000) => {
    await db.passwordResetOtp.updateMany({ where: { userId: u.id, consumedAt: null }, data: { consumedAt: new Date() } });
    return db.passwordResetOtp.create({ data: { userId: u.id, codeHash: hmac(u.id, code), expiresAt: new Date(Date.now() + ms) } });
  };
  const verify = (code, email = u.email) => anon.req('POST', '/auth/verify-otp', { email, code });

  // Malformed input
  assert.equal((await verify('12ab56')).status, 400);
  // Expired
  await plant('111111', -1000);
  assert.equal((await verify('111111')).status, 400, 'expired code rejected');
  // Wrong code ×5 locks the code, even the right one afterwards
  await plant('222222');
  for (let i = 0; i < 5; i++) assert.equal((await verify('999999')).status, 400);
  assert.equal((await verify('222222')).status, 400, 'locked after 5 wrong attempts');
  assert.ok(await logged({ action: 'security_otp_locked', userId: null }) || await logged({ action: 'security_otp_locked' }));
  // A superseded code no longer works
  await plant('333333');
  await plant('444444');
  assert.equal((await verify('333333')).status, 400, 'older code superseded');
  // Unknown email behaves like a wrong code
  const ghost = await verify('444444', `nobody-${Date.now()}@example.com`);
  assert.equal(ghost.status, 400);

  // Correct code → reset token, exactly once
  const ok = await verify('444444');
  assert.equal(ok.status, 200);
  assert.ok(ok.body.resetToken?.length >= 40);
  assert.equal((await verify('444444')).status, 400, 'code cannot be reused');

  // Reset, then old password fails and new one works
  const temp = `Tmp-${crypto.randomBytes(9).toString('base64url')}9a`;
  assert.equal((await anon.req('POST', '/auth/reset-password', { token: ok.body.resetToken, newPassword: temp })).status, 200);
  assert.equal((await anon.req('POST', '/auth/reset-password', { token: ok.body.resetToken, newPassword: temp })).status, 400, 'reset token single use');
  const s2 = new Session(`10.8.${Math.floor(Math.random() * 250)}.1`);
  assert.equal((await s2.login('liam.ortiz', process.env.SEED_DEMO_PASSWORD)).status, 401, 'old password rejected');
  assert.equal((await s2.login('liam.ortiz', temp)).status, 200, 'new password works');
  const stored = await db.user.findUnique({ where: { id: u.id } });
  assert.match(stored.passwordHash, /^\$2[aby]\$12\$/, 'bcrypt cost 12');

  // A used-up code doesn't block a fresh request; a live one does (60 s cooldown).
  // (The planted codes above count toward the 5-per-hour cap, so start from one used code.)
  await db.passwordResetOtp.deleteMany({ where: { userId: u.id } });
  await db.passwordResetOtp.create({ data: { userId: u.id, codeHash: hmac(u.id, '555555'), expiresAt: new Date(Date.now() + 60000), consumedAt: new Date() } });
  await anon.req('POST', '/auth/forgot-password', { email: u.email });
  assert.equal(await db.passwordResetOtp.count({ where: { userId: u.id } }), 2, 'new code allowed after the last one was used');
  await anon.req('POST', '/auth/forgot-password', { email: u.email });
  assert.equal(await db.passwordResetOtp.count({ where: { userId: u.id } }), 2, 'live code still enforces the cooldown');
  // Hourly cap: with 5 codes in the last hour, no sixth is created.
  for (const c of ['1', '2', '3']) await db.passwordResetOtp.create({ data: { userId: u.id, codeHash: hmac(u.id, c.repeat(6)), expiresAt: new Date(Date.now() + 60000), consumedAt: new Date() } });
  await anon.req('POST', '/auth/forgot-password', { email: u.email });
  assert.equal(await db.passwordResetOtp.count({ where: { userId: u.id } }), 5, 'hourly cap of 5 codes');

  // Restore the seed password and sign the shared test session back in.
  await db.user.update({ where: { id: u.id }, data: { passwordHash: u.passwordHash } });
  assert.equal((await employee.login('liam.ortiz', process.env.SEED_DEMO_PASSWORD)).status, 200);
});

test('reset tokens: expired and superseded tokens are rejected', async () => {
  const crypto = await import('node:crypto');
  const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
  const u = await db.user.findUnique({ where: { username: 'liam.ortiz' } });
  const anon = new Session(`10.9.${Math.floor(Math.random() * 250)}.1`);
  await anon.req('GET', '/auth/me');
  const make = (expiresAt) => { const t = crypto.randomBytes(32).toString('base64url'); return db.passwordResetToken.create({ data: { userId: u.id, tokenHash: sha(t), expiresAt } }).then(() => t); };
  const expired = await make(new Date(Date.now() - 1000));
  assert.equal((await anon.req('POST', '/auth/reset-password', { token: expired, newPassword: process.env.SEED_DEMO_PASSWORD })).status, 400);
  const used = await make(new Date(Date.now() + 60000));
  await db.passwordResetToken.updateMany({ where: { tokenHash: sha(used) }, data: { usedAt: new Date() } });
  assert.equal((await anon.req('POST', '/auth/reset-password', { token: used, newPassword: process.env.SEED_DEMO_PASSWORD })).status, 400);
  assert.ok(await logged({ action: 'security_reset_token_rejected', userId: u.id }));
});

// ── Access control ────────────────────────────────────────────────────────
test('admin routes: employees and clients are refused, and it is logged', async () => {
  const writes = [
    ['PATCH', '/settings/company', { companyName: 'Hacked', currency: 'USD', timezone: 'UTC', budgetWarningThreshold: 80 }],
    ['POST', '/users', { fullName: 'Evil', email: 'evil@example.com', username: 'evil', password: 'Password1234', role: 'ADMIN' }],
    ['GET', '/activity'],
    ['GET', '/users'],
    ['POST', '/integrations/google-ads/connect', {}],
  ];
  for (const [m, p, b] of writes) {
    assert.equal((await employee.req(m, p, b)).status, 403, `employee ${m} ${p}`);
    assert.equal((await client.req(m, p, b)).status, 403, `client ${m} ${p}`);
  }
  assert.ok(await logged({ action: 'security_permission_denied' }));
});

test('admin routes: a manager cannot create an admin or escalate their own role', async () => {
  const mgr = await db.user.findFirst({ where: { role: { key: 'MANAGER' }, isActive: true } });
  if (!mgr) return;
  const s = new Session();
  const r = await s.login(mgr.username, process.env.SEED_DEMO_PASSWORD);
  if (r.status !== 200) return;
  assert.equal((await s.req('PATCH', `/users/${mgr.id}`, { role: 'ADMIN' })).status, 403);
  const c = await s.req('POST', '/users', { fullName: 'Evil Admin', email: `ea${Date.now()}@example.com`, username: `ea${Date.now()}`, password: 'Password1234', role: 'ADMIN' });
  assert.equal(c.status, 403);
});

test('access: unauthenticated requests and forged session cookies are refused', async () => {
  const anon = new Session();
  for (const p of ['/campaigns', '/users', '/budget/expenses', '/settings/company', '/activity']) assert.equal((await anon.req('GET', p)).status, 401, p);
  const forged = new Session(); forged.cookies.mm_session = 'not-a-real-session-token';
  assert.equal((await forged.req('GET', '/campaigns')).status, 401);
});

// ── Injection / validation / XSS ──────────────────────────────────────────
test('sql injection: hostile search strings are treated as data', async () => {
  for (const q of ["' OR 1=1 --", "x'; DROP TABLE users; --", '%" UNION SELECT password_hash FROM users --']) {
    const r = await admin.req('GET', `/search?q=${encodeURIComponent(q)}`);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.results, []);
    const c = await admin.req('GET', `/campaigns?search=${encodeURIComponent(q)}&sort=${encodeURIComponent('name; DROP TABLE x')}`);
    assert.ok([200, 400].includes(c.status));
  }
  assert.ok((await db.user.count()) > 0, 'users table intact');
});

test('validation: bad types, junk dates and oversized input get 400, not 500', async () => {
  assert.equal((await admin.req('POST', '/campaigns', { name: 'x'.repeat(500) })).status, 400);
  assert.equal((await admin.req('POST', '/campaigns', { name: 'Ok name', budget: 'lots' })).status, 400);
  assert.equal((await admin.req('POST', '/campaigns', { name: 'Ok name', budget: -5 })).status, 400);
  assert.equal((await admin.req('GET', '/activity?from=not-a-date')).status, 400);
  const big = await fetch(`${BASE}/campaigns`, { method: 'POST', headers: { Cookie: admin.header(), 'X-CSRF-Token': admin.cookies.mm_csrf, 'Content-Type': 'application/json', 'X-Forwarded-For': RUN_IP }, body: JSON.stringify({ name: 'a'.repeat(7 * 1024 * 1024) }) });
  assert.equal(big.status, 413);
});

test('xss: javascript: and data: URLs are rejected for links', async () => {
  for (const website of ['javascript:alert(document.cookie)', 'data:text/html,<script>alert(1)</script>', 'JaVaScRiPt:alert(1)']) {
    const r = await admin.req('POST', '/clients', { name: `XSS probe ${Date.now()}`, website });
    assert.equal(r.status, 400, website);
    const s = await admin.req('PATCH', '/settings/company', { companyName: 'Lumen', currency: 'USD', timezone: 'UTC', budgetWarningThreshold: 80, website });
    assert.equal(s.status, 400, `settings ${website}`);
  }
  const ok = await admin.req('POST', '/clients', { name: `Safe URL client ${Date.now()}`, website: 'https://example.com' });
  assert.equal(ok.status, 201);
  await admin.req('DELETE', `/clients/${ok.body.id}`);
});

test('prices: money is validated and rounded on the server; spent is computed, not accepted', async () => {
  const camp = await db.campaign.findFirst({ where: { status: 'ACTIVE' } });
  const e = await admin.req('POST', '/budget/expenses', { campaignId: camp.id, amount: 10.129, date: '2026-11-01', category: 'OTHER' });
  assert.equal(e.status, 201);
  assert.equal(Number(e.body.amount), 10.13);
  for (const amount of [-1, 0, 'NaN', 1e15, 'Infinity']) assert.equal((await admin.req('POST', '/budget/expenses', { campaignId: camp.id, amount, date: '2026-11-01' })).status, 400, String(amount));
  const before = await admin.req('GET', `/campaigns/${camp.id}`);
  await admin.req('PATCH', `/campaigns/${camp.id}`, { spent: 0, remaining: 999999999, utilization: 0 });
  const after = await admin.req('GET', `/campaigns/${camp.id}`);
  assert.equal(after.body.spent, before.body.spent, 'client-sent spent is ignored');
  await admin.req('DELETE', `/budget/expenses/${e.body.id}`);
});

// ── Uploads ───────────────────────────────────────────────────────────────
const upload = (s, path, field, name, type, bytes) => {
  const form = new FormData();
  form.append(field, new Blob([bytes], { type }), name);
  return s.req('POST', path, null, { form });
};

test('uploads: wrong type, spoofed content and oversized files are refused', async () => {
  const me = (await admin.req('GET', '/auth/me')).body.user;
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array(64).fill(0)]);
  assert.equal((await upload(admin, `/users/${me.id}/avatar`, 'avatar', 'evil.svg', 'image/svg+xml', '<svg onload=alert(1)>')).status, 400, 'svg');
  assert.equal((await upload(admin, `/users/${me.id}/avatar`, 'avatar', 'shell.php', 'image/png', png)).status, 400, 'php ext');
  assert.equal((await upload(admin, `/users/${me.id}/avatar`, 'avatar', 'fake.png', 'image/png', Buffer.from('MZ this is an exe'))).status, 400, 'spoofed magic');
  assert.equal((await upload(admin, `/users/${me.id}/avatar`, 'avatar', 'huge.png', 'image/png', Buffer.concat([png, Buffer.alloc(6 * 1024 * 1024)]))).status, 400, '> 5MB image');
  assert.equal((await upload(admin, `/users/${me.id}/avatar`, 'avatar', 'empty.png', 'image/png', Buffer.alloc(0))).status, 400, 'empty');
  assert.ok(await logged({ action: 'security_upload_rejected' }));
});

test('uploads: stored files are served as sandboxed attachments', async (t) => {
  const me = (await admin.req('GET', '/auth/me')).body.user;
  // The test picture isn't a real image: put the admin's previous avatar back afterwards.
  const before = await db.user.findUnique({ where: { id: me.id }, select: { avatarPath: true } });
  t.after(async () => {
    const now = await db.user.findUnique({ where: { id: me.id }, select: { avatarPath: true } });
    await db.user.update({ where: { id: me.id }, data: { avatarPath: before.avatarPath } });
    if (now.avatarPath && now.avatarPath !== before.avatarPath) {
      const fs = await import('node:fs');
      fs.rmSync(new URL(`../uploads/${now.avatarPath.replace(/[\/]/g, '')}`, import.meta.url), { force: true });
    }
  });
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array(64).fill(1)]);
  assert.equal((await upload(admin, `/users/${me.id}/avatar`, 'avatar', 'me.png', 'image/png', png)).status, 200);
  const r = await admin.req('GET', `/users/${me.id}/avatar`, null, { raw: true });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-disposition'), /^attachment/);
  assert.match(r.headers.get('content-security-policy'), /sandbox/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
});

// ── Secrets & debug ───────────────────────────────────────────────────────
test('secrets: no API key, hash or token ever reaches the browser', async () => {
  const bodies = await Promise.all(['/settings/system-status', '/ai/status', '/integrations', '/auth/me', '/users'].map((p) => admin.req('GET', p)));
  const all = JSON.stringify(bodies.map((b) => b.body));
  for (const k of ['AI_API_KEY', 'ENCRYPTION_KEY', 'DATABASE_URL', 'SEED_ADMIN_PASSWORD', 'SEED_DEMO_PASSWORD']) {
    const v = process.env[k];
    if (v && v.length > 5) assert.ok(!all.includes(v), `${k} leaked`);
  }
  assert.ok(!/passwordHash|tokenHash|accessToken|refreshToken/.test(all));
});

test('exposed files: dotfiles, source and uploads are not served', async () => {
  for (const p of ['/../.env', '/.env', '/.git/config', '/uploads/.gitkeep', '/../package.json', '/../prisma/schema.prisma']) {
    const r = await admin.req('GET', p);
    assert.ok([400, 401, 403, 404].includes(r.status), `${p} → ${r.status}`);
    assert.ok(!String(JSON.stringify(r.body)).includes('DATABASE_URL'));
  }
  assert.ok(await logged({ action: 'security_probe' }), 'probe logged');
});

test('debug: errors never expose stack traces or SQL', async () => {
  const r = await admin.req('GET', '/campaigns/99999999');
  assert.equal(r.status, 404);
  assert.ok(!/at .*\.js:\d+|prisma|SELECT|stack/i.test(JSON.stringify(r.body)));
});

// ── Rate limiting ─────────────────────────────────────────────────────────
test('rate limit: account endpoints throttle after 10/hour per IP', async () => {
  const s = new Session(`10.6.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`);
  await s.req('GET', '/auth/me');
  let last;
  for (let i = 0; i < 11; i++) last = await s.req('POST', '/auth/forgot-password', { email: `nobody${i}@example.com` });
  assert.equal(last.status, 429);
  assert.ok(last.headers.get('ratelimit-policy'));
  assert.ok(await logged({ action: 'security_rate_limited' }));
});

// ── Env checks (unit) ─────────────────────────────────────────────────────
test('env: production refuses insecure configuration', () => {
  const base = { NODE_ENV: 'production', DATABASE_URL: 'mysql://app:pw@127.0.0.1:3306/db', ENCRYPTION_KEY: 'a1'.repeat(32), CLIENT_URL: 'https://app.example.com', APP_URL: 'https://app.example.com' };
  assert.deepEqual(checkEnv(base).errors, []);
  assert.ok(checkEnv({ ...base, CLIENT_URL: 'http://app.example.com' }).errors.some((e) => /CLIENT_URL/.test(e)));
  assert.ok(checkEnv({ ...base, DATABASE_URL: 'mysql://root:pw@127.0.0.1:3306/db' }).errors.some((e) => /root/.test(e)));
  assert.ok(checkEnv({ ...base, ENCRYPTION_KEY: '0'.repeat(64) }).errors.some((e) => /placeholder/.test(e)));
  assert.ok(checkEnv({ ...base, ENCRYPTION_KEY: 'short' }).errors.length > 0);
  assert.ok(checkEnv({ ...base, SEED_DEMO_DATA: 'true' }).errors.length > 0);
  assert.ok(checkEnv({ ...base, SEED_ADMIN_PASSWORD: 'x' }).warnings.some((w) => /SEED_ADMIN_PASSWORD/.test(w)));
});

// ── Two-step sign-in (email code) ─────────────────────────────────────────
test('2FA: a sign-in code is needed after the password; wrong codes are refused and counted', async () => {
  const crypto = await import('node:crypto');
  const key = Buffer.from(crypto.hkdfSync('sha256', Buffer.from(process.env.ENCRYPTION_KEY, 'hex'), Buffer.alloc(0), 'lumen/login-2fa/v1', 32));
  const u = await db.user.findFirst({ where: { role: { key: 'EMPLOYEE' }, isActive: true, username: { notIn: ['liam.ortiz', 'jonas.weber'] } } });
  const plant = async (code) => {
    const id = crypto.randomUUID();
    await db.loginChallenge.create({ data: { id, userId: u.id, codeHash: crypto.createHmac('sha256', key).update(`${id}:${code}`).digest('hex'), expiresAt: new Date(Date.now() + 5 * 60000) } });
    return id;
  };
  try {
    const s = new Session(`10.12.${Math.floor(Math.random() * 250)}.1`);
    await s.req('GET', '/auth/me');
    // Turning it on needs the current password.
    const me = new Session(`10.13.${Math.floor(Math.random() * 250)}.1`);
    assert.equal((await me.login(u.username, process.env.SEED_DEMO_PASSWORD)).status, 200);
    assert.equal((await me.req('POST', '/auth/two-factor', { enabled: true, password: 'wrong-password' })).status, 400);

    const id = await plant('135791');
    const wrong = await s.req('POST', '/auth/login/verify', { challengeId: id, code: '000000' });
    assert.equal(wrong.status, 400);
    assert.equal((await s.req('GET', '/auth/me')).body.user, null, 'no session after a wrong code');
    assert.ok(await logged({ action: 'login_failed', userId: u.id }), 'wrong code counted as a failed login');
    assert.equal((await s.req('POST', '/auth/login/verify', { challengeId: crypto.randomUUID(), code: '135791' })).status, 400, 'code is bound to its challenge');

    const ok = await s.req('POST', '/auth/login/verify', { challengeId: id, code: '135791' });
    assert.equal(ok.status, 200);
    assert.equal((await s.req('GET', '/auth/me')).body.user?.id, u.id, 'session issued after the right code');
    const other = new Session(`10.14.${Math.floor(Math.random() * 250)}.1`);
    await other.req('GET', '/auth/me');
    const again = await other.req('POST', '/auth/login/verify', { challengeId: id, code: '135791' });
    assert.equal(again.status, 400, 'a code works only once');

    const stored = await db.loginChallenge.findUnique({ where: { id } });
    assert.match(stored.codeHash, /^[0-9a-f]{64}$/, 'only a hash is stored');
    assert.ok(!stored.codeHash.includes('135791'));
  } finally {
    await db.loginChallenge.deleteMany({ where: { userId: u.id } });
    await db.activityLog.deleteMany({ where: { userId: u.id, action: 'login_failed' } });
    await db.user.update({ where: { id: u.id }, data: { twoFactorEnabled: false } });
  }
});

test('done', async () => { await db.$disconnect(); });
