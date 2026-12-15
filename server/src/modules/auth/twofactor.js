import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma, basePrisma } from '../../db/prisma.js';
import { env } from '../../config/env.js';
import { HttpError, parseBody, badRequest } from '../../utils/http.js';
import { safeEqual } from '../../utils/crypto.js';
import { securityEvent } from '../../utils/security-log.js';
import { logActivity } from '../../utils/activity.js';
import { mailConfigured, sendMail } from '../../services/mail/mailer.js';
import { otpEmail, accountExistsEmail } from '../../services/mail/templates.js';
import { finishLogin, recentFailures, LOCKOUT } from './controller.js';
import { RESERVED_MAIL } from '../../services/weekly.js';

/**
 * Emailed 6-digit codes that stand between a correct password and a session. Two purposes:
 *
 *   login   two-step sign-in   POST /auth/login → { twoFactor, challengeId } → POST /auth/login/verify
 *   signup  new company owner  POST /auth/register → { verify, challengeId } → POST /auth/register/verify
 *
 * Both share the rules below. A wrong code counts as a failed login, so it feeds the same
 * per-account lockout as a wrong password. Only an HMAC of each code is stored.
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
export const MAIL_DOWN = 'Two-step verification needs email, and email is not set up on the server. Contact your administrator.';
const SEND_FAILED = {
  login: 'We could not send your sign-in code. Please try again in a minute.',
  signup: 'We could not send your confirmation code. Please try again in a minute.',
};

/** The name in the email: the user's company, or the platform for a company still being created. */
async function appName(user) {
  const s = await basePrisma.companySettings.findUnique({ where: { id: user.companyId }, select: { companyName: true } }).catch(() => null);
  return s?.companyName || 'Lumen';
}

async function sendCode(req, user, code, purpose) {
  const mail = otpEmail({ name: user.fullName, code, minutes: TWO_FACTOR.ttlMs / 60000, appName: purpose === 'signup' ? 'Lumen' : await appName(user), lang: user.language, purpose });
  try {
    await sendMail({ to: user.email, ...mail });
  } catch (err) {
    console.error(`[${purpose} code] email delivery failed for user #${user.id}: ${err.code ?? ''} ${err.message}`);
    securityEvent(req, 'otp_email_failed', { targetUserId: user.id, reason: String(err.code ?? err.message).slice(0, 80) });
    throw new HttpError(503, SEND_FAILED[purpose]);
  }
}

export const maskEmail = (email) => email.replace(/^(.)[^@]*(@.*)$/, (_, a, b) => `${a}•••${b}`);

/** Creates a challenge for `user`, emails its code and returns what the browser needs for the next step. */
export async function createChallenge(req, user, purpose = 'login') {
  if (!mailConfigured()) {
    console.error('[codes] SMTP is not configured: set SMTP_* in server/.env (server/set-smtp.ps1)');
    throw new HttpError(503, MAIL_DOWN);
  }
  const recent = await basePrisma.loginChallenge.count({ where: { userId: user.id, createdAt: { gte: new Date(Date.now() - 3600 * 1000) } } });
  if (recent >= TWO_FACTOR.maxPerHour) {
    securityEvent(req, 'otp_hourly_cap', { targetUserId: user.id, reason: `${purpose} codes` });
    throw new HttpError(429, 'Too many sign-in codes were requested. Try again later.');
  }
  // Only the newest challenge works.
  await basePrisma.loginChallenge.updateMany({ where: { userId: user.id, consumedAt: null }, data: { consumedAt: new Date() } });
  const id = crypto.randomUUID();
  const code = newCode();
  await basePrisma.loginChallenge.create({ data: { id, purpose, userId: user.id, codeHash: hashCode(id, code), expiresAt: new Date(Date.now() + TWO_FACTOR.ttlMs), ip: req.ip?.slice(0, 64) } });
  try {
    await sendCode(req, user, code, purpose);
  } catch (err) {
    await basePrisma.loginChallenge.update({ where: { id }, data: { consumedAt: new Date() } }).catch(() => {});
    throw err;
  }
  await logActivity(req, { action: purpose === 'signup' ? 'signup_code_sent' : 'login_code_sent', entityType: 'auth', entityId: user.id, description: `${purpose === 'signup' ? 'Confirmation' : 'Sign-in'} code emailed to ${user.fullName}`, userId: user.id });
  return challengeReply(id, user.email);
}

