export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}
export const badRequest = (msg, details) => new HttpError(400, msg, details);
export const unauthorized = (msg = 'Authentication required') => new HttpError(401, msg);
export const forbidden = (msg = 'You do not have permission to perform this action') => new HttpError(403, msg);
export const notFound = (what = 'Resource') => new HttpError(404, `${what} not found`);
export const conflict = (msg) => new HttpError(409, msg);

export const toInt = (v, name = 'id') => {
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n) || n <= 0) throw badRequest(`Invalid ${name}`);
  return n;
};

/** Parse a request body with a zod schema, throwing a 400 with field errors. */
export function parseBody(schema, body) {
  const r = schema.safeParse(body ?? {});
  if (!r.success) {
    const fields = {};
    for (const i of r.error.issues) fields[i.path.join('.') || '_'] = i.message;
    throw badRequest('Validation failed', { fields });
  }
  return r.data;
}

/**
 * For PATCH: zod v4 applies .default() even inside .partial(), so keep only the
 * keys the client actually sent.
 */
export function parsePatch(schema, body) {
  const data = parseBody(schema, body);
  const sent = new Set(Object.keys(body ?? {}));
  return Object.fromEntries(Object.entries(data).filter(([k]) => sent.has(k)));
}
