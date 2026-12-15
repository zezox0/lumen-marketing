import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../../db/prisma.js';
import { rotateCsrf } from '../../middleware/security.js';
import { securityEvent } from '../../utils/security-log.js';
import { HttpError } from '../../utils/http.js';
import { createSession, cookieOptions, loadUser, serializeUser, SESSION_COOKIE } from '../../middleware/auth.js';
import { parseBody, badRequest, unauthorized, notFound } from '../../utils/http.js';
import { logActivity, notify } from '../../utils/activity.js';
import { sha256 } from '../../utils/crypto.js';
import { zOptStr } from '../../utils/query.js';
import { startChallenge } from './twofactor.js';

export const passwordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(128)
  .regex(/[a-z]/, 'Password needs a lowercase letter')
  .regex(/[A-Z]/, 'Password needs an uppercase letter')
  .regex(/[0-9]/, 'Password needs a number');

// A constant hash so unknown-email logins take as long as wrong-password logins.
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser-not-a-password', 12);

/** bcrypt cost factor for every stored password. */
export const BCRYPT_ROUNDS = 12;
export const hashPassword = (pw) => bcrypt.hash(pw, BCRYPT_ROUNDS);

/** Per-account lockout: this many failures inside the window locks the account for the window. */
export const LOCKOUT = { attempts: 5, windowMs: 15 * 60 * 1000 };

export async function recentFailures(userId) {
  const since = new Date(Date.now() - LOCKOUT.windowMs);
  const lastOk = await prisma.activityLog.findFirst({ where: { userId, action: { in: ['login', 'password_reset'] }, createdAt: { gte: since } }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
  return prisma.activityLog.count({ where: { userId, action: 'login_failed', createdAt: { gte: lastOk?.createdAt ?? since } } });
}

export async function login(req, res) {
  const { identifier, password } = parseBody(
    z.object({ identifier: z.string().trim().min(1, 'Email or username is required').max(191), password: z.string().min(1).max(128) }),
    req.body,
  );
  const user = await prisma.user.findFirst({
    where: { OR: [{ email: identifier.toLowerCase() }, { username: identifier }] },
  });
  if (user && (await recentFailures(user.id)) >= LOCKOUT.attempts) {
    await bcrypt.compare(password, DUMMY_HASH); // same timing as a normal attempt
    securityEvent(req, 'account_locked', { targetUserId: user.id, reason: `${LOCKOUT.attempts}+ failed logins` });
    throw new HttpError(423, 'Too many failed attempts. This account is locked for 15 minutes.');
  }
  const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid) {
    await logActivity(req, { action: 'login_failed', entityType: 'auth', description: `Failed login for "${identifier.slice(0, 60)}"`, userId: user?.id });
    if (!user) securityEvent(req, 'login_unknown_account', { identifier: identifier.slice(0, 60) });
    throw unauthorized('Invalid credentials');
  }
  if (!user.isActive) {
    throw unauthorized(user.signupPending
      ? 'Your account is waiting for administrator approval. You will be able to sign in once it is approved.'
      : 'This account has been deactivated. Contact your administrator.');
  }
  if (user.twoFactorEnabled) return startChallenge(req, res, user);
  await finishLogin(req, res, user);
}

/** Issues the session once every sign-in step has passed. */
export async function finishLogin(req, res, user) {
  // Session fixation: discard any session the browser arrived with, then issue a new one.
  if (req.sessionId) await prisma.session.delete({ where: { id: req.sessionId } }).catch(() => {});
  const token = await createSession(user.id, req);
  rotateCsrf(res);
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  res.cookie(SESSION_COOKIE, token, cookieOptions());
  await logActivity(req, { action: 'login', entityType: 'auth', entityId: user.id, description: `${user.fullName} signed in`, userId: user.id });
  res.json({ user: serializeUser(await loadUser(user.id)) });
}

/** Public, non-sensitive info for the landing and auth pages. */
export async function publicInfo(_req, res) {
  const s = await prisma.companySettings.findUnique({ where: { id: 1 } });
  res.json({ companyName: s?.companyName ?? 'Lumen', logo: s?.logoPath ? '/api/settings/logo' : null, allowSignup: s?.allowSignup ?? true });
}

/**
 * Self-service sign-up. Accounts are created inactive with the read-only
 * EMPLOYEE role and must be approved by an administrator before they can sign
 * in, so a visitor can never reach company data on their own. The response is
 * the same whether or not the email/username already exists.
 */
export async function register(req, res) {
  const settings = await prisma.companySettings.findUnique({ where: { id: 1 } });
  if (settings && !settings.allowSignup) throw badRequest('Sign-up is currently closed. Ask your administrator for an invitation.');
  const d = parseBody(
    z.object({
      fullName: z.string().trim().min(2, 'Enter your full name').max(128),
      email: z.string().trim().toLowerCase().email('Enter a valid email').max(191),
      username: z.string().trim().min(3, 'At least 3 characters').max(64).regex(/^[a-zA-Z0-9._-]+$/, 'Letters, numbers, dot, dash and underscore only'),
      jobTitle: zOptStr(128),
      company: zOptStr(160),
      password: passwordSchema,
      language: z.enum(['en', 'ar']).default('en'),
      acceptTerms: z.literal(true, { message: 'You must accept the terms to continue' }),
    }),
    req.body,
  );
  const ok = { ok: true, message: 'Account request received. An administrator will review it shortly.' };
  const exists = await prisma.user.findFirst({ where: { OR: [{ email: d.email }, { username: d.username }] }, select: { id: true } });
  if (exists) return res.status(202).json(ok);
  const role = await prisma.role.findUnique({ where: { key: 'EMPLOYEE' } });
  const u = await prisma.user.create({
    data: {
      fullName: d.fullName, email: d.email, username: d.username, jobTitle: d.jobTitle, department: d.company,
      passwordHash: await hashPassword(d.password), roleId: role.id, isActive: false, signupPending: true, language: d.language,
    },
  });
  await logActivity(req, { action: 'signup_requested', entityType: 'user', entityId: u.id, description: `New account request from ${u.fullName} (${u.email})`, userId: u.id });
  const admins = await prisma.user.findMany({ where: { isActive: true, role: { key: { in: ['ADMIN', 'MANAGER'] } } }, select: { id: true } });
  await notify(admins.map((a) => a.id), { type: 'assignment', title: 'New account request', body: `${u.fullName} (${u.email}) is waiting for approval`, link: `/employees/${u.id}` });
  res.status(202).json(ok);
}

export async function logout(req, res) {
  if (req.sessionId) await prisma.session.delete({ where: { id: req.sessionId } }).catch(() => {});
  if (req.user) await logActivity(req, { action: 'logout', entityType: 'auth', entityId: req.user.id, description: `${req.user.fullName} signed out` });
  res.clearCookie(SESSION_COOKIE, { ...cookieOptions(), maxAge: undefined });
  rotateCsrf(res);
  res.json({ ok: true });
}

export async function me(req, res) {
  if (!req.user) return res.json({ user: null });
  const settings = await prisma.companySettings.findUnique({ where: { id: 1 } });
  res.json({
    user: serializeUser(req.user),
    company: settings ? { name: settings.companyName, logo: settings.logoPath ? '/api/settings/logo' : null, currency: settings.currency } : null,
  });
}

export async function changePassword(req, res) {
  const { currentPassword, newPassword } = parseBody(
    z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema }),
    req.body,
  );
  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    securityEvent(req, 'reauth_failed', { reason: 'wrong current password on password change' });
    throw badRequest('Current password is incorrect', { fields: { currentPassword: 'Incorrect password' } });
  }
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(newPassword) } });
  await prisma.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
  await prisma.passwordResetOtp.updateMany({ where: { userId: user.id, consumedAt: null }, data: { consumedAt: new Date() } });
  // Revoke every other session so a leaked session can't outlive the password change.
  await prisma.session.deleteMany({ where: { userId: user.id, NOT: { id: req.sessionId } } });
  await logActivity(req, { action: 'password_change', entityType: 'user', entityId: user.id, description: `${user.fullName} changed their password` });
  res.json({ ok: true });
}

