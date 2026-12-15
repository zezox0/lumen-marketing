import crypto from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../../db/prisma.js';
import { env } from '../../config/env.js';
import { HttpError, parseBody, badRequest } from '../../utils/http.js';
import { randomToken, sha256, safeEqual } from '../../utils/crypto.js';
import { securityEvent } from '../../utils/security-log.js';
import { logActivity } from '../../utils/activity.js';
import { mailConfigured, sendMail } from '../../services/mail/mailer.js';
import { otpEmail } from '../../services/mail/templates.js';

/**
 * Forgot-password with a 6-digit email code.
 *
 *   1. POST /auth/forgot-password  { email }        → emails a code (same response for every address)
 *   2. POST /auth/verify-otp       { email, code }  → returns a short-lived reset token
 *   3. POST /auth/reset-password   { token, newPassword }
 *
 * Codes are stored only as an HMAC keyed from ENCRYPTION_KEY, so a database dump alone
 * can't be used to recover or brute-force them offline.
 */
export const OTP = {
  ttlMs: 5 * 60 * 1000,
  resendMs: 60 * 1000,
  maxAttempts: 5,
  maxPerHour: 5,
  /** How long the reset token from a verified code stays valid. */
  resetTokenTtlMs: 10 * 60 * 1000,
};

const otpKey = Buffer.from(crypto.hkdfSync('sha256', Buffer.from(env.ENCRYPTION_KEY, 'hex'), Buffer.alloc(0), 'lumen/password-reset-otp/v1', 32));
const hashCode = (userId, code) => crypto.createHmac('sha256', otpKey).update(`${userId}:${code}`).digest('hex');
/** Uniform 000000–999999 from the OS CSPRNG. */
const newCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');

const zEmail = z.string().trim().toLowerCase().email('Enter a valid email address').max(191);
const GENERIC_OK = {
  ok: true,
  message: 'If an account exists for that email, we sent a 6-digit code to it.',
  expiresIn: OTP.ttlMs / 1000,
  resendAfter: OTP.resendMs / 1000,
};
const BAD_CODE = 'That code is incorrect or has expired. Check the newest email or request a new code.';

async function appName(companyId) {
  const s = await prisma.companySettings.findUnique({ where: { id: companyId }, select: { companyName: true } }).catch(() => null);
  return s?.companyName || 'Lumen';
}

/** Sends after the HTTP response so timing doesn't reveal whether the account exists. */
function deliver(req, user, otpId, code) {
  (async () => {
    const mail = otpEmail({ name: user.fullName, code, minutes: OTP.ttlMs / 60000, appName: await appName(user.companyId), lang: user.language });
    await sendMail({ to: user.email, ...mail });
    console.info(`[password-reset] code emailed to user #${user.id}`);
  })().catch(async (err) => {
    // The code can't reach the user, so make sure it can't be used either.
    console.error(`[password-reset] email delivery failed for user #${user.id}: ${err.code ?? ''} ${err.message}`);
    securityEvent(req, 'otp_email_failed', { targetUserId: user.id, reason: String(err.code ?? err.message).slice(0, 80) });
    await prisma.passwordResetOtp.update({ where: { id: otpId }, data: { consumedAt: new Date() } }).catch(() => {});
  });
}

