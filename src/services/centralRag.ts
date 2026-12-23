import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { AiAnalysisResult, SuggestedLaw } from '../types/nvc';
import {
  analyzeComplaintWithLocalRag,
  getLegalRagStats,
  type ComplaintAnalysisInput,
} from './legalRag';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..', '..');
const FEEDBACK_PATH = path.join(ROOT, 'nepal_laws_local_ai', 'quality_feedback.jsonl');

export type RagRepositoryKind =
  | 'legal-knowledge'
  | 'official-decision'
  | 'complaint-case';

export type FeedbackRating =
  | 'सही'
  | 'आंशिक रूपमा सही'
  | 'सुधार आवश्यक'
  | 'गलत कानुनी स्रोत'
  | 'थप प्रमाण आवश्यक';

export interface CentralRagInput extends ComplaintAnalysisInput {
  complaintDate?: string;
  currentDate?: string;
}

export interface TemporalValidity {
  complaintDate?: string;
  currentDate: string;
  status: 'unverified';
  warning: string;
}

export interface CentralRagMetadata {
  engine: 'nvc-central-rag';
  repositories: RagRepositoryKind[];
  sourcePriority: string[];
  temporalValidity: TemporalValidity;
  decisionSupportOnly: true;
}

export interface CentralRagAnalysis extends AiAnalysisResult {
  centralRag: CentralRagMetadata;
}

export interface DecisionSuggestion {
  mode: 'decision-suggestion';
  summary: string;
  recommendedDecision: string;
  alternativeDecisions: string[];
  legalBasis: SuggestedLaw[];
  evidenceNeeded: string[];
  furtherInvestigation: string;
  authorityDecision:
    'अन्तिम निर्णय सम्बन्धित अधिकारप्राप्त अधिकारी वा समितिबाट मात्र हुनुपर्छ।';
  disclaimer: string;
  centralRag: CentralRagMetadata;
}

export interface DetailedLegalAnalysis {
  mode: 'legal-analysis';
  classification: string;
  priority: string;
  priorityReason?: string;
  legalFindings: string[];
  evidenceAssessment: {
    confidence?: 'उच्च' | 'मध्यम' | 'न्यून';
    confidenceReason?: string;
    requiredDocuments: string[];
  };
  legalBasis: SuggestedLaw[];
  decisionOptions: {
    recommended: string;
    alternatives: string[];
    rationale?: string;
  };
  furtherInvestigation: string;
  authorityDecision:
    'अन्तिम निर्णय सम्बन्धित अधिकारप्राप्त अधिकारी वा समितिबाट मात्र हुनुपर्छ।';
  disclaimer: string;
  centralRag: CentralRagMetadata;
}

export interface AiSourceQa {
  query: string;
  passed: boolean;
  sharedChunkIds: string[];
  useCases: {
    chatbot: string[];
    decisionSuggestion: string[];
    legalAnalysis: string[];
  };
  missingByUseCase: {
    chatbot: string[];
    decisionSuggestion: string[];
    legalAnalysis: string[];
  };
  warning?: string;
}

export interface QualityFeedbackInput {
  analysisId?: string;
  reviewedBy: string;
  rating: FeedbackRating;
  notes?: string;
  chunkIds?: string[];
  issueType?: string;
}

export interface QualityFeedbackRecord extends QualityFeedbackInput {
  id: string;
  createdAt: string;
  usedForKnowledgeUpdate: false;
}

interface RepositoryPolicy {
  kind: RagRepositoryKind;
  purpose: string;
  access: 'shared-read' | 'authorized-read' | 'restricted';
  sourceAuthentication: 'verified-statutory' | 'official-record' | 'case-record';
}

const REPOSITORY_POLICIES: RepositoryPolicy[] = [
  {
    kind: 'legal-knowledge',
    purpose: 'ऐन, नियमावली, निर्देशिका तथा आधिकारिक कानुनी राय',
    access: 'shared-read',
    sourceAuthentication: 'verified-statutory',
  },
  {
    kind: 'official-decision',
    purpose: 'केन्द्रका प्रमाणित विगतका निर्णय',
    access: 'authorized-read',
    sourceAuthentication: 'official-record',
  },
  {
    kind: 'complaint-case',
    purpose: 'समान प्रकृतिका उजुरी तथा छानबिन अभिलेख',
    access: 'restricted',
    sourceAuthentication: 'case-record',
  },
];

