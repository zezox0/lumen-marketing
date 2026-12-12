import 'dotenv/config';
import { z } from 'zod';

const url = (name) => z.string().refine((v) => { try { return ['http:', 'https:'].includes(new URL(v).protocol); } catch { return false; } }, `${name} must be a full http(s) URL`);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CLIENT_URL: url('CLIENT_URL').default('http://localhost:5173'),
  APP_URL: url('APP_URL').default('http://localhost:4000'),
  // Number of reverse proxies in front of the API (for correct client IPs and req.secure).
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(1),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required').startsWith('mysql://', 'DATABASE_URL must be a mysql:// URL'),
  SESSION_TTL_HOURS: z.coerce.number().min(1).max(24 * 30).default(72),
  // Sessions unused for this long are rejected even before their absolute expiry.
  SESSION_IDLE_HOURS: z.coerce.number().min(0.25).max(24 * 30).default(12),
  ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/i, 'ENCRYPTION_KEY must be 64 hex chars (32 bytes)'),
  UPLOAD_DIR: z.string().default('uploads'),
  MAX_UPLOAD_MB: z.coerce.number().min(1).max(100).default(15),
  AI_PROVIDER: z.enum(['anthropic', 'openai', 'gemini', '']).default('anthropic'),
  AI_API_KEY: z.string().default(''),
  AI_MODEL: z.string().default(''),
  GOOGLE_OAUTH_CLIENT_ID: z.string().default(''),
  GOOGLE_OAUTH_CLIENT_SECRET: z.string().default(''),
  GOOGLE_ADS_DEVELOPER_TOKEN: z.string().default(''),
  GOOGLE_ADS_LOGIN_CUSTOMER_ID: z.string().default(''),
  GOOGLE_ADS_API_VERSION: z.string().default('v21'),
  META_APP_ID: z.string().default(''),
  META_APP_SECRET: z.string().default(''),
  META_GRAPH_VERSION: z.string().default('v23.0'),
  // Facebook Login for Business (Business-type apps): the login Configuration ID; replaces the scope list.
  META_LOGIN_CONFIG_ID: z.string().regex(/^\d*$/, 'digits only').default(''),
  WHATSAPP_ACCESS_TOKEN: z.string().default(''),
  WHATSAPP_PHONE_NUMBER_ID: z.string().default(''),
  WHATSAPP_BUSINESS_ACCOUNT_ID: z.string().default(''),
  WHATSAPP_VERIFY_TOKEN: z.string().default(''),
  WHATSAPP_APP_SECRET: z.string().default(''),
  // Outgoing email (password-reset codes). Any SMTP provider: Gmail, Outlook, SendGrid, Mailgun, Brevo, SES…
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  // true = implicit TLS (port 465). false = STARTTLS, which is then required.
  SMTP_SECURE: z.enum(['true', 'false', '']).default('').transform((v) => v === 'true'),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  MAIL_FROM: z.string().default(''),
  // Only for a local test mail server without TLS. Never set in production.
  SMTP_ALLOW_INSECURE: z.enum(['true', 'false', '']).default('').transform((v) => v === 'true'),
});

/** Extra rules that only make sense together, and production-only hard requirements. */
export function checkEnv(source) {
  const parsed = schema.safeParse(source);
  if (!parsed.success) return { errors: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`), warnings: [] };
  const e = parsed.data;
  const errors = [];
  const warnings = [];
  const prod = e.NODE_ENV === 'production';

  if (/^(.)\1{63}$/i.test(e.ENCRYPTION_KEY) || /^(0123456789abcdef){4}$/i.test(e.ENCRYPTION_KEY)) errors.push('ENCRYPTION_KEY: looks like a placeholder — generate a random key');
  if (e.SESSION_IDLE_HOURS > e.SESSION_TTL_HOURS) warnings.push('SESSION_IDLE_HOURS is longer than SESSION_TTL_HOURS; the absolute TTL wins');
  if (e.WHATSAPP_ACCESS_TOKEN && !e.WHATSAPP_APP_SECRET) warnings.push('WHATSAPP_APP_SECRET is empty: incoming webhooks will be rejected');

  let dbUser = '';
  try { dbUser = decodeURIComponent(new URL(e.DATABASE_URL).username); } catch { errors.push('DATABASE_URL: not a valid URL'); }
  if (dbUser === 'root') (prod ? errors : warnings).push('DATABASE_URL: do not connect as root — use a least-privilege account (see server/security/lockdown-db.sql)');

  if (e.SMTP_HOST && !e.MAIL_FROM) errors.push('MAIL_FROM is required when SMTP_HOST is set (e.g. "Lumen <no-reply@yourdomain.com>")');
  if (e.SMTP_HOST && Boolean(e.SMTP_USER) !== Boolean(e.SMTP_PASS)) errors.push('SMTP_USER and SMTP_PASS must be set together');
  if (!e.SMTP_HOST) warnings.push('SMTP_HOST is not set: password-reset emails cannot be sent (run server/set-smtp.ps1)');

  if (prod) {
    if (e.SMTP_ALLOW_INSECURE) errors.push('SMTP_ALLOW_INSECURE must not be set in production');
    if (!e.CLIENT_URL.startsWith('https://')) errors.push('CLIENT_URL must use https:// in production');
    if (!e.APP_URL.startsWith('https://')) errors.push('APP_URL must use https:// in production');
    if (/localhost|127\.0\.0\.1/.test(e.DATABASE_URL) === false && !/sslaccept=|sslmode=/i.test(e.DATABASE_URL)) warnings.push('DATABASE_URL: remote database without TLS parameters (add ?sslaccept=strict)');
    for (const k of ['SEED_ADMIN_PASSWORD', 'SEED_DEMO_PASSWORD']) if (source[k]) warnings.push(`${k} is still set — remove seed passwords from the production environment after seeding`);
    if (String(source.SEED_DEMO_DATA).toLowerCase() === 'true') errors.push('SEED_DEMO_DATA=true is not allowed in production');
  }
  return { errors, warnings, data: e };
}

const { errors, warnings, data } = checkEnv(process.env);
if (errors.length) {
  console.error('Invalid environment configuration:');
  for (const m of errors) console.error(`  ${m}`);
  process.exit(1);
}
for (const m of warnings) console.warn(`[env] warning: ${m}`);

export const env = data;
export const isProd = env.NODE_ENV === 'production';
