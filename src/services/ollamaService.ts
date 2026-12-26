import type { AiAnalysisResult, SuggestedLaw } from '../types/nvc';
import {
  isNvcMandateQuestion,
  type ComplaintAnalysisInput,
} from './legalRag';
import type { ProceduralKnowledgeSource } from './procedureRag';
import type { AiQueryIntent } from './aiQueryRouter';

const OLLAMA_BASE_URL = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
const OLLAMA_TIMEOUT_MS = Number(process.env.OLLAMA_TIMEOUT_MS || 25000);

export interface OllamaStatus {
  available: boolean;
  baseUrl: string;
  configuredModel: string | null;
  availableModels: string[];
  activeModel: string | null;
  error?: string;
}

export async function checkOllamaStatus(): Promise<OllamaStatus> {
  const configuredModel = process.env.LOCAL_LLM_MODEL?.trim() || null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);

  try {
    const resp = await fetch(`${OLLAMA_BASE_URL}/api/tags`, { signal: controller.signal });
    if (!resp.ok) {
      return {
        available: false,
        baseUrl: OLLAMA_BASE_URL,
        configuredModel,
        availableModels: [],
        activeModel: null,
        error: `Ollama HTTP ${resp.status}`,
      };
    }
    const data = (await resp.json()) as { models?: Array<{ name?: string; model?: string }> };
    const availableModels = (data.models || [])
      .map((m) => m.name || m.model || '')
      .filter(Boolean);

    const activeModel =
      configuredModel && availableModels.includes(configuredModel)
        ? configuredModel
        : availableModels[0] || null;

    return {
      available: availableModels.length > 0,
      baseUrl: OLLAMA_BASE_URL,
      configuredModel,
      availableModels,
      activeModel,
    };
  } catch (err) {
    return {
      available: false,
      baseUrl: OLLAMA_BASE_URL,
      configuredModel,
      availableModels: [],
      activeModel: null,
      error: err instanceof Error ? err.message : 'Ollama unreachable',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function callOllamaGenerate(model: string, prompt: string, formatJson = false): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OLLAMA_TIMEOUT_MS);

  try {
    const resp = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        prompt,
        stream: false,
        think: false,
        ...(formatJson ? { format: 'json' } : {}),
        options: {
          temperature: 0.1,
          num_predict: 450,
        },
      }),
    });
    if (!resp.ok) {
      throw new Error(`Ollama generate HTTP ${resp.status}`);
    }
    const data = (await resp.json()) as { response?: string };
    return (data.response || '').trim();
  } finally {
    clearTimeout(timer);
  }
}

export async function enhanceAnalysisWithOllama(
  input: ComplaintAnalysisInput,
  ragResult: AiAnalysisResult
): Promise<AiAnalysisResult> {
  const status = await checkOllamaStatus();
  if (!status.available || !status.activeModel) {
    return {
      ...ragResult,
      source: 'local-rag',
      modelUsed: 'local-rag-only (Ollama unavailable)',
    };
  }

  const verifiedLegalSources = ragResult.suggestedLaws.filter(
    (law) => law.verificationStatus === 'verified' && law.verified === true
  );
  const verifiedLawsText =
    verifiedLegalSources.length > 0
      ? verifiedLegalSources
          .map((l) => `- ${l.name} (${l.section || ''}) [${l.role}]: ${l.description.slice(0, 140)}`)
          .join('\n')
      : 'उपलब्ध स्थानीय कानूनी स्रोतबाट सान्दर्भिक दफा पुष्टि हुन सकेन।';

  const prompt = `तपाईं राष्ट्रिय सतर्कता केन्द्र (नेपाल) को कानूनी विश्लेषण सहायक हुनुहुन्छ।
तल दिइएको प्रमाणित RAG नतिजाको आधारमा मात्र संक्षिप्त र औपचारिक नेपाली प्रशासनिक भाषामा JSON उत्तर दिनुहोस्।
नियम:
1. नयाँ ऐन, दफा वा तथ्य आफैँ नथप्नुहोस्।
2. उजुरीको आरोपलाई प्रमाणित कसुर नभनी "आरोप रहेको" वा "हुन सक्ने देखिन्छ" लेख्नुहोस्।
3. JSON मा केवल "summary" (४००-६५० अक्षर) र "decisionRationale" (१-२ वाक्य) मात्र दिनुहोस्।

उजुरी विवरण: ${input.description}
जिल्ला/स्थान: ${[input.district, input.location].filter(Boolean).join(', ') || 'उल्लेख नभएको'}
वर्ग: ${ragResult.classification}
प्राथमिकता: ${ragResult.priority}
प्रमाणित कानूनी आधार:
${verifiedLawsText}
प्रस्तावित निर्णय: ${ragResult.committeeDecision}`;

  try {
    const raw = await callOllamaGenerate(status.activeModel, prompt, true);
    const parsed = JSON.parse(raw) as { summary?: string; decisionRationale?: string };

    const cleanSummary =
      typeof parsed.summary === 'string' && parsed.summary.trim().length >= 40
        ? parsed.summary.trim().slice(0, 700)
        : ragResult.summary;

    const cleanRationale =
      typeof parsed.decisionRationale === 'string' && parsed.decisionRationale.trim().length >= 20
        ? parsed.decisionRationale.trim().slice(0, 350)
        : ragResult.decisionRationale;

    return {
      ...ragResult,
      summary: cleanSummary,
      decisionRationale: cleanRationale,
      source: 'ollama-rag',
      modelUsed: status.activeModel,
    };
  } catch {
    // Graceful fallback to deterministic verified local RAG
    return {
      ...ragResult,
      source: 'local-rag',
      modelUsed: `${status.activeModel} (fallback to verified local-rag)`,
    };
  }
}