const SOURCE_PRIORITY = [
  'हाल लागू आधिकारिक ऐन तथा संशोधन',
  'हाल लागू नियमावली तथा विनियम',
  'निर्देशिका तथा आधिकारिक कार्यविधि',
  'सम्बन्धित आधिकारिक कानुनी राय तथा निर्देशन',
  'केन्द्रका प्रमाणित विगतका निर्णय',
  'समान प्रकृतिका उजुरी तथा छानबिन अभिलेख',
] as const;

function sourcePriorityRank(law: SuggestedLaw): number {
  if (law.sourceRepository === 'complaint-case') return 6;
  if (law.sourceRepository === 'official-decision') return 5;
  const type = law.documentType || '';
  if (type.includes('ऐन')) return 1;
  if (type.includes('नियमावली') || type.includes('विनियम')) return 2;
  if (type.includes('निर्देशिका') || type.includes('कार्यविधि')) return 3;
  if (type.includes('कानुनी राय') || type.includes('निर्देशन')) return 4;
  return 3;
}

function buildTemporalValidity(input: CentralRagInput): TemporalValidity {
  const currentDate = input.currentDate?.trim() || new Date().toISOString().slice(0, 10);
  return {
    complaintDate: input.complaintDate?.trim() || undefined,
    currentDate,
    status: 'unverified',
    warning:
      'स्रोतका प्रभावकारी मिति तथा अन्त्य मिति प्रमाणित नभएकोले उजुरी मिति र हालको मितिमा लागू कानुन अलग गरी पुष्टि गर्न थप स्रोत प्रमाणीकरण आवश्यक छ।',
  };
}

function buildMetadata(input: CentralRagInput): CentralRagMetadata {
  return {
    engine: 'nvc-central-rag',
    repositories: ['legal-knowledge'],
    sourcePriority: [...SOURCE_PRIORITY],
    temporalValidity: buildTemporalValidity(input),
    decisionSupportOnly: true,
  };
}

export function analyzeComplaintWithCentralRag(input: CentralRagInput): CentralRagAnalysis {
  const result = analyzeComplaintWithLocalRag(input);
  const rankedLaws = [...result.suggestedLaws].sort(
    (a, b) => sourcePriorityRank(a) - sourcePriorityRank(b) || (b.score || 0) - (a.score || 0)
  );

  return {
    ...result,
    suggestedLaws: rankedLaws,
    centralRag: buildMetadata(input),
  };
}

export function retrieveLegalKnowledge(
  query: string,
  options: Pick<CentralRagInput, 'complaintDate' | 'currentDate'> = {}
): CentralRagAnalysis {
  return analyzeComplaintWithCentralRag({
    description: query,
    complaintDate: options.complaintDate,
    currentDate: options.currentDate,
  });
}

export function createDecisionSuggestion(input: CentralRagInput): DecisionSuggestion {
  const result = analyzeComplaintWithCentralRag(input);
  return {
    mode: 'decision-suggestion',
    summary: result.summary,
    recommendedDecision: result.committeeDecision,
    alternativeDecisions: result.alternativeDecisions || [],
    legalBasis: result.suggestedLaws,
    evidenceNeeded: result.requiredDocuments || [],
    furtherInvestigation: result.investigationProcedure,
    authorityDecision: 'अन्तिम निर्णय सम्बन्धित अधिकारप्राप्त अधिकारी वा समितिबाट मात्र हुनुपर्छ।',
    disclaimer:
      result.disclaimer ||
      'यो AI कानुनी तथा निर्णय सुझाव मात्र हो; अन्तिम निर्णय अधिकारप्राप्त अधिकारी वा समितिबाट हुनुपर्छ।',
    centralRag: result.centralRag,
  };
}

