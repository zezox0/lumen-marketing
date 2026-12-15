import { prisma } from '../db/prisma.js';
import { tenant } from '../db/tenant.js';
import { env, isProd } from '../config/env.js';
import { sha256, randomToken } from '../utils/crypto.js';
import { unauthorized, forbidden } from '../utils/http.js';
import { ROLE_DEFAULTS } from '../config/permissions.js';
import { securityEvent } from '../utils/security-log.js';

/** __Host- prefix in production: the browser only accepts it over HTTPS, on Path=/, with no Domain. */
export const SESSION_COOKIE = isProd ? '__Host-mm_session' : 'mm_session';

export const cookieOptions = () => ({
  httpOnly: true,
  secure: isProd,
  // Lax (not Strict) so the OAuth provider's top-level redirect back still carries the session.
  // Cross-site writes are blocked separately by the CSRF token and Origin check.
  sameSite: 'lax',
  path: '/',
  maxAge: env.SESSION_TTL_HOURS * 3600 * 1000,
});

export async function createSession(userId, req) {
  const token = randomToken(32);
  await prisma.session.create({
    data: {
      tokenHash: sha256(token),
      userId,
      expiresAt: new Date(Date.now() + env.SESSION_TTL_HOURS * 3600 * 1000),
      ip: req.ip?.slice(0, 64),
      userAgent: req.get('user-agent')?.slice(0, 255),
    },
  });
  return token;
}

/** Loads the user and their effective permission set (role defaults ± per-user overrides). */
export async function loadUser(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      role: { include: { permissions: { include: { permission: true } } } },
      permissionOverrides: { include: { permission: true } },
      client: { select: { id: true, name: true } },
      company: { select: { id: true, name: true, status: true, ownerId: true } },
    },
  });
  if (!user) return null;
  const perms = new Set(user.role.permissions.map((rp) => rp.permission.key));
  for (const o of user.permissionOverrides) {
    if (o.granted) perms.add(o.permission.key);
    else perms.delete(o.permission.key);
  }
  // Clients can never hold staff permissions, even if an override was set by mistake.
  if (user.role.key === 'CLIENT') for (const k of [...perms]) if (!ROLE_DEFAULTS.CLIENT.includes(k)) perms.delete(k);
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    fullName: user.fullName,
    jobTitle: user.jobTitle,
    department: user.department,
    avatarPath: user.avatarPath,
    role: user.role.key,
    clientId: user.clientId,
    client: user.client,
    isActive: user.isActive,
    themePreference: user.themePreference,
    language: user.language,
    notificationPrefs: user.notificationPrefs ?? {},
    twoFactorEnabled: user.twoFactorEnabled,
    companyId: user.companyId,
    company: user.company,
    isOwner: user.company?.ownerId === user.id,
    employeeNo: user.employeeNo,
    isPlatformAdmin: user.isPlatformAdmin,
    permissions: user.role.key === 'ADMIN' ? new Set(user.role.permissions.map((rp) => rp.permission.key)) : perms,
  };
}

export const serializeUser = (u) => ({ ...u, permissions: [...u.permissions].sort() });

/** Attaches req.user when a valid session cookie is present. */
export async function attachUser(req, res, next) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return next();
  const session = await prisma.session.findUnique({ where: { tokenHash: sha256(token) } });
  const now = Date.now();
  const idle = now - session?.lastSeenAt?.getTime() > env.SESSION_IDLE_HOURS * 3600 * 1000;
  if (!session || session.expiresAt.getTime() < now || idle) {
    if (session) await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    else securityEvent(req, 'invalid_session_token');
    res.clearCookie(SESSION_COOKIE, { ...cookieOptions(), maxAge: undefined });
    return next();
  }
  const user = await loadUser(session.userId);
  if (!user || !user.isActive || user.company?.status !== 'ACTIVE') {
    prisma.session.deleteMany({ where: { userId: session.userId } }).catch(() => {});
    return next();
  }
  req.user = user;
  req.sessionId = session.id;
  // Touch at most once per 5 minutes to avoid a write per request.
  if (now - session.lastSeenAt.getTime() > 5 * 60 * 1000) {
    prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } }).catch(() => {});
  }
  // Everything after this point only sees this user's company (src/db/tenant.js).
  tenant.run({ companyId: user.companyId, userId: user.id }, next);
}

export function requireAuth(req, _res, next) {
  if (!req.user) return next(unauthorized());
  next();
}

export const hasPerm = (user, key) => user?.role === 'ADMIN' || user?.permissions?.has(key);

/** requirePermission('a', 'b') → user needs ALL listed permissions. */
export const requirePermission = (...keys) => (req, _res, next) => {
  if (!req.user) return next(unauthorized());
  if (!keys.every((k) => hasPerm(req.user, k))) {
    securityEvent(req, 'permission_denied', { required: keys });
    return next(forbidden());
  }
  next();
};

export const requireAnyPermission = (...keys) => (req, _res, next) => {
  if (!req.user) return next(unauthorized());
  if (!keys.some((k) => hasPerm(req.user, k))) return next(forbidden());
  next();
};

/** Restrict a route to internal staff (blocks the CLIENT role entirely). */
export function requireStaff(req, _res, next) {
  if (!req.user) return next(unauthorized());
  if (req.user.role === 'CLIENT') return next(forbidden('Not available in the client portal'));
  next();
}

export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user) return next(unauthorized());
  if (!roles.includes(req.user.role)) {
    securityEvent(req, 'permission_denied', { requiredRole: roles });
    return next(forbidden());
  }
  next();
};
