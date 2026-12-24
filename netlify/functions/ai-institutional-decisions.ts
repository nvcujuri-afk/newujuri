import {
  analyzeInstitutionalDecisions,
} from '../../src/services/institutionalDecision';
import {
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

  const requestId = crypto.randomUUID();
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
      complaints = await fetchOfficialComplaints(sessionToken);
    }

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
      user as User
    );

    return jsonResponse(200, {
      success: true,
      data: analysis,
      error: null,
    });
  } catch (error) {
    console.error(
      `[ai-institutional-decisions][${requestId}] retrieval failed`,
      error
    );
    return jsonResponse(500, {
      success: false,
      data: null,
      error: {
        code: 'COMPLAINT_RETRIEVAL_FAILED',
        message: 'समान प्रकृतिका पुराना उजुरी खोज्न सकिएन।',
        requestId,
      },
    });
  }
}
