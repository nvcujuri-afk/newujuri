import path from 'node:path';

export const PROJECT_ROOT =
  process.env.NVC_PROJECT_ROOT?.trim()
    ? path.resolve(process.env.NVC_PROJECT_ROOT)
    : path.resolve(process.cwd());

export const LEGAL_DATA_DIR =
  process.env.NVC_LEGAL_DATA_DIR?.trim()
    ? path.resolve(process.env.NVC_LEGAL_DATA_DIR)
    : path.join(PROJECT_ROOT, 'nepal_laws_local_ai');
