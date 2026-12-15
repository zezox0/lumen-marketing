import bcrypt from 'bcryptjs';
import { takeEmployeeNo } from '../../services/company.js';
import { z } from 'zod';
import { prisma } from '../../db/prisma.js';
import { parseBody, parsePatch, toInt, notFound, badRequest, forbidden } from '../../utils/http.js';
import { listParams, paged, zOptStr, zOptInt, intOrUndef } from '../../utils/query.js';
import { logActivity } from '../../utils/activity.js';
import { userWhere, campaignWhere, and } from '../../services/scope.js';
import { PERMISSIONS, PERMISSION_KEYS, ROLE_DEFAULTS, ADMIN_ONLY_PERMISSIONS } from '../../config/permissions.js';
import { passwordSchema, hashPassword } from '../auth/controller.js';
import { removeStored, sendStored } from '../../middleware/upload.js';

const ROLES = ['ADMIN', 'MANAGER', 'EMPLOYEE', 'CLIENT'];

const publicUser = {
  id: true, email: true, username: true, fullName: true, phone: true, jobTitle: true, department: true,
  avatarPath: true, isActive: true, signupPending: true, employeeNo: true, joinedAt: true, lastLoginAt: true, createdAt: true, clientId: true,
  role: { select: { key: true, name: true } },
  client: { select: { id: true, name: true } },
};

const userSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(191),
  username: z.string().trim().min(3).max(64).regex(/^[a-zA-Z0-9._-]+$/, 'Letters, numbers, dot, dash and underscore only'),
  fullName: z.string().trim().min(2).max(128),
  phone: zOptStr(32),
  jobTitle: zOptStr(128),
  department: zOptStr(128),
  role: z.enum(ROLES).default('EMPLOYEE'),
  clientId: zOptInt(),
  isActive: z.boolean().default(true),
  joinedAt: z.coerce.date().optional(),
  password: passwordSchema.optional(),
});

/** The company owner's account can't be demoted, deactivated or deleted by anyone. */
function assertNotOwner(actor, targetId, what) {
  if (actor.company?.ownerId === targetId) throw forbidden(`The company owner's account cannot be ${what}`);
}

function assertCanManageRole(actor, targetRole) {
  if (targetRole === 'ADMIN' && actor.role !== 'ADMIN') throw forbidden('Only administrators can manage administrator accounts');
  if (targetRole === 'MANAGER' && !['ADMIN', 'MANAGER'].includes(actor.role)) throw forbidden('You cannot manage manager accounts');
}

async function scopedUser(actor, id) {
  const u = await prisma.user.findFirst({ where: and(userWhere(actor), { id }), select: publicUser });
  if (!u) throw notFound('User');
  return u;
}

export async function list(req, res) {
  const p = listParams(req.query, { sortable: ['createdAt', 'fullName', 'email', 'joinedAt', 'lastLoginAt', 'department', 'employeeNo'], defaultSort: 'fullName', defaultDir: 'asc' });
  const w = [req.query.role === 'CLIENT' ? { role: { key: 'CLIENT' } } : userWhere(req.user)];
  if (req.query.role && ROLES.includes(req.query.role) && req.query.role !== 'CLIENT') w.push({ role: { key: req.query.role } });
  if (req.query.status === 'active') w.push({ isActive: true });
  if (req.query.status === 'inactive') w.push({ isActive: false });
  if (req.query.status === 'pending') w.push({ signupPending: true });
  if (req.query.department) w.push({ department: String(req.query.department) });
  if (intOrUndef(req.query.teamId)) w.push({ teamMemberships: { some: { teamId: intOrUndef(req.query.teamId) } } });
  if (req.query.search) {
    const s = String(req.query.search).slice(0, 100);
    w.push({ OR: [{ fullName: { contains: s } }, { email: { contains: s } }, { username: { contains: s } }, { jobTitle: { contains: s } }] });
  }
  const where = and(...w);
  const [items, total] = await Promise.all([
    prisma.user.findMany({
      where, skip: p.skip, take: p.take, orderBy: p.orderBy,
      select: { ...publicUser, _count: { select: { assignments: true, assignedTasks: { where: { status: { not: 'COMPLETED' } } } } } },
    }),
    prisma.user.count({ where }),
  ]);
  res.json(paged(items, total, p));
}

/** Lightweight picker list for assignment dropdowns. */
export async function options(_req, res) {
  const users = await prisma.user.findMany({
    where: { isActive: true, role: { key: { not: 'CLIENT' } } },
    select: { id: true, fullName: true, jobTitle: true, avatarPath: true },
    orderBy: { fullName: 'asc' },
  });
  res.json({ items: users });
}

