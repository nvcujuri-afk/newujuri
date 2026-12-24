import {
  analyzeInstitutionalDecisions,
} from '../../src/services/institutionalDecision';
import {
  OfficialComplaintSourceError,
  fetchOfficialComplaints,
} from '../../src/services/officialComplaintSource';
import type {
  Complaint,
  User,
} from '../../src/types/nvc';

interface NetlifyEvent {
  httpMethod?: string;
  body?: string | null;
}

interface NetlifyResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

interface InstitutionalRequest {
  query?: {
    description?: unknown;
    accused?: unknown;
    ministry?: unknown;
    district?: unknown;
    location?: unknown;
    complaintDate?: unknown;
  };
  user?: Partial<User> & { sessionToken?: unknown };
  complaints?: unknown;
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

function logStage(
  requestId: string,
  stage: string,
  startedAt: number,
  details: Record<string, number | string | boolean> = {}
): void {
  console.info(JSON.stringify({
    service: 'ai-institutional-decisions',
    requestId,
    stage,
    elapsedMs: Date.now() - startedAt,
    ...details,
  }));
}

function safeErrorLocation(error: unknown): string | undefined {
  if (!(error instanceof Error) || !error.stack) return undefined;
  return error.stack
    .split('\n')
    .slice(1, 5)
    .map((frame) => frame.trim())
    .join(' | ')
    .slice(0, 600);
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

  const startedAt = Date.now();
  const requestId = crypto.randomUUID();
  let currentStage = 'REQUEST_VALIDATION';
  logStage(requestId, 'REQUEST_RECEIVED', startedAt);
  try {
    const parsed = JSON.parse(event.body || '{}') as InstitutionalRequest;
    const description =
      typeof parsed.query?.description === 'string'
        ? parsed.query.description.trim()
        : '';
    if (!description || description.length < 5) {
      return jsonResponse(400, {
        success: false,
        data: null,
        error: {
          code: 'INVALID_QUERY',
          message: 'उजुरी विवरण आवश्यक छ।',
          requestId,
        },
      });
    }

    const user = parsed.user;
    if (
      !user ||
      typeof user.username !== 'string' ||
      typeof user.role !== 'string'
    ) {
      return jsonResponse(400, {
        success: false,
        data: null,
        error: {
          code: 'INVALID_RETRIEVAL_CONTEXT',
          message: 'पहुँच र अभिलेख जानकारी आवश्यक छ।',
          requestId,
        },
      });
    }

    currentStage = 'COMPLAINTS_FETCH';
    let complaints: Complaint[];
    if (Array.isArray(parsed.complaints) && parsed.complaints.length > 0) {
      complaints = parsed.complaints as Complaint[];
    } else {
      const sessionToken =
        typeof user.sessionToken === 'string' ? user.sessionToken.trim() : '';
      if (!sessionToken) {
        return jsonResponse(401, {
          success: false,
          data: null,
          error: {
            code: 'SESSION_EXPIRED',
            message: 'प्रमाणीकरण सत्र समाप्त भएको छ। पुनः लगइन गर्नुहोस्।',
            requestId,
          },
        });
      }
      logStage(requestId, 'COMPLAINTS_FETCH_STARTED', startedAt, {
        source: 'google-sheets',
      });
      complaints = await fetchOfficialComplaints(sessionToken);
      logStage(requestId, 'COMPLAINTS_FETCH_COMPLETED', startedAt, {
        source: 'google-sheets',
        recordCount: complaints.length,
      });
    }

    currentStage = 'INSTITUTIONAL_RETRIEVAL';
    logStage(requestId, 'RETRIEVAL_STARTED', startedAt, {
      recordCount: complaints.length,
    });
    const analysis = analyzeInstitutionalDecisions(
      {
        description,
        accused:
          typeof parsed.query?.accused === 'string'
            ? parsed.query.accused.trim() || undefined
            : undefined,
        ministry:
          typeof parsed.query?.ministry === 'string'
            ? parsed.query.ministry.trim() || undefined
            : undefined,
        district:
          typeof parsed.query?.district === 'string'
            ? parsed.query.district.trim() || undefined
            : undefined,
        location:
          typeof parsed.query?.location === 'string'
            ? parsed.query.location.trim() || undefined
            : undefined,
        complaintDate:
          typeof parsed.query?.complaintDate === 'string'
            ? parsed.query.complaintDate.trim() || undefined
            : undefined,
      },
      complaints,
      user as User,
      5,
      { persistAudit: false }
    );

    logStage(requestId, 'RETRIEVAL_COMPLETED', startedAt, {
      matchCount: analysis.matches.length,
    });
    logStage(requestId, 'RESPONSE_SENT', startedAt, { statusCode: 200 });
    return jsonResponse(200, {
      success: true,
      data: analysis,
      error: null,
    });
  } catch (error) {
    const sourceError =
      error instanceof OfficialComplaintSourceError ? error : null;
    const errorCode = sourceError?.code || 'COMPLAINT_RETRIEVAL_FAILED';
    const statusCode = sourceError
      ? sourceError.code === 'SOURCE_TIMEOUT' ? 504 : 503
      : 500;
    const systemErrorCode =
      error instanceof Error &&
      'code' in error &&
      typeof error.code === 'string'
        ? error.code
        : undefined;
    console.error(JSON.stringify({
      service: 'ai-institutional-decisions',
      requestId,
      stage: 'REQUEST_FAILED',
      failedStage: currentStage,
      elapsedMs: Date.now() - startedAt,
      errorCode,
      errorName: error instanceof Error ? error.name : 'UnknownError',
      systemErrorCode,
      errorLocation: sourceError ? undefined : safeErrorLocation(error),
    }));
    return jsonResponse(statusCode, {
      success: false,
      data: null,
      error: {
        code: errorCode,
        message: sourceError?.code === 'SOURCE_TIMEOUT'
          ? 'उजुरी स्रोतबाट समयमै जवाफ प्राप्त भएन।'
          : sourceError?.code === 'SOURCE_NETWORK_ERROR'
            ? 'उजुरी स्रोतमा जडान हुन सकेन।'
          : sourceError
            ? 'उजुरी स्रोतबाट मान्य अभिलेख प्राप्त भएन।'
            : 'समान प्रकृतिका पुराना उजुरी खोज्न सकिएन।',
        requestId,
      },
    });
  }
}
