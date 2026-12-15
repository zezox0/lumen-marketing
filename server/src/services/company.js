import crypto from 'node:crypto';
import { basePrisma } from '../db/prisma.js';

// No 0/O, 1/I/L: codes are read aloud and typed by hand.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const chunk = (n) => Array.from({ length: n }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');

/** e.g. "K7QM-4XRP": 31^8 ≈ 850 billion combinations, so it can't be guessed. */
export const newJoinCode = () => `${chunk(4)}-${chunk(4)}`;

/** Accepts "k7qm 4xrp", "K7QM4XRP", "k7qm-4xrp" … */
export const normalizeJoinCode = (raw) => {
  const c = String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  // XXXX-XXXX today; companies migrated from the single-company version have XXX-XXXX.
  return c.length >= 7 && c.length <= 8 ? `${c.slice(0, c.length - 4)}-${c.slice(-4)}` : c;
};

/** A join code no other company uses. */
export async function uniqueJoinCode(db = basePrisma) {
  for (let i = 0; i < 10; i++) {
    const code = newJoinCode();
    if (!(await db.company.findUnique({ where: { joinCode: code }, select: { id: true } }))) return code;
  }
  throw new Error('Could not generate a unique join code');
}

/** Hands out the company's next staff number (atomic, safe under concurrent sign-ups). */
export async function takeEmployeeNo(companyId, db = basePrisma) {
  const c = await db.company.update({ where: { id: companyId }, data: { nextEmployeeNo: { increment: 1 } }, select: { nextEmployeeNo: true } });
  return c.nextEmployeeNo - 1;
}

export const formatEmployeeNo = (n) => (n ? `EMP-${String(n).padStart(4, '0')}` : null);
