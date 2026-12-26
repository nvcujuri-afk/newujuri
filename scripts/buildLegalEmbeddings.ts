import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'nepal_laws_local_ai');
const CHUNKS_PATH = path.join(DATA_DIR, 'laws_chunks.jsonl');
const SUPPLEMENTAL_CHUNKS_PATH = path.join(DATA_DIR, 'project_pdf_chunks.jsonl');
const INGESTION_REPORT_PATH = path.join(DATA_DIR, 'project_pdf_ingestion_report.json');
const ACTIVE_PATH = path.join(DATA_DIR, 'legal_vector_index.json');
const CHECKPOINT_PATH = path.join(DATA_DIR, '.legal_vector_checkpoint.json');
const MANIFEST_PATH = path.join(DATA_DIR, 'legal_index_manifest.json');
const OLLAMA_URL = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
const EMBEDDING_MODEL = process.env.LOCAL_EMBEDDING_MODEL || 'nomic-embed-text';

function sha256(value: string | Buffer): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function readChunks(file: string): any[] {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

async function ollamaJson(url: string, init?: RequestInit): Promise<any> {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`Ollama HTTP ${response.status}`);
  return response.json();
}

async function embedBatch(texts: string[]): Promise<number[][]> {
  if (!texts.length) return [];
  try {
    const result = await ollamaJson(`${OLLAMA_URL}/api/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: EMBEDDING_MODEL, input: texts }),
    });
    if (
      Array.isArray(result.embeddings) &&
      result.embeddings.length === texts.length &&
      result.embeddings.every((vector: unknown) =>
        Array.isArray(vector) && vector.every((n) => typeof n === 'number')
      )
    ) return result.embeddings;
  } catch {
    // Try Ollama's legacy embeddings endpoint below.
  }

  const vectors: number[][] = [];
  for (const text of texts) {
    const legacy = await ollamaJson(`${OLLAMA_URL}/api/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: EMBEDDING_MODEL, prompt: text }),
    });
    if (!Array.isArray(legacy.embedding) || !legacy.embedding.every((n: unknown) => typeof n === 'number')) {
      throw new Error('Ollama returned no numeric embedding');
    }
    vectors.push(legacy.embedding);
  }
  return vectors;
}

function writeCheckpoint(model: string, vectors: Record<string, unknown>): void {
  const temporary = `${CHECKPOINT_PATH}.tmp-${process.pid}`;
  fs.writeFileSync(temporary, JSON.stringify({ model, vectors }, null, 2));
  if (fs.existsSync(CHECKPOINT_PATH)) fs.rmSync(CHECKPOINT_PATH);
  fs.renameSync(temporary, CHECKPOINT_PATH);
}

function promote(candidate: string): void {
  const backup = `${ACTIVE_PATH}.backup-${Date.now()}`;
  if (fs.existsSync(ACTIVE_PATH)) fs.renameSync(ACTIVE_PATH, backup);
  try {
    fs.renameSync(candidate, ACTIVE_PATH);
  } catch (error) {
    if (fs.existsSync(backup)) fs.renameSync(backup, ACTIVE_PATH);
    throw error;
  }
  if (fs.existsSync(backup)) fs.rmSync(backup);
}

