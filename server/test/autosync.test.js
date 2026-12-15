/**
 * Daily automatic sync. Meta's Graph API is replaced by a fake in this process, and only the two
 * companies created here are synced, so no real connection is ever touched.
 */
import 'dotenv/config';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';

process.env.META_APP_ID ||= '1';
process.env.META_APP_SECRET ||= 'test-only';
const { syncCompany, isDue } = await import('../src/integrations/autoSync.js');
const { basePrisma } = await import('../src/db/prisma.js');
const { encrypt } = await import('../src/utils/crypto.js');

const db = new PrismaClient();
const STAMP = Date.now();
const DAY = 86400000;
const companies = {};
const calls = [];
let mode = 'ok';
const reply = (status, body) => new Response(JSON.stringify(body), { status });
globalThis.fetch = async (url) => {
  const u = new URL(String(url));
  assert.equal(u.hostname, 'graph.facebook.com', `unexpected request to ${u.hostname}`);
  const token = u.searchParams.get('access_token');
  calls.push(token);
  if (mode === 'expired') return reply(400, { error: { message: 'Error validating access token', code: 190 } });
  if (mode === 'down') return reply(500, { error: { message: 'Temporary problem', code: 2 } });
  const ext = `${token}-c1`;
  if (u.pathname.endsWith('/insights')) return reply(200, { data: [{ campaign_id: ext, campaign_name: `Ad of ${token}`, impressions: '1000', reach: '800', clicks: '50', spend: '123.45', date_start: '2026-12-14' }] });
  if (u.pathname.endsWith('/campaigns')) return reply(200, { data: [{ id: ext, name: `Ad of ${token}`, status: 'ACTIVE' }] });
  return reply(404, { error: { message: 'unknown', code: 1 } });
};

before(async () => {
  const role = await db.role.findUnique({ where: { key: 'ADMIN' } });
  for (const k of ['a', 'b']) {
    const c = await db.company.create({ data: { name: `Auto ${k} ${STAMP}`, joinCode: `AS${k}${String(STAMP).slice(-6)}`, status: 'ACTIVE' } });
    await db.companySettings.create({ data: { id: c.id, companyName: c.name, timezone: 'Africa/Cairo' } });
    const u = await db.user.create({ data: { companyId: c.id, employeeNo: 1, email: `auto${k}${STAMP}@sync.example`, username: `auto${k}${STAMP}`, fullName: 'Auto Owner', passwordHash: 'x', roleId: role.id } });
    await db.company.update({ where: { id: c.id }, data: { ownerId: u.id } });
    const i = await db.integration.create({ data: { companyId: c.id, provider: 'FACEBOOK', status: 'CONNECTED', accessTokenEnc: encrypt(`tok${k}${STAMP}`), connectedById: u.id, accounts: { create: { externalId: 'act_1', name: 'Ads', type: 'ad_account', selected: true } } } });
    companies[k] = { id: c.id, owner: u.id, integration: i.id };
  }
});
after(async () => {
  for (const c of Object.values(companies)) await db.company.delete({ where: { id: c.id } }).catch(() => {});
  await db.$disconnect(); await basePrisma.$disconnect();
});

const at = (iso) => new Date(iso);
const row = (k) => db.integration.findUnique({ where: { id: companies[k].integration } });
const set = (k, data) => db.integration.update({ where: { id: companies[k].integration }, data });
/** 10:00 in Cairo on the day `n` days from today. */
const morning = (n = 0) => at(`${new Date(Date.now() + n * DAY).toISOString().slice(0, 10)}T08:00:00Z`);

test('due once per local calendar day, from 6:00 company time', () => {
  const tz = 'Africa/Cairo'; // UTC+2 in December
  assert.equal(isDue(null, at('2026-12-15T03:59:00Z'), tz), false, '5:59 is too early');
  assert.equal(isDue(null, at('2026-12-15T04:00:00Z'), tz), true, '6:00 and never synced');
  assert.equal(isDue(at('2026-12-15T04:05:00Z'), at('2026-12-15T20:00:00Z'), tz), false, 'already done today');
  assert.equal(isDue(at('2026-12-14T21:30:00Z'), at('2026-12-15T05:00:00Z'), tz), true, 'late last night was yesterday');
  assert.equal(isDue(at('2026-12-14T22:30:00Z'), at('2026-12-15T05:00:00Z'), tz), false, '0:30 local is already today');
  assert.equal(isDue(null, at('2026-12-15T10:00:00Z'), 'Not/AZone'), true, 'a bad time zone falls back to UTC');
});

test('imports campaigns and daily results into the right company only, once a day', async () => {
  const r = await syncCompany(companies.a.id, morning());
  assert.deepEqual(r.map((x) => [x.ok, x.campaigns, x.metrics]), [[true, 1, 1]]);
  const mine = await db.campaign.findMany({ where: { companyId: companies.a.id }, include: { metrics: true } });
  assert.equal(mine.length, 1);
  assert.equal(mine[0].createdById, companies.a.owner);
  assert.equal(Number(mine[0].metrics[0].spend), 123.45);
  assert.equal(await db.campaign.count({ where: { companyId: companies.b.id } }), 0, "B got nothing from A's sync");
  assert.ok(calls.every((t) => t === `toka${STAMP}`), "only A's login was used");
  assert.ok(await db.activityLog.findFirst({ where: { companyId: companies.a.id, action: 'integration_sync' } }));

  const before = calls.length;
  assert.deepEqual(await syncCompany(companies.a.id, new Date(Math.max(+morning(), Date.now()))), [], 'not again the same day');
  assert.equal(calls.length, before);
  await syncCompany(companies.a.id, morning(1));
  assert.equal(await db.campaign.count({ where: { companyId: companies.a.id } }), 1, 'the next day updates, it does not duplicate');
});

test('a temporary failure is retried and reported once', async () => {
  mode = 'down';
  assert.equal((await syncCompany(companies.b.id, morning()))[0].ok, false);
  assert.equal((await row('b')).status, 'CONNECTED', 'still connected, so it is tried again');
  await syncCompany(companies.b.id, morning());
  assert.equal(await db.notification.count({ where: { userId: companies.b.owner, type: 'integration' } }), 1, 'one notice, not one per try');
  mode = 'ok';
  assert.equal((await syncCompany(companies.b.id, morning()))[0].ok, true, 'recovers by itself');
  assert.equal((await row('b')).lastError, null);
});

test('an expired login stops the daily sync and asks to reconnect', async () => {
  await set('b', { lastSyncAt: null, lastSyncStatus: null });
  mode = 'expired';
  await syncCompany(companies.b.id, morning());
  const r = await row('b');
  assert.equal(r.status, 'ERROR');
  assert.match(r.lastError, /Connect the account again/);
  const before = calls.length;
  assert.deepEqual(await syncCompany(companies.b.id, morning()), [], 'no more tries until someone reconnects');
  assert.equal(calls.length, before);
  mode = 'ok';
});

test('never runs at the same time as another sync, or without a chosen account', async () => {
  await set('a', { lastSyncAt: null, lastSyncStatus: 'running' });
  assert.deepEqual(await syncCompany(companies.a.id, morning()), [], 'someone pressed "Sync now"');
  await set('a', { lastSyncStatus: null });
  await db.integrationAccount.updateMany({ where: { integrationId: companies.a.integration }, data: { selected: false } });
  assert.deepEqual(await syncCompany(companies.a.id, morning()), []);
});
