import {
  buildActsPromptHint,
  normalizeDistrictName,
  suggestLawsFromText,
} from '../data/nepalData';
import type {
  AiAnalysisResult,
  Complaint,
  InstitutionalDecisionAnalysis,
  User,
} from '../types/nvc';

export function localRuleBasedAnalysis(description: string): AiAnalysisResult {
  const lower = description.toLowerCase();
  const suggestedLaws = suggestLawsFromText(description, 5);

  let classification = 'अन्य';
  let priority = 'न्यून';
  let committeeDecision = 'सम्बद्ध विवरण कागजात सहित राय/प्रतिक्रिया माग गर्ने।';
  let investigationProcedure = 'सम्बद्ध विवरण कागजात सहित राय/प्रतिक्रिया माग गरी छानविन अघि बढाउने।';

  if (/(भ्रष्टाचार|घुस|रिसवत|हानी नोक्सानी|अनियमित|bribe|corrupt)/.test(lower)) {
    classification = 'भ्रष्टाचार';
    priority = 'उच्च';
    committeeDecision = 'उजुरीमा उल्लेखित विषयमा छानविन गर्न टोली गठन गर्ने।';
    investigationProcedure =
      'उजुरीमा उल्लेखित विषयमा छानविन गर्न समितिबाट टोली गठन गरी कार्यदिशा, समयसीमा र प्रतिवेदन ढाँचा तोकी अनुसन्धान अघि बढाउने।';
  } else if (/(खरिद|ठेक्का|बोलपत्र|टेण्डर|tender|procure|contract)/.test(lower)) {
    classification = 'सार्वजनिक खरिद/ठेक्का';
    priority = 'उच्च';
    committeeDecision = 'उजुरीमा उल्लेखित विषयमा छानविन गरी राय सहितको प्रतिवेदन पठाउन लेखी पठाउने।';
    investigationProcedure =
      'उजुरीमा उल्लेखित विषयमा खरिद कागजात, लागत अनुमान र बोलपत्र मूल्याङ्कन विवरण माग गरी छानविन प्रतिवेदन पेश गर्ने।';
  } else if (/(सडक|पुल|भवन|निर्माण|आयोजना|road|bridge|building)/.test(lower)) {
    classification = 'पूर्वाधार निर्माण';
    priority = 'मध्यम';
    committeeDecision = 'आवश्यक छानविन तथा कारबाही गरी केन्द्रलाई जानकारी गराउन लेखी पठाउने।';
    investigationProcedure =
      'प्राविधिक टोली खटाई निर्माण कार्यको गुणस्तर, नापजाँच र प्रयोगशाला परीक्षण सहितको छानविन प्रक्रिया अघि बढाउने।';
  } else if (/(सेवा|अस्पताल|विद्यालय|बडापत्र|ढिलासुस्ती|स्वास्थ्य|शिक्षा)/.test(lower)) {
    classification = 'सेवा प्रवाह';
    priority = 'मध्यम';
    committeeDecision = 'उजुरीमा उल्लेखित विषयमा बुँदागत रुपमा राय प्रतिक्रिया माग गर्ने।';
    investigationProcedure =
      'उजुरीमा उल्लेखित विषयमा बुँदागत रुपमा राय/प्रतिक्रिया माग गरी प्राप्त जवाफका आधारमा छानविन गर्ने।';
  } else if (/(कर्मचारी|पोशाक|समय|आचरण|गैरहाजिर|अनुपस्थित)/.test(lower)) {
    classification = 'कर्मचारी आचरण';
    priority = 'मध्यम';
    committeeDecision = 'आवश्यक छानविन गरी कारबाही गर्न लेखी पठाउने।';
    investigationProcedure =
      'सम्बन्धित कार्यालय प्रमुखमार्फत कर्मचारी आचरण र समयपालना सम्बन्धी छानविन गरी कानून बमोजिम कारबाही अघि बढाउने।';
  }

  return {
    priority,
    classification,
    summary: description.length > 180 ? `${description.slice(0, 177)}...` : description,
    suggestedLaws,
    committeeDecision,
    investigationProcedure,
    source: 'fallback',
  };
}