async function main() {
  const tags = await ollamaJson(`${OLLAMA_URL}/api/tags`);
  const models = (tags.models || []).map((item: any) => item.name || item.model || '').filter(Boolean);
  if (!models.some((model: string) => model === EMBEDDING_MODEL || model.startsWith(`${EMBEDDING_MODEL}:`))) {
    throw new Error(`Embedding model '${EMBEDDING_MODEL}' is unavailable. Available: ${models.join(', ') || 'none'}`);
  }

  const sourceChunks = [
    ...readChunks(CHUNKS_PATH),
    ...readChunks(SUPPLEMENTAL_CHUNKS_PATH),
  ];
  const chunksById = new Map<string, any>();
  for (const chunk of sourceChunks) {
    if (chunk.chunk_id) chunksById.set(String(chunk.chunk_id), chunk);
  }
  const chunks = [...chunksById.values()].filter((chunk) => {
    const text = String(chunk.text || chunk.legal_text || '').trim();
    return Boolean(chunk.chunk_id && text);
  });

  const checkpoint = fs.existsSync(CHECKPOINT_PATH)
    ? JSON.parse(fs.readFileSync(CHECKPOINT_PATH, 'utf8'))
    : { model: EMBEDDING_MODEL, vectors: {} };
  const reusable: Record<string, { content_hash: string; vector: number[] }> =
    checkpoint.model === EMBEDDING_MODEL ? checkpoint.vectors || {} : {};
  if (fs.existsSync(ACTIVE_PATH)) {
    try {
      const active = JSON.parse(fs.readFileSync(ACTIVE_PATH, 'utf8'));
      if (active.embedding_model === EMBEDDING_MODEL && Array.isArray(active.vectors)) {
        for (const entry of active.vectors) {
          if (
            entry?.chunk_id &&
            entry?.content_hash &&
            Array.isArray(entry.vector) &&
            !reusable[entry.chunk_id]
          ) {
            reusable[entry.chunk_id] = {
              content_hash: entry.content_hash,
              vector: entry.vector,
            };
          }
        }
      }
    } catch {
      // Preserve fail-safe behavior; invalid active indexes are not reused.
    }
  }

  const vectors: Array<{ chunk_id: string; content_hash: string; vector: number[] }> = [];
  let dimension = 0;
  const prepared: Array<{ chunk: any; text: string; contentHash: string }> = [];
  for (const chunk of chunks) {
    const text = String(chunk.text || chunk.legal_text || '');
    prepared.push({ chunk, text, contentHash: sha256(`${chunk.chunk_id}\n${text}`) });
  }

  const batchSize = 20;
  for (let start = 0; start < prepared.length; start += batchSize) {
    const batch = prepared.slice(start, start + batchSize);
    const uncached: typeof batch = [];
    for (const item of batch) {
      const cached = reusable[item.chunk.chunk_id];
      if (cached?.content_hash === item.contentHash && Array.isArray(cached.vector)) continue;
      uncached.push(item);
    }
    if (uncached.length) {
      const embedded = await embedBatch(uncached.map((item) => item.text));
      if (embedded.length !== uncached.length) throw new Error(`Incomplete embedding batch at ${start}`);
      for (let j = 0; j < uncached.length; j++) {
        const vector = embedded[j];
        if (!vector.length) throw new Error(`Empty embedding for ${uncached[j].chunk.chunk_id}`);
        dimension ||= vector.length;
        if (vector.length !== dimension) {
          throw new Error(`Embedding dimension changed at ${uncached[j].chunk.chunk_id}: ${vector.length} != ${dimension}`);
        }
        reusable[uncached[j].chunk.chunk_id] = { content_hash: uncached[j].contentHash, vector };
      }
      if (start % 250 === 0 || start + batchSize >= prepared.length) {
        writeCheckpoint(EMBEDDING_MODEL, reusable);
      }
    }
    console.log(`Embedded/checked ${Math.min(start + batchSize, prepared.length)}/${prepared.length}`);
  }

  for (const item of prepared) {
    const cached = reusable[item.chunk.chunk_id];
    if (!cached || cached.content_hash !== item.contentHash || !Array.isArray(cached.vector)) {
      throw new Error(`Missing embedding for ${item.chunk.chunk_id}`);
    }
    vectors.push({ chunk_id: item.chunk.chunk_id, content_hash: item.contentHash, vector: cached.vector });
    dimension ||= cached.vector.length;
  }

  const sourceHash = sha256([
    fs.existsSync(CHUNKS_PATH) ? fs.readFileSync(CHUNKS_PATH, 'utf8') : '',
    fs.existsSync(SUPPLEMENTAL_CHUNKS_PATH) ? fs.readFileSync(SUPPLEMENTAL_CHUNKS_PATH, 'utf8') : '',
  ].join('\n'));
  const payload = {
    version: 1,
    generated_at: new Date().toISOString(),
    embedding_model: EMBEDDING_MODEL,
    dimension,
    source_hash: sourceHash,
    chunk_count: chunks.length,
    vectors,
  };

  const candidate = `${ACTIVE_PATH}.candidate-${Date.now()}`;
  fs.writeFileSync(candidate, JSON.stringify(payload), 'utf8');
  const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
  if (parsed.chunk_count !== parsed.vectors.length || parsed.vectors.length !== chunks.length) {
    fs.rmSync(candidate);
    throw new Error('Candidate vector index integrity check failed');
  }
  promote(candidate);
  fs.rmSync(CHECKPOINT_PATH, { force: true });
  const manifest = fs.existsSync(MANIFEST_PATH)
    ? JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
    : {};
  manifest.version = 1;
  manifest.updated_at = new Date().toISOString();
  manifest.source_hash = sourceHash;
  if (fs.existsSync(INGESTION_REPORT_PATH)) {
    manifest.ingestion_report_sha256 = sha256(
      fs.readFileSync(INGESTION_REPORT_PATH)
    );
  }
  manifest.vector_index = {
    file: path.basename(ACTIVE_PATH),
    sha256: sha256(fs.readFileSync(ACTIVE_PATH)),
    embedding_model: EMBEDDING_MODEL,
    dimension,
  };
  fs.writeFileSync(`${MANIFEST_PATH}.tmp`, JSON.stringify(manifest, null, 2), 'utf8');
  fs.renameSync(`${MANIFEST_PATH}.tmp`, MANIFEST_PATH);
  console.log(`Promoted vector index: ${chunks.length} chunks, dimension ${dimension}`);
}

main().catch((error) => {
  console.error(`Vector index rebuild failed: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
});
