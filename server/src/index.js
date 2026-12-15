import { env } from './config/env.js';
import { createApp } from './app.js';
import { prisma } from './db/prisma.js';
import { aiStatus } from './ai/index.js';
import { mailConfigured, verifyMailer } from './services/mail/mailer.js';
import { maybeSendWeekly } from './services/weekly.js';
import { runDailySync } from './integrations/autoSync.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
  const ai = aiStatus();
  console.log(`API listening on http://localhost:${env.PORT}`);
  console.log(`AI assistant: ${ai.configured ? `${ai.providerLabel} (${ai.model})` : `not configured — ${ai.reason}`}`);
  if (!mailConfigured()) console.warn('Email: not configured — password-reset codes cannot be sent (run server/set-smtp.ps1)');
  else verifyMailer().then(() => console.log(`Email: SMTP ready (${env.SMTP_HOST}:${env.SMTP_PORT})`), (e) => console.error(`Email: SMTP check failed (${env.SMTP_HOST}:${env.SMTP_PORT}): ${e.code ?? ''} ${e.message}`));
});

// Housekeeping: purge expired sessions / reset tokens / OAuth states hourly.
const cleanup = async () => {
  const now = new Date();
  await Promise.all([
    prisma.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    prisma.passwordResetToken.deleteMany({ where: { expiresAt: { lt: now } } }),
    // Kept a day so the hourly send cap and the audit trail still see them.
    prisma.passwordResetOtp.deleteMany({ where: { createdAt: { lt: new Date(now - 24 * 3600 * 1000) } } }),
    prisma.oAuthState.deleteMany({ where: { expiresAt: { lt: now } } }),
    // Owners who never confirmed their email: drop the unfinished company (and its account).
    prisma.company.deleteMany({ where: { status: 'PENDING', createdAt: { lt: new Date(now - 24 * 3600 * 1000) } } }),
    prisma.loginChallenge.deleteMany({ where: { createdAt: { lt: new Date(now - 24 * 3600 * 1000) } } }),
  ]).catch((e) => console.error('cleanup failed', e.message));
  // Sunday weekly summary for admins and managers (sends at most once a week).
  await maybeSendWeekly().catch((e) => console.error('weekly summary failed', e.message));
  // Connected ad accounts: once a day per company, from 6:00 its own time.
  await runDailySync().catch((e) => console.error('daily sync failed', e.message));
};
cleanup();
setInterval(cleanup, 3600 * 1000).unref();

const shutdown = async () => {
  server.close();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
