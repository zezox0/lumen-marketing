import { prisma, basePrisma } from '../db/prisma.js';
import { tenant } from '../db/tenant.js';
import { logActivity, notify } from '../utils/activity.js';
import { CATALOG, sync, RECONNECT } from './index.js';

/**
 * Daily sync: every connected ad account is synced once a day without anyone pressing "Sync now".
 *
 * The server checks hourly. A connection is due from 6:00 in its company's own time zone if it has not
 * synced yet on that calendar day, so a manual sync today counts, and a server that was off in the
 * morning catches up when it starts. A temporary failure is retried at the next hourly check; an
 * expired login stops (status ERROR) until someone reconnects. Managers are told once, not every hour.
 */
const FROM_HOUR = 6;

const local = (date, timeZone) => {
  const opts = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' };
  let f;
  try { f = new Intl.DateTimeFormat('en-CA', { ...opts, timeZone }); } catch { f = new Intl.DateTimeFormat('en-CA', { ...opts, timeZone: 'UTC' }); }
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
};

export function isDue(lastSyncAt, now, timeZone) {
  const t = local(now, timeZone);
  return t.hour >= FROM_HOUR && (!lastSyncAt || local(lastSyncAt, timeZone).day !== t.day);
}

/** One company's due connections. Runs inside that company, like a request from its owner would. */
export async function syncCompany(companyId, now = new Date()) {
  return tenant.run({ companyId }, async () => {
    const settings = await prisma.companySettings.findUnique({ where: { id: companyId }, select: { timezone: true } });
    const company = await prisma.company.findUnique({ where: { id: companyId }, select: { ownerId: true } });
    const rows = await prisma.integration.findMany({ where: { status: 'CONNECTED', accounts: { some: { selected: true } } } });
    const results = [];
    for (const row of rows) {
      const c = CATALOG.find((x) => x.key === row.provider);
      if (!c?.provider.oauth || c.provider.missingEnv().length || !isDue(row.lastSyncAt, now, settings?.timezone || 'UTC')) continue;
      // Imported campaigns need an author: whoever connected the account, or the owner if they have left.
      const author = row.connectedById ? await prisma.user.findUnique({ where: { id: row.connectedById }, select: { id: true } }) : null;
      try {
        const r = await sync(c.slug, author?.id ?? company.ownerId);
        await logActivity(null, { action: 'integration_sync', entityType: 'integration', entityId: c.slug, description: `Automatic daily sync of ${c.name}: ${r.campaigns} campaigns, ${r.metrics} daily metric rows`, metadata: { ...r, automatic: true } });
        results.push({ provider: row.provider, ok: true, ...r });
      } catch (err) {
        if (err.status === 409) continue; // someone is syncing it right now
        console.error(`[auto-sync] company #${companyId} ${row.provider}: ${err.message}`);
        results.push({ provider: row.provider, ok: false, error: err.message });
        const after = await prisma.integration.findUnique({ where: { id: row.id }, select: { status: true } });
        const stopped = after?.status === 'ERROR';
        if (stopped || row.lastSyncStatus !== 'failed') {
          const managers = await prisma.user.findMany({ where: { isActive: true, role: { key: { in: ['ADMIN', 'MANAGER'] } } }, select: { id: true } });
          await notify(managers.map((m) => m.id), { type: 'integration', title: stopped ? RECONNECT : 'The daily sync did not work. We will try again in an hour.', body: c.name, link: '/integrations' });
          await logActivity(null, { action: 'integration_error', entityType: 'integration', entityId: c.slug, description: `Automatic daily sync of ${c.name} failed: ${err.message}` });
        }
      }
    }
    return results;
  });
}

/** All active companies, one after the other. One company's failure never affects the next. */
export async function runDailySync(now = new Date()) {
  const due = await basePrisma.integration.findMany({ where: { status: 'CONNECTED', company: { status: 'ACTIVE' }, accounts: { some: { selected: true } } }, select: { companyId: true }, distinct: ['companyId'] });
  for (const { companyId } of due) {
    try {
      const done = (await syncCompany(companyId, now)).filter((r) => r.ok);
      if (done.length) console.log(`[auto-sync] company #${companyId}: ${done.map((r) => r.provider).join(', ')}`);
    } catch (err) { console.error(`[auto-sync] company #${companyId} failed: ${err.message}`); }
  }
}