export interface ComplaintAnalyzeRequest {
  description: string;
  ministry?: string;
  district?: string;
  location?: string;
  accused?: string;
  complaintDate?: string;
  currentDate?: string;
}

export interface AiCentralRagMetadata {
  engine: 'nvc-central-rag';
  repositories: Array<'legal-knowledge' | 'official-decision' | 'complaint-case'>;
  sourcePriority: string[];
  temporalValidity: {
    complaintDate?: string;
    currentDate: string;
    status: 'unverified';
    warning: string;
  };
  decisionSupportOnly: true;
}

export interface DecisionSuggestionResult {
  mode: 'decision-suggestion';
  summary: string;
  recommendedDecision: string;
  alternativeDecisions: string[];
  legalBasis: AiAnalysisResult['suggestedLaws'];
  evidenceNeeded: string[];
  furtherInvestigation: string;
  authorityDecision: string;
  disclaimer: string;
  centralRag: AiCentralRagMetadata;
}

export interface DetailedLegalAnalysisResult {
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
  legalBasis: AiAnalysisResult['suggestedLaws'];
  decisionOptions: {
    recommended: string;
    alternatives: string[];
    rationale?: string;
  };
  furtherInvestigation: string;
  authorityDecision: string;
  disclaimer: string;
  centralRag: AiCentralRagMetadata;
}

