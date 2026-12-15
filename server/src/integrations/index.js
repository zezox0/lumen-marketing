import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { env } from '../config/env.js';
import { tenant } from '../db/tenant.js';
import { encrypt, decrypt, randomToken } from '../utils/crypto.js';
import { badRequest, HttpError } from '../utils/http.js';
import { googleAds } from './providers/googleAds.js';
import { meta } from './providers/meta.js';
import { whatsapp, describeWhatsAppError, isTokenError } from './providers/whatsapp.js';

export const CATALOG = [
  { key: 'GOOGLE_ADS', slug: 'google', name: 'Google Ads', provider: googleAds, description: 'Import campaigns and sync spend, impressions, clicks, conversions, CTR and CPC from Google Ads.', docs: 'https://developers.google.com/google-ads/api/docs/start' },
  { key: 'FACEBOOK', slug: 'meta', name: 'Facebook & Meta Ads', provider: meta, description: 'Connect Facebook Pages and Meta ad accounts to sync paid campaign insights and page audience size.', docs: 'https://developers.facebook.com/docs/marketing-apis' },
  { key: 'INSTAGRAM', slug: 'meta', name: 'Instagram', provider: meta, linkedTo: 'FACEBOOK', description: 'Instagram Business accounts linked to your Facebook Pages (via Meta login): followers and media counts.', docs: 'https://developers.facebook.com/docs/instagram-platform' },
  { key: 'WHATSAPP', slug: 'whatsapp', name: 'WhatsApp Business', provider: whatsapp, description: 'WhatsApp: connect your own business number, send templates approved by Meta and receive your customers’ replies.', docs: 'https://developers.facebook.com/docs/whatsapp/cloud-api' },
];
const bySlug = { google: googleAds, meta, whatsapp };
export const providerFor = (slug) => {
  const p = bySlug[slug];
  if (!p) throw badRequest('Unknown integration');
  return p;
};

/** Which server keys are set. WhatsApp is left out: companies bring their own credentials. */
export function integrationEnvStatus() {
  return CATALOG.filter((c) => c.key !== 'WHATSAPP').map((c) => ({ key: c.key, name: c.name, configured: c.provider.missingEnv().length === 0, missing: c.provider.missingEnv() }));
}

/** Each company has its own row per provider (unique on companyId + provider). */
const byProvider = (provider) => ({ companyId_provider: { companyId: tenant.companyId(), provider } });
const ensureRow = (provider) => prisma.integration.upsert({ where: byProvider(provider), create: { provider }, update: {}, include: { accounts: true } });

/** What a company sees when the platform has not switched an integration on. Never names server settings. */
export const NOT_AVAILABLE = 'This integration is not available yet.';

/**
 * Cards for the Integrations page. "CONNECTED" is only shown after a successful verification call.
 * Companies are customers of the platform: which server settings are missing is the operator's
 * business, so only `technical` callers (the platform admin) get `missingEnv` and the provider docs.
 */
export async function listIntegrations({ technical = false } = {}) {
  const rows = await Promise.all(CATALOG.map((c) => ensureRow(c.key)));
  return CATALOG.map((c, i) => {
    const row = rows[i];
    const missing = c.provider.missingEnv();
    let status = missing.length ? 'NOT_CONFIGURED' : row.status === 'NOT_CONFIGURED' ? 'DISCONNECTED' : row.status;
    let accounts = row.accounts;
    if (c.key === 'INSTAGRAM') {
      const fb = rows[CATALOG.findIndex((x) => x.key === 'FACEBOOK')];
      accounts = fb.accounts.filter((a) => a.type === 'instagram');
      status = missing.length ? 'NOT_CONFIGURED' : fb.status === 'CONNECTED' ? (accounts.length ? 'CONNECTED' : 'DISCONNECTED') : fb.status === 'ERROR' ? 'ERROR' : 'DISCONNECTED';
    }
    if (!technical && status === 'NOT_CONFIGURED') status = 'UNAVAILABLE';
    return {
      key: c.key, slug: c.slug, name: c.name, description: c.description, linkedTo: c.linkedTo ?? null,
      oauth: c.provider.oauth, status, ...(technical ? { missingEnv: missing, docs: c.docs } : {}),
      externalUser: c.key === 'INSTAGRAM' ? null : row.externalUser,
      connectedAt: row.connectedAt, verifiedAt: row.verifiedAt, lastSyncAt: c.key === 'INSTAGRAM' ? rows[1].lastSyncAt : row.lastSyncAt,
      lastSyncStatus: c.key === 'INSTAGRAM' ? rows[1].lastSyncStatus : row.lastSyncStatus,
      lastError: row.lastError,
      accounts: accounts.map((a) => ({ id: a.id, externalId: a.externalId, name: a.name, type: a.type, selected: a.selected, meta: a.meta })),
    };
  });
}