/**
 * Sign-up with an email that already has an account. The screen must look exactly like a real
 * sign-up (or anyone could test which emails are registered), so this creates a challenge no code
 * can ever pass and emails the real owner "you already have an account" instead of a code.
 * Resend behaves the same way. Wrong codes here never count toward the owner's lockout.
 */
export async function createTakenChallenge(req, user, lang) {
  const id = crypto.randomUUID();
  await basePrisma.loginChallenge.create({ data: { id, purpose: 'signup_taken', userId: user.id, codeHash: crypto.randomBytes(32).toString('hex'), expiresAt: new Date(Date.now() + TWO_FACTOR.ttlMs), ip: req.ip?.slice(0, 64) } });
  await sendExists(user, lang);
  return challengeReply(id, user.email);
}

export async function sendExists(user, lang) {
  if (RESERVED_MAIL.test(user.email)) return; // demo addresses can't receive mail
  const mail = accountExistsEmail({ name: user.fullName, loginLink: `${env.CLIENT_URL}/login`, resetLink: `${env.CLIENT_URL}/forgot-password`, lang: lang ?? user.language });
  // Failures are only logged: the person on the screen must not be able to tell this case apart.
  await sendMail({ to: user.email, ...mail }).catch((err) => console.error(`[signup] "account exists" email to user #${user.id} failed: ${err.code ?? ''} ${err.message}`));
}

/** Same shape as a real challenge. */
export const challengeReply = (id, email) => ({ challengeId: id, email: maskEmail(email), expiresIn: TWO_FACTOR.ttlMs / 1000, resendAfter: TWO_FACTOR.resendMs / 1000 });

/** Called by login() after the password checks out for an account with two-step verification on. */
export async function startChallenge(req, res, user) {
  res.json({ twoFactor: true, ...(await createChallenge(req, user, 'login')) });
}