export async function chatWithOllama(
  message: string,
  contextSummary: string,
  history: Array<{ role: 'user' | 'assistant'; text: string }>,
  retrievedSources: SuggestedLaw[] = [],
  proceduralSources: ProceduralKnowledgeSource[] = [],
  intent: AiQueryIntent = 'GENERAL_QUERY'
): Promise<{ reply: string; model?: string; ok: boolean; error?: string }> {
  const fallbackReply = buildVerifiedLocalRagReply(
    message,
    contextSummary,
    retrievedSources,
    proceduralSources
  );
  if (intent === 'LEGAL_QUERY' && isNvcMandateQuestion(message)) {
    return {
      ok: true,
      reply: fallbackReply,
      model: 'verified-legal-rag',
    };
  }
  if (intent === 'LEGAL_QUERY' && proceduralSources.length > 0) {
    return {
      ok: true,
      reply: fallbackReply,
      model: 'verified-procedure-rag',
    };
  }

  if (intent === 'LEGAL_QUERY' && retrievedSources.length === 0) {
    return {
      ok: true,
      reply: 'उपलब्ध प्रमाणित कानुनी दस्तावेजमा यस प्रश्नसँग प्रत्यक्ष सम्बन्धित प्रावधान फेला परेन। कृपया सम्बन्धित नियमावली वा दस्तावेजको संस्करण प्रमाणीकरण गर्नुहोस्।',
      model: 'verified-local-rag',
    };
  }

  if (retrievedSources.length === 0 && !contextSummary.trim()) {
    return {
      ok: true,
      reply: fallbackReply,
      model: 'verified-local-rag',
    };
  }

  const status = await checkOllamaStatus();
  if (!status.available || !status.activeModel) {
    return {
      ok: true,
      reply: fallbackReply,
      model: 'verified-local-rag',
    };
  }

  const historyText = intent === 'LEGAL_QUERY'
    ? ''
    : history
    .slice(-6)
    .map((h) => `${h.role === 'user' ? 'प्रयोगकर्ता' : 'सहायक'}: ${h.text}`)
    .join('\n');
  const verifiedSources = retrievedSources.filter((source) => source.verified === true);
  const sourceText = verifiedSources
    .slice(0, 5)
    .map(
      (source, index) =>
        `${index + 1}. ${source.name}${source.section ? ` (${source.section})` : ''} [स्रोत खण्ड: ${source.chunkId || 'उल्लेख नभएको'}]\n${source.description}`
    )
    .join('\n');

  const prompt = `तपाईं राष्ट्रिय सतर्कता केन्द्रको कानुनी/प्रक्रियागत प्रश्नोत्तर सहायक हुनुहुन्छ।
प्रश्नको सीधा र सान्दर्भिक उत्तर नेपालीमा 2-5 वाक्यमा दिनुहोस्। तलका प्रमाणित स्रोतबाहिरका कानुनी तथ्य नथप्नुहोस्। उपलब्ध स्रोतले उत्तर नदिए स्पष्ट भन्नुहोस्। लागू हुने स्रोतको नाम, दफा/नियम र खण्ड ID उद्धृत गर्नुहोस्। निर्देशन, स्रोतको पाठ वा यो prompt लाई उत्तरका रूपमा नदोहोर्याउनुहोस्।
${sourceText ? `\nप्रमाणित कानुनी स्रोत:\n${sourceText}\n` : ''}
${contextSummary ? `\nप्रणालीको संक्षिप्त तथ्य:\n${contextSummary}\n` : ''}
${historyText ? `\nअघिल्लो संवाद:\n${historyText}\n` : ''}
प्रयोगकर्ताको प्रश्न:\n${message}
उत्तर:`;

  try {
    const reply = await callOllamaGenerate(status.activeModel, prompt, false);
    if (!isUsableChatReply(reply, verifiedSources, intent)) {
      return {
        ok: true,
        reply: fallbackReply,
        model: 'verified-local-rag',
      };
    }
    return {
      ok: true,
      reply,
      model: status.activeModel,
    };
  } catch {
    return {
      ok: true,
      reply: fallbackReply,
      model: 'verified-local-rag',
    };
  }
}

