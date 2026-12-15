import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../../db/prisma.js';
import { env } from '../../config/env.js';
import { HttpError, parseBody, badRequest } from '../../utils/http.js';
import { safeEqual } from '../../utils/crypto.js';
import { securityEvent } from '../../utils/security-log.js';
import { logActivity } from '../../utils/activity.js';
import { mailConfigured, sendMail } from '../../services/mail/mailer.js';
import { otpEmail } from '../../services/mail/templates.js';
import { finishLogin, recentFailures, LOCKOUT } from './controller.js';

/**
 * Two-step sign-in with a 6-digit email code.
 *
 *   1. POST /auth/login            { identifier, password } → { twoFactor: true, challengeId, … } (no session yet)
 *   2. POST /auth/login/verify     { challengeId, code }    → session cookie + user
 *      POST /auth/login/resend     { challengeId }          → a new code for the same challenge
 *
 * A wrong code counts as a failed login, so it feeds the same per-account lockout as a wrong password.
 */
export const TWO_FACTOR = {
  ttlMs: 5 * 60 * 1000,
  resendMs: 60 * 1000,
  maxAttempts: 5,
  maxSends: 3,
  maxPerHour: 10,
};

const key = Buffer.from(crypto.hkdfSync('sha256', Buffer.from(env.ENCRYPTION_KEY, 'hex'), Buffer.alloc(0), 'lumen/login-2fa/v1', 32));
const hashCode = (challengeId, code) => crypto.createHmac('sha256', key).update(`${challengeId}:${code}`).digest('hex');
const newCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');

const BAD_CODE = 'That code is incorrect or has expired. Check the newest email or sign in again.';
const MAIL_DOWN = 'Two-step verification needs email, and email is not set up on the server. Contact your administrator.';

async function appName() {
  const s = await prisma.companySettings.findUnique({ where: { id: 1 }, select: { companyName: true } }).catch(() => null);
  return s?.companyName || 'Lumen';
}

/** The password was right: the person already knows the account exists, so the code is sent before replying. */
async function sendCode(req, user, code) {
  const mail = otpEmail({ name: user.fullName, code, minutes: TWO_FACTOR.ttlMs / 60000, appName: await appName(), lang: user.language, purpose: 'login' });
  try {
    await sendMail({ to: user.email, ...mail });
  } catch (err) {
    console.error(`[2fa] email delivery failed for user #${user.id}: ${err.code ?? ''} ${err.message}`);
    securityEvent(req, 'otp_email_failed', { targetUserId: user.id, reason: String(err.code ?? err.message).slice(0, 80) });
    throw new HttpError(503, 'We could not send your sign-in code. Please try again in a minute.');
  }
}

const maskEmail = (email) => email.replace(/^(.)[^@]*(@.*)$/, (_, a, b) => `${a}•••${b}`);

/** Called by login() after the password checks out for an account with two-step verification on. */
export async function startChallenge(req, res, user) {
  if (!mailConfigured()) {
    console.error('[2fa] SMTP is not configured: set SMTP_* in server/.env (server/set-smtp.ps1)');
    throw new HttpError(503, MAIL_DOWN);
  }
  const recent = await prisma.loginChallenge.count({ where: { userId: user.id, createdAt: { gte: new Date(Date.now() - 3600 * 1000) } } });
  if (recent >= TWO_FACTOR.maxPerHour) {
    securityEvent(req, 'otp_hourly_cap', { targetUserId: user.id, reason: 'sign-in codes' });
    throw new HttpError(429, 'Too many sign-in codes were requested. Try again later.');
  }
  // Only the newest challenge works.
  await prisma.loginChallenge.updateMany({ where: { userId: user.id, consumedAt: null }, data: { consumedAt: new Date() } });
  const id = crypto.randomUUID();
  const code = newCode();
  await prisma.loginChallenge.create({ data: { id, userId: user.id, codeHash: hashCode(id, code), expiresAt: new Date(Date.now() + TWO_FACTOR.ttlMs), ip: req.ip?.slice(0, 64) } });
  try {
    await sendCode(req, user, code);
  } catch (err) {
    await prisma.loginChallenge.update({ where: { id }, data: { consumedAt: new Date() } }).catch(() => {});
    throw err;
  }
  await logActivity(req, { action: 'login_code_sent', entityType: 'auth', entityId: user.id, description: `Sign-in code emailed to ${user.fullName}`, userId: user.id });
  res.json({ twoFactor: true, challengeId: id, email: maskEmail(user.email), expiresIn: TWO_FACTOR.ttlMs / 1000, resendAfter: TWO_FACTOR.resendMs / 1000 });
}

const zChallenge = z.string().uuid();