const zChallenge = z.string().uuid();
const zVerify = z.object({ challengeId: zChallenge, code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') });

async function openChallenge(challengeId, purpose) {
  const ch = await basePrisma.loginChallenge.findUnique({ where: { id: challengeId }, include: { user: true } });
  const purposeOk = ch?.purpose === purpose || (purpose === 'signup' && ch?.purpose === 'signup_taken');
  if (!ch || !purposeOk || ch.consumedAt || ch.expiresAt < new Date()) return null;
  // A sign-in challenge needs an active account; a sign-up challenge is what activates it.
  if (purpose === 'login' && !ch.user.isActive) return null;
  return ch;
}

/** Checks a code and consumes the challenge. Returns the challenge's user. Throws on any failure. */
export async function verifyChallenge(req, body, purpose) {
  const { challengeId, code } = parseBody(zVerify, body);
  const ch = await openChallenge(challengeId, purpose);
  const valid = safeEqual(hashCode(challengeId, code), ch?.codeHash ?? '0'.repeat(64));
  if (!ch) {
    securityEvent(req, 'otp_rejected', { reason: `no active ${purpose} challenge` });
    throw badRequest(BAD_CODE);
  }
  if (ch.purpose === 'signup_taken') {
    // No code passes, and a stranger's guesses must not lock the real owner out.
    const n = await basePrisma.loginChallenge.updateMany({ where: { id: ch.id, attempts: { lt: TWO_FACTOR.maxAttempts } }, data: { attempts: { increment: 1 } } });
    if (!n.count || ch.attempts + 1 >= TWO_FACTOR.maxAttempts) await basePrisma.loginChallenge.update({ where: { id: ch.id }, data: { consumedAt: new Date() } });
    throw badRequest(BAD_CODE);
  }
  if ((await recentFailures(ch.userId)) >= LOCKOUT.attempts) {
    await basePrisma.loginChallenge.update({ where: { id: ch.id }, data: { consumedAt: new Date() } });
    throw new HttpError(423, 'Too many failed attempts. This account is locked for 15 minutes.');
  }
  // Count the attempt atomically before judging it, so parallel guesses can't exceed the cap.
  const counted = await basePrisma.loginChallenge.updateMany({ where: { id: ch.id, consumedAt: null, attempts: { lt: TWO_FACTOR.maxAttempts } }, data: { attempts: { increment: 1 } } });
  if (!counted.count) throw badRequest(BAD_CODE);
  if (!valid) {
    await logActivity(req, { action: 'login_failed', entityType: 'auth', description: `Wrong ${purpose === 'signup' ? 'confirmation' : 'sign-in'} code for ${ch.user.fullName}`, userId: ch.userId });
    if (ch.attempts + 1 >= TWO_FACTOR.maxAttempts) {
      await basePrisma.loginChallenge.update({ where: { id: ch.id }, data: { consumedAt: new Date() } });
      securityEvent(req, 'otp_locked', { targetUserId: ch.userId, reason: `${TWO_FACTOR.maxAttempts} wrong ${purpose} codes` });
    } else {
      securityEvent(req, 'otp_wrong', { targetUserId: ch.userId, attempt: ch.attempts + 1 });
    }
    throw badRequest(BAD_CODE);
  }
  const consumed = await basePrisma.loginChallenge.updateMany({ where: { id: ch.id, consumedAt: null }, data: { consumedAt: new Date() } });
  if (!consumed.count) throw badRequest(BAD_CODE);
  return ch.user;
}

export async function verifyLogin(req, res) {
  const user = await verifyChallenge(req, req.body, 'login');
  await finishLogin(req, res, user);
}

/** A new code for the same challenge (login or signup). */
export async function resendCode(req, res, purpose) {
  const { challengeId } = parseBody(z.object({ challengeId: zChallenge }), req.body);
  const ch = await openChallenge(challengeId, purpose);
  if (!ch) throw badRequest(purpose === 'signup' ? 'This sign-up has expired. Please start again.' : 'This sign-in has expired. Enter your password again.');
  const wait = ch.lastSentAt.getTime() + TWO_FACTOR.resendMs - Date.now();
  if (wait > 0) throw new HttpError(429, 'Wait a minute before asking for a new code.');
  if (ch.sends >= TWO_FACTOR.maxSends) throw badRequest(purpose === 'signup' ? 'No more codes for this sign-up. Please start again.' : 'No more codes for this sign-in. Enter your password again.');
  if (ch.purpose === 'signup_taken') {
    await basePrisma.loginChallenge.update({ where: { id: ch.id }, data: { attempts: 0, sends: { increment: 1 }, lastSentAt: new Date(), expiresAt: new Date(Date.now() + TWO_FACTOR.ttlMs) } });
    await sendExists(ch.user);
    return res.json({ ok: true, expiresIn: TWO_FACTOR.ttlMs / 1000, resendAfter: TWO_FACTOR.resendMs / 1000 });
  }
  const code = newCode();
  await basePrisma.loginChallenge.update({
    where: { id: ch.id },
    data: { codeHash: hashCode(ch.id, code), attempts: 0, sends: { increment: 1 }, lastSentAt: new Date(), expiresAt: new Date(Date.now() + TWO_FACTOR.ttlMs) },
  });
  await sendCode(req, ch.user, code, purpose);
  res.json({ ok: true, expiresIn: TWO_FACTOR.ttlMs / 1000, resendAfter: TWO_FACTOR.resendMs / 1000 });
}
export const resendLogin = (req, res) => resendCode(req, res, 'login');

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
  if (!enabled) await basePrisma.loginChallenge.updateMany({ where: { userId: user.id, consumedAt: null }, data: { consumedAt: new Date() } });
  await logActivity(req, { action: enabled ? 'two_factor_enabled' : 'two_factor_disabled', entityType: 'user', entityId: user.id, description: `${user.fullName} turned two-step verification ${enabled ? 'on' : 'off'}` });
  res.json({ ok: true, twoFactorEnabled: enabled });
}
