/**
 * Each company's own WhatsApp number. Runs the app in this process with Meta's Graph API replaced
 * by a fake, so nothing is ever sent to Meta. Needs the database; two companies are created and
 * deleted at the end.
 */
import 'dotenv/config';
import crypto from 'node:crypto';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const db = new PrismaClient();
const STAMP = Date.now();
const PASSWORD = `Whats-${crypto.randomBytes(6).toString('base64url')}9a`;
const realFetch = globalThis.fetch;
let BASE;
let server;

// ── Fake Graph API: two businesses, each token only sees its own number ─────
const NUMBERS = {
  'token-of-company-a-0123456789': { phone: '111000111', waba: '222000111', name: 'Alpha Shop' },
  'token-of-company-b-0123456789': { phone: '111000222', waba: '222000222', name: 'Beta Shop' },
};
const expired = new Set();
const sent = [];
const reply = (status, body) => new Response(JSON.stringify(body), { status });
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(String(url));
  if (u.hostname !== 'graph.facebook.com') return realFetch(url, opts);
  const token = opts.headers.Authorization?.replace('Bearer ', '');
  const n = NUMBERS[token];
  if (!n || expired.has(token)) return reply(401, { error: { message: 'Invalid OAuth access token.', code: 190 } });
  const [, , id, what] = u.pathname.split('/');
  if (id === n.phone && !what) return reply(200, { display_phone_number: '+20 100 000 0000', verified_name: n.name, id });
  if (id === n.waba && what === 'phone_numbers') return reply(200, { data: [{ id: n.phone }] });
  if (id === '222999999' && what === 'phone_numbers') return reply(200, { data: [{ id: '5' }] }); // readable, but another number's account
  if (id === n.waba && what === 'message_templates') return reply(200, { data: [{ name: 'hello', status: 'APPROVED', language: 'ar', category: 'UTILITY', components: [{ type: 'BODY', text: 'hi' }] }] });
  if (id === n.phone && what === 'messages') { sent.push({ from: id, body: JSON.parse(opts.body) }); return reply(200, { messages: [{ id: `wamid.${STAMP}.${sent.length}` }] }); }
  return reply(400, { error: { message: 'Unsupported get request. Object does not exist', code: 100, error_subcode: 33 } });
};