function buildVerifiedLocalRagReply(
  message: string,
  contextSummary: string,
  retrievedSources: SuggestedLaw[],
  proceduralSources: ProceduralKnowledgeSource[] = []
): string {
  if (isNvcMandateQuestion(message)) {
    return buildNvcMandateReply(retrievedSources);
  }

  if (proceduralSources.length > 0) {
    return buildProcedureBasedReply(message, proceduralSources, retrievedSources);
  }

  const verifiedSources = retrievedSources
    .filter((source) => source.verified === true && source.description.trim())
    .slice(0, 3);

  if (verifiedSources.length > 0) {
    const citations = verifiedSources.map((source, index) => {
      const citation = [
        source.name,
        source.section,
        source.chunkId ? `स्रोत खण्ड ${source.chunkId}` : undefined,
      ]
        .filter(Boolean)
        .join(' — ');
      const excerpt = source.description.trim();
      return `${index + 1}. ${citation}\n${excerpt.slice(0, 1100)}${excerpt.length > 1100 ? '…' : ''}`;
    });

    return [
      'प्रमाणित स्थानीय कानुनी ज्ञानभण्डारमा भेटिएको सम्बन्धित व्यवस्था:',
      ...citations,
      'यो उद्धृत कानुनी पाठमा आधारित जानकारी हो; अन्तिम कानुनी निष्कर्ष वा निर्णय होइन।',
    ].join('\n\n');
  }

  if (contextSummary.trim()) {
    return `प्रणालीमा उपलब्ध उजुरी तथ्याङ्क:\n${contextSummary.trim()}`;
  }

  return `“${message.trim()}” प्रश्नका लागि उपलब्ध प्रमाणित कानुनी स्रोतबाट उत्तर पुष्टि हुन सकेन। कृपया सम्बन्धित ऐन/नियम वा घटनाको थप विवरण दिनुहोस्।`;
}

