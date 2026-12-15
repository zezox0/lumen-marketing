import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
/** Saved session for a seeded account (written by global-setup.js). */
export const as = (role) => ({ storageState: path.join(here, '..', '.auth', `${role}.json`) });