class Session {
  constructor(ip) { this.cookies = {}; this.ip = ip; }
  async req(method, path, body) {
    const res = await realFetch(BASE + path, { method, headers: { Cookie: Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; '), 'X-Forwarded-For': this.ip, 'X-CSRF-Token': this.cookies.mm_csrf ?? '', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const [k, ...v] = kv.split('='); this.cookies[k.trim()] = v.join('='); }
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, body: json };
  }
}
const A = { s: new Session('10.51.1.1'), token: 'token-of-company-a-0123456789', secret: crypto.randomBytes(16).toString('hex') };
const B = { s: new Session('10.51.1.2'), token: 'token-of-company-b-0123456789', secret: crypto.randomBytes(16).toString('hex') };
const details = (c, extra) => ({ phoneNumberId: NUMBERS[c.token].phone, wabaId: NUMBERS[c.token].waba, accessToken: c.token, ...extra });
const card = async (c) => (await c.s.req('GET', '/integrations')).body.items.find((i) => i.key === 'WHATSAPP');
const row = (c) => db.integration.findUnique({ where: { companyId_provider: { companyId: c.id, provider: 'WHATSAPP' } } });

before(async () => {
  const { createApp } = await import('../src/app.js');
  server = await new Promise((ok) => { const x = createApp().listen(0, '127.0.0.1', () => ok(x)); });
  BASE = `http://127.0.0.1:${server.address().port}/api`;
  const role = await db.role.findUnique({ where: { key: 'ADMIN' } });
  const passwordHash = await bcrypt.hash(PASSWORD, 12);
  for (const [c, n] of [[A, 'a'], [B, 'b']]) {
    const company = await db.company.create({ data: { name: `WhatsApp Co ${n} ${STAMP}`, joinCode: `W${n}${crypto.randomBytes(5).toString('hex')}`, status: 'ACTIVE' } });
    c.id = company.id;
    await db.companySettings.create({ data: { id: company.id, companyName: company.name } });
    const u = await db.user.create({ data: { companyId: company.id, email: `wa-${n}-${STAMP}@wa.example`, username: `wa-${n}-${STAMP}`, fullName: 'WA Owner', passwordHash, roleId: role.id } });
    await db.company.update({ where: { id: company.id }, data: { ownerId: u.id } });
    await c.s.req('GET', '/auth/me');
    assert.equal((await c.s.req('POST', '/auth/login', { identifier: u.username, password: PASSWORD })).status, 200);
  }
});

after(async () => {
  await db.company.deleteMany({ where: { id: { in: [A.id, B.id].filter(Boolean) } } });
  await db.$disconnect();
  await new Promise((ok) => { server.close(ok); server.closeAllConnections(); });
  (await import('../src/db/prisma.js')).basePrisma.$disconnect();
});

test('a company starts disconnected; wrong details are refused and nothing is saved', async () => {
  assert.equal((await card(A)).status, 'DISCONNECTED');
  assert.equal((await A.s.req('POST', '/integrations/whatsapp/connect', { phoneNumberId: '../me', wabaId: 'abc', accessToken: 'x' })).status, 400);
  const badToken = await A.s.req('POST', '/integrations/whatsapp/connect', details(A, { accessToken: 'nobody-knows-this-token-000' }));
  assert.equal(badToken.status, 400);
  assert.match(badToken.body.error, /access token/);
  assert.equal((await A.s.req('POST', '/integrations/whatsapp/connect', details(A, { phoneNumberId: '999888777' }))).status, 400, 'unknown number');
  assert.match((await A.s.req('POST', '/integrations/whatsapp/connect', details(A, { wabaId: '222999999' }))).body.error, /does not belong/);
  assert.equal((await row(A)).accessTokenEnc, null);
  assert.equal((await A.s.req('GET', '/integrations/whatsapp/templates')).status, 400);
});

test('connecting stores the secrets encrypted and never returns them', async () => {
  assert.equal((await A.s.req('POST', '/integrations/whatsapp/connect', details(A, { appSecret: A.secret }))).status, 200);
  assert.equal((await card(A)).status, 'CONNECTED');
  const r = await row(A);
  assert.ok(!JSON.stringify(r).includes(A.token) && !JSON.stringify(r).includes(A.secret), 'plain secrets are not in the database');
  const seen = JSON.stringify(await Promise.all(['/integrations', '/integrations/whatsapp/settings', '/integrations/whatsapp/templates', '/activity'].map((p) => A.s.req('GET', p))));
  for (const x of [A.token, A.secret, r.accessTokenEnc, r.config.appSecretEnc]) assert.ok(!seen.includes(x));
});

test("one company's connection is invisible and unusable to another", async () => {
  assert.equal((await card(B)).status, 'DISCONNECTED');
  assert.deepEqual((await B.s.req('GET', '/integrations/whatsapp/settings')).body, { connected: false });
  assert.equal((await B.s.req('POST', '/integrations/whatsapp/send', { to: '+201000000000', template: 'hello', confirm: true })).status, 400);
  assert.equal(sent.length, 0);
  assert.equal((await B.s.req('POST', '/integrations/whatsapp/connect', details(B, { appSecret: B.secret }))).status, 200);
  for (const c of [A, B]) assert.equal((await c.s.req('POST', '/integrations/whatsapp/send', { to: '+201000000000', template: 'hello', language: 'ar', confirm: true })).status, 200);
  assert.deepEqual(sent.map((m) => m.from), [NUMBERS[A.token].phone, NUMBERS[B.token].phone], 'each company sends from its own number');
  assert.equal((await A.s.req('GET', '/integrations/whatsapp/messages')).body.items.length, 1);
});

test('replies: only a correctly signed call is accepted, and only into its own company', async () => {
  const rowA = await row(A);
  const path = `/webhooks/whatsapp/${rowA.id}`;
  const hook = (p, body, secret) => { const raw = JSON.stringify(body); return realFetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': `sha256=${crypto.createHmac('sha256', secret).update(raw).digest('hex')}` }, body: raw }); };
  const payload = (phone, id) => ({ entry: [{ changes: [{ value: { metadata: { phone_number_id: phone }, messages: [{ id, from: '201111111111', type: 'text', text: { body: 'reply' } }], statuses: [{ id: `wamid.${STAMP}.2`, status: 'read' }] } }] }] });
  const ask = (token) => realFetch(`${BASE}${path}?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=12345`);
  const ok = await ask(rowA.config.verifyToken);
  assert.equal(await ok.text(), '12345');
  assert.equal((await ask('wrong')).status, 403);
  assert.equal((await hook(path, payload(NUMBERS[A.token].phone, `in-x-${STAMP}`), B.secret)).status, 401, "another company's secret does not work");
  assert.equal((await hook('/webhooks/whatsapp/999999999', payload('1', 'x'), A.secret)).status, 401);
  assert.equal((await hook(path, payload(NUMBERS[B.token].phone, `in-b-${STAMP}`), A.secret)).status, 200, "signed, but for someone else's number");
  assert.equal((await hook(path, payload(NUMBERS[A.token].phone, `in-a-${STAMP}`), A.secret)).status, 200);
  let got; for (let i = 0; i < 30 && !got; i++) { got = await db.whatsAppMessage.findUnique({ where: { waMessageId: `in-a-${STAMP}` } }); await new Promise((r) => setTimeout(r, 50)); }
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(got.companyId, A.id);
  assert.equal(await db.whatsAppMessage.count({ where: { waMessageId: { in: [`in-b-${STAMP}`, `in-x-${STAMP}`] } } }), 0);
  assert.equal((await db.whatsAppMessage.findUnique({ where: { waMessageId: `wamid.${STAMP}.2` } })).status, 'sent', "A's webhook can't change B's message");
});

test('a failed update keeps the working connection; a new token keeps the reply settings', async () => {
  const before = await row(A);
  assert.equal((await A.s.req('POST', '/integrations/whatsapp/connect', details(A, { accessToken: 'nobody-knows-this-token-000' }))).status, 400);
  assert.deepEqual((await row(A)).config, before.config);
  assert.equal((await card(A)).status, 'CONNECTED');
  assert.equal((await A.s.req('POST', '/integrations/whatsapp/connect', details(A))).status, 200);
  const now = await row(A);
  assert.equal(now.config.verifyToken, before.config.verifyToken);
  assert.equal(now.config.appSecretEnc, before.config.appSecretEnc);
});

test('an expired token asks to reconnect; disconnecting deletes every secret', async () => {
  expired.add(A.token);
  assert.equal((await A.s.req('GET', '/integrations/whatsapp/templates')).status, 502);
  assert.equal((await card(A)).status, 'ERROR');
  assert.equal((await A.s.req('POST', '/integrations/whatsapp/disconnect')).status, 200);
  const r = await row(A);
  assert.equal(r.accessTokenEnc, null);
  assert.equal(r.config, null);
  assert.equal((await card(B)).status, 'CONNECTED', 'the other company is not affected');
});
