import { prisma } from '../db/prisma.js';

/** Append-only audit trail. Never throws into the caller. */
export async function logActivity(req, { action, entityType, entityId, description, metadata, userId }) {
  try {
    await prisma.activityLog.create({
      data: {
        userId: userId ?? req?.user?.id ?? null,
        action,
        entityType,
        entityId: entityId != null ? String(entityId) : null,
        description: String(description).slice(0, 500),
        metadata: metadata ?? undefined,
        ip: req?.ip?.slice(0, 64) ?? null,
      },
    });
  } catch (err) {
    console.error('activity log failed', err.message);
  }
}

export async function notify(userIds, { type, title, body, link }) {
  let ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return;
  try {
    // Respect each user's notification preferences (missing key = enabled).
    const users = await prisma.user.findMany({ where: { id: { in: ids }, isActive: true }, select: { id: true, notificationPrefs: true } });
    ids = users.filter((u) => u.notificationPrefs?.[type] !== false).map((u) => u.id);
    if (!ids.length) return;
    await prisma.notification.createMany({ data: ids.map((userId) => ({ userId, type, title, body, link })) });
  } catch (err) {
    console.error('notify failed', err.message);
  }
}