export async function startOAuth(slug, userId) {
  const p = providerFor(slug);
  if (!p.oauth) throw badRequest('This integration does not use OAuth');
  const missing = p.missingEnv();
  if (missing.length) throw new HttpError(400, NOT_AVAILABLE);
  const state = randomToken(32);
  await prisma.oAuthState.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await prisma.oAuthState.create({ data: { state, provider: slug, userId, expiresAt: new Date(Date.now() + 10 * 60 * 1000) } });
  return p.authUrl(state);
}

export async function completeOAuth(slug, { code, state, userId }) {
  const p = providerFor(slug);
  const s = await prisma.oAuthState.findUnique({ where: { state: String(state ?? '') } });
  if (!s || s.provider !== slug || s.userId !== userId || s.expiresAt < new Date()) throw badRequest('The authorization request expired or is invalid. Please try connecting again.');
  await prisma.oAuthState.delete({ where: { state: s.state } });
  if (!code) throw badRequest('Authorization was cancelled');
  const tokens = await p.exchangeCode(String(code));
  const v = await p.verify(tokens.accessToken); // throws if the token doesn't actually work
  const row = await prisma.integration.update({
    where: byProvider(p.key),
    data: {
      status: 'CONNECTED', accessTokenEnc: encrypt(tokens.accessToken), refreshTokenEnc: tokens.refreshToken ? encrypt(tokens.refreshToken) : undefined,
      tokenExpiresAt: tokens.expiresAt, externalUser: v.externalUser, connectedById: userId, connectedAt: new Date(), verifiedAt: new Date(), lastError: null,
    },
  });
  await refreshAccounts(slug).catch((e) => prisma.integration.update({ where: { id: row.id }, data: { lastError: `Connected, but listing accounts failed: ${e.message}` } }));
  return row;
}

/** Returns a valid access token, refreshing (Google) when expired. */
async function accessToken(p) {
  const row = await prisma.integration.findUnique({ where: byProvider(p.key) });
  if (!row || row.status !== 'CONNECTED' || !row.accessTokenEnc) throw badRequest('Integration is not connected');
  if (row.tokenExpiresAt && row.tokenExpiresAt < new Date(Date.now() + 60000)) {
    if (!row.refreshTokenEnc || !p.refresh) {
      await prisma.integration.update({ where: { id: row.id }, data: { status: 'ERROR', lastError: RECONNECT } });
      throw badRequest(RECONNECT);
    }
    const t = await p.refresh(decrypt(row.refreshTokenEnc));
    await prisma.integration.update({ where: { id: row.id }, data: { accessTokenEnc: encrypt(t.accessToken), tokenExpiresAt: t.expiresAt } });
    return t.accessToken;
  }
  return decrypt(row.accessTokenEnc);
}

export async function refreshAccounts(slug) {
  const p = providerFor(slug);
  if (!p.listAccounts) return [];
  const token = await accessToken(p);
  const accounts = await p.listAccounts(token);
  const row = await prisma.integration.findUnique({ where: byProvider(p.key) });
  for (const a of accounts) {
    await prisma.integrationAccount.upsert({
      where: { integrationId_externalId_type: { integrationId: row.id, externalId: a.externalId, type: a.type } },
      create: { integrationId: row.id, ...a },
      update: { name: a.name, meta: a.meta },
    });
  }
  return accounts;
}

export async function setSelectedAccounts(slug, ids) {
  const p = providerFor(slug);
  const row = await prisma.integration.findUnique({ where: byProvider(p.key) });
  if (!row) throw badRequest('Integration is not set up');
  await prisma.$transaction([
    prisma.integrationAccount.updateMany({ where: { integrationId: row.id }, data: { selected: false } }),
    prisma.integrationAccount.updateMany({ where: { integrationId: row.id, id: { in: ids } }, data: { selected: true } }),
  ]);
}

