import type { AiAnalysisResult, SuggestedLaw } from '../types/nvc';
import type { ComplaintAnalysisInput } from './legalRag';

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
        : configuredModel || availableModels[0] || null;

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

  const verifiedLawsText =
    ragResult.suggestedLaws.length > 0
      ? ragResult.suggestedLaws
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
  retrievedSources: SuggestedLaw[] = []
): Promise<{ reply: string; model?: string; ok: boolean; error?: string }> {
  const status = await checkOllamaStatus();
  if (!status.available || !status.activeModel) {
    return {
      ok: false,
      reply: '',
      error: `स्थानीय Ollama सेवा उपलब्ध छैन (${status.error || 'model not found'})। कृपया Ollama सञ्चालन गर्नुहोस्।`,
    };
  }

  const historyText = history
    .slice(-6)
    .map((h) => `${h.role === 'user' ? 'प्रयोगकर्ता' : 'सहायक'}: ${h.text}`)
    .join('\n');
  const sourceText = retrievedSources
    .slice(0, 5)
    .map(
      (source, index) =>
        `${index + 1}. ${source.name}${source.section ? ` (${source.section})` : ''} [chunk:${source.chunkId || 'unknown'}] — ${source.description}`
    )
    .join('\n');

  const prompt = `तपाईं राष्ट्रिय सतर्कता केन्द्र (National Vigilance Centre, Nepal) को उजुरी व्यवस्थापन प्रणालीका लागि स्थानीय AI सहायक हुनुहुन्छ। स्पष्ट, शिष्ट र संक्षिप्त नेपालीमा उत्तर दिनुहोस्। दिइएको तथ्याङ्कबाहेक अनुमान नगर्नुहोस्।
${contextSummary ? `\nप्रणाली तथ्याङ्क सन्दर्भ:\n${contextSummary}\n` : ''}
${historyText ? `\nअघिल्लो संवाद:\n${historyText}\n` : ''}
${sourceText ? `\nCentral RAG बाट प्रमाणीकरण भएका कानुनी स्रोत:\n${sourceText}\nस्रोतको आधारमा मात्र उत्तर दिनुहोस् र स्रोतको नाम/दफा तथा chunk ID उल्लेख गर्नुहोस्।\n` : ''}
प्रयोगकर्ताको प्रश्न: ${message}
उत्तर:`;

  try {
    const reply = await callOllamaGenerate(status.activeModel, prompt, false);
    return {
      ok: true,
      reply: reply || 'माफ गर्नुहोस्, हाल उत्तर तयार गर्न सकिएन।',
      model: status.activeModel,
    };
  } catch (err) {
    return {
      ok: false,
      reply: '',
      error: err instanceof Error ? err.message : 'Ollama chat failed',
    };
  }
}
