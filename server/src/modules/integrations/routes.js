import { Router } from 'express';
import { z } from 'zod';
import { prisma, basePrisma } from '../../db/prisma.js';
import { env } from '../../config/env.js';
import { requirePermission, requireStaff, requireAuth } from '../../middleware/auth.js';
import { parseBody, badRequest, HttpError } from '../../utils/http.js';
import { logActivity } from '../../utils/activity.js';
import { decrypt, safeEqual } from '../../utils/crypto.js';
import * as svc from '../../integrations/index.js';
import { whatsapp } from '../../integrations/providers/whatsapp.js';
import { campaignWhere, and } from '../../services/scope.js';

export const integrationsRouter = Router();
integrationsRouter.use(requireStaff);

integrationsRouter.get('/', async (req, res) => res.json({ items: await svc.listIntegrations({ technical: req.user.isPlatformAdmin }) }));

// OAuth callback — a top-level browser redirect from the provider (session cookie is sent with SameSite=Lax).
integrationsRouter.get('/oauth/:slug/callback', requirePermission('manage_integrations'), async (req, res) => {
  const back = `${env.CLIENT_URL}/integrations`;
  try {
    if (req.query.error) throw badRequest(String(req.query.error_description ?? req.query.error).slice(0, 200));
    await svc.completeOAuth(req.params.slug, { code: req.query.code, state: req.query.state, userId: req.user.id });
    await logActivity(req, { action: 'integration_connected', entityType: 'integration', entityId: req.params.slug, description: `Connected ${req.params.slug} integration (verified)` });
    res.redirect(`${back}?connected=${encodeURIComponent(req.params.slug)}`);
  } catch (err) {
    await logActivity(req, { action: 'integration_error', entityType: 'integration', entityId: req.params.slug, description: `Failed to connect ${req.params.slug}: ${err.message}`.slice(0, 500) });
    res.redirect(`${back}?error=${encodeURIComponent(err.message.slice(0, 200))}`);
  }
});

integrationsRouter.use(requirePermission('manage_integrations'));

integrationsRouter.post('/:slug/connect', async (req, res) => {
  if (req.params.slug === 'whatsapp') {
    const id = z.string().trim().regex(/^\d{5,25}$/, 'Digits only, as shown in Meta');
    const d = parseBody(z.object({
      phoneNumberId: id,
      wabaId: id,
      accessToken: z.string().trim().min(20, 'Paste the full access token').max(1000).regex(/^\S+$/, 'Paste the full access token'),
      appSecret: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().regex(/^[a-f0-9]{32}$/i, 'The app secret is 32 letters and digits').optional()),
    }), req.body);
    await svc.connectWhatsApp(req.user.id, d);
    await logActivity(req, { action: 'integration_connected', entityType: 'integration', entityId: 'whatsapp', description: 'Verified and connected WhatsApp Business number' });
    return res.json({ connected: true });
  }
  res.json({ authUrl: await svc.startOAuth(req.params.slug, req.user.id) });
});

integrationsRouter.post('/:slug/disconnect', async (req, res) => {
  await svc.disconnect(req.params.slug);
  await logActivity(req, { action: 'integration_disconnected', entityType: 'integration', entityId: req.params.slug, description: `Disconnected ${req.params.slug} integration` });
  res.json({ ok: true });
});

integrationsRouter.post('/:slug/accounts/refresh', async (req, res) => {
  try { res.json({ items: await svc.refreshAccounts(req.params.slug) }); }
  catch (err) { throw err instanceof HttpError ? err : new HttpError(502, err.message); }
});

integrationsRouter.put('/:slug/accounts', async (req, res) => {
  const { ids } = parseBody(z.object({ ids: z.array(z.number().int().positive()).max(200) }), req.body);
  await svc.setSelectedAccounts(req.params.slug, ids);
  await logActivity(req, { action: 'integration_configured', entityType: 'integration', entityId: req.params.slug, description: `Selected ${ids.length} ${req.params.slug} account(s) for sync` });
  res.json({ ok: true });
});

integrationsRouter.post('/:slug/sync', async (req, res) => {
  const r = await svc.sync(req.params.slug, req.user.id);
  await logActivity(req, { action: 'integration_sync', entityType: 'integration', entityId: req.params.slug, description: `Synced ${req.params.slug}: ${r.campaigns} campaigns, ${r.metrics} daily metric rows`, metadata: r });
  res.json(r);
});

// ── WhatsApp ────────────────────────────────────────────────────────────────
/** Webhook details and IDs for the company's own Meta app. Never the token or the app secret. */
integrationsRouter.get('/whatsapp/settings', async (_req, res) => res.json(await svc.whatsappSettings()));