async function openChallenge(challengeId) {
  const ch = await prisma.loginChallenge.findUnique({ where: { id: challengeId }, include: { user: true } });
  if (!ch || ch.consumedAt || ch.expiresAt < new Date() || !ch.user.isActive) return null;
  return ch;
}

export async function verifyLogin(req, res) {
  const { challengeId, code } = parseBody(
    z.object({ challengeId: zChallenge, code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') }),
    req.body,
  );
  const ch = await openChallenge(challengeId);
  const valid = safeEqual(hashCode(challengeId, code), ch?.codeHash ?? '0'.repeat(64));
  if (!ch) {
    securityEvent(req, 'otp_rejected', { reason: 'no active sign-in challenge' });
    throw badRequest(BAD_CODE);
  }
  if ((await recentFailures(ch.userId)) >= LOCKOUT.attempts) {
    await prisma.loginChallenge.update({ where: { id: ch.id }, data: { consumedAt: new Date() } });
    throw new HttpError(423, 'Too many failed attempts. This account is locked for 15 minutes.');
  }
  // Count the attempt atomically before judging it, so parallel guesses can't exceed the cap.
  const counted = await prisma.loginChallenge.updateMany({ where: { id: ch.id, consumedAt: null, attempts: { lt: TWO_FACTOR.maxAttempts } }, data: { attempts: { increment: 1 } } });
  if (!counted.count) throw badRequest(BAD_CODE);
  if (!valid) {
    await logActivity(req, { action: 'login_failed', entityType: 'auth', description: `Wrong sign-in code for ${ch.user.fullName}`, userId: ch.userId });
    if (ch.attempts + 1 >= TWO_FACTOR.maxAttempts) {
      await prisma.loginChallenge.update({ where: { id: ch.id }, data: { consumedAt: new Date() } });
      securityEvent(req, 'otp_locked', { targetUserId: ch.userId, reason: `${TWO_FACTOR.maxAttempts} wrong sign-in codes` });
    } else {
      securityEvent(req, 'otp_wrong', { targetUserId: ch.userId, attempt: ch.attempts + 1 });
    }
    throw badRequest(BAD_CODE);
  }
  const consumed = await prisma.loginChallenge.updateMany({ where: { id: ch.id, consumedAt: null }, data: { consumedAt: new Date() } });
  if (!consumed.count) throw badRequest(BAD_CODE);
  await finishLogin(req, res, ch.user);
}

export async function resendLogin(req, res) {
  const { challengeId } = parseBody(z.object({ challengeId: zChallenge }), req.body);
  const ch = await openChallenge(challengeId);
  if (!ch) throw badRequest('This sign-in has expired. Enter your password again.');
  const wait = ch.lastSentAt.getTime() + TWO_FACTOR.resendMs - Date.now();
  if (wait > 0) throw new HttpError(429, 'Wait a minute before asking for a new code.');
  if (ch.sends >= TWO_FACTOR.maxSends) throw badRequest('No more codes for this sign-in. Enter your password again.');
  const code = newCode();
  await prisma.loginChallenge.update({
    where: { id: ch.id },
    data: { codeHash: hashCode(ch.id, code), attempts: 0, sends: { increment: 1 }, lastSentAt: new Date(), expiresAt: new Date(Date.now() + TWO_FACTOR.ttlMs) },
  });
  await sendCode(req, ch.user, code);
  res.json({ ok: true, expiresIn: TWO_FACTOR.ttlMs / 1000, resendAfter: TWO_FACTOR.resendMs / 1000 });
}

/** Turn two-step verification on or off for yourself. Needs the current password. */
export async function setTwoFactor(req, res) {
  const { enabled, password } = parseBody(z.object({ enabled: z.boolean(), password: z.string().min(1).max(128) }), req.body);
  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!(await bcrypt.compare(password, user.passwordHash))) {
    securityEvent(req, 'reauth_failed', { reason: 'wrong password on two-step change' });
    throw badRequest('Current password is incorrect', { fields: { password: 'Incorrect password' } });
  }
  if (enabled && !mailConfigured()) throw new HttpError(503, MAIL_DOWN);
  await prisma.user.update({ where: { id: user.id }, data: { twoFactorEnabled: enabled } });
  if (!enabled) await prisma.loginChallenge.updateMany({ where: { userId: user.id, consumedAt: null }, data: { consumedAt: new Date() } });
  await logActivity(req, { action: enabled ? 'two_factor_enabled' : 'two_factor_disabled', entityType: 'user', entityId: user.id, description: `${user.fullName} turned two-step verification ${enabled ? 'on' : 'off'}` });
  res.json({ ok: true, twoFactorEnabled: enabled });
}
