import { z } from 'zod';
import { tenant } from '../../db/tenant.js';
import { prisma } from '../../db/prisma.js';
import { parseBody, badRequest, forbidden, toInt } from '../../utils/http.js';
import { logActivity } from '../../utils/activity.js';
import { hasPerm } from '../../middleware/auth.js';
import { EXPORTS, IMPORTS } from '../../services/io/entities.js';
import { toXlsx, toCsv, parseSpreadsheet } from '../../services/io/tabular.js';
import { reportToPdf } from '../../services/io/pdf.js';
import { suggestMapping, validateRows, commitRows } from '../../services/io/importer.js';
import { fileStamp, slug, formatValue, humanEnum } from '../../services/io/format.js';
import { buildReport } from '../../services/reports.js';
import { getScopedCampaign } from '../campaigns/controller.js';
import { spendByCampaign, presentCampaign, getWarningThreshold } from '../../services/finance.js';

export async function getCompany() {
  const s = await prisma.companySettings.findUnique({ where: { id: tenant.companyId() } });
  return { name: s?.companyName ?? 'Marketing Platform', logoPath: s?.logoPath ?? null, currency: s?.currency ?? 'USD' };
}

const MIME = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv; charset=utf-8',
  pdf: 'application/pdf',
};

export function sendFile(res, buf, name, format) {
  res.setHeader('Content-Type', MIME[format]);
  res.setHeader('Content-Disposition', `attachment; filename="${name}.${format}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(buf);
}

async function recordExport(req, entity, format, rowCount) {
  await prisma.exportJob.create({ data: { entity, format, rowCount, createdById: req.user.id } });
  await logActivity(req, { action: 'export', entityType: entity, description: `Exported ${rowCount} ${entity} as ${format.toUpperCase()}`, metadata: { format, rowCount } });
}

export async function exportEntity(req, res) {
  const def = EXPORTS[req.params.entity];
  if (!def) throw badRequest('Unsupported export type');
  if (def.permission && !hasPerm(req.user, def.permission)) throw forbidden();
  if (def.staffOnly && req.user.role === 'CLIENT') throw forbidden();
  const format = req.query.format === 'csv' ? 'csv' : 'xlsx';
  const rows = await def.load(req.user, req.query);
  // Drop columns the viewer may not see (all-null columns such as hidden budgets).
  const columns = def.columns.filter((c) => !['budget', 'spent', 'remaining'].includes(c.key) || rows.some((r) => r[c.key] != null));
  const company = await getCompany();
  const name = `${slug(def.sheet)}-${fileStamp()}`;
  const buf = format === 'csv' ? toCsv({ columns, rows, currency: company.currency }) : await toXlsx({ sheets: [{ name: def.sheet, columns, rows }], company: company.name, currency: company.currency });
  await recordExport(req, req.params.entity, format, rows.length);
  sendFile(res, buf, name, format);
}

/** Renders any report as PDF / XLSX / CSV. */
export async function renderReport(req, res, report, format) {
  const company = await getCompany();
  const name = `${slug(report.title)}-${fileStamp()}`;
  let buf;
  if (format === 'pdf') buf = await reportToPdf(report, { company, currency: company.currency });
  else if (format === 'csv') buf = toCsv({ columns: report.columns, rows: report.rows, currency: company.currency });
  else {
    const sheets = [{ name: 'Report', title: report.title, summary: report.summary, columns: report.columns, rows: report.rows }];
    if (report.breakdown?.length) sheets.push({ name: 'Breakdown', columns: [{ key: 'category', label: 'Category', format: 'enum' }, { key: 'amount', label: 'Amount', format: 'currency' }], rows: report.breakdown });
    if (report.notes?.length) sheets.push({ name: 'Notes', columns: [{ key: 'note', label: 'Notes' }], rows: report.notes.map((note) => ({ note })) });
    buf = await toXlsx({ sheets, company: company.name, currency: company.currency });
  }
  await recordExport(req, `report:${report.type}`, format, report.rows?.length ?? 0);
  sendFile(res, buf, name, format);
}

export async function campaignPdf(req, res) {
  const id = toInt(req.params.id);
  const c = await getScopedCampaign(req.user, id, {
    include: { client: { select: { name: true } }, team: { select: { name: true } }, assignments: { include: { user: { select: { fullName: true } } } }, audiences: { include: { audience: { select: { name: true, segmentType: true } } } } },
  });
  const [spend, threshold, metrics, tasks] = await Promise.all([
    spendByCampaign([id]), getWarningThreshold(),
    prisma.campaignMetric.aggregate({ where: { campaignId: id }, _sum: { impressions: true, clicks: true, conversions: true, reach: true } }),
    req.user.role === 'CLIENT' ? [] : prisma.task.findMany({ where: { campaignId: id }, include: { assignee: { select: { fullName: true } } }, orderBy: { dueDate: 'asc' } }),
  ]);
  const p = presentCampaign(c, req.user, spend.get(id), threshold);
  const company = await getCompany();
  const money = !p.budgetHidden;
  const report = {
    type: 'campaign',
    tableTitle: 'Tasks',
    title: `Campaign: ${c.name}`,
    generatedAt: new Date().toISOString(),
    summary: [
      { label: 'Status', value: humanEnum(c.status) },
      { label: 'Progress', value: c.progress, format: 'percent' },
      ...(money ? [{ label: 'Budget', value: p.budget, format: 'currency' }, { label: 'Spent', value: p.spent, format: 'currency' }, { label: 'Remaining', value: p.remaining, format: 'currency' }] : []),
    ],
    columns: tasks.length ? [{ key: 'title', label: 'Task' }, { key: 'assignee', label: 'Assignee' }, { key: 'priority', label: 'Priority', format: 'enum' }, { key: 'status', label: 'Status', format: 'enum' }, { key: 'dueDate', label: 'Due', format: 'date' }] : [],
    rows: tasks.map((t) => ({ ...t, assignee: t.assignee?.fullName ?? '' })),
    notes: ['Performance totals include manually entered and imported metrics unless an integration is connected.'],
  };
  const sections = [
    {
      title: 'Campaign details',
      items: [
        ['Client', c.client?.name], ['Type', humanEnum(c.type)], ['Platform', humanEnum(c.platform)], ['Objective', c.objective],
        ['Start date', c.startDate && formatValue(c.startDate, 'date')], ['End date', c.endDate && formatValue(c.endDate, 'date')],
        ['Description', c.description], ['Expected results', c.expectedResults],
        ...(req.user.role === 'CLIENT' ? [] : [['Team', c.team?.name], ['Assigned', c.assignments.map((a) => a.user.fullName).join(', ')], ['Audiences', c.audiences.map((a) => a.audience.name).join(', ')]]),
      ],
    },
    {
      title: 'Performance to date',
      items: [['Impressions', formatValue(metrics._sum.impressions ?? 0, 'number')], ['Reach', formatValue(metrics._sum.reach ?? 0, 'number')], ['Clicks', formatValue(metrics._sum.clicks ?? 0, 'number')], ['Conversions', formatValue(metrics._sum.conversions ?? 0, 'number')]],
    },
  ];
  const buf = await reportToPdf(report, { company, currency: company.currency, sections });
  await recordExport(req, 'campaign', 'pdf', 1);
  sendFile(res, buf, `campaign-${slug(c.name)}-${fileStamp()}`, 'pdf');
}

// ── Import ──────────────────────────────────────────────────────────────────

function importDef(req) {
  const def = IMPORTS[req.params.entity];
  if (!def) throw badRequest('Unsupported import type');
  if (!hasPerm(req.user, def.permission) || !hasPerm(req.user, 'export_reports')) throw forbidden('You do not have permission to import this data');
  return def;
}

export async function importFields(req, res) {
  const def = importDef(req);
  res.json({ fields: def.fields.map(({ key, label, required, type, values }) => ({ key, label, required: !!required, type, values })) });
}

export async function importTemplate(req, res) {
  const def = importDef(req);
  const columns = def.fields.map((f) => ({ key: f.key, label: f.label }));
  const example = Object.fromEntries(def.fields.map((f) => [f.key, f.type === 'enum' ? humanEnum(f.values[0]) : f.type === 'date' ? '2026-01-31' : f.type === 'money' ? '1000' : '']));
  const buf = await toXlsx({ sheets: [{ name: 'Import', columns, rows: [example] }, { name: 'Allowed values', columns: [{ key: 'field', label: 'Field' }, { key: 'values', label: 'Allowed values' }], rows: def.fields.filter((f) => f.values).map((f) => ({ field: f.label, values: f.values.map(humanEnum).join(', ') })) }] });
  sendFile(res, buf, `${req.params.entity}-import-template`, 'xlsx');
}

export async function importParse(req, res) {
  importDef(req);
  if (!req.file) throw badRequest('Upload an .xlsx or .csv file');
  const { headers, rows } = await parseSpreadsheet(req.file);
  if (!rows.length) throw badRequest('The file has no data rows');
  res.json({ fileName: req.file.originalname, headers, rows, mapping: suggestMapping(req.params.entity, headers) });
}

const importBody = z.object({
  rows: z.array(z.record(z.string(), z.any())).min(1).max(5000),
  mapping: z.record(z.string(), z.string()),
  includeDuplicates: z.boolean().optional(),
  fileName: z.string().max(255).optional(),
});

export async function importValidate(req, res) {
  importDef(req);
  const { rows, mapping } = parseBody(importBody, req.body);
  const r = await validateRows(req.user, req.params.entity, rows, mapping);
  res.json({ summary: r.summary, results: r.results.map((x) => ({ row: x.row, errors: x.errors, duplicate: x.duplicate })) });
}

export async function importCommit(req, res) {
  importDef(req);
  const { rows, mapping, includeDuplicates, fileName } = parseBody(importBody, req.body);
  const r = await commitRows(req.user, req.params.entity, rows, mapping, { includeDuplicates });
  const job = await prisma.importJob.create({
    data: { entity: req.params.entity, fileName: fileName ?? 'upload', status: r.failed && !r.created ? 'failed' : r.failed ? 'partial' : 'completed', totalRows: r.total, successRows: r.created, failedRows: r.failed, errors: r.failures, createdById: req.user.id },
  });
  await logActivity(req, { action: 'import', entityType: req.params.entity, entityId: job.id, description: `Imported ${r.created} of ${r.total} ${req.params.entity} (${r.skipped} duplicates skipped, ${r.failed} failed)`, metadata: { created: r.created, skipped: r.skipped, failed: r.failed } });
  res.json({ jobId: job.id, ...r });
}

export async function jobs(req, res) {
  const mine = req.user.role === 'ADMIN' || req.user.role === 'MANAGER' ? {} : { createdById: req.user.id };
  const [imports, exports] = await Promise.all([
    prisma.importJob.findMany({ where: mine, orderBy: { createdAt: 'desc' }, take: 50, include: { createdBy: { select: { fullName: true } } } }),
    prisma.exportJob.findMany({ where: mine, orderBy: { createdAt: 'desc' }, take: 50, include: { createdBy: { select: { fullName: true } } } }),
  ]);
  res.json({ imports, exports });
}
