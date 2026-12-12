import { IMPORTS } from './entities.js';
import { badRequest } from '../../utils/http.js';

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Guess which file column maps to each field by label, key and aliases. */
export function suggestMapping(entity, headers) {
  const def = IMPORTS[entity];
  const mapping = {};
  const used = new Set();
  for (const f of def.fields) {
    const candidates = [f.key, f.label, ...(f.aliases ?? [])].map(norm);
    const h = headers.find((x) => !used.has(x) && candidates.includes(norm(x)))
      ?? headers.find((x) => !used.has(x) && candidates.some((c) => c.length > 3 && norm(x).includes(c)));
    if (h) { mapping[f.key] = h; used.add(h); }
  }
  return mapping;
}

function parseDate(v) {
  // Accept ISO (2025-03-01), d/m/Y or m/d/Y with 4-digit year, and Excel serials.
  if (/^\d{4,5}(\.\d+)?$/.test(v) && Number(v) > 20000 && Number(v) < 80000) return new Date(Math.round((Number(v) - 25569) * 86400000));
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(v);
  if (iso) return new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3]));
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v);
  if (dmy) {
    const [a, b, y] = [+dmy[1], +dmy[2], +dmy[3]];
    const [d, m] = a > 12 ? [a, b] : b > 12 ? [b, a] : [a, b]; // ambiguous → day first
    return new Date(Date.UTC(y, m - 1, d));
  }
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t);
}

function coerce(f, raw) {
  const v = String(raw ?? '').trim();
  if (v === '') {
    if (f.required) return { error: `${f.label} is required` };
    return { value: f.default ?? null };
  }
  switch (f.type) {
    case 'string':
      if (f.max && v.length > f.max) return { error: `${f.label} is longer than ${f.max} characters` };
      return { value: v };
    case 'email':
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? { value: v.toLowerCase() } : { error: `${f.label} "${v}" is not a valid email` };
    case 'url': {
      const u = /^https?:\/\//i.test(v) ? v : `https://${v}`;
      try { new URL(u); return { value: u }; } catch { return { error: `${f.label} "${v}" is not a valid URL` }; }
    }
    case 'int': {
      const n = Number(v.replace(/[,\s]/g, ''));
      if (!Number.isInteger(n)) return { error: `${f.label} "${v}" must be a whole number` };
      if (f.min != null && n < f.min) return { error: `${f.label} must be ≥ ${f.min}` };
      if (f.max != null && n > f.max) return { error: `${f.label} must be ≤ ${f.max}` };
      return { value: n };
    }
    case 'money': {
      const n = Number(v.replace(/[^0-9.-]/g, ''));
      if (!Number.isFinite(n) || n < 0) return { error: `${f.label} "${v}" is not a valid amount` };
      if (f.positive && n <= 0) return { error: `${f.label} must be greater than 0` };
      return { value: Math.round(n * 100) / 100 };
    }
    case 'date': {
      const d = parseDate(v);
      return d && !Number.isNaN(+d) ? { value: d } : { error: `${f.label} "${v}" is not a valid date` };
    }
    case 'enum': {
      const key = v.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
      const mapped = f.values.includes(key) ? key : f.synonyms?.[key];
      return mapped ? { value: mapped } : { error: `${f.label} "${v}" is not one of: ${f.values.join(', ')}` };
    }
    case 'ref':
      return { ref: v };
    default:
      return { value: v };
  }
}

/** Validates every row; never writes. Returns per-row status for the preview UI. */
export async function validateRows(user, entity, rows, mapping) {
  const def = IMPORTS[entity];
  if (!def) throw badRequest('Unsupported import type');
  if (!Array.isArray(rows) || !rows.length) throw badRequest('No rows to import');
  if (rows.length > 5000) throw badRequest('Imports are limited to 5000 rows');
  const missing = def.fields.filter((f) => f.required && !mapping[f.key]).map((f) => f.label);
  if (missing.length) throw badRequest(`Map the required field(s): ${missing.join(', ')}`);

  const refCache = new Map();
  const results = [];
  for (let i = 0; i < rows.length; i++) {
    const src = rows[i] ?? {};
    const data = {};
    const errors = [];
    for (const f of def.fields) {
      const col = mapping[f.key];
      const r = coerce(f, col ? src[col] : '');
      if (r.error) { errors.push(r.error); continue; }
      if (f.type === 'ref') {
        if (r.ref == null) continue;
        const ck = `${f.key}:${r.ref.toLowerCase()}`;
        if (!refCache.has(ck)) refCache.set(ck, await f.resolve(user, r.ref));
        const found = refCache.get(ck);
        if (!found) errors.push(`${f.label} "${r.ref}" was not found or is not accessible`);
        else data[f.target] = found.id;
        if (found?.clientId && f.target === 'campaignId' && entity === 'tasks') data.clientId = found.clientId;
      } else if (r.value !== null || f.default !== undefined) data[f.key] = r.value;
    }
    if (!errors.length && def.check) { const e = def.check(data); if (e) errors.push(e); }
    results.push({ row: i + 2, data, errors, duplicate: null });
  }

  const valid = results.filter((r) => !r.errors.length);
  const existing = await def.existingKeys(user, valid.map((r) => r.data));
  const seen = new Set();
  for (const r of valid) {
    const k = def.duplicateKey(r.data);
    if (existing.has(k)) r.duplicate = 'exists';
    else if (seen.has(k)) r.duplicate = 'in_file';
    seen.add(k);
  }
  return {
    results,
    summary: {
      total: results.length,
      valid: valid.length,
      invalid: results.length - valid.length,
      duplicates: results.filter((r) => r.duplicate).length,
    },
  };
}

/** Commits validated rows. Duplicates are skipped unless explicitly included. */
export async function commitRows(user, entity, rows, mapping, { includeDuplicates = false } = {}) {
  const def = IMPORTS[entity];
  const { results, summary } = await validateRows(user, entity, rows, mapping);
  const failures = results.filter((r) => r.errors.length).map((r) => ({ row: r.row, errors: r.errors }));
  let created = 0;
  let skipped = 0;
  for (const r of results) {
    if (r.errors.length) continue;
    if (r.duplicate && !includeDuplicates) { skipped++; continue; }
    try {
      await def.create(user, { ...r.data });
      created++;
    } catch (err) {
      failures.push({ row: r.row, errors: [err.code === 'P2002' ? 'Duplicate value' : 'Could not be saved'] });
    }
  }
  return { total: summary.total, created, skipped, failed: failures.length, failures: failures.slice(0, 500) };
}
