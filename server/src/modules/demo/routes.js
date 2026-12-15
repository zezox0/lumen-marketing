import { Router } from 'express';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma, basePrisma } from '../../db/prisma.js';
import { isProd } from '../../config/env.js';
import { requireAuth } from '../../middleware/auth.js';
import { heavyLimiter } from '../../middleware/security.js';
import { parseBody, badRequest, forbidden, HttpError } from '../../utils/http.js';
import { logActivity } from '../../utils/activity.js';
import { securityEvent } from '../../utils/security-log.js';

/**
 * "Restore demo data" for presentations: wipes the demo workspace and runs the seed again,
 * so the dashboard looks exactly like it did on day one. Only in demo mode (SEED_DEMO_DATA=true,
 * never in production), only for administrators, and only with the admin's password.
 * Administrator accounts, company settings, integrations and the activity log are kept.
 */
const r = Router();
r.use(requireAuth);

export const demoMode = () => !isProd && process.env.SEED_DEMO_DATA === 'true';
/** Only the demo company (the seed admin's) can be reset; the seed recreates exactly that one. */
async function isDemoCompany(user) {
  const email = process.env.SEED_ADMIN_EMAIL?.toLowerCase();
  const seedAdmin = email ? await basePrisma.user.findUnique({ where: { email }, select: { companyId: true } }) : null;
  return seedAdmin?.companyId === user.companyId;
}
const SERVER_DIR = fileURLToPath(new URL('../../../', import.meta.url));

r.get('/status', async (req, res) => res.json({ available: demoMode() && req.user.role === 'ADMIN' && (await isDemoCompany(req.user)) }));

function runSeed() {
  return new Promise((ok, fail) => {
    execFile(process.execPath, ['prisma/seed.js'], { cwd: SERVER_DIR, timeout: 180_000, env: process.env }, (err, stdout, stderr) => {
      if (err) { console.error('[demo-reset] seed failed:', stderr || err.message); fail(err); } else ok(stdout);
    });
  });
}

let running = false;

r.post('/reset', heavyLimiter, async (req, res) => {
  if (!demoMode()) throw forbidden('Restoring demo data is only available in demo mode.');
  if (req.user.role !== 'ADMIN') throw forbidden('Only administrators can restore the demo data.');
  if (!(await isDemoCompany(req.user))) throw forbidden('Only the demo company can be restored.');
  const { password, confirm } = parseBody(z.object({ password: z.string().min(1).max(128), confirm: z.literal('RESET', { message: 'Type RESET to confirm' }) }), req.body);
  const me = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!(await bcrypt.compare(password, me.passwordHash))) {
    securityEvent(req, 'reauth_failed', { reason: 'wrong password on demo reset' });
    throw badRequest('Current password is incorrect', { fields: { password: 'Incorrect password' } });
  }
  if (running) throw new HttpError(409, 'A reset is already running.');
  running = true;
  try {
    const t0 = Date.now();
    await prisma.$transaction([
      prisma.task.deleteMany({}),
      prisma.marketingContent.deleteMany({}),
      prisma.calendarEvent.deleteMany({}),
      prisma.report.deleteMany({}),
      prisma.campaign.deleteMany({}), // metrics, expenses, assignments, attachments and audience links cascade
      prisma.audience.deleteMany({}),
      prisma.client.deleteMany({}),
      prisma.team.deleteMany({}),
      prisma.notification.deleteMany({ where: { user: { companyId: req.user.companyId } } }), // no companyId column: filter by owner
      prisma.user.deleteMany({ where: { role: { key: { not: 'ADMIN' } } } }),
    ]);
    await runSeed();
    const counts = { campaigns: await prisma.campaign.count(), clients: await prisma.client.count(), users: await prisma.user.count() };
    await logActivity(req, { action: 'demo_reset', entityType: 'system', description: `${req.user.fullName} restored the demo data (${counts.campaigns} campaigns, ${counts.clients} clients)`, metadata: counts });
    res.json({ ok: true, ...counts, seconds: Math.round((Date.now() - t0) / 100) / 10 });
  } finally {
    running = false;
  }
});

export default r;
