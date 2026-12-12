import { logActivity } from './activity.js';

/**
 * Suspicious-activity logger. Every event goes to stdout as one JSON line (for a
 * log shipper / SIEM) and to the audit trail as `security_<type>`, so admins can
 * see it under Activity logs. Never include secrets, passwords or tokens.
 */
const recent = new Map(); // de-duplicate floods: same type+ip at most once per 10s in the DB

export function securityEvent(req, type, details = {}) {
  const entry = {
    ts: new Date().toISOString(),
    level: 'warn',
    event: `security.${type}`,
    ip: req?.ip ?? null,
    method: req?.method,
    path: req?.originalUrl?.split('?')[0],
    userId: req?.user?.id ?? null,
    ua: req?.get?.('user-agent')?.slice(0, 160),
    ...details,
  };
  console.warn(JSON.stringify(entry));

  const key = `${type}|${entry.ip}|${entry.path}`;
  const now = Date.now();
  if (now - (recent.get(key) ?? 0) < 10_000) return;
  recent.set(key, now);
  if (recent.size > 5000) recent.clear();

  logActivity(req, {
    action: `security_${type}`,
    entityType: 'security',
    entityId: details.targetUserId ?? null,
    description: `${type.replace(/_/g, ' ')} — ${entry.method} ${entry.path}${details.reason ? ` (${details.reason})` : ''}`,
    metadata: { ...details, ua: entry.ua },
    userId: req?.user?.id ?? details.targetUserId ?? null,
  });
}