export interface AiSourceQaResult {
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

export class ApiResponseError extends Error {
  constructor(
    message: string,
    public readonly code = 'INVALID_API_RESPONSE',
    public readonly requestId?: string
  ) {
    super(message);
  }
}

export async function parseApiResponse<T>(resp: Response): Promise<T> {
  const contentType = resp.headers.get('content-type') || '';
  const text = await resp.text();
  const trimmed = text.trim();

  if (
    !contentType.toLowerCase().includes('application/json') ||
    trimmed.startsWith('<') ||
    !trimmed
  ) {
    throw new ApiResponseError(
      resp.status === 401 || resp.status === 403
        ? 'API सत्र समाप्त भएको वा पहुँच अनुमति छैन।'
        : 'API ले JSON को सट्टा HTML वा खाली Response फर्कायो।',
      resp.status === 401 || resp.status === 403
        ? 'SESSION_EXPIRED'
        : 'INVALID_API_RESPONSE'
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new ApiResponseError(
      'API Response वैध JSON होइन।',
      'INVALID_JSON'
    );
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new ApiResponseError(
      'API Response को संरचना मिलेन।',
      'INVALID_API_RESPONSE'
    );
  }

  const envelope = parsed as {
    success?: boolean;
    data?: unknown;
    error?: string | { code?: string; message?: string; requestId?: string };
  };
  if (envelope.success === false) {
    const errorMessage =
      typeof envelope.error === 'string'
        ? envelope.error
        : envelope.error?.message || 'API अनुरोध असफल भयो।';
    const requestId =
      typeof envelope.error === 'object' &&
      typeof envelope.error.requestId === 'string'
        ? envelope.error.requestId
        : undefined;
    throw new ApiResponseError(
      requestId ? `${errorMessage} (अनुरोध ID: ${requestId})` : errorMessage,
      typeof envelope.error === 'object'
        ? envelope.error.code || 'API_ERROR'
        : 'API_ERROR',
      requestId
    );
  }
  if (!resp.ok) {
    throw new ApiResponseError(
      'API अनुरोध असफल भयो।',
      `HTTP_${resp.status}`
    );
  }
  if (Object.prototype.hasOwnProperty.call(envelope, 'data')) {
    return envelope.data as T;
  }
  return parsed as T;
}

export async function analyzeComplaintWithAi(
  input: string | ComplaintAnalyzeRequest
): Promise<AiAnalysisResult> {
  const payload: ComplaintAnalyzeRequest =
    typeof input === 'string'
      ? { description: input.trim() }
      : {
          description: input.description.trim(),
          ministry: input.ministry?.trim() || undefined,
          district: input.district?.trim() || undefined,
          location: input.location?.trim() || undefined,
          accused: input.accused?.trim() || undefined,
          complaintDate: input.complaintDate?.trim() || undefined,
          currentDate: input.currentDate?.trim() || undefined,
        };

  let resp: Response | null = null;
  let directError: unknown = null;
  let gatewayFailure = false;
  for (const endpoint of ['/.netlify/functions/ai-analyze', '/api/ai/analyze']) {
    try {
      const candidate = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (candidate.ok) {
        resp = candidate;
        break;
      }
      gatewayFailure ||= [502, 503, 504].includes(candidate.status);
      directError = candidate;
    } catch (error) {
      directError = error;
    }
  }

  if (!resp) {
    if (gatewayFailure) {
      const location = [payload.district, payload.location].filter(Boolean).join(', ');
      return {
        priority: 'मध्यम',
        priorityReason: 'Hosted AI gateway अस्थायी रूपमा उपलब्ध भएन।',
        classification: 'अन्य',
        summary: `${location ? `${location} क्षेत्रसँग सम्बन्धित ` : ''}उजुरीको प्रारम्भिक तथ्य प्रस्तुत गरिएको छ। Hosted AI gateway ले अस्थायी रूपमा उत्तर दिन नसकेकोले प्रमाणित कानुनी निष्कर्ष देखाइएको छैन।`,
        identifiedOffences: [],
        suggestedLaws: [],
        noVerifiedLawMessage: 'Hosted AI सेवा अस्थायी रूपमा उपलब्ध भएन।',
        requiredDocuments: [
          'उजुरीसँग सम्बन्धित आधिकारिक पत्र वा निर्णय',
          'सम्बन्धित लागत, खरीद वा नियुक्ति कागजात',
          'घटनाको मिति, स्थान तथा जिम्मेवारी पुष्टि',
        ],
        committeeDecision: 'थप प्रमाण तथा कानूनी राय आवश्यक',
        alternativeDecisions: [],
        decisionRationale: 'AI gateway असफल हुँदा निश्चित कानूनी निर्णय दिनु उपयुक्त हुँदैन।',
        investigationProcedure: 'उजुरीका तथ्य प्रमाणित कागजातबाट पुष्टि गराएर सम्बन्धित कानूनी राय लिनुहोस्।',
        legalAndProceduralReferences: [],
        aiConfidence: 'न्यून',
        confidenceReason: 'Hosted AI gateway असफल भएकोले source-backed confidence उपलब्ध छैन।',
        disclaimer: 'यो कानूनी राय वा अन्तिम निर्णय होइन।',
        source: 'fallback',
        modelUsed: 'hosted-gateway-fallback',
        semanticUnderstanding: {
          allegedConduct: payload.description,
          involvedAssetOrAmount: 'उल्लेख नभएको',
          accusedRoleLabel: payload.accused || 'जिम्मेवारी पुष्टि बाँकी',
          legalConcepts: [],
        },
      };
    }
    throw new Error(
      directError instanceof Response && directError.status
        ? `AI विश्लेषण सेवामा त्रुटि देखियो। (HTTP ${directError.status})`
        : 'AI विश्लेषण सेवामा त्रुटि देखियो।'
    );
  }

  if (!resp.ok) {
    let errMsg = 'AI विश्लेषण सेवामा त्रुटि देखियो।';
    try {
      const errData = (await resp.json()) as { error?: string };
      if (errData.error) errMsg = errData.error;
    } catch {
      // ignore json parse error
    }

    throw new Error(errMsg);
  }

  const data = (await parseApiResponse<Partial<AiAnalysisResult> & {
    success?: boolean;
    error?: string;
  }>(resp));
  if (!data.success) {
    throw new Error(data.error || 'AI विश्लेषण सफल हुन सकेन।');
  }

  return {
    priority: data.priority || 'मध्यम',
    priorityReason: data.priorityReason,
    classification: data.classification || 'अन्य',
    secondaryClassification: data.secondaryClassification,
    summary: data.summary || '',
    identifiedOffences: Array.isArray(data.identifiedOffences) ? data.identifiedOffences : [],
    suggestedLaws: Array.isArray(data.suggestedLaws) ? data.suggestedLaws : [],
    noVerifiedLawMessage: data.noVerifiedLawMessage,
    requiredDocuments: Array.isArray(data.requiredDocuments) ? data.requiredDocuments : [],
    committeeDecision: data.committeeDecision || '',
    alternativeDecisions: Array.isArray(data.alternativeDecisions) ? data.alternativeDecisions : [],
    decisionRationale: data.decisionRationale,
    investigationProcedure: data.investigationProcedure || '',
    legalAndProceduralReferences: Array.isArray(data.legalAndProceduralReferences)
      ? data.legalAndProceduralReferences
      : [],
    aiConfidence: data.aiConfidence,
    confidenceReason: data.confidenceReason,
    disclaimer: data.disclaimer,
    source: data.source || 'local-rag',
    modelUsed: data.modelUsed,
    semanticUnderstanding: data.semanticUnderstanding,
  };
}

async function postAiJson<T>(
  endpoint: string,
  payload: object
): Promise<T> {
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseApiResponse<T>(resp);
}

export async function analyzeInstitutionalDecisionsWithAi(
  query: ComplaintAnalyzeRequest,
  user: User,
  complaints?: Complaint[]
): Promise<InstitutionalDecisionAnalysis> {
  return postAiJson<InstitutionalDecisionAnalysis>(
    '/api/ai/institutional-decisions',
    {
      query,
      user,
      ...(complaints && complaints.length > 0 ? { complaints } : {}),
    }
  );
}

export async function suggestDecisionWithAi(
  input: ComplaintAnalyzeRequest
): Promise<DecisionSuggestionResult> {
  return postAiJson<DecisionSuggestionResult>('/api/ai/suggest', input);
}

export async function analyzeLegalCaseWithAi(
  input: ComplaintAnalyzeRequest
): Promise<DetailedLegalAnalysisResult> {
  return postAiJson<DetailedLegalAnalysisResult>('/api/ai/legal-analysis', input);
}

export async function validateAiSourceConsistency(
  input: ComplaintAnalyzeRequest
): Promise<AiSourceQaResult> {
  const data = await postAiJson<{ qa: AiSourceQaResult }>('/api/ai/qa', input);
  return data.qa;
}

export async function chatWithNvcAssistant(
  message: string,
  contextSummary: string,
  history: Array<{ role: 'user' | 'assistant'; text: string }>
): Promise<{ reply: string; ok: boolean }> {
  try {
    const resp = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, contextSummary, history }),
    });
    const data = (await parseApiResponse<{
      success?: boolean;
      reply?: string;
      error?: string;
    }>(resp));
    if (resp.ok && data.success && data.reply) {
      return { reply: data.reply, ok: true };
    }
    return {
      reply: data.error || 'AI सहायक हाल उपलब्ध छैन।',
      ok: false,
    };
  } catch (error) {
    return {
      reply:
        error instanceof ApiResponseError
          ? error.message
          : 'सर्भरसँग जडान हुन सकेन। कृपया पुनः प्रयास गर्नुहोस्।',
      ok: false,
    };
  }
}

