import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { env } from '../config/env.js';
import { badRequest } from '../utils/http.js';
import { securityEvent } from '../utils/security-log.js';

export const UPLOAD_ROOT = path.resolve(env.UPLOAD_DIR);
fs.mkdirSync(UPLOAD_ROOT, { recursive: true });

/** Allow-list of extensions → accepted MIME types. Anything else is rejected. */
const TYPES = {
  documents: {
    '.pdf': ['application/pdf'],
    '.png': ['image/png'],
    '.jpg': ['image/jpeg'],
    '.jpeg': ['image/jpeg'],
    '.webp': ['image/webp'],
    '.gif': ['image/gif'],
    '.mp4': ['video/mp4'],
    '.mov': ['video/quicktime'],
    '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    '.xlsx': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    '.pptx': ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
    '.txt': ['text/plain'],
    '.csv': ['text/csv', 'application/vnd.ms-excel', 'text/plain'],
  },
  images: {
    '.png': ['image/png'],
    '.jpg': ['image/jpeg'],
    '.jpeg': ['image/jpeg'],
    '.webp': ['image/webp'],
  },
  spreadsheets: {
    '.xlsx': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/octet-stream'],
    '.csv': ['text/csv', 'application/vnd.ms-excel', 'text/plain', 'application/octet-stream'],
  },
};

/** Magic-byte checks so a renamed executable can't pass as an image/PDF/zip. */
const SIGNATURES = {
  '.pdf': [[0x25, 0x50, 0x44, 0x46]],
  '.png': [[0x89, 0x50, 0x4e, 0x47]],
  '.jpg': [[0xff, 0xd8, 0xff]],
  '.jpeg': [[0xff, 0xd8, 0xff]],
  '.gif': [[0x47, 0x49, 0x46]],
  '.webp': [[0x52, 0x49, 0x46, 0x46]],
  '.xlsx': [[0x50, 0x4b, 0x03, 0x04]],
  '.docx': [[0x50, 0x4b, 0x03, 0x04]],
  '.pptx': [[0x50, 0x4b, 0x03, 0x04]],
};
const ascii = (buf, at, s) => buf.subarray(at, at + s.length).toString('latin1') === s;

/** Content must match the claimed type. Text types must not contain binary (NUL) bytes. */
function verifySignature(ext, buf) {
  if (ext === '.webp') return ascii(buf, 0, 'RIFF') && ascii(buf, 8, 'WEBP');
  if (ext === '.mp4' || ext === '.mov') return ascii(buf, 4, 'ftyp') || ascii(buf, 4, 'moov') || ascii(buf, 4, 'wide') || ascii(buf, 4, 'mdat');
  if (ext === '.txt' || ext === '.csv') return !buf.includes(0x00);
  const sigs = SIGNATURES[ext];
  if (!sigs) return false; // unknown extension → reject (allow-list only)
  return sigs.some((sig) => sig.every((b, i) => buf[i] === b));
}

function filter(kind) {
  return (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowed = TYPES[kind][ext];
    // Double extensions like "invoice.pdf.exe" end in the real extension and fail here; names with
    // control characters or path separators are refused outright.
    if (/[\u0000-\u001f/\\]/.test(file.originalname) || file.originalname.length > 200) {
      securityEvent(req, 'upload_rejected', { reason: 'bad file name' });
      return cb(badRequest('Invalid file name'));
    }
    if (!allowed || !allowed.includes(file.mimetype)) {
      securityEvent(req, 'upload_rejected', { reason: `type ${ext || 'none'} / ${String(file.mimetype).slice(0, 80)}` });
      return cb(badRequest(`File type not allowed (${ext || 'unknown'})`));
    }
    cb(null, true);
  };
}

/** Disk storage with random names, for attachments. */
export function diskUpload(kind = 'documents', { maxFiles = 5 } = {}) {
  const storage = multer.diskStorage({
    destination: UPLOAD_ROOT,
    filename: (_req, file, cb) => cb(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase()),
  });
  return multer({ storage, fileFilter: filter(kind), limits: { fileSize: (kind === 'images' ? Math.min(env.MAX_UPLOAD_MB, 5) : env.MAX_UPLOAD_MB) * 1024 * 1024, files: maxFiles, fields: 20, fieldSize: 100 * 1024, parts: maxFiles + 20 } });
}

/** In-memory upload for spreadsheets that are parsed and discarded. */
export const memoryUpload = (kind = 'spreadsheets') =>
  multer({ storage: multer.memoryStorage(), fileFilter: filter(kind), limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1, fields: 20, fieldSize: 100 * 1024 } });

/** Run after multer: verifies magic bytes on stored files, deleting any that fail. */
export function verifyUploads(req, _res, next) {
  const all = req.files ?? (req.file ? [req.file] : []);
  if (all.some((f) => f.size === 0)) {
    for (const g of all) if (g.path) fs.rmSync(g.path, { force: true });
    return next(badRequest('Empty files are not allowed'));
  }
  const files = req.files ?? (req.file ? [req.file] : []);
  for (const f of files) {
    const ext = path.extname(f.originalname).toLowerCase();
    let head;
    if (f.buffer) head = f.buffer.subarray(0, 4096);
    else {
      const fd = fs.openSync(f.path, 'r');
      head = Buffer.alloc(Math.min(4096, f.size));
      fs.readSync(fd, head, 0, head.length, 0);
      fs.closeSync(fd);
    }
    if (!verifySignature(ext, head)) {
      securityEvent(req, 'upload_rejected', { reason: `content does not match ${ext}` });
      for (const g of files) if (g.path) fs.rmSync(g.path, { force: true });
      return next(badRequest(`File content does not match its extension (${f.originalname})`));
    }
  }
  next();
}

export const removeStored = (storedName) => {
  if (!storedName) return;
  const p = path.join(UPLOAD_ROOT, path.basename(storedName));
  fs.rm(p, { force: true }, () => {});
};

/** Safe download: only serves files from the upload root by stored basename. */
export function sendStored(res, storedName, downloadName, mime) {
  const p = path.join(UPLOAD_ROOT, path.basename(storedName));
  if (!fs.existsSync(p)) return res.status(404).json({ error: 'File not found' });
  res.setHeader('Content-Type', mime || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // Even if a file were opened directly, it can't run script or reach our origin.
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(downloadName)}"`);
  fs.createReadStream(p).pipe(res);
}