export async function forgotPassword(req, res) {
  const { email } = parseBody(z.object({ email: zEmail }), req.body);
  // Checked before the lookup, so this answer is the same for every address.
  if (!mailConfigured()) {
    console.error('[password-reset] SMTP is not configured: set SMTP_* in server/.env (server/set-smtp.ps1)');
    throw new HttpError(503, 'Password reset by email is temporarily unavailable. Please contact your administrator.');
  }

  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true, fullName: true, language: true, isActive: true, companyId: true } });
  if (user?.isActive) {
    const now = Date.now();
    const recent = await prisma.passwordResetOtp.findMany({
      where: { userId: user.id, createdAt: { gte: new Date(now - 3600 * 1000) } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true, consumedAt: true, attempts: true },
    });
    // The cooldown protects a code that is still usable (or locked after too many guesses).
    // If the last code was already used up, e.g. the user finished a reset a moment ago or
    // its email bounced, a new one may go out at once. The hourly cap still applies.
    const last = recent[0];
    const lastBlocks = last && (!last.consumedAt || last.attempts >= OTP.maxAttempts);
    if (lastBlocks && now - last.createdAt.getTime() < OTP.resendMs) {
      securityEvent(req, 'otp_resend_too_soon', { targetUserId: user.id });
    } else if (recent.length >= OTP.maxPerHour) {
      securityEvent(req, 'otp_hourly_cap', { targetUserId: user.id, reason: `${OTP.maxPerHour}+ codes in an hour` });
    } else {
      const code = newCode();
      // Only the newest code works, and a new request cancels any half-finished reset.
      const [, , otp] = await prisma.$transaction([
        prisma.passwordResetOtp.updateMany({ where: { userId: user.id, consumedAt: null }, data: { consumedAt: new Date() } }),
        prisma.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } }),
        prisma.passwordResetOtp.create({ data: { userId: user.id, codeHash: hashCode(user.id, code), expiresAt: new Date(now + OTP.ttlMs), ip: req.ip?.slice(0, 64) } }),
      ]);
      deliver(req, user, otp.id, code);
      await logActivity(req, { action: 'password_reset_requested', entityType: 'user', entityId: user.id, description: `Password reset code requested for ${user.email}`, userId: user.id });
    }
  } else {
    securityEvent(req, 'reset_unknown_account', { identifier: email.replace(/^(.{2}).*(@.*)$/, '$1…$2') });
  }
  res.json(GENERIC_OK);
}

export async function verifyOtp(req, res) {
  const { email, code } = parseBody(
    z.object({ email: zEmail, code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') }),
    req.body,
  );
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, isActive: true } });
  const otp = user?.isActive
    ? await prisma.passwordResetOtp.findFirst({ where: { userId: user.id, consumedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } })
    : null;
  // Always run one HMAC so a missing account costs the same time as a wrong code.
  const valid = safeEqual(hashCode(user?.id ?? 0, code), otp?.codeHash ?? '0'.repeat(64));

  if (!otp) {
    securityEvent(req, 'otp_rejected', { targetUserId: user?.id, reason: user ? 'no active code' : 'unknown account' });
    throw badRequest(BAD_CODE);
  }
  // Count the attempt atomically before judging it, so parallel guesses can't exceed the cap.
  const counted = await prisma.passwordResetOtp.updateMany({
    where: { id: otp.id, consumedAt: null, attempts: { lt: OTP.maxAttempts } },
    data: { attempts: { increment: 1 } },
  });
  if (!counted.count) {
    securityEvent(req, 'otp_rejected', { targetUserId: user.id, reason: 'attempt limit reached' });
    throw badRequest(BAD_CODE);
  }
  if (!valid) {
    if (otp.attempts + 1 >= OTP.maxAttempts) {
      await prisma.passwordResetOtp.update({ where: { id: otp.id }, data: { consumedAt: new Date() } });
      securityEvent(req, 'otp_locked', { targetUserId: user.id, reason: `${OTP.maxAttempts} wrong codes` });
    } else {
      securityEvent(req, 'otp_wrong', { targetUserId: user.id, attempt: otp.attempts + 1 });
    }
    throw badRequest(BAD_CODE);
  }

  // Consume exactly once even if two correct submissions race.
  const consumed = await prisma.passwordResetOtp.updateMany({ where: { id: otp.id, consumedAt: null }, data: { consumedAt: new Date() } });
  if (!consumed.count) throw badRequest(BAD_CODE);

  const token = randomToken(32);
  await prisma.$transaction([
    prisma.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } }),
    prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + OTP.resetTokenTtlMs) } }),
  ]);
  await logActivity(req, { action: 'password_reset_verified', entityType: 'user', entityId: user.id, description: 'Password reset code verified', userId: user.id });
  res.json({ ok: true, resetToken: token, expiresIn: OTP.resetTokenTtlMs / 1000 });
}