export async function detail(req, res) {
  const id = toInt(req.params.id);
  const u = await scopedUser(req.user, id);
  const now = new Date();
  const [campaigns, tasks, taskStats, overdue, teams, overrides] = await Promise.all([
    prisma.campaign.findMany({
      where: and(campaignWhere(req.user), { assignments: { some: { userId: id } } }),
      select: { id: true, name: true, status: true, endDate: true, progress: true, client: { select: { name: true } } },
      orderBy: { updatedAt: 'desc' },
    }),
    prisma.task.findMany({
      where: { assigneeId: id, status: { not: 'COMPLETED' } },
      select: { id: true, title: true, status: true, priority: true, dueDate: true, campaign: { select: { id: true, name: true } } },
      orderBy: [{ dueDate: 'asc' }], take: 50,
    }),
    prisma.task.groupBy({ by: ['status'], where: { assigneeId: id }, _count: true }),
    prisma.task.count({ where: { assigneeId: id, status: { not: 'COMPLETED' }, dueDate: { lt: now } } }),
    prisma.teamMember.findMany({ where: { userId: id }, include: { team: { select: { id: true, name: true, color: true } } } }),
    prisma.userPermission.findMany({ where: { userId: id }, include: { permission: true } }),
  ]);
  const open = taskStats.filter((t) => t.status !== 'COMPLETED').reduce((s, t) => s + t._count, 0);
  const activeCampaigns = campaigns.filter((c) => c.status === 'ACTIVE').length;
  res.json({
    ...u,
    campaigns,
    tasks,
    teams: teams.map((t) => t.team),
    workload: {
      openTasks: open,
      overdueTasks: overdue,
      activeCampaigns,
      byStatus: Object.fromEntries(taskStats.map((t) => [t.status, t._count])),
      // Simple, explainable load score: open tasks + 2× overdue + 3× active campaigns.
      score: open + overdue * 2 + activeCampaigns * 3,
    },
    permissions: effective(u.role.key, overrides),
    overrides: overrides.map((o) => ({ key: o.permission.key, granted: o.granted })),
  });
}

function effective(roleKey, overrides) {
  const set = new Set(ROLE_DEFAULTS[roleKey] ?? []);
  if (roleKey !== 'ADMIN') for (const o of overrides) (o.granted ? set.add(o.permission.key) : set.delete(o.permission.key));
  return [...set].sort();
}

async function validateClientLink(role, clientId) {
  if (role === 'CLIENT') {
    if (!clientId) throw badRequest('Client users must be linked to a client', { fields: { clientId: 'Required for client accounts' } });
    if (!(await prisma.client.findUnique({ where: { id: clientId } }))) throw badRequest('Client does not exist');
  }
}

export async function create(req, res) {
  const data = parseBody(userSchema, req.body);
  assertCanManageRole(req.user, data.role);
  await validateClientLink(data.role, data.clientId);
  if (!data.password) throw badRequest('Password is required', { fields: { password: 'Required' } });
  const role = await prisma.role.findUnique({ where: { key: data.role } });
  const { password, role: _r, ...fields } = data;
  const employeeNo = data.role === 'CLIENT' ? null : await takeEmployeeNo(req.user.companyId);
  const u = await prisma.user.create({
    data: { ...fields, employeeNo, clientId: data.role === 'CLIENT' ? data.clientId : null, roleId: role.id, passwordHash: await hashPassword(password) },
    select: publicUser,
  });
  await logActivity(req, { action: 'employee_created', entityType: 'user', entityId: u.id, description: `Created ${data.role.toLowerCase()} account for ${u.fullName}` });
  res.status(201).json(u);
}

export async function update(req, res) {
  const id = toInt(req.params.id);
  const target = await scopedUser(req.user, id);
  assertCanManageRole(req.user, target.role.key);
  const data = parsePatch(userSchema.partial(), req.body);
  if (id === req.user.id && (data.role || data.isActive === false)) throw forbidden('You cannot change your own role or deactivate yourself');
  if (data.role) assertCanManageRole(req.user, data.role);
  if ((data.role && data.role !== target.role.key) || data.isActive === false) assertNotOwner(req.user, id, data.isActive === false ? 'deactivated' : 'given another role');
  const nextRole = data.role ?? target.role.key;
  await validateClientLink(nextRole, data.clientId ?? target.clientId);
  if (target.role.key === 'ADMIN' && (data.role && data.role !== 'ADMIN' || data.isActive === false)) await assertNotLastAdmin(id);
  const { password, role, ...fields } = data;
  const patch = { ...fields };
  if (role) patch.roleId = (await prisma.role.findUnique({ where: { key: role } })).id;
  if (nextRole !== 'CLIENT') patch.clientId = null;
  if (password) patch.passwordHash = await hashPassword(password);
  if (data.isActive === true) patch.signupPending = false;
  // Staff get a number the first time they are active staff (e.g. an approved join request).
  if (nextRole !== 'CLIENT' && !target.employeeNo && (data.isActive ?? target.isActive)) patch.employeeNo = await takeEmployeeNo(req.user.companyId);
  const u = await prisma.user.update({ where: { id }, data: patch, select: publicUser });
  if (data.isActive === false || password || role) await prisma.session.deleteMany({ where: { userId: id } });
  const action = data.isActive === false ? 'employee_deactivated' : data.isActive === true && !target.isActive ? 'employee_activated' : 'employee_updated';
  await logActivity(req, {
    action, entityType: 'user', entityId: id,
    description: `${action === 'employee_updated' ? 'Updated' : action === 'employee_activated' ? 'Activated' : 'Deactivated'} ${u.fullName}${role && role !== target.role.key ? ` (role ${target.role.key} → ${role})` : ''}${password ? ' (password reset)' : ''}`,
    metadata: { fields: Object.keys(data).filter((k) => k !== 'password') },
  });
  res.json(u);
}

