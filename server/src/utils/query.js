import { z } from 'zod';

/** Shared list query parsing: pagination, sorting, search. */
export function listParams(query, { sortable = ['createdAt'], defaultSort = 'createdAt', defaultDir = 'desc', maxPageSize = 100 } = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const pageSize = Math.min(maxPageSize, Math.max(1, Number.parseInt(query.pageSize, 10) || 20));
  const sortBy = sortable.includes(query.sortBy) ? query.sortBy : defaultSort;
  const sortDir = query.sortDir === 'asc' ? 'asc' : query.sortDir === 'desc' ? 'desc' : defaultDir;
  const search = typeof query.search === 'string' ? query.search.trim().slice(0, 100) : '';
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize, orderBy: { [sortBy]: sortDir }, search };
}

export const paged = (items, total, { page, pageSize }) => ({
  items,
  total,
  page,
  pageSize,
  totalPages: Math.max(1, Math.ceil(total / pageSize)),
});

export const enumFilter = (value, allowed) => {
  if (!value) return undefined;
  const vals = String(value).split(',').filter((v) => allowed.includes(v));
  return vals.length ? { in: vals } : undefined;
};

export const intOrUndef = (v) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

/** Zod helpers for form payloads (empty strings → null). */
const emptyToNull = (v) => (v === '' || v === undefined ? null : v);
export const zOptStr = (max = 255) => z.preprocess(emptyToNull, z.string().trim().max(max).nullable()).optional();
export const zOptInt = () =>
  z.preprocess((v) => (v === '' || v === null || v === undefined ? null : Number(v)), z.number().int().nullable()).optional();
export const zOptDate = () =>
  z
    .preprocess((v) => (v === '' || v === null || v === undefined ? null : new Date(v)), z.date({ message: 'Invalid date' }).nullable())
    .optional();
/** Money: finite, non-negative, capped, and rounded to cents on the server (never trust client totals). */
export const zMoney = () =>
  z.preprocess((v) => (v === '' || v === null || v === undefined ? 0 : Number(v)), z.number({ message: 'Must be a number' }).finite().min(0).max(1e12).transform((n) => Math.round(n * 100) / 100));

/** Optional link that must be http(s) — blocks javascript:, data: and other script-capable schemes. */
export const zOptHttpUrl = (max = 255) =>
  z.preprocess(emptyToNull, z.string().trim().max(max).refine((v) => { try { return ['http:', 'https:'].includes(new URL(v).protocol); } catch { return false; } }, 'Enter a full URL starting with https://').nullable()).optional();
export const zIds = () => z.array(z.coerce.number().int().positive()).max(500).optional();

export const num = (d) => (d == null ? 0 : Number(d));
export const round2 = (n) => Math.round(n * 100) / 100;
