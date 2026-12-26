import {
  analyzeComplaintWithCentralRag,
} from '../../src/services/centralRag';
import {
  enhanceAnalysisWithOllama,
} from '../../src/services/ollamaService';

interface NetlifyEvent {
  httpMethod?: string;
  body?: string | null;
  headers?: Record<string, string>;
}

interface NetlifyResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

function jsonResponse(
  statusCode: number,
  payload: unknown
): NetlifyResponse {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
    body: JSON.stringify(payload),
  };
}

export async function handler(
  event: NetlifyEvent
): Promise<NetlifyResponse> {
  if (event.httpMethod === 'OPTIONS') {
    return jsonResponse(204, {});
  }
  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, {
      success: false,
      data: null,
      error: {
        code: 'METHOD_NOT_ALLOWED',
        message: 'POST request required.',
      },
    });
  }

  try {
    const parsed = JSON.parse(event.body || '{}') as {
      description?: unknown;
      ministry?: unknown;
      district?: unknown;
      location?: unknown;
      accused?: unknown;
      complaintDate?: unknown;
      currentDate?: unknown;
    };
    const description =
      typeof parsed.description === 'string' ? parsed.description.trim() : '';
    if (!description || description.length < 5) {
      return jsonResponse(400, {
        success: false,
        data: null,
        error: {
          code: 'INVALID_DESCRIPTION',
          message: 'विश्लेषणका लागि उजुरीको विवरण आवश्यक छ।',
        },
      });
    }

    const input = {
      description,
      ministry:
        typeof parsed.ministry === 'string'
          ? parsed.ministry.trim() || undefined
          : undefined,
      district:
        typeof parsed.district === 'string'
          ? parsed.district.trim() || undefined
          : undefined,
      location:
        typeof parsed.location === 'string'
          ? parsed.location.trim() || undefined
          : undefined,
      accused:
        typeof parsed.accused === 'string'
          ? parsed.accused.trim() || undefined
          : undefined,
      complaintDate:
        typeof parsed.complaintDate === 'string'
          ? parsed.complaintDate.trim() || undefined
          : undefined,
      currentDate:
        typeof parsed.currentDate === 'string'
          ? parsed.currentDate.trim() || undefined
          : undefined,
    };

    const ragResult = analyzeComplaintWithCentralRag(input);
    const isNetlifyRuntime =
      process.env.NETLIFY === 'true' ||
      Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);
    const finalResult = isNetlifyRuntime
      ? {
          ...ragResult,
          source: 'local-rag',
          modelUsed: 'local-rag (Netlify; Ollama unavailable)',
        }
      : await enhanceAnalysisWithOllama(input, ragResult);

    return jsonResponse(200, {
      success: true,
      ...finalResult,
      centralRag: ragResult.centralRag,
      error: null,
    });
  } catch (error) {
    console.error('Netlify ai-analyze error:', error);
    const fallbackInput =
      (() => {
        try {
          return JSON.parse(event.body || '{}') as {
            description?: unknown;
            district?: unknown;
            location?: unknown;
          };
        } catch {
          return {};
        }
      })();
    const description =
      typeof fallbackInput.description === 'string'
        ? fallbackInput.description.trim()
        : '';
    const location = [
      typeof fallbackInput.district === 'string' ? fallbackInput.district.trim() : '',
      typeof fallbackInput.location === 'string' ? fallbackInput.location.trim() : '',
    ].filter(Boolean).join(', ');
    return jsonResponse(200, {
      success: true,
      priority: 'मध्यम',
      priorityReason: 'Netlify runtime मा कानूनी ज्ञानभण्डारको पूर्ण data load पुष्टि हुन सकेन।',
      classification: 'अन्य',
      summary: `${location ? `${location} क्षेत्रसँग सम्बन्धित ` : ''}उजुरीको प्रारम्भिक तथ्य प्रस्तुत गरिएको छ। Netlify runtime मा कानूनी ज्ञानभण्डार अस्थायी रूपमा उपलब्ध नभएकोले प्रमाणित कानूनी निष्कर्ष दिन सकिएन।`,
      identifiedOffences: [],
      suggestedLaws: [],
      noVerifiedLawMessage:
        'Netlify runtime मा प्रमाणित कानूनी स्रोत उपलब्ध हुन सकेन। अन्तिम कानूनी निष्कर्ष अघि स्रोत bundle/function logs प्रमाणीकरण गर्नुहोस्।',
      requiredDocuments: ['उजुरीसँग सम्बन्धित आधिकारिक निर्णय/पत्र', 'सम्बन्धित दस्तावेज वा कागजात', 'घटनाको मिति तथा स्थान पुष्टि'],
      committeeDecision: 'थप प्रमाण तथा कानूनी राय आवश्यक',
      alternativeDecisions: [],
      decisionRationale: 'ज्ञानभण्डार उपलब्ध नभएमा निश्चित कानूनी निर्णय सुझाव दिनु उपयुक्त हुँदैन।',
      investigationProcedure: 'उजुरीका तथ्यलाई प्रमाणित कागजातबाट पुष्टि गराएर सम्बन्धित कानूनी राय लिनुहोस्।',
      legalAndProceduralReferences: [],
      aiConfidence: 'न्यून',
      confidenceReason: 'Netlify runtime मा कानूनी corpus load/initialization असफल भएकोले source-backed confidence उपलब्ध छैन।',
      disclaimer: 'यो परिणाम कानूनी राय वा अन्तिम निर्णय होइन।',
      source: 'fallback',
      modelUsed: 'local-rag fallback (Netlify)',
      semanticUnderstanding: {
        allegedConduct: description || 'उल्लेख गरिएका तथ्य पुष्टि बाँकी',
        involvedAssetOrAmount: 'उल्लेख नभएको',
        accusedRoleLabel: 'जिम्मेवारी पुष्टि बाँकी',
        legalConcepts: [],
      },
      centralRag: {
        engine: 'nvc-central-rag',
        repositories: ['legal-knowledge'],
        temporalValidity: {
          status: 'unverified',
          warning: 'Netlify runtime मा कानूनी corpus load गरिएको पुष्टि भएन।',
        },
        decisionSupportOnly: true,
      },
      error: null,
    });
  }
}
