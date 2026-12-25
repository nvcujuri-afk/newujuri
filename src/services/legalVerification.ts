import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..', '..');
const DATA_DIR = path.join(ROOT, 'nepal_laws_local_ai');
const AUDIT_PATH = path.join(DATA_DIR, 'legal_text_integrity_audit.json');
const VERIFICATIONS_PATH = path.join(DATA_DIR, 'legal_text_verifications.jsonl');
const PDF_INGESTION_REPORT_PATH = path.join(DATA_DIR, 'project_pdf_ingestion_report.json');
const PROJECT_PDF_CHUNKS_PATH = path.join(DATA_DIR, 'project_pdf_chunks.jsonl');
let verificationIndex = new Map<string, VerificationStatus>();
let verificationFileSignature: string | null = null;

export type VerificationStatus = 'verified' | 'rejected';

export interface LegalTextVerificationInput {
  chunkId: string;
  actName: string;
  sectionNumber?: string;
  status: VerificationStatus;
  reviewer: string;
  sourceMatch: boolean;
  correctedText?: string;
  notes?: string;
}

export interface LegalTextVerificationRecord extends LegalTextVerificationInput {
  id: string;
  createdAt: string;
  appliedToKnowledgeBase: boolean;
}

export interface ProjectPdfReviewChunk {
  chunk_id: string;
  act_name: string;
  source_page: number;
  legal_text: string;
  verification_status: 'verification_pending' | 'verified' | 'rejected';
  text_integrity_status?: string;
}

export function getProjectPdfReviewChunks(actName: string): ProjectPdfReviewChunk[] {
  const normalizedActName = actName.trim();
  if (!normalizedActName) throw new Error('actName is required');
  if (!fs.existsSync(PROJECT_PDF_CHUNKS_PATH)) {
    throw new Error('Project PDF chunks not found');
  }

  return fs
    .readFileSync(PROJECT_PDF_CHUNKS_PATH, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as ProjectPdfReviewChunk)
    .filter((chunk) => chunk.act_name === normalizedActName)
    .map((chunk) => ({
      ...chunk,
      verification_status: getLegalChunkVerificationStatus(
        chunk.chunk_id,
        chunk.verification_status
      ),
    }));
}

export function getLegalTextAuditReport(): unknown {
  if (!fs.existsSync(AUDIT_PATH)) {
    throw new Error('Legal text integrity audit report not found');
  }
  const auditReport = JSON.parse(fs.readFileSync(AUDIT_PATH, 'utf8')) as Record<string, unknown>;
  if (!fs.existsSync(PDF_INGESTION_REPORT_PATH)) return auditReport;

  const pdfReport = JSON.parse(fs.readFileSync(PDF_INGESTION_REPORT_PATH, 'utf8')) as {
    built_at?: string;
    files?: Array<{
      file?: string;
      title?: string;
      status?: string;
      pages?: number;
      chunks?: number;
      encoding_suspected_chunks?: number;
      reason?: string | null;
    }>;
  };
  return {
    ...auditReport,
    projectPdfIngestion: {
      built_at: pdfReport.built_at,
      files: (pdfReport.files || []).map((file) => ({
        file: file.file || '',
        title: file.title || file.file || 'Untitled PDF',
        status: file.status || 'unknown',
        pages: file.pages || 0,
        chunks: file.chunks || 0,
        encoding_suspected_chunks: file.encoding_suspected_chunks || 0,
        reason: file.reason || undefined,
      })),
    },
  };
}

export function resolveLegalPdf(actName: string): string {
  const safeName = path.basename(actName);
  const pdfPath = path.join(ROOT, `${safeName}.pdf`);
  if (!safeName || !fs.existsSync(pdfPath)) {
    throw new Error('Original legal PDF not found');
  }
  return pdfPath;
}

export function submitLegalTextVerification(
  input: LegalTextVerificationInput
): LegalTextVerificationRecord {
  if (!input.chunkId.trim() || !input.actName.trim() || !input.reviewer.trim()) {
    throw new Error('chunkId, actName and reviewer are required');
  }
  if (!input.sourceMatch) {
    throw new Error('Original PDF and corrected JSON text must be manually matched');
  }
  if (input.status === 'verified' && !input.correctedText?.trim()) {
    throw new Error('correctedText is required for verified text');
  }

  const record: LegalTextVerificationRecord = {
    ...input,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    appliedToKnowledgeBase: false,
  };
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.appendFileSync(VERIFICATIONS_PATH, `${JSON.stringify(record)}\n`, 'utf8');
  verificationFileSignature = null;
  return record;
}

function loadVerificationIndex(): Map<string, VerificationStatus> {
  let signature: string;
  try {
    const stat = fs.statSync(VERIFICATIONS_PATH);
    signature = `${stat.mtimeMs}:${stat.size}`;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    verificationFileSignature = null;
    verificationIndex = new Map();
    return verificationIndex;
  }

  if (signature === verificationFileSignature) return verificationIndex;

  const latest = new Map<string, VerificationStatus>();
  for (const line of fs.readFileSync(VERIFICATIONS_PATH, 'utf8').split('\n').filter(Boolean)) {
    try {
      const record = JSON.parse(line) as LegalTextVerificationRecord;
      if (
        record.chunkId &&
        (record.status === 'rejected' ||
          (record.status === 'verified' && record.appliedToKnowledgeBase === true))
      ) {
        latest.set(record.chunkId, record.status);
      }
    } catch {
      // Ignore an incomplete trailing audit record and keep looking.
    }
  }
  verificationIndex = latest;
  verificationFileSignature = signature;
  return verificationIndex;
}

export function getLegalChunkVerificationStatus(
  chunkId: string,
  indexedStatus?: 'verification_pending' | 'verified' | 'rejected'
): 'verification_pending' | 'verified' | 'rejected' {
  return loadVerificationIndex().get(chunkId) || indexedStatus || 'verification_pending';
}
