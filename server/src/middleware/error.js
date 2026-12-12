import multer from 'multer';
import { Prisma } from '@prisma/client';
import { HttpError } from '../utils/http.js';
import { isProd } from '../config/env.js';

export function notFoundHandler(_req, res) {
  res.status(404).json({ error: 'Endpoint not found' });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, ...(err.details ? { details: err.details } : {}) });
  }
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'File is too large' : err.message });
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      // Name the field in plain words, never the raw index/table name.
      const t = String(err.meta?.target ?? '');
      const field = ['email', 'username', 'name', 'date'].find((f) => t.includes(f)) ?? 'value';
      return res.status(409).json({ error: `A record with this ${field} already exists` });
    }
    if (err.code === 'P2025') return res.status(404).json({ error: 'Record not found' });
    if (err.code === 'P2003') return res.status(400).json({ error: 'Related record does not exist' });
  }
  if (err instanceof Prisma.PrismaClientValidationError) return res.status(400).json({ error: 'Invalid request parameters' });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed JSON body' });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Request body too large' });

  // Full details go to the server log only; production responses never include internals.
  console.error(`[${req.method} ${req.originalUrl.split('?')[0]}]`, isProd ? err?.message : err);
  res.status(500).json({ error: 'Internal server error', ...(isProd ? {} : { debug: err.message }) });
}
