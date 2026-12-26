interface NetlifyEvent {
  httpMethod?: string;
  body?: string | null;
}

interface NetlifyResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

function jsonResponse(statusCode: number, payload: unknown): NetlifyResponse {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
    body: JSON.stringify(payload),
  };
}

export async function handler(event: NetlifyEvent): Promise<NetlifyResponse> {
  if (event.httpMethod === 'OPTIONS') return jsonResponse(204, {});
  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, {
      success: false,
      error: { code: 'METHOD_NOT_ALLOWED', message: 'POST request required.' },
    });
  }

  try {
    const parsed = JSON.parse(event.body || '{}') as {
      description?: unknown;
      ministry?: unknown;
      district?: unknown;
      location?: unknown;
      accused?: unknown;
    };
    const description =
      typeof parsed.description === 'string' ? parsed.description.trim() : '';
    if (description.length < 10) {
      return jsonResponse(400, {
        success: false,
        error: {
          code: 'INVALID_DESCRIPTION',
          message: 'विश्लेषणका लागि उजुरीको विवरण आवश्यक छ।',
        },
      });
    }

    const location = [
      typeof parsed.district === 'string' ? parsed.district.trim() : '',
      typeof parsed.location === 'string' ? parsed.location.trim() : '',
    ].filter(Boolean).join(', ');

    return jsonResponse(200, {
      success: true,
      priority: 'मध्यम',
      priorityReason: 'Hosted runtime मा स्थानीय कानूनी corpus/function package उपलब्ध हुन नसकेकोले निश्चित कानूनी निष्कर्ष दिनु सुरक्षित छैन।',
      classification: 'अन्य',
      summary: `${location ? `${location} क्षेत्रसँग सम्बन्धित ` : ''}उजुरीको प्रारम्भिक तथ्य प्रस्तुत गरिएको छ। Hosted AI runtime मा प्रमाणित कानूनी corpus उपलब्ध नभएकोले निश्चित कानूनी निष्कर्ष तयार हुन सकेन।`,
      identifiedOffences: [],
      suggestedLaws: [],
      noVerifiedLawMessage: 'Hosted runtime मा प्रमाणित कानूनी स्रोत bundle उपलब्ध हुन सकेन।',
      requiredDocuments: [
        'उजुरीसँग सम्बन्धित आधिकारिक निर्णय वा पत्र',
        'सम्बन्धित लागत, खरीद वा नियुक्ति कागजात',
        'घटनाको मिति, स्थान तथा जिम्मेवारी पुष्टि',
      ],
      committeeDecision: 'थप प्रमाण तथा कानूनी राय आवश्यक',
      alternativeDecisions: [],
      decisionRationale: 'ज्ञानभण्डार स्रोत पुष्टि नगरी निश्चित कानूनी निर्णय दिनु उपयुक्त हुँदैन।',
      investigationProcedure: 'उजुरीका तथ्य प्रमाणित कागजातबाट पुष्टि गराएर सम्बन्धित कानूनी राय लिनुहोस्।',
      legalAndProceduralReferences: [],
      aiConfidence: 'न्यून',
      confidenceReason: 'Hosted runtime मा source-backed कानूनी retrieval उपलब्ध थिएन।',
      disclaimer: 'यो कानूनी राय वा अन्तिम निर्णय होइन।',
      source: 'fallback',
      modelUsed: 'hosted-safe-fallback',
      semanticUnderstanding: {
        allegedConduct: description,
        involvedAssetOrAmount: 'उल्लेख नभएको',
        accusedRoleLabel:
          typeof parsed.accused === 'string' && parsed.accused.trim()
            ? parsed.accused.trim()
            : 'जिम्मेवारी पुष्टि बाँकी',
        legalConcepts: [],
      },
      centralRag: {
        engine: 'nvc-central-rag',
        repositories: ['legal-knowledge'],
        temporalValidity: {
          status: 'unverified',
          warning: 'Hosted runtime मा कानूनी corpus प्रमाणित रूपमा उपलब्ध भएन।',
        },
        decisionSupportOnly: true,
      },
      error: null,
    });
  } catch (error) {
    console.error('Netlify ai-analyze request error:', error);
    return jsonResponse(400, {
      success: false,
      error: { code: 'INVALID_REQUEST', message: 'अनुरोध प्रक्रिया गर्न सकिएन।' },
    });
  }
}
