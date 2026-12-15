import { AsyncLocalStorage } from 'node:async_hooks';
import { Prisma } from '@prisma/client';
import { HttpError } from '../utils/http.js';

/**
 * Company isolation, enforced in one place.
 *
 * Every request from a signed-in user runs inside `tenant.run({ companyId }, …)` (see app.js).
 * Inside that context the Prisma extension below:
 *   - adds `companyId = <current company>` to every read, update and delete on a company-owned table;
 *   - stamps `companyId` on every row created (also rows created inside nested writes);
 *   - rejects writes that point at another company's rows (e.g. a clientId from a different company),
 *     so ids taken from a request body can never link workspaces together;
 *   - keys CompanySettings by the current company.
 * A "company-owned table" is any model with a `companyId` field, read from the Prisma schema itself,
 * so new tables are covered automatically.
 *
 * Code that runs with no context (sign-in, sign-up, background jobs, the seed) is not filtered and must
 * pass companyId itself, or wrap its work in `tenant.run`. The platform admin uses `{ platform: true }`.
 */
const als = new AsyncLocalStorage();

export const tenant = {
  run: (ctx, fn) => als.run(ctx, fn),
  get: () => als.getStore() ?? null,
  /** The current company id, or null outside a company context. */
  companyId: () => als.getStore()?.companyId ?? null,
  /** Runs `fn` with no company filter (platform admin pages, cross-company jobs). */
  unscoped: (fn) => als.run({ platform: true }, fn),
};

const MODELS = new Map(Prisma.dmmf.datamodel.models.map((m) => [m.name, m]));
export const TENANT_MODELS = new Set([...MODELS.values()].filter((m) => m.fields.some((f) => f.name === 'companyId')).map((m) => m.name));
const SETTINGS = 'CompanySettings';

/**
 * Per model: scalar FK field → target model, relation field → target model, and the relation
 * fields whose foreign key lives on this model (`client` for clientId). Only those force Prisma's
 * "relation" input style; list relations like `assignments: { create }` work in both styles.
 */
const LINKS = new Map([...MODELS.values()].map((m) => {
  const fk = new Map();
  const rel = new Map();
  const owning = new Set();
  for (const f of m.fields) {
    if (f.kind !== 'object') continue;
    rel.set(f.name, f.type);
    if (f.relationFromFields?.length) owning.add(f.name);
    for (const from of f.relationFromFields ?? []) if (from !== 'companyId') fk.set(from, f.type);
  }
  return [m.name, { fk, rel, owning }];
}));

const READS_AND_WRITES = new Set(['findUnique', 'findUniqueOrThrow', 'findFirst', 'findFirstOrThrow', 'findMany', 'count', 'aggregate', 'groupBy', 'update', 'updateMany', 'updateManyAndReturn', 'delete', 'deleteMany', 'upsert']);
const NESTED_CREATE_OPS = ['create', 'connectOrCreate', 'upsert'];

const isRelationInput = (model, data) => Object.entries(data).some(([k, v]) => LINKS.get(model)?.owning.has(k) && v && typeof v === 'object');

/** Adds the company to data being created, in whichever input style (scalar or relation) Prisma expects. */
function stamp(model, data, companyId) {
  if (!TENANT_MODELS.has(model) || !data || typeof data !== 'object') return data;
  const { companyId: _drop, company: _drop2, ...rest } = data;
  return isRelationInput(model, rest) ? { ...rest, company: { connect: { id: companyId } } } : { ...rest, companyId };
}

/**
 * Walks write data: stamps nested creates of company-owned rows and collects every id it points at,
 * grouped by target model, so they can be checked against the current company.
 */