integrationsRouter.get('/whatsapp/templates', async (_req, res) => {
  res.json({ items: await svc.withWhatsApp((c) => whatsapp.templates(c)) });
});

integrationsRouter.get('/whatsapp/messages', async (_req, res) => {
  res.json({ items: await prisma.whatsAppMessage.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }) });
});

integrationsRouter.post('/whatsapp/send', async (req, res) => {
  await svc.requireWhatsApp();
  const d = parseBody(z.object({
    to: z.string().trim().regex(/^\+?[1-9]\d{6,14}$/, 'Use international format, e.g. +14155550123'),
    template: z.string().trim().min(1).max(128),
    language: z.string().trim().min(2).max(10).default('en_US'),
    params: z.array(z.string().max(1000)).max(10).default([]),
    campaignId: z.number().int().positive().optional(),
    confirm: z.literal(true, { message: 'Sending must be explicitly confirmed' }),
  }), req.body);
  if (d.campaignId && !(await prisma.campaign.findFirst({ where: and(campaignWhere(req.user), { id: d.campaignId }) }))) throw badRequest('Campaign not accessible');
  const to = d.to.replace(/^\+/, '');
  const msg = await prisma.whatsAppMessage.create({ data: { direction: 'out', phone: to, template: d.template, body: d.params.join(' | ') || null, status: 'sending', campaignId: d.campaignId, sentById: req.user.id } });
  try {
    const r = await svc.withWhatsApp((c) => whatsapp.sendTemplate(c, { to, template: d.template, language: d.language, params: d.params }));
    await prisma.whatsAppMessage.update({ where: { id: msg.id }, data: { waMessageId: r.waMessageId, status: 'sent' } });
    await logActivity(req, { action: 'whatsapp_sent', entityType: 'integration', entityId: 'whatsapp', description: `Sent WhatsApp template "${d.template}" to +${to.slice(0, -4).replace(/\d/g, '•')}${to.slice(-4)}` });
    res.json({ ok: true, waMessageId: r.waMessageId });
  } catch (err) {
    await prisma.whatsAppMessage.update({ where: { id: msg.id }, data: { status: 'failed', error: err.message } });
    throw err;
  }
});

// ── Public webhook: one address per company ─────────────────────────────────
// Meta calls it. The id only picks the connection; what proves the caller is that company's own
// verify token (handshake) and app secret (HMAC signature), and it can only write to that company.
export const webhooksRouter = Router();

async function webhookOwner(req) {
  if (!/^\d{1,9}$/.test(req.params.id)) return null;
  const row = await basePrisma.integration.findFirst({ where: { id: Number(req.params.id), provider: 'WHATSAPP', company: { status: 'ACTIVE' } }, select: { companyId: true, config: true } });
  return row?.config?.phoneNumberId ? row : null;
}

webhooksRouter.get('/whatsapp/:id', async (req, res) => {
  const row = await webhookOwner(req);
  if (req.query['hub.mode'] === 'subscribe' && row?.config.verifyToken && safeEqual(req.query['hub.verify_token'] ?? '', row.config.verifyToken)) {
    return res.status(200).type('text/plain').send(String(req.query['hub.challenge'] ?? ''));
  }
  res.sendStatus(403);
});

webhooksRouter.post('/whatsapp/:id', async (req, res) => {
  const row = await webhookOwner(req);
  if (!whatsapp.validSignature(req.rawBody ?? Buffer.alloc(0), req.get('x-hub-signature-256'), decrypt(row?.config.appSecretEnc))) return res.sendStatus(401);
  res.sendStatus(200); // acknowledge fast; process after
  const { companyId } = row;
  try {
    for (const entry of req.body?.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const v = change.value ?? {};
        // One Meta app can serve several numbers: keep only the number this company connected.
        if (String(v.metadata?.phone_number_id) !== row.config.phoneNumberId) continue;
        for (const m of v.messages ?? []) {
          await basePrisma.whatsAppMessage.upsert({
            where: { waMessageId: m.id },
            create: { companyId, direction: 'in', waMessageId: m.id, phone: m.from, body: m.text?.body ?? `[${m.type}]`, status: 'received' },
            update: {},
          });
        }
        for (const s of v.statuses ?? []) {
          await basePrisma.whatsAppMessage.updateMany({ where: { waMessageId: s.id, companyId }, data: { status: s.status, error: s.errors?.[0]?.title ?? null } });
        }
      }
    }
  } catch (err) {
    console.error('WhatsApp webhook processing failed', err);
  }
});

export { requireAuth };