async function assertNotLastAdmin(excludeId) {
  const n = await prisma.user.count({ where: { role: { key: 'ADMIN' }, isActive: true, id: { not: excludeId } } });
  if (n === 0) throw badRequest('At least one active administrator is required');
}

export async function remove(req, res) {
  const id = toInt(req.params.id);
  if (id === req.user.id) throw forbidden('You cannot delete your own account');
  assertNotOwner(req.user, id, 'deleted');
  const target = await scopedUser(req.user, id);
  assertCanManageRole(req.user, target.role.key);
  if (target.role.key === 'ADMIN') await assertNotLastAdmin(id);
  await prisma.user.delete({ where: { id } });
  removeStored(target.avatarPath);
  await logActivity(req, { action: 'employee_deleted', entityType: 'user', entityId: id, description: `Deleted account ${target.fullName} (${target.email})` });
  res.json({ ok: true });
}

export async function setPermissions(req, res) {
  const id = toInt(req.params.id);
  if (id === req.user.id) throw forbidden('You cannot change your own permissions');
  const target = await scopedUser(req.user, id);
  assertCanManageRole(req.user, target.role.key);
  if (target.role.key === 'ADMIN') throw badRequest('Administrators always have every permission');
  const { permissions } = parseBody(z.object({ permissions: z.array(z.enum(PERMISSION_KEYS)).max(PERMISSION_KEYS.length) }), req.body);
  const want = new Set(permissions);
  const defaults = new Set(ROLE_DEFAULTS[target.role.key]);
  const current = await prisma.userPermission.findMany({ where: { userId: id }, include: { permission: true } });
  const currentEffective = new Set(effective(target.role.key, current));
  // Non-admins can neither grant nor revoke admin-only permissions, nor anything they lack themselves.
  for (const key of PERMISSION_KEYS) {
    if (want.has(key) === currentEffective.has(key)) continue;
    if (req.user.role !== 'ADMIN' && (ADMIN_ONLY_PERMISSIONS.includes(key) || !req.user.permissions.has(key))) {
      throw forbidden(`You cannot change the "${key}" permission`);
    }
  }
  const catalog = await prisma.permission.findMany();
  const byKey = new Map(catalog.map((p) => [p.key, p.id]));
  const overrides = [];
  for (const key of PERMISSION_KEYS) {
    if (want.has(key) && !defaults.has(key)) overrides.push({ userId: id, permissionId: byKey.get(key), granted: true });
    if (!want.has(key) && defaults.has(key)) overrides.push({ userId: id, permissionId: byKey.get(key), granted: false });
  }
  await prisma.$transaction([prisma.userPermission.deleteMany({ where: { userId: id } }), prisma.userPermission.createMany({ data: overrides })]);
  const added = [...want].filter((k) => !currentEffective.has(k));
  const removed = [...currentEffective].filter((k) => !want.has(k));
  await logActivity(req, {
    action: 'permissions_changed', entityType: 'user', entityId: id,
    description: `Permissions for ${target.fullName}: +[${added.join(', ')}] −[${removed.join(', ')}]`,
    metadata: { added, removed },
  });
  res.json({ permissions: [...want].sort() });
}

export async function catalog(_req, res) {
  res.json({ permissions: PERMISSIONS, roleDefaults: ROLE_DEFAULTS, adminOnly: ADMIN_ONLY_PERMISSIONS });
}

export async function departments(_req, res) {
  const rows = await prisma.user.groupBy({ by: ['department'], where: { department: { not: null } }, _count: true });
  res.json({ items: rows.map((r) => ({ department: r.department, count: r._count })) });
}

export async function uploadAvatar(req, res) {
  const id = toInt(req.params.id);
  if (id !== req.user.id) {
    const target = await scopedUser(req.user, id);
    assertCanManageRole(req.user, target.role.key);
    if (!req.user.permissions.has('manage_employees') && req.user.role !== 'ADMIN') throw forbidden();
  }
  if (!req.file) throw badRequest('No image uploaded');
  const prev = await prisma.user.findUnique({ where: { id }, select: { avatarPath: true } });
  await prisma.user.update({ where: { id }, data: { avatarPath: req.file.filename } });
  removeStored(prev?.avatarPath);
  res.json({ avatarPath: req.file.filename });
}

export async function avatar(req, res) {
  const id = toInt(req.params.id);
  const u = await prisma.user.findUnique({ where: { id }, select: { avatarPath: true } });
  if (!u?.avatarPath) throw notFound('Avatar');
  res.setHeader('Cache-Control', 'private, max-age=300');
  sendStored(res, u.avatarPath, 'avatar', u.avatarPath.endsWith('.png') ? 'image/png' : u.avatarPath.endsWith('.webp') ? 'image/webp' : 'image/jpeg');
}
