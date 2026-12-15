import { Router } from 'express';
import { z } from 'zod';
import { prisma, basePrisma } from '../../db/prisma.js';
import { env } from '../../config/env.js';
import { requirePermission, requireStaff, requireAuth } from '../../middleware/auth.js';
import { parseBody, badRequest, HttpError } from '../../utils/http.js';
import { logActivity } from '../../utils/activity.js';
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
    await svc.connectWhatsApp(req.user.id);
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
async function requireWhatsAppConnected(req) {
  const row = await prisma.integration.findUnique({ where: { companyId_provider: { companyId: req.user.companyId, provider: 'WHATSAPP' } } });
  if (row?.status !== 'CONNECTED' || whatsapp.missingEnv().length || !(await svc.canUseServerWhatsApp())) throw badRequest('WhatsApp is not connected');
}

integrationsRouter.get('/whatsapp/templates', async (req, res) => {
  await requireWhatsAppConnected(req);
  try { res.json({ items: await whatsapp.templates() }); }
  catch (err) { throw new HttpError(502, `Could not load templates: ${err.message}`); }
});

integrationsRouter.get('/whatsapp/messages', async (_req, res) => {
  res.json({ items: await prisma.whatsAppMessage.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }) });
});

integrationsRouter.post('/whatsapp/send', async (req, res) => {
  await requireWhatsAppConnected(req);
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
    const r = await whatsapp.sendTemplate({ to, template: d.template, language: d.language, params: d.params });
    await prisma.whatsAppMessage.update({ where: { id: msg.id }, data: { waMessageId: r.waMessageId, status: 'sent' } });
    await logActivity(req, { action: 'whatsapp_sent', entityType: 'integration', entityId: 'whatsapp', description: `Sent WhatsApp template "${d.template}" to +${to.slice(0, -4).replace(/\d/g, '•')}${to.slice(-4)}` });
    res.json({ ok: true, waMessageId: r.waMessageId });
  } catch (err) {
    await prisma.whatsAppMessage.update({ where: { id: msg.id }, data: { status: 'failed', error: err.message } });
    throw new HttpError(502, `WhatsApp send failed: ${err.message}`);
  }
});

// ── Public webhook (Meta calls this; secured by verify token + HMAC signature) ─
export const webhooksRouter = Router();
webhooksRouter.get('/whatsapp', (req, res) => {
  if (req.query['hub.mode'] === 'subscribe' && env.WHATSAPP_VERIFY_TOKEN && req.query['hub.verify_token'] === env.WHATSAPP_VERIFY_TOKEN) {
    return res.status(200).send(String(req.query['hub.challenge'] ?? ''));
  }
  res.sendStatus(403);
});
webhooksRouter.post('/whatsapp', async (req, res) => {
  if (!whatsapp.validSignature(req.rawBody ?? Buffer.alloc(0), req.get('x-hub-signature-256'))) return res.sendStatus(401);
  res.sendStatus(200); // acknowledge fast; process after
  try {
    for (const entry of req.body?.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const v = change.value ?? {};
        for (const m of v.messages ?? []) {
          // The WhatsApp number in server/.env belongs to the company that connected it.
          const owner = await basePrisma.integration.findFirst({ where: { provider: 'WHATSAPP', status: 'CONNECTED' }, orderBy: { connectedAt: 'desc' }, select: { companyId: true } });
          if (!owner) continue;
          await basePrisma.whatsAppMessage.upsert({
            where: { waMessageId: m.id },
            create: { companyId: owner.companyId, direction: 'in', waMessageId: m.id, phone: m.from, body: m.text?.body ?? `[${m.type}]`, status: 'received' },
            update: {},
          });
        }
        for (const s of v.statuses ?? []) {
          await basePrisma.whatsAppMessage.updateMany({ where: { waMessageId: s.id }, data: { status: s.status, error: s.errors?.[0]?.title ?? null } });
        }
      }
    }
  } catch (err) {
    console.error('WhatsApp webhook processing failed', err);
  }
});

export { requireAuth };