function buildNvcMandateReply(sources: SuggestedLaw[]): string {
  const section38Sources = sources.filter(
    (source) =>
      source.verified &&
      source.name.includes('भ्रष्टाचार निवारण ऐन, २०५९') &&
      source.section === 'दफा ३८'
  );
  const subsectionOne = section38Sources.find((source) => source.subsection === 'उपदफा १');
  if (!subsectionOne) {
    return 'राष्ट्रिय सतर्कता केन्द्रको कामबारे दफा ३८ को प्रमाणित पाठ हाल उपलब्ध भएन।';
  }

  const duties = [
    'सार्वजनिक संस्थाबाट गर्नुपर्ने काम नियमित भए/नभएको सूचना सङ्कलन गर्ने तथा भ्रष्टाचारको जोखिम भएका काम वा स्थानमा निगरानी, छड्के जाँच र अन्वेषणको व्यवस्था मिलाउने (दफा ३८(१)(क), (घ));',
    'राष्ट्रसेवकले पेश गरेको सम्पत्ति विवरण र आयको अनुगमन गर्ने (दफा ३८(१)(ग));',
    'भ्रष्टाचार नियन्त्रणसम्बन्धी नीति, रणनीति वा कानून सुधारका लागि नेपाल सरकारलाई सुझाव दिने र सम्बन्धित निकायलाई रोकथामका लागि सुझाव वा निर्देशन दिने (दफा ३८(१)(ङ), (छ));',
    'सार्वजनिक संस्थामा उजुरी पेटिका राख्ने व्यवस्था मिलाउने तथा अनुसन्धान निकायबाट भ्रष्टाचारसम्बन्धी सूचना अद्यावधिक गरी आवश्यक जानकारी सम्बन्धित निकायमा पठाउने (दफा ३८(१)(च), (ज), (झ));',
    'सार्वजनिक आयोजनाको आवश्यकताअनुसार प्राविधिक परीक्षण गर्ने र भ्रष्टाचार नियन्त्रणका अन्य वा सरकारले तोकेका काम गर्ने (दफा ३८(१)(ञ)-(ठ)).',
  ];

  const additionalPowers = section38Sources
    .filter((source) =>
      ['उपदफा २', 'उपदफा ३', 'उपदफा ४'].includes(source.subsection || '')
    )
    .map((source) => {
      const provision = source.description.split(/\r?\n/).slice(1).join(' ').trim();
      return provision
        ? `• ${provision} (दफा ३८(${source.subsection?.replace('उपदफा ', '')}); स्रोत खण्ड ${source.chunkId})`
        : '';
    })
    .filter(Boolean);

  return [
    'भ्रष्टाचार निवारण ऐन, २०५९ को दफा ३८(१) अनुसार राष्ट्रिय सतर्कता केन्द्रका कामहरू:',
    ...duties,
    'नोट: माथि स्पष्ट रूपमा पढ्न सकिने उपखण्डहरूको सार दिइएको हो। उपलब्ध extract मा दफा ३८(१)(ख) को शब्द अशुद्ध देखिएकाले त्यसलाई अनुमान गरेर उद्धृत गरिएको छैन।',
    additionalPowers.length > 0
      ? `सम्बन्धित थप अधिकार/व्यवस्था:\n${additionalPowers.join('\n')}`
      : '',
    `स्रोत: भ्रष्टाचार निवारण ऐन, २०५९, दफा ३८ (स्रोत खण्ड ${section38Sources
      .map((source) => source.chunkId)
      .filter(Boolean)
      .join(', ')}).`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

function buildProcedureBasedReply(
  message: string,
  proceduralSources: ProceduralKnowledgeSource[],
  legalSources: SuggestedLaw[]
): string {
  const normalizedQuestion = message.toLowerCase();
  const asksTamele = /तामेली|तामेलि|फर्छ्यौट|फर्छ्योट/.test(normalizedQuestion);
  const asksDirective = /सुझाव|निर्देशन|कारबाही|कारवाही|सुधार/.test(normalizedQuestion);
  const asksInvestigation =
    /छानबिन|छानविन|अनुसन्धान|जाँचबुझ|कसरी/.test(normalizedQuestion) ||
    (/प्रक्रिया|प्रक्रियागत/.test(normalizedQuestion) &&
      /उजुरी|केन्द्र|अख्तियार|छानबिन|छानविन|अनुसन्धान|भ्रष्टाचार निवारण ऐन/.test(normalizedQuestion));
  const sourceById = new Map(proceduralSources.map((source) => [source.id, source]));
  const sections: string[] = [];

  if (asksTamele) {
    const disposal = sourceById.get('disposal_and_archiving');
    const otherAgency = sourceById.get('other_agency_jurisdiction');
    const rules = [
      ...(disposal?.rules.slice(0, 2) || []),
      ...(otherAgency?.rules.slice(0, 2) || []),
    ];
    if (rules.length > 0) {
      sections.push(`तामेलीमा राख्ने अवस्था:\n${rules.map((rule) => `• ${rule}`).join('\n')}`);
    }
  }

  if (asksDirective) {
    const nature = sourceById.get('nature_and_severity');
    const action = sourceById.get('forward_for_action');
    const rules = [nature?.rules[0], ...(action?.rules.slice(0, 2) || [])].filter(
      (rule): rule is string => Boolean(rule)
    );
    if (rules.length > 0) {
      sections.push(`सुझाव/निर्देशन वा कारबाहीको अवस्था:\n${rules.map((rule) => `• ${rule}`).join('\n')}`);
    }
  }

  if (asksInvestigation) {
    const stageOrder = [
      'preliminary_examination',
      'request_documents',
      'request_opinion_response',
      'investigation_directive',
      'investigation_team',
      'forward_for_action',
    ];
    const steps = stageOrder.flatMap((id) => {
      const source = sourceById.get(id);
      const rule = source?.rules[0];
      return source && rule ? [`• ${source.title}: ${rule}`] : [];
    });
    if (steps.length > 0) {
      sections.push(`छानबिनको सामान्य प्रक्रिया:\n${steps.join('\n')}`);
    }
  }

  if (sections.length === 0) {
    sections.push(
      proceduralSources
        .flatMap((source) => source.rules.slice(0, 2).map((rule) => `• ${rule}`))
        .join('\n')
    );
  }

  const lawCitations = legalSources
    .filter((source) => source.verified)
    .slice(0, 3)
    .map(
      (source) =>
        `${source.name}${source.section ? `, ${source.section}` : ''}${source.chunkId ? ` (स्रोत खण्ड ${source.chunkId})` : ''}`
    );

  return [
    ...sections,
    lawCitations.length > 0 ? `सम्बन्धित ऐन:\n${lawCitations.join('\n')}` : '',
    'यो सामान्य प्रक्रियागत जानकारी हो; प्रत्येक उजुरीको तथ्य र अधिकारप्राप्त अधिकारी/समितिको निर्णयअनुसार प्रक्रिया फरक हुन सक्छ।',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function validateLegalCitation(
  reply: string,
  sources: SuggestedLaw[]
): boolean {
  const normalizedReply = reply.trim();
  if (!normalizedReply || sources.length === 0) return false;

  const normalizeDigits = (value: string) =>
    value.replace(/[०-९]/g, (digit) => '०१२३४५६७८९'.indexOf(digit).toString());
  const citedSections = [...normalizedReply.matchAll(
    /(?:दफा|नियम|धारा)\s*([०-९0-9]+)/g
  )].map((match) => normalizeDigits(match[1]));
  const sourceSections = sources
    .map((source) => source.section)
    .filter((section): section is string => Boolean(section))
    .map((section) => normalizeDigits(section.match(/[०-९0-9]+/)?.[0] || ''));

  if (
    citedSections.length > 0 &&
    !citedSections.some((section) => sourceSections.includes(section))
  ) {
    return false;
  }

  return sources.some((source) => {
    const hasName = normalizedReply.includes(source.name);
    const hasSection = Boolean(
      source.section && normalizedReply.includes(source.section)
    );
    const hasChunk = Boolean(
      source.chunkId && normalizedReply.includes(source.chunkId)
    );
    return hasName && (hasSection || hasChunk);
  });
}

function isUsableChatReply(
  reply: string,
  sources: SuggestedLaw[],
  intent: AiQueryIntent
): boolean {
  const normalizedReply = reply.trim();
  if (
    normalizedReply.length < 25 ||
    hasRepeatedPhrases(normalizedReply) ||
    /स्रोतको आधारमा मात्र उत्तर दिनुहोस्|प्रयोगकर्ताको प्रश्न\s*:|Central RAG बाट प्रमाणीकरण|प्रमाणित कानुनी स्रोत:\s*$|उत्तर:\s*$/i.test(
      normalizedReply
    )
  ) {
    return false;
  }
  if (sources.length === 0) return intent !== 'LEGAL_QUERY';
  if (intent === 'LEGAL_QUERY') {
    const hasComplaintAnalyticsLeak =
      /कुल उजुरी|काम बाँकी|चालु उजुरी|फर्छ्यौट भएका|शाखागत उजुरी|जिल्लागत उजुरी/.test(
        normalizedReply
      );
    return !hasComplaintAnalyticsLeak && validateLegalCitation(normalizedReply, sources);
  }
  return sources.some((source) =>
    normalizedReply.includes(source.name) ||
    Boolean(source.section && normalizedReply.includes(source.section)) ||
    Boolean(source.chunkId && normalizedReply.includes(source.chunkId))
  );
}

function hasRepeatedPhrases(reply: string): boolean {
  const words = reply.toLowerCase().split(/\s+/).filter(Boolean);
  const seen = new Map<string, number>();
  for (let index = 0; index <= words.length - 5; index++) {
    const phrase = words.slice(index, index + 5).join(' ');
    const occurrences = (seen.get(phrase) || 0) + 1;
    if (occurrences >= 2) return true;
    seen.set(phrase, occurrences);
  }
  return false;
}
