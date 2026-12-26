import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'nepal_laws_local_ai');
const PRIMARY_CHUNKS = path.join(DATA_DIR, 'laws_chunks.jsonl');
const SUPPLEMENTAL_CHUNKS = path.join(DATA_DIR, 'project_pdf_chunks.jsonl');
const INGESTION_REPORT = path.join(DATA_DIR, 'project_pdf_ingestion_report.json');
const BM25_INDEX = path.join(DATA_DIR, 'legal_index.json');
const VECTOR_INDEX = path.join(DATA_DIR, 'legal_vector_index.json');
const MANIFEST = path.join(DATA_DIR, 'legal_index_manifest.json');

function sha256File(file: string): string {
  if (!fs.existsSync(file)) return '';
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function combinedSourceHash(): string {
  const primary = fs.existsSync(PRIMARY_CHUNKS) ? fs.readFileSync(PRIMARY_CHUNKS) : Buffer.from('');
  const supplemental = fs.existsSync(SUPPLEMENTAL_CHUNKS) ? fs.readFileSync(SUPPLEMENTAL_CHUNKS) : Buffer.from('');
  return crypto.createHash('sha256').update(primary).update(Buffer.from('\n')).update(supplemental).digest('hex');
}

function run(command: string, args: string[]) {
  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const result = spawnSync(npx, [command, ...args], {
    cwd: ROOT,
    stdio: 'inherit',
    env: process.env,
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed`);
}

function snapshot(file: string): { existed: boolean; content?: Buffer } {
  return fs.existsSync(file)
    ? { existed: true, content: fs.readFileSync(file) }
    : { existed: false };
}

function restore(file: string, saved: { existed: boolean; content?: Buffer }) {
  if (saved.existed) fs.writeFileSync(file, saved.content || Buffer.from(''));
  else if (fs.existsSync(file)) fs.rmSync(file);
}

function main() {
  const files = [BM25_INDEX, VECTOR_INDEX, MANIFEST];
  const snapshots = new Map(files.map((file) => [file, snapshot(file)]));
  const bm25Backup = `${BM25_INDEX}.transaction-backup-${Date.now()}`;
  const vectorBackup = `${VECTOR_INDEX}.transaction-backup-${Date.now()}`;
  if (fs.existsSync(BM25_INDEX)) fs.copyFileSync(BM25_INDEX, bm25Backup);
  if (fs.existsSync(VECTOR_INDEX)) fs.copyFileSync(VECTOR_INDEX, vectorBackup);

  try {
    run('tsx', ['scripts/rebuildLegalIndex.ts']);
    run('tsx', ['scripts/buildLegalEmbeddings.ts']);
    run('tsx', ['scripts/evaluateLegalRag.ts']);

    if (!fs.existsSync(BM25_INDEX) || !fs.existsSync(VECTOR_INDEX)) {
      throw new Error('Index candidate missing');
    }
    const bm25 = JSON.parse(fs.readFileSync(BM25_INDEX, 'utf8'));
    const vector = JSON.parse(fs.readFileSync(VECTOR_INDEX, 'utf8'));
    const sourceHash = combinedSourceHash();
    if (bm25.source_chunks_sha256 && sha256File(PRIMARY_CHUNKS) !== bm25.source_chunks_sha256) {
      throw new Error('BM25 primary-source hash mismatch');
    }
    if (vector.source_hash !== sourceHash) {
      throw new Error('Vector source hash mismatch');
    }
    if (vector.chunk_count !== vector.vectors.length) {
      throw new Error('Vector index integrity mismatch');
    }

    const manifest = {
      version: 1,
      updated_at: new Date().toISOString(),
      source_hash: sourceHash,
      bm25_index_source_hash: sourceHash,
      ingestion_report_sha256: sha256File(INGESTION_REPORT),
      bm25_index: {
        file: path.basename(BM25_INDEX),
        sha256: sha256File(BM25_INDEX),
      },
      vector_index: {
        file: path.basename(VECTOR_INDEX),
        sha256: sha256File(VECTOR_INDEX),
        embedding_model: vector.embedding_model,
        dimension: vector.dimension,
      },
    };
    const manifestCandidate = `${MANIFEST}.candidate-${Date.now()}`;
    fs.writeFileSync(manifestCandidate, JSON.stringify(manifest, null, 2));
    fs.renameSync(manifestCandidate, MANIFEST);
    fs.rmSync(bm25Backup, { force: true });
    fs.rmSync(vectorBackup, { force: true });
    console.log('Cross-index transaction promoted atomically:', manifest);
  } catch (error) {
    console.error(`Cross-index transaction failed; restoring previous active indexes: ${error instanceof Error ? error.message : error}`);
    for (const file of files) restore(file, snapshots.get(file)!);
    if (fs.existsSync(bm25Backup)) fs.copyFileSync(bm25Backup, BM25_INDEX);
    if (fs.existsSync(vectorBackup)) fs.copyFileSync(vectorBackup, VECTOR_INDEX);
    fs.rmSync(bm25Backup, { force: true });
    fs.rmSync(vectorBackup, { force: true });
    process.exitCode = 1;
  }
}

main();