function walk(model, data, companyId, refs, { creating }) {
  if (Array.isArray(data)) return data.map((d) => walk(model, d, companyId, refs, { creating }));
  if (!data || typeof data !== 'object') return data;
  let out = creating ? stamp(model, data, companyId) : { ...data };
  if (!creating) { delete out.companyId; delete out.company; }
  const links = LINKS.get(model);
  if (!links) return out;
  const add = (target, id) => {
    if (!TENANT_MODELS.has(target) || id == null) return;
    const ids = typeof id === 'object' ? (id.in ?? (id.set != null ? [id.set] : [])) : [id];
    for (const v of [ids].flat()) if (Number.isInteger(v)) (refs.get(target) ?? refs.set(target, new Set()).get(target)).add(v);
  };
  for (const [key, value] of Object.entries(out)) {
    if (links.fk.has(key)) { add(links.fk.get(key), value); continue; }
    const target = links.rel.get(key);
    if (!target || !value || typeof value !== 'object' || key === 'company') continue;
    const next = { ...value };
    for (const conn of [value.connect, value.set].flat().filter(Boolean)) add(target, conn.id);
    if (value.create) next.create = walk(target, value.create, companyId, refs, { creating: true });
    if (value.createMany?.data) next.createMany = { ...value.createMany, data: walk(target, value.createMany.data, companyId, refs, { creating: true }) };
    if (value.connectOrCreate) {
      next.connectOrCreate = [value.connectOrCreate].flat().map((c) => ({ ...c, create: walk(target, c.create, companyId, refs, { creating: true }) }));
      if (!Array.isArray(value.connectOrCreate)) next.connectOrCreate = next.connectOrCreate[0];
    }
    if (value.update && !Array.isArray(value.update) && !value.update.where) next.update = walk(target, value.update, companyId, refs, { creating: false });
    for (const op of NESTED_CREATE_OPS) if (op === 'upsert' && value.upsert) next.upsert = { ...value.upsert, create: walk(target, value.upsert.create, companyId, refs, { creating: true }), update: walk(target, value.upsert.update, companyId, refs, { creating: false }) };
    out[key] = next;
  }
  return out;
}

/** Every referenced id must belong to the current company. */
async function checkRefs(base, refs, companyId) {
  for (const [model, ids] of refs) {
    if (!ids.size) continue;
    const delegate = base[model[0].toLowerCase() + model.slice(1)];
    const found = await delegate.count({ where: { id: { in: [...ids] }, companyId } });
    if (found !== ids.size) throw new HttpError(400, 'One of the selected items does not exist.');
  }
}

export function withTenant(base) {
  return base.$extends({
    name: 'tenant-isolation',
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const ctx = als.getStore();
          const companyId = ctx?.companyId;
          if (!ctx || ctx.platform || companyId == null) return query(args);

          if (model === SETTINGS) {
            const a = { ...args };
            if (a.where) a.where = { ...a.where, id: companyId };
            if (a.create) a.create = { ...a.create, id: companyId };
            if (operation === 'create' && a.data) a.data = { ...a.data, id: companyId };
            if (a.data && operation !== 'create') { a.data = { ...a.data }; delete a.data.id; }
            if (a.update) { a.update = { ...a.update }; delete a.update.id; }
            return query(a);
          }

          const tenantModel = TENANT_MODELS.has(model);
          const a = { ...args };
          const refs = new Map();
          if (tenantModel && READS_AND_WRITES.has(operation)) a.where = { ...a.where, companyId };
          if (tenantModel && ['groupBy', 'aggregate', 'count'].includes(operation) && !a.where) a.where = { companyId };

          if (operation === 'create') a.data = walk(model, a.data, companyId, refs, { creating: true });
          else if (operation === 'createMany' || operation === 'createManyAndReturn') a.data = walk(model, a.data, companyId, refs, { creating: true });
          else if (operation === 'update' || operation === 'updateMany' || operation === 'updateManyAndReturn') a.data = walk(model, a.data, companyId, refs, { creating: false });
          else if (operation === 'upsert') {
            a.create = walk(model, a.create, companyId, refs, { creating: true });
            a.update = walk(model, a.update, companyId, refs, { creating: false });
          }
          await checkRefs(base, refs, companyId);
          return query(a);
        },
      },
    },
  });
}
