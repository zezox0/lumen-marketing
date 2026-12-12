import { z } from 'zod';
import { prisma } from '../../db/prisma.js';
import { parseBody, parsePatch, toInt, notFound, badRequest } from '../../utils/http.js';
import { zOptStr, zOptInt, zIds } from '../../utils/query.js';
import { logActivity } from '../../utils/activity.js';

const teamSchema = z.object({
  name: z.string().trim().min(2).max(128),
  description: zOptStr(255),
  color: z.preprocess((v) => (v === '' ? null : v), z.string().regex(/^#[0-9a-f]{6}$/i, 'Use a hex color').nullable()).optional(),
  leadId: zOptInt(),
  memberIds: zIds(),
});

const member = { select: { id: true, fullName: true, jobTitle: true, avatarPath: true } };

export async function list(_req, res) {
  const teams = await prisma.team.findMany({
    orderBy: { name: 'asc' },
    include: { lead: member, members: { include: { user: member } }, _count: { select: { campaigns: true } } },
  });
  res.json({ items: teams.map((t) => ({ ...t, members: t.members.map((m) => m.user) })) });
}

async function validMembers(ids = []) {
  if (!ids.length) return;
  const n = await prisma.user.count({ where: { id: { in: ids }, role: { key: { not: 'CLIENT' } } } });
  if (n !== new Set(ids).size) throw badRequest('One or more members are invalid');
}

export async function create(req, res) {
  const { memberIds = [], ...data } = parseBody(teamSchema, req.body);
  await validMembers([...memberIds, ...(data.leadId ? [data.leadId] : [])]);
  const t = await prisma.team.create({ data: { ...data, members: { create: [...new Set(memberIds)].map((userId) => ({ userId })) } } });
  await logActivity(req, { action: 'team_created', entityType: 'team', entityId: t.id, description: `Created team "${t.name}"` });
  res.status(201).json(t);
}

export async function update(req, res) {
  const id = toInt(req.params.id);
  if (!(await prisma.team.findUnique({ where: { id } }))) throw notFound('Team');
  const { memberIds, ...data } = parsePatch(teamSchema.partial(), req.body);
  await validMembers([...(memberIds ?? []), ...(data.leadId ? [data.leadId] : [])]);
  const t = await prisma.$transaction(async (tx) => {
    if (memberIds) {
      await tx.teamMember.deleteMany({ where: { teamId: id } });
      await tx.teamMember.createMany({ data: [...new Set(memberIds)].map((userId) => ({ teamId: id, userId })) });
    }
    return tx.team.update({ where: { id }, data });
  });
  await logActivity(req, { action: 'team_updated', entityType: 'team', entityId: id, description: `Updated team "${t.name}"` });
  res.json(t);
}

export async function remove(req, res) {
  const id = toInt(req.params.id);
  const t = await prisma.team.findUnique({ where: { id } });
  if (!t) throw notFound('Team');
  await prisma.team.delete({ where: { id } });
  await logActivity(req, { action: 'team_deleted', entityType: 'team', entityId: id, description: `Deleted team "${t.name}"` });
  res.json({ ok: true });
}