export async function resetPassword(req, res) {
  const { token, newPassword } = parseBody(z.object({ token: z.string().min(20).max(200), newPassword: passwordSchema }), req.body);
  const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!record || record.usedAt || record.expiresAt < new Date()) {
    securityEvent(req, 'reset_token_rejected', { reason: !record ? 'unknown token' : record.usedAt ? 'already used' : 'expired', targetUserId: record?.userId });
    throw badRequest('This reset session is invalid or has expired. Please request a new code.');
  }
  await prisma.$transaction([
    prisma.user.update({ where: { id: record.userId }, data: { passwordHash: await hashPassword(newPassword) } }),
    prisma.passwordResetToken.updateMany({ where: { userId: record.userId, usedAt: null }, data: { usedAt: new Date() } }),
    prisma.passwordResetOtp.updateMany({ where: { userId: record.userId, consumedAt: null }, data: { consumedAt: new Date() } }),
    prisma.session.deleteMany({ where: { userId: record.userId } }),
  ]);
  await logActivity(req, { action: 'password_reset', entityType: 'user', entityId: record.userId, description: 'Password reset completed', userId: record.userId });
  res.json({ ok: true });
}

export async function updateProfile(req, res) {
  const data = parseBody(
    z.object({
      fullName: z.string().trim().min(2).max(128).optional(),
      phone: zOptStr(32),
      jobTitle: zOptStr(128),
      themePreference: z.enum(['light', 'dark', 'system']).optional(),
      language: z.enum(['en', 'ar']).optional(),
      notificationPrefs: z.record(z.string(), z.boolean()).optional(),
    }),
    req.body,
  );
  await prisma.user.update({ where: { id: req.user.id }, data });
  res.json({ user: serializeUser(await loadUser(req.user.id)) });
}

export async function listSessions(req, res) {
  const sessions = await prisma.session.findMany({
    where: { userId: req.user.id, expiresAt: { gt: new Date() } },
    orderBy: { lastSeenAt: 'desc' },
    select: { id: true, ip: true, userAgent: true, createdAt: true, lastSeenAt: true },
  });
  res.json({ items: sessions.map((s) => ({ ...s, current: s.id === req.sessionId })) });
}

export async function revokeSession(req, res) {
  const s = await prisma.session.findFirst({ where: { id: req.params.id, userId: req.user.id } });
  if (!s) throw notFound('Session');
  await logActivity(req, { action: 'session_revoked', entityType: 'auth', entityId: req.user.id, description: `${req.user.fullName} signed out a device` });
  await prisma.session.delete({ where: { id: s.id } });
  res.json({ ok: true });
}
