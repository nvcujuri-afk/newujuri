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
    return jsonResponse(500, {
      success: false,
      data: null,
      error: {
        code: 'AI_ANALYSIS_FAILED',
        message: 'स्थानीय AI कानूनी विश्लेषण सेवामा त्रुटि देखियो।',
      },
    });
  }
}
