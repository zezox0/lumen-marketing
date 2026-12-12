import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../db/prisma.js';
import { requirePermission, requireStaff, hasPerm } from '../../middleware/auth.js';
import { buildReport, REPORT_TYPES } from '../../services/reports.js';
import { renderReport } from '../io/controller.js';
import { parseBody, toInt, notFound, forbidden } from '../../utils/http.js';
import { zOptInt, zOptStr } from '../../utils/query.js';
import { logActivity } from '../../utils/activity.js';
import { isManager } from '../../services/scope.js';

const r = Router();
r.use(requirePermission('view_reports'));

const pickFilters = (q) => Object.fromEntries(['from', 'to', 'clientId', 'campaignId', 'audienceId', 'status', 'platform', 'ids'].filter((k) => q[k]).map((k) => [k, String(q[k]).slice(0, 200)]));

r.get('/types', (req, res) => {
  res.json({ items: Object.entries(REPORT_TYPES).filter(([, d]) => !(d.staffOnly && req.user.role === 'CLIENT')).map(([key, d]) => ({ key, label: d.label })) });
});

// ── Saved reports (approved reports are visible in the client portal) ───────
const savedSchema = z.object({
  title: z.string().trim().min(2).max(200),
  type: z.enum(Object.keys(REPORT_TYPES)),
  filters: z.record(z.string(), z.any()).default({}),
  summary: zOptStr(5000),
  clientId: zOptInt(),
  clientVisible: z.boolean().default(false),
});

r.get('/saved', async (req, res) => {
  const where = req.user.role === 'CLIENT' ? { clientId: req.user.clientId ?? -1, clientVisible: true } : isManager(req.user) ? {} : { createdById: req.user.id };
  const items = await prisma.report.findMany({ where, orderBy: { createdAt: 'desc' }, include: { createdBy: { select: { fullName: true } } } });
  res.json({ items });
});

r.post('/saved', requireStaff, async (req, res) => {
  const d = parseBody(savedSchema, req.body);
  if (d.clientVisible && !isManager(req.user)) throw forbidden('Only managers can approve reports for clients');
  const rep = await prisma.report.create({ data: { ...d, filters: pickFilters(d.filters), createdById: req.user.id } });
  await logActivity(req, { action: 'report_saved', entityType: 'report', entityId: rep.id, description: `Saved report "${rep.title}"${rep.clientVisible ? ' (shared with client)' : ''}` });
  res.status(201).json(rep);
});

r.patch('/saved/:id', requireStaff, async (req, res) => {
  const id = toInt(req.params.id);
  const rep = await prisma.report.findUnique({ where: { id } });
  if (!rep) throw notFound('Report');
  if (!isManager(req.user) && rep.createdById !== req.user.id) throw forbidden();
  const d = parseBody(z.object({ title: z.string().trim().min(2).max(200).optional(), summary: zOptStr(5000), clientVisible: z.boolean().optional(), clientId: zOptInt() }), req.body);
  if (d.clientVisible !== undefined && !isManager(req.user)) throw forbidden('Only managers can approve reports for clients');
  const out = await prisma.report.update({ where: { id }, data: d });
  await logActivity(req, { action: 'report_updated', entityType: 'report', entityId: id, description: `Updated report "${out.title}"${d.clientVisible !== undefined ? (d.clientVisible ? ' — approved for client' : ' — hidden from client') : ''}` });
  res.json(out);
});

r.delete('/saved/:id', requireStaff, async (req, res) => {
  const id = toInt(req.params.id);
  const rep = await prisma.report.findUnique({ where: { id } });
  if (!rep) throw notFound('Report');
  if (!isManager(req.user) && rep.createdById !== req.user.id) throw forbidden();
  await prisma.report.delete({ where: { id } });
  res.json({ ok: true });
});

async function savedForViewer(req) {
  const rep = await prisma.report.findUnique({ where: { id: toInt(req.params.id) } });
  if (!rep) throw notFound('Report');
  if (req.user.role === 'CLIENT' && !(rep.clientVisible && rep.clientId === req.user.clientId)) throw notFound('Report');
  if (req.user.role !== 'CLIENT' && !isManager(req.user) && rep.createdById !== req.user.id) throw notFound('Report');
  const filters = req.user.role === 'CLIENT' ? { ...rep.filters, clientId: req.user.clientId } : rep.filters ?? {};
  const report = await buildReport(req.user, rep.type, filters);
  return { rep, report: { ...report, title: rep.title, savedSummary: rep.summary } };
}

r.get('/saved/:id/view', async (req, res) => {
  const { report } = await savedForViewer(req);
  res.json(report);
});

r.get('/saved/:id/export', async (req, res) => {
  // Clients may download reports that were approved for them; staff need export rights.
  if (req.user.role !== 'CLIENT' && !hasPerm(req.user, 'export_reports')) throw forbidden();
  const { report } = await savedForViewer(req);
  const format = ['pdf', 'csv', 'xlsx'].includes(req.query.format) ? req.query.format : 'pdf';
  await renderReport(req, res, report, format);
});

// ── Ad-hoc reports ──────────────────────────────────────────────────────────
r.get('/:type', requireStaff, async (req, res) => {
  res.json(await buildReport(req.user, req.params.type, pickFilters(req.query)));
});

r.get('/:type/export', requireStaff, requirePermission('export_reports'), async (req, res) => {
  const report = await buildReport(req.user, req.params.type, pickFilters(req.query));
  const format = ['pdf', 'csv', 'xlsx'].includes(req.query.format) ? req.query.format : 'pdf';
  await renderReport(req, res, report, format);
});

export default r;
