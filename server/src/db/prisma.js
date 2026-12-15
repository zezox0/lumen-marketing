import { PrismaClient } from '@prisma/client';
import { withTenant } from './tenant.js';

/** Raw client: no company filter. Only for the isolation layer itself and deliberate cross-company work. */
export const basePrisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

/** The client the whole app uses: every query is limited to the current company (see tenant.js). */
export const prisma = withTenant(basePrisma);