export function createDetailedLegalAnalysis(input: CentralRagInput): DetailedLegalAnalysis {
  const result = analyzeComplaintWithCentralRag(input);
  return {
    mode: 'legal-analysis',
    classification: result.classification,
    priority: result.priority,
    priorityReason: result.priorityReason,
    legalFindings: result.identifiedOffences || [],
    evidenceAssessment: {
      confidence: result.aiConfidence,
      confidenceReason: result.confidenceReason,
      requiredDocuments: result.requiredDocuments || [],
    },
    legalBasis: result.suggestedLaws,
    decisionOptions: {
      recommended: result.committeeDecision,
      alternatives: result.alternativeDecisions || [],
      rationale: result.decisionRationale,
    },
    furtherInvestigation: result.investigationProcedure,
    authorityDecision: 'अन्तिम निर्णय सम्बन्धित अधिकारप्राप्त अधिकारी वा समितिबाट मात्र हुनुपर्छ।',
    disclaimer:
      result.disclaimer ||
      'यो AI कानुनी विश्लेषण मात्र हो; अन्तिम निर्णय अधिकारप्राप्त अधिकारी वा समितिबाट हुनुपर्छ।',
    centralRag: result.centralRag,
  };
}

function sourceChunkIds(laws: SuggestedLaw[]): string[] {
  return [...new Set(laws.map((law) => law.chunkId).filter((id): id is string => Boolean(id)))].sort();
}

export function validateAiSourceConsistency(input: CentralRagInput): AiSourceQa {
  const chatbot = retrieveLegalKnowledge(input.description, {
    complaintDate: input.complaintDate,
    currentDate: input.currentDate,
  });
  const suggestion = createDecisionSuggestion(input);
  const analysis = createDetailedLegalAnalysis(input);

  const useCases = {
    chatbot: sourceChunkIds(chatbot.suggestedLaws),
    decisionSuggestion: sourceChunkIds(suggestion.legalBasis),
    legalAnalysis: sourceChunkIds(analysis.legalBasis),
  };
  const allSourceIds = [
    ...useCases.chatbot,
    ...useCases.decisionSuggestion,
    ...useCases.legalAnalysis,
  ];
  const sharedChunkIds = [...new Set(allSourceIds)]
    .filter(
      (id) =>
        useCases.chatbot.includes(id) &&
        useCases.decisionSuggestion.includes(id) &&
        useCases.legalAnalysis.includes(id)
    )
    .sort();
  const missingByUseCase = {
    chatbot: useCases.decisionSuggestion.filter((id) => !useCases.chatbot.includes(id)),
    decisionSuggestion: useCases.chatbot.filter(
      (id) => !useCases.decisionSuggestion.includes(id)
    ),
    legalAnalysis: useCases.chatbot.filter((id) => !useCases.legalAnalysis.includes(id)),
  };
  const passed =
    sharedChunkIds.length > 0 &&
    useCases.chatbot.length === useCases.decisionSuggestion.length &&
    useCases.chatbot.length === useCases.legalAnalysis.length &&
    missingByUseCase.chatbot.length === 0 &&
    missingByUseCase.decisionSuggestion.length === 0 &&
    missingByUseCase.legalAnalysis.length === 0;

  return {
    query: input.description,
    passed,
    sharedChunkIds,
    useCases,
    missingByUseCase,
    warning: passed
      ? undefined
      : 'तीन AI उपयोग केसले एउटै कानुनी chunk स्रोत प्रयोग गरेका छैनन् वा स्रोत उपलब्ध छैन।',
  };
}

export function getCentralRagStats() {
  return {
    ...getLegalRagStats(),
    engine: 'nvc-central-rag',
    repositoryPolicies: REPOSITORY_POLICIES,
    sourcePriority: [...SOURCE_PRIORITY],
  };
}

export function submitQualityFeedback(input: QualityFeedbackInput): QualityFeedbackRecord {
  if (!input.reviewedBy.trim()) {
    throw new Error('reviewedBy is required');
  }
  if (!input.rating) {
    throw new Error('rating is required');
  }

  const record: QualityFeedbackRecord = {
    ...input,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    usedForKnowledgeUpdate: false,
  };

  fs.mkdirSync(path.dirname(FEEDBACK_PATH), { recursive: true });
  fs.appendFileSync(FEEDBACK_PATH, `${JSON.stringify(record)}\n`, 'utf8');
  return record;
}
