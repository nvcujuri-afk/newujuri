interface NetlifyEvent {
  httpMethod?: string;
  body?: string | null;
}

interface NetlifyResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

import hostedCorpus from './hostedLegalCorpus.json';

type HostedLegalChunk = {
  chunk_id: string;
  act_name: string;
  document_type: string;
  section_number?: string;
  subsection_number?: string;
  text: string;
};

const corpus = hostedCorpus as HostedLegalChunk[];

const STOPWORDS = new Set([
  'र', 'वा', 'तथा', 'को', 'का', 'की', 'मा', 'ले', 'लाई', 'बाट', 'देखि', 'सम्म',
  'भएको', 'गरेको', 'गर्ने', 'हुने', 'छ', 'यो', 'त्यो', 'उक्त', 'लागि',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[०-९]/g, (digit) => '०१२३४५६७८९'.indexOf(digit).toString())
    .replace(/[।,.;:!?'"()[\]{}\/\\\-–—|]+/g, ' ')
    .split(/\s+/)
    .map((term) => term.trim())
    .filter((term) => term.length >= 2 && !STOPWORDS.has(term));
}

function retrieve(description: string): Array<HostedLegalChunk & { score: number }> {
  const queryTokens = new Set(tokenize(description));
  const isUniversity =
    /विश्वविद्यालय|उपकुलपति|कुलपति|प्राध्यापक|सहायक प्राध्यापक|शैक्षिक/.test(description);
  const isProcurement = /खरिद|बोलपत्र|ठेक्का|लागत अनुमान|टेंडर/.test(description);
  const scopedCorpus = isUniversity
    ? corpus.filter((chunk) => /विश्वविद्यालय/.test(chunk.act_name))
    : isProcurement
      ? corpus.filter((chunk) => /सार्वजनिक खरिद/.test(chunk.act_name))
      : corpus;
  return scopedCorpus
    .map((chunk) => {
      const chunkTokens = new Set(tokenize(`${chunk.act_name} ${chunk.text}`));
      let overlap = 0;
      queryTokens.forEach((token) => {
        if (chunkTokens.has(token)) overlap += 1;
      });
      const score = overlap / Math.max(1, queryTokens.size);
      return { ...chunk, score };
    })
    .filter((chunk) => chunk.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);
}

function sectionLabel(chunk: HostedLegalChunk): string {
  if (!chunk.section_number) return '';
  return chunk.document_type === 'नियमावली'
    ? `नियम ${chunk.section_number}`
    : `दफा ${chunk.section_number}`;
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
    const retrieved = retrieve(description);
    const suggestedLaws = retrieved.map((chunk) => ({
      name: chunk.act_name,
      section: sectionLabel(chunk),
      description: chunk.text,
      chunkId: chunk.chunk_id,
      verificationStatus: 'verified',
      verified: true,
      documentType: chunk.document_type,
      sourceRepository: 'legal-knowledge',
      score: chunk.score,
    }));
    const isUniversity = /विश्वविद्यालय|उपकुलपति|प्राध्यापक|योग्यता|नियुक्ति/.test(description);
    const isProcurement = /खरिद|बोलपत्र|ठेक्का|लागत अनुमान/.test(description);
    const classification = isUniversity
      ? 'शैक्षिक/विश्वविद्यालय प्रशासन'
      : isProcurement
        ? 'सार्वजनिक खरिद तथा ठेक्कापट्टामा अनियमितता'
        : 'अन्य';
    const legalBasis =
      suggestedLaws.length > 0
        ? suggestedLaws
            .map((law) => `${law.name}${law.section ? `, ${law.section}` : ''}`)
            .join(';\n')
        : 'प्रासंगिक प्रमाणित स्रोत फेला परेन।';

    return jsonResponse(200, {
      success: true,
      priority: 'मध्यम',
      priorityReason: 'उजुरीका तथ्य र उपलब्ध कानूनी corpus को आधारमा प्रारम्भिक प्रशासनिक समीक्षा आवश्यक।',
      classification,
      summary: `${location ? `${location} क्षेत्रसँग सम्बन्धित ` : ''}${description}\n\nHosted local RAG ले उपलब्ध कानूनी corpus मा आधारित प्राथमिक परीक्षण वा कानूनी आधार देखाएको छ।`,
      identifiedOffences: [],
      suggestedLaws,
      noVerifiedLawMessage:
        suggestedLaws.length === 0
          ? 'Hosted corpus मा प्रत्यक्ष सम्बन्धित प्रमाणित स्रोत फेला परेन।'
          : undefined,
      requiredDocuments: [
        'उजुरीसँग सम्बन्धित आधिकारिक निर्णय वा पत्र',
        'सम्बन्धित लागत, खरीद वा नियुक्ति कागजात',
        'घटनाको मिति, स्थान तथा जिम्मेवारी पुष्टि',
      ],
      committeeDecision: 'सम्बन्धित शाखाले प्रमाण र कानूनी राय पछि निर्णय गर्ने',
      alternativeDecisions: [],
      decisionRationale: `उपलब्ध कानूनी आधार:\n${legalBasis}`,
      investigationProcedure: 'उजुरीका तथ्य प्रमाणित कागजातबाट पुष्टि गराएर सम्बन्धित कानूनी राय लिनुहोस्।',
      legalAndProceduralReferences: suggestedLaws.map((law) =>
        `${law.name}${law.section ? `, ${law.section}` : ''} (स्रोत खण्ड ${law.chunkId})`
      ),
      aiConfidence: suggestedLaws.length > 0 ? 'मध्यम' : 'न्यून',
      confidenceReason: suggestedLaws.length > 0
        ? 'Hosted local corpus retrieval मा आधारित प्रारम्भिक स्रोत मिलान।'
        : 'प्रत्यक्ष सम्बन्धित स्रोत retrieval भएन।',
      disclaimer: 'यो कानूनी राय वा अन्तिम निर्णय होइन।',
      source: 'local-rag',
      modelUsed: 'hosted-bm25-corpus',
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
          warning: 'Hosted bundled corpus को temporal validity स्रोत प्रमाणित नभएसम्म पुष्टि गर्नुपर्छ।',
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
