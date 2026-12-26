import path from 'node:path';
import fs from 'node:fs';

export const PROJECT_ROOT =
  process.env.NVC_PROJECT_ROOT?.trim()
    ? path.resolve(process.env.NVC_PROJECT_ROOT)
    : path.resolve(process.cwd());

function isLegalDataDir(candidate: string): boolean {
  return (
    fs.existsSync(path.join(candidate, 'laws_chunks.jsonl')) &&
    fs.existsSync(path.join(candidate, 'legal_index.json'))
  );
}

const configuredLegalDataDir = process.env.NVC_LEGAL_DATA_DIR?.trim()
  ? path.resolve(process.env.NVC_LEGAL_DATA_DIR)
  : '';
const roots = [
  configuredLegalDataDir,
  process.env.LAMBDA_TASK_ROOT
    ? path.join(process.env.LAMBDA_TASK_ROOT, 'nepal_laws_local_ai')
    : '',
  path.join(process.cwd(), 'nepal_laws_local_ai'),
  path.join(process.cwd(), '..', 'nepal_laws_local_ai'),
  path.join(process.cwd(), '..', '..', 'nepal_laws_local_ai'),
  path.join(PROJECT_ROOT, 'nepal_laws_local_ai'),
  '/var/task/nepal_laws_local_ai',
].filter(Boolean);

export const LEGAL_DATA_DIR =
  roots.find(isLegalDataDir) || roots.find(Boolean) || path.join(PROJECT_ROOT, 'nepal_laws_local_ai');
