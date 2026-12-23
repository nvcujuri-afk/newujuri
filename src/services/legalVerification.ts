import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..', '..');
const DATA_DIR = path.join(ROOT, 'nepal_laws_local_ai');
const AUDIT_PATH = path.join(DATA_DIR, 'legal_text_integrity_audit.json');
const VERIFICATIONS_PATH = path.join(DATA_DIR, 'legal_text_verifications.jsonl');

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
  appliedToKnowledgeBase: false;
}

export function getLegalTextAuditReport(): unknown {
  if (!fs.existsSync(AUDIT_PATH)) {
    throw new Error('Legal text integrity audit report not found');
  }
  return JSON.parse(fs.readFileSync(AUDIT_PATH, 'utf8'));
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
  return record;
}