// ── WhatsApp: each company's own number ──────────────────────────────────────

/**
 * Connects (or updates) the current company's WhatsApp number. Meta must accept the details first:
 * a failed attempt saves nothing, so it can't break a connection that already works.
 * The token and app secret are stored encrypted and never leave the server again.
 */
export async function connectWhatsApp(userId, { phoneNumberId, wabaId, accessToken: token, appSecret }) {
  let v;
  try { v = await whatsapp.verify({ token, phoneNumberId, wabaId }); } catch (err) { throw new HttpError(400, describeWhatsAppError(err)); }
  const row = await ensureRow('WHATSAPP');
  // Updating the token alone keeps the reply settings already registered with Meta.
  const before = row.config?.phoneNumberId === phoneNumberId ? row.config : null;
  return prisma.integration.update({
    where: byProvider('WHATSAPP'),
    data: {
      status: 'CONNECTED', accessTokenEnc: encrypt(token), externalUser: v.externalUser,
      config: { phoneNumberId, wabaId, phone: v.phone, appSecretEnc: appSecret ? encrypt(appSecret) : before?.appSecretEnc ?? null, verifyToken: before?.verifyToken ?? randomToken(18) },
      connectedById: userId, connectedAt: new Date(), verifiedAt: new Date(), lastError: null,
    },
  });
}

/** The current company's credentials, for calls to Meta only. */
async function whatsappCreds() {
  const row = await prisma.integration.findUnique({ where: byProvider('WHATSAPP') });
  if (row?.status !== 'CONNECTED' || !row.accessTokenEnc || !row.config?.phoneNumberId) throw badRequest('WhatsApp is not connected');
  return { token: decrypt(row.accessTokenEnc), phoneNumberId: row.config.phoneNumberId, wabaId: row.config.wabaId };
}

/** Runs `fn` with the company's credentials. A token Meta no longer accepts turns the card into "reconnect". */
export async function withWhatsApp(fn) {
  const creds = await whatsappCreds();
  try {
    return await fn(creds);
  } catch (err) {
    const message = describeWhatsAppError(err);
    if (isTokenError(err)) await prisma.integration.update({ where: byProvider('WHATSAPP'), data: { status: 'ERROR', lastError: message } });
    throw new HttpError(502, message);
  }
}
export const requireWhatsApp = async () => { await whatsappCreds(); };

/** What the company pastes into its Meta app to receive replies, plus the IDs to prefill the form. No secrets. */
export async function whatsappSettings() {
  const row = await prisma.integration.findUnique({ where: byProvider('WHATSAPP') });
  if (!row?.config?.phoneNumberId) return { connected: false };
  return {
    connected: row.status === 'CONNECTED', phoneNumberId: row.config.phoneNumberId, wabaId: row.config.wabaId,
    hasAppSecret: !!row.config.appSecretEnc, webhookUrl: `${env.APP_URL}/api/webhooks/whatsapp/${row.id}`, verifyToken: row.config.verifyToken,
    publicUrl: env.APP_URL.startsWith('https://'),
  };
}

export async function disconnect(slug) {
  const p = providerFor(slug);
  const row = await prisma.integration.findUnique({ where: byProvider(p.key) });
  if (row?.accessTokenEnc && p.revoke) await p.revoke(decrypt(row.accessTokenEnc)).catch(() => {});
  await prisma.integration.update({
    where: byProvider(p.key),
    data: { status: 'DISCONNECTED', accessTokenEnc: null, refreshTokenEnc: null, tokenExpiresAt: null, externalUser: null, verifiedAt: null, lastError: null, config: Prisma.DbNull },
  });
  await prisma.integrationAccount.deleteMany({ where: { integrationId: row.id } });
}

