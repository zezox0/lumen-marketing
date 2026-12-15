import { Router } from 'express';
import { z } from 'zod';
import { prisma, basePrisma } from '../../db/prisma.js';
import { tenant } from '../../db/tenant.js';
import { env } from '../../config/env.js';
import { requirePermission } from '../../middleware/auth.js';
import { accountLimiter, loginLimiter } from '../../middleware/security.js';
import { parseBody, badRequest, forbidden, notFound, HttpError, toInt } from '../../utils/http.js';
import { randomToken, sha256 } from '../../utils/crypto.js';
import { logActivity } from '../../utils/activity.js';
import { mailConfigured, sendMail } from '../../services/mail/mailer.js';
import { inviteEmail } from '../../services/mail/templates.js';
import { takeEmployeeNo } from '../../services/company.js';
import { RESERVED_MAIL } from '../../services/weekly.js';
import { passwordSchema, hashPassword, finishLogin } from '../auth/controller.js';

/**
 * Email invitations: the owner (or anyone with manage_employees) invites a person by email and role.
 * The person opens the link, chooses a username and password, and is in, already approved.
 * The link token is stored only as a hash and works once, for 7 days.
 */
const TTL_MS = 7 * 24 * 3600 * 1000;
const ROLES = ['ADMIN', 'MANAGER', 'EMPLOYEE'];
const inviteLink = (token) => `${env.CLIENT_URL}/invite/${token}`;

export const invitationsRouter = Router();
invitationsRouter.use(requirePermission('manage_employees'));

invitationsRouter.get('/', async (_req, res) => {
  const items = await prisma.invitation.findMany({
    where: { acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
    select: { id: true, email: true, roleKey: true, expiresAt: true, createdAt: true, invitedBy: { select: { fullName: true } } },
  });
  res.json({ items });
});

invitationsRouter.post('/', accountLimiter, async (req, res) => {
  const d = parseBody(z.object({ email: z.string().trim().toLowerCase().email('Enter a valid email').max(191), role: z.enum(ROLES).default('EMPLOYEE') }), req.body);
  if (d.role === 'ADMIN' && req.user.role !== 'ADMIN') throw forbidden('Only administrators can invite administrators');
  if (d.role === 'MANAGER' && !['ADMIN', 'MANAGER'].includes(req.user.role)) throw forbidden('You cannot invite managers');
  const existing = await basePrisma.user.findUnique({ where: { email: d.email }, select: { companyId: true } });
  if (existing) throw badRequest(existing.companyId === req.user.companyId ? 'This person is already in your company.' : 'This email already has a Lumen account.', { fields: { email: 'Already registered' } });

  const token = randomToken(32);
  // A new invitation to the same email replaces the old one.
  await prisma.invitation.updateMany({ where: { email: d.email, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
  const inv = await prisma.invitation.create({ data: { email: d.email, roleKey: d.role, tokenHash: sha256(token), invitedById: req.user.id, expiresAt: new Date(Date.now() + TTL_MS) } });

  let emailed = false;
  if (mailConfigured() && !RESERVED_MAIL.test(d.email)) {
    const s = await prisma.companySettings.findUnique({ where: { id: req.user.companyId }, select: { companyName: true } });
    try {
      await sendMail({ to: d.email, ...inviteEmail({ company: s?.companyName ?? req.user.company?.name, inviter: req.user.fullName, role: d.role, link: inviteLink(token), lang: req.user.language }) });
      emailed = true;
    } catch (err) {
      console.error(`[invite] email to invitation #${inv.id} failed: ${err.code ?? ''} ${err.message}`);
    }
  }
  await logActivity(req, { action: 'invitation_sent', entityType: 'invitation', entityId: inv.id, description: `Invited ${d.email} as ${d.role.toLowerCase()}${emailed ? '' : ' (link copied, not emailed)'}` });
  // The link is returned so the inviter can also share it directly (e.g. on WhatsApp).
  res.status(201).json({ id: inv.id, email: inv.email, role: inv.roleKey, expiresAt: inv.expiresAt, link: inviteLink(token), emailed });
});

invitationsRouter.delete('/:id', async (req, res) => {
  const out = await prisma.invitation.updateMany({ where: { id: toInt(req.params.id), acceptedAt: null }, data: { revokedAt: new Date() } });
  if (!out.count) throw notFound('Invitation');
  await logActivity(req, { action: 'invitation_revoked', entityType: 'invitation', entityId: req.params.id, description: 'Cancelled an invitation' });
  res.json({ ok: true });
});

// ── Public: open and accept an invitation link ───────────────────────────────
export const inviteAcceptRouter = Router();

async function openInvite(token) {
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(token ?? '')) return null;
  const inv = await basePrisma.invitation.findUnique({
    where: { tokenHash: sha256(token) },
    include: { company: { select: { id: true, name: true, status: true } }, invitedBy: { select: { fullName: true } } },
  });
  if (!inv || inv.acceptedAt || inv.revokedAt || inv.expiresAt < new Date() || inv.company.status !== 'ACTIVE') return null;
  return inv;
}

inviteAcceptRouter.get('/:token', async (req, res) => {
  const inv = await openInvite(req.params.token);
  if (!inv) return res.json({ valid: false });
  res.json({ valid: true, email: inv.email, role: inv.roleKey, company: inv.company.name, invitedBy: inv.invitedBy?.fullName ?? null, expiresAt: inv.expiresAt });
});

inviteAcceptRouter.post('/:token/accept', loginLimiter, async (req, res) => {
  const inv = await openInvite(req.params.token);
  if (!inv) throw badRequest('This invitation link is invalid, used or expired. Ask for a new one.');
  const d = parseBody(z.object({
    fullName: z.string().trim().min(2, 'Enter your full name').max(128),
    username: z.string().trim().min(3, 'At least 3 characters').max(64).regex(/^[a-zA-Z0-9._-]+$/, 'Letters, numbers, dot, dash and underscore only'),
    jobTitle: z.string().trim().max(128).optional(),
    password: passwordSchema,
    language: z.enum(['en', 'ar']).default('ar'),
  }), req.body);
  if (await basePrisma.user.findUnique({ where: { username: d.username }, select: { id: true } })) throw badRequest('This username is taken', { fields: { username: 'Already taken' } });
  if (await basePrisma.user.findUnique({ where: { email: inv.email }, select: { id: true } })) throw new HttpError(409, 'This email already has an account. Sign in instead.');

  const role = await basePrisma.role.findUnique({ where: { key: inv.roleKey } });
  const passwordHash = await hashPassword(d.password);
  // Claim the invitation first, so the same link can't create two accounts.
  const claimed = await basePrisma.invitation.updateMany({ where: { id: inv.id, acceptedAt: null, revokedAt: null }, data: { acceptedAt: new Date() } });
  if (!claimed.count) throw badRequest('This invitation link is invalid, used or expired. Ask for a new one.');
  const user = await basePrisma.user.create({
    data: {
      companyId: inv.companyId, employeeNo: await takeEmployeeNo(inv.companyId), email: inv.email, username: d.username, fullName: d.fullName, jobTitle: d.jobTitle || null,
      passwordHash, roleId: role.id, language: d.language,
    },
  });
  await tenant.run({ companyId: inv.companyId, userId: user.id }, async () => {
    await logActivity(req, { action: 'invitation_accepted', entityType: 'user', entityId: user.id, description: `${user.fullName} joined from an invitation`, userId: user.id });
    await finishLogin(req, res, user);
  });
});
