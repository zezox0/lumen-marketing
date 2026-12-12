import ExcelJS from 'exceljs';
import Papa from 'papaparse';
import { formatValue, safeCell, humanEnum } from './format.js';
import { badRequest } from '../../utils/http.js';

const NUM_FMT = {
  currency: (cur) => (cur === 'USD' ? '"$"#,##0.00' : `#,##0.00 "${cur}"`),
  percent: () => '0.0"%"',
  number: () => '#,##0',
  date: () => 'yyyy-mm-dd',
  datetime: () => 'yyyy-mm-dd hh:mm',
};

/**
 * Builds a professionally formatted workbook.
 * sheets: [{ name, columns:[{key,label,format}], rows, summary?:[{label,value,format}], title? }]
 */
export async function toXlsx({ sheets, company = 'Marketing Platform', currency = 'USD' }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = company;
  wb.created = new Date();
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31), { views: [{ state: 'frozen', ySplit: s.summary?.length ? s.summary.length + 4 : 1 }] });
    let headerRow = 1;
    if (s.title || s.summary?.length) {
      ws.addRow([s.title ?? s.name]).font = { bold: true, size: 14, color: { argb: 'FF1E1B4B' } };
      ws.addRow([`Generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC — ${company}`]).font = { italic: true, size: 9, color: { argb: 'FF64748B' } };
      for (const item of s.summary ?? []) {
        const r = ws.addRow([item.label, item.value ?? '']);
        r.getCell(1).font = { bold: true };
        if (item.format && NUM_FMT[item.format] && typeof item.value === 'number') r.getCell(2).numFmt = NUM_FMT[item.format](currency);
      }
      ws.addRow([]);
      headerRow = ws.rowCount + 1;
    }
    const header = ws.addRow(s.columns.map((c) => c.label));
    header.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F46E5' } };
      cell.alignment = { vertical: 'middle' };
      cell.border = { bottom: { style: 'thin', color: { argb: 'FF312E81' } } };
    });
    header.height = 22;
    for (const row of s.rows) {
      const values = s.columns.map((c) => {
        const v = row[c.key];
        if (v == null) return null;
        if (c.format === 'date' || c.format === 'datetime') return new Date(v);
        if (['currency', 'number', 'percent'].includes(c.format)) return Number(v);
        if (c.format === 'enum') return humanEnum(v);
        if (c.format === 'bool') return v ? 'Yes' : 'No';
        return safeCell(Array.isArray(v) ? v.join(', ') : String(v));
      });
      const r = ws.addRow(values);
      s.columns.forEach((c, i) => {
        if (NUM_FMT[c.format]) r.getCell(i + 1).numFmt = NUM_FMT[c.format](currency);
      });
    }
    ws.autoFilter = { from: { row: headerRow, column: 1 }, to: { row: headerRow, column: Math.max(1, s.columns.length) } };
    s.columns.forEach((c, i) => {
      const longest = Math.max(c.label.length, ...s.rows.slice(0, 200).map((r) => String(r[c.key] ?? '').length));
      ws.getColumn(i + 1).width = Math.min(50, Math.max(10, longest + 2));
    });
    if (s.summary?.length) ws.getColumn(1).width = Math.max(ws.getColumn(1).width ?? 10, 24);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function toCsv({ columns, rows, currency }) {
  const data = rows.map((r) => Object.fromEntries(columns.map((c) => [c.label, safeCell(formatValue(r[c.key], c.format === 'currency' ? 'number' : c.format, currency))])));
  return '﻿' + Papa.unparse({ fields: columns.map((c) => c.label), data: data.map((d) => columns.map((c) => d[c.label])) });
}

export const MAX_IMPORT_ROWS = 5000;

/** Parses an uploaded XLSX or CSV buffer into { headers, rows } with string values. */
export async function parseSpreadsheet(file) {
  const name = file.originalname.toLowerCase();
  if (name.endsWith('.csv')) {
    const text = file.buffer.toString('utf8').replace(/^﻿/, '');
    const r = Papa.parse(text, { header: true, skipEmptyLines: 'greedy', transformHeader: (h) => h.trim() });
    if (r.errors.length && !r.data.length) throw badRequest(`Could not parse CSV: ${r.errors[0].message}`);
    const headers = (r.meta.fields ?? []).filter(Boolean);
    if (r.data.length > MAX_IMPORT_ROWS) throw badRequest(`Files are limited to ${MAX_IMPORT_ROWS} rows`);
    return { headers, rows: r.data.map((row) => Object.fromEntries(headers.map((h) => [h, String(row[h] ?? '').trim()]))) };
  }
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(file.buffer);
  } catch {
    throw badRequest('Could not read the Excel file. Make sure it is a valid .xlsx workbook.');
  }
  const ws = wb.worksheets[0];
  if (!ws) throw badRequest('The workbook has no sheets');
  const headers = [];
  ws.getRow(1).eachCell({ includeEmpty: false }, (cell, col) => (headers[col - 1] = String(cellText(cell.value)).trim()));
  const clean = headers.map((h, i) => h || `Column ${i + 1}`);
  const rows = [];
  ws.eachRow({ includeEmpty: false }, (row, n) => {
    if (n === 1) return;
    if (rows.length >= MAX_IMPORT_ROWS) throw badRequest(`Files are limited to ${MAX_IMPORT_ROWS} rows`);
    const o = {};
    clean.forEach((h, i) => (o[h] = String(cellText(row.getCell(i + 1).value)).trim()));
    if (Object.values(o).some((v) => v !== '')) rows.push(o);
  });
  return { headers: clean.filter((h) => h), rows };
}

function cellText(v) {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if ('result' in v) return cellText(v.result);
    if ('text' in v) return v.text;
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    if ('hyperlink' in v) return v.hyperlink;
  }
  return v;
}
