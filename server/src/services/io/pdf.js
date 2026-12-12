import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { formatValue } from './format.js';
import { UPLOAD_ROOT } from '../../middleware/upload.js';

const C = { ink: '#0f172a', muted: '#64748b', line: '#e2e8f0', brand: '#4f46e5', brand2: '#0d9488', soft: '#f1f5f9', palette: ['#4f46e5', '#0d9488', '#f59e0b', '#e11d48', '#0284c7', '#7c3aed', '#16a34a', '#db2777'] };

/**
 * Renders a report object (see services/reports.js) to a PDF buffer:
 * logo + title + date, summary cards, a simple vector chart, a paginated
 * table with repeating headers, notes, and "Page x of y" footers.
 */
export function reportToPdf(report, { company = {}, currency = 'USD', sections = [] } = {}) {
  return new Promise((resolve, reject) => {
    const landscape = (report.columns?.length ?? 0) > 7;
    const doc = new PDFDocument({ size: 'A4', layout: landscape ? 'landscape' : 'portrait', margin: 40, bufferPages: true, info: { Title: report.title, Author: company.name ?? 'Marketing Platform' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width - 80;
    header(doc, report, company, W);
    summaryCards(doc, report.summary ?? [], currency, W);
    for (const s of sections) keyValueSection(doc, s, W);
    if (report.chart?.data?.length) chart(doc, report.chart, W);
    if (report.columns?.length) table(doc, report.columns, report.rows ?? [], currency, W, report.tableTitle);
    if (report.notes?.length) {
      ensure(doc, 60);
      doc.moveDown(0.8).font('Helvetica-Bold').fontSize(9).fillColor(C.muted).text('Notes', 40);
      doc.font('Helvetica').fontSize(8).fillColor(C.muted);
      report.notes.forEach((n) => doc.text(`• ${n}`, { width: W }));
    }

    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      // Writing below the bottom margin would make PDFKit add a page; lift the margin while drawing the footer.
      const bottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      const y = doc.page.height - 30;
      doc.save().moveTo(40, y - 8).lineTo(doc.page.width - 40, y - 8).strokeColor(C.line).lineWidth(0.5).stroke().restore();
      doc.font('Helvetica').fontSize(7.5).fillColor(C.muted);
      doc.text(`${company.name ?? 'Marketing Platform'} · ${report.title} · Confidential`, 40, y, { width: W / 2, lineBreak: false });
      doc.text(`Page ${i + 1} of ${range.count}`, 40 + W / 2, y, { width: W / 2, align: 'right', lineBreak: false });
      doc.page.margins.bottom = bottom;
    }
    doc.end();
  });
}

const LUMEN_LOGO = fileURLToPath(new URL('../../../assets/lumen-logo.png', import.meta.url));

function header(doc, report, company, W) {
  let x = 40;
  // The company's uploaded logo if there is one, otherwise the Lumen mark.
  const uploaded = company.logoPath && path.join(UPLOAD_ROOT, path.basename(company.logoPath));
  const logo = uploaded && fs.existsSync(uploaded) && /\.(png|jpe?g)$/i.test(uploaded) ? uploaded : LUMEN_LOGO;
  if (logo && fs.existsSync(logo)) {
    try { doc.image(logo, 40, 36, { fit: [44, 44] }); x = 94; } catch { /* unsupported image: skip logo */ }
  }
  doc.font('Helvetica-Bold').fontSize(8).fillColor(C.brand).text((company.name ?? 'Marketing Platform').toUpperCase(), x, 40, { characterSpacing: 1 });
  doc.font('Helvetica-Bold').fontSize(20).fillColor(C.ink).text(report.title, x, 52);
  const f = Object.entries(report.filters ?? {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(' · ');
  doc.font('Helvetica').fontSize(8.5).fillColor(C.muted).text(`Generated ${new Date(report.generatedAt ?? Date.now()).toUTCString()}${f ? `   |   ${f}` : ''}`, x, 78, { width: W - (x - 40) });
  doc.moveTo(40, 96).lineTo(40 + W, 96).strokeColor(C.brand).lineWidth(1.5).stroke();
  doc.y = 110;
}

function summaryCards(doc, items, currency, W) {
  if (!items.length) return;
  const perRow = Math.min(items.length, 5);
  const gap = 8;
  const cw = (W - gap * (perRow - 1)) / perRow;
  let y = doc.y;
  items.forEach((it, i) => {
    const col = i % perRow;
    if (i && col === 0) y += 52;
    const x = 40 + col * (cw + gap);
    doc.roundedRect(x, y, cw, 44, 6).fill(C.soft);
    doc.font('Helvetica').fontSize(7.5).fillColor(C.muted).text(String(it.label).toUpperCase(), x + 8, y + 8, { width: cw - 16, lineBreak: false, ellipsis: true });
    doc.font('Helvetica-Bold').fontSize(13).fillColor(C.ink).text(it.format ? formatValue(it.value, it.format, currency) : String(it.value ?? '—'), x + 8, y + 21, { width: cw - 16, lineBreak: false, ellipsis: true });
  });
  doc.y = y + 60;
}

function keyValueSection(doc, s, W) {
  ensure(doc, 40 + s.items.length * 14);
  doc.font('Helvetica-Bold').fontSize(11).fillColor(C.ink).text(s.title, 40, doc.y);
  doc.moveDown(0.3);
  for (const [k, v] of s.items) {
    const y = doc.y;
    doc.font('Helvetica').fontSize(8.5).fillColor(C.muted).text(k, 40, y, { width: 130 });
    doc.font('Helvetica').fontSize(8.5).fillColor(C.ink).text(v == null || v === '' ? '—' : String(v), 175, y, { width: W - 135 });
    doc.y = Math.max(doc.y, y + 13);
  }
  doc.moveDown(0.8);
}

function chart(doc, ch, W) {
  const H = 150;
  ensure(doc, H + 50);
  const top = doc.y + 6;
  doc.font('Helvetica-Bold').fontSize(10).fillColor(C.ink).text('Overview', 40, top - 4);
  const y0 = top + 14;
  if (ch.type === 'pie') {
    // Horizontal share bars read better in print than a pie.
    const total = ch.data.reduce((s, d) => s + Number(d[ch.valueKey] ?? 0), 0) || 1;
    ch.data.slice(0, 8).forEach((d, i) => {
      const y = y0 + i * 17;
      const v = Number(d[ch.valueKey] ?? 0);
      doc.font('Helvetica').fontSize(8).fillColor(C.ink).text(formatValue(d[ch.nameKey], 'enum'), 40, y + 2, { width: 110, lineBreak: false, ellipsis: true });
      doc.rect(155, y, (W - 220) * (v / total), 11).fill(C.palette[i % C.palette.length]);
      doc.fillColor(C.muted).text(`${v} (${((v / total) * 100).toFixed(0)}%)`, 160 + (W - 220) * (v / total), y + 2, { lineBreak: false });
    });
    doc.y = y0 + Math.min(8, ch.data.length) * 17 + 14;
    return;
  }
  const data = ch.data.slice(0, 12);
  const series = ch.series ?? [];
  const max = Math.max(1, ...data.flatMap((d) => series.map((s) => Number(d[s.key] ?? 0))));
  const plotX = 70;
  const plotW = W - 40;
  doc.save().strokeColor(C.line).lineWidth(0.5);
  for (let g = 0; g <= 4; g++) {
    const y = y0 + H - (H * g) / 4;
    doc.moveTo(plotX, y).lineTo(plotX + plotW - 30, y).stroke();
    doc.font('Helvetica').fontSize(6.5).fillColor(C.muted).text(compact((max * g) / 4), 30, y - 3, { width: 36, align: 'right' });
  }
  doc.restore();
  const slot = (plotW - 30) / Math.max(1, data.length);
  if (ch.type === 'line') {
    series.forEach((s, si) => {
      doc.save().strokeColor(C.palette[si]).lineWidth(1.5);
      data.forEach((d, i) => {
        const x = plotX + slot * i + slot / 2;
        const y = y0 + H - (H * Number(d[s.key] ?? 0)) / max;
        i ? doc.lineTo(x, y) : doc.moveTo(x, y);
      });
      doc.stroke().restore();
    });
  } else {
    const bw = Math.max(3, Math.min(22, (slot - 8) / Math.max(1, series.length)));
    data.forEach((d, i) => {
      series.forEach((s, si) => {
        const v = Number(d[s.key] ?? 0);
        const h = (H * v) / max;
        doc.rect(plotX + slot * i + (slot - bw * series.length) / 2 + si * bw, y0 + H - h, bw - 1, h).fill(C.palette[si % C.palette.length]);
      });
    });
  }
  data.forEach((d, i) => {
    doc.font('Helvetica').fontSize(6.5).fillColor(C.muted).text(clip(String(d[ch.xKey] ?? ''), Math.max(4, Math.floor(slot / 4.2))), plotX + slot * i, y0 + H + 4, { width: slot, align: 'center', lineBreak: false });
  });
  let lx = plotX;
  series.forEach((s, si) => {
    doc.rect(lx, y0 + H + 18, 8, 8).fill(C.palette[si % C.palette.length]);
    doc.font('Helvetica').fontSize(7.5).fillColor(C.ink).text(s.label, lx + 11, y0 + H + 18.5, { lineBreak: false });
    lx += doc.widthOfString(s.label) + 28;
  });
  doc.y = y0 + H + 40;
}

function table(doc, columns, rows, currency, W, title) {
  ensure(doc, 60);
  doc.font('Helvetica-Bold').fontSize(10).fillColor(C.ink).text(`${title ?? 'Details'} (${rows.length})`, 40, doc.y);
  doc.moveDown(0.3);
  const weights = columns.map((c) => (['name', 'description', 'campaign'].includes(c.key) ? 2.2 : c.format ? 1 : 1.4));
  const total = weights.reduce((a, b) => a + b, 0);
  const widths = weights.map((w) => (W * w) / total);
  const drawHeader = () => {
    const y = doc.y;
    doc.rect(40, y, W, 18).fill(C.brand);
    let x = 40;
    columns.forEach((c, i) => {
      doc.font('Helvetica-Bold').fontSize(7).fillColor('#ffffff').text(c.label, x + 4, y + 5.5, { width: widths[i] - 8, lineBreak: false, ellipsis: true, align: c.format && c.format !== 'enum' && c.format !== 'date' ? 'right' : 'left' });
      x += widths[i];
    });
    doc.y = y + 18;
  };
  drawHeader();
  if (!rows.length) {
    doc.font('Helvetica-Oblique').fontSize(8.5).fillColor(C.muted).text('No records match the selected filters.', 44, doc.y + 6);
    return;
  }
  rows.forEach((r, ri) => {
    if (doc.y + 16 > doc.page.height - 50) { doc.addPage(); doc.y = 40; drawHeader(); }
    const y = doc.y;
    if (ri % 2) doc.rect(40, y, W, 16).fill(C.soft);
    let x = 40;
    columns.forEach((c, i) => {
      const num = c.format && c.format !== 'enum' && c.format !== 'date';
      doc.font('Helvetica').fontSize(7.5).fillColor(C.ink).text(formatValue(r[c.key], c.format, currency) || '—', x + 4, y + 4.5, { width: widths[i] - 8, lineBreak: false, ellipsis: true, align: num ? 'right' : 'left' });
      x += widths[i];
    });
    doc.y = y + 16;
  });
}

function ensure(doc, h) {
  if (doc.y + h > doc.page.height - 50) { doc.addPage(); doc.y = 40; }
}

const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const compact = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(Math.round(n)));