export function buildComplaintsContextSummary(complaints: Complaint[]): string {
  const total = complaints.length;
  const pending = complaints.filter((c) => c.status === 'pending').length;
  const progress = complaints.filter((c) => c.status === 'process').length;
  const resolved = complaints.filter((c) => c.status === 'resolved').length;

  const byShakha: Record<string, number> = {};
  const byDistrict: Record<string, number> = {};
  complaints.forEach((c) => {
    const sh = c.shakha || 'अन्य';
    byShakha[sh] = (byShakha[sh] || 0) + 1;
    const district = normalizeDistrictName(c.district);
    if (district) byDistrict[district] = (byDistrict[district] || 0) + 1;
  });

  const topShakhas = Object.entries(byShakha)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([k, v]) => `${k}: ${v}`)
    .join(', ');

  const topDistricts = Object.entries(byDistrict)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([k, v]) => `${k}: ${v}`)
    .join(', ');

  return `कुल उजुरी: ${total}, काम बाँकी: ${pending}, चालु: ${progress}, फर्छ्यौट: ${resolved}। प्रमुख शाखाहरू: ${
    topShakhas || 'उपलब्ध छैन'
  }। प्रमुख जिल्लाहरू: ${topDistricts || 'उपलब्ध छैन'}।`;
}
