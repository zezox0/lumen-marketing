import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';
import { env, isProd } from '../../config/env.js';

/**
 * Real SMTP delivery through nodemailer. Credentials come only from the environment
 * (server/.env) and never leave the server.
 */
let transport = null;

export const mailConfigured = () => Boolean(env.SMTP_HOST && env.MAIL_FROM);

function getTransport() {
  if (!transport) {
    transport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      // Without implicit TLS, insist on STARTTLS so codes never travel in clear text.
      requireTLS: !env.SMTP_SECURE && !env.SMTP_ALLOW_INSECURE,
      ignoreTLS: env.SMTP_ALLOW_INSECURE && !isProd,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      tls: { minVersion: 'TLSv1.2' },
      connectionTimeout: 15_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }
  return transport;
}

/** Sends one message. Throws on failure; callers decide how to report it. */
/** The Lumen mark, embedded in the message (cid:) so it shows even when remote images are blocked. */
const LOGO = { filename: 'lumen.png', path: fileURLToPath(new URL('../../../assets/lumen-logo.png', import.meta.url)), cid: 'lumen-logo' };

export async function sendMail({ to, subject, html, text }) {
  if (!mailConfigured()) throw new Error('SMTP is not configured');
  const attachments = html?.includes('cid:lumen-logo') ? [LOGO] : [];
  return getTransport().sendMail({ from: env.MAIL_FROM, to, subject, html, text, attachments });
}

/** Opens a connection and authenticates without sending anything. */
export const verifyMailer = () => getTransport().verify();