/** Upserts a local campaign for an external one, then upserts its daily metrics with a verified source. */
async function storeMetrics(source, externalSource, platform, rows, userId) {
  const campaignIds = new Map();
  let metrics = 0;
  for (const r of rows) {
    let id = campaignIds.get(r.externalId);
    if (!id) {
      const existing = await prisma.campaign.findFirst({ where: { externalSource, externalId: r.externalId }, select: { id: true } });
      id = existing?.id ?? (await prisma.campaign.create({
        data: {
          name: r.name.slice(0, 160), externalSource, externalId: r.externalId, status: r.status, platform, type: 'PAID_ADVERTISING',
          objective: r.objective ?? null, startDate: r.startDate ? new Date(r.startDate) : null, endDate: r.endDate ? new Date(r.endDate) : null,
          description: `Imported from ${externalSource === 'GOOGLE_ADS' ? 'Google Ads' : 'Meta Ads'}.`, createdById: userId,
        },
      })).id;
      if (existing) await prisma.campaign.update({ where: { id }, data: { status: r.status } });
      campaignIds.set(r.externalId, id);
    }
    const date = new Date(`${r.date}T00:00:00Z`);
    const data = { impressions: r.impressions, reach: r.reach ?? 0, clicks: r.clicks, conversions: r.conversions, engagement: r.engagement ?? 0, spend: Math.round(r.spend * 100) / 100, revenue: Math.round((r.revenue ?? 0) * 100) / 100 };
    await prisma.campaignMetric.upsert({ where: { campaignId_date_source: { campaignId: id, date, source } }, create: { campaignId: id, date, source, ...data }, update: data });
    metrics++;
  }
  return { campaigns: campaignIds.size, metrics };
}

/** Shown to the company when the provider no longer accepts the saved login. */
export const RECONNECT = 'The connection has expired. Connect the account again.';
const loginExpired = (err) => err.message === RECONNECT || err.body?.error?.code === 190 || err.body?.error === 'invalid_grant' || (err.body && err.status === 401);

export async function sync(slug, userId) {
  const p = providerFor(slug);
  const row = await prisma.integration.findUnique({ where: byProvider(p.key), include: { accounts: true } });
  if (!row || row.status !== 'CONNECTED') throw badRequest('Connect the integration before syncing');
  const selected = row.accounts.filter((a) => a.selected);
  if (!selected.length) throw badRequest('Select at least one account to sync');
  // Claimed in one step, so the daily sync and a person pressing "Sync now" can't import the same
  // campaign twice. A claim older than 30 minutes is from a server that stopped half way.
  const claimed = await prisma.integration.updateMany({
    where: { id: row.id, OR: [{ lastSyncStatus: null }, { lastSyncStatus: { not: 'running' } }, { updatedAt: { lt: new Date(Date.now() - 30 * 60 * 1000) } }] },
    data: { lastSyncStatus: 'running' },
  });
  if (!claimed.count) throw new HttpError(409, 'A sync is already running. Please wait a moment.');
  try {
    const token = await accessToken(p);
    const totals = { campaigns: 0, metrics: 0, accounts: 0 };
    for (const a of selected) {
      if (slug === 'google' && a.type === 'ad_account') {
        const r = await storeMetrics('GOOGLE_ADS', 'GOOGLE_ADS', 'GOOGLE', await p.fetchCampaignMetrics(token, a.externalId), userId);
        totals.campaigns += r.campaigns; totals.metrics += r.metrics; totals.accounts++;
      } else if (slug === 'meta' && a.type === 'ad_account') {
        const r = await storeMetrics('META_ADS', 'META_ADS', 'FACEBOOK', await p.fetchAdInsights(token, a.externalId), userId);
        totals.campaigns += r.campaigns; totals.metrics += r.metrics; totals.accounts++;
      } else if (slug === 'meta' && (a.type === 'page' || a.type === 'instagram')) {
        const organic = await p.fetchOrganic(token, a);
        await prisma.integrationAccount.update({ where: { id: a.id }, data: { meta: { ...(a.meta ?? {}), ...organic, organicSyncedAt: new Date().toISOString() } } });
        totals.accounts++;
      }
    }
    await prisma.integration.update({ where: { id: row.id }, data: { lastSyncAt: new Date(), lastSyncStatus: 'success', lastError: null } });
    return totals;
  } catch (err) {
    if (loginExpired(err)) {
      await prisma.integration.update({ where: { id: row.id }, data: { status: 'ERROR', lastSyncStatus: 'failed', lastError: RECONNECT } });
      throw new HttpError(400, RECONNECT);
    }
    await prisma.integration.update({ where: { id: row.id }, data: { lastSyncStatus: 'failed', lastError: err.message } });
    throw new HttpError(502, `Sync failed: ${err.message}`);
  }
}
