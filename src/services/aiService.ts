import {
  buildActsPromptHint,
  normalizeDistrictName,
  suggestLawsFromText,
} from '../data/nepalData';
import type { AiAnalysisResult, Complaint } from '../types/nvc';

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

export async function analyzeComplaintWithAi(description: string): Promise<AiAnalysisResult> {
  const clean = description.trim();
  const localLaws = suggestLawsFromText(clean, 5);
  try {
    const actsHint = buildActsPromptHint(clean, 10);
    const resp = await fetch('/api/ai/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ description: clean, actsHint }),
    });
    if (!resp.ok) {
      return localRuleBasedAnalysis(clean);
    }
    const data = (await resp.json()) as Partial<AiAnalysisResult> & { success?: boolean };
    if (!data.success) {
      return localRuleBasedAnalysis(clean);
    }

    const mergedLaws = [...(data.suggestedLaws || [])];
    for (const law of localLaws) {
      if (!mergedLaws.some((m) => m.name === law.name) && mergedLaws.length < 5) {
        mergedLaws.push(law);
      }
    }

    return {
      priority: data.priority || 'मध्यम',
      classification: data.classification || 'अन्य',
      summary: data.summary || '',
      suggestedLaws: mergedLaws.slice(0, 5),
      committeeDecision: data.committeeDecision || '',
      investigationProcedure: data.investigationProcedure || '',
      source: 'gemini',
    };
  } catch {
    return localRuleBasedAnalysis(clean);
  }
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
    const data = (await resp.json()) as { success?: boolean; reply?: string; error?: string };
    if (resp.ok && data.success && data.reply) {
      return { reply: data.reply, ok: true };
    }
    return {
      reply: data.error || 'AI सहायक हाल उपलब्ध छैन।',
      ok: false,
    };
  } catch {
    return {
      reply: 'सर्भरसँग जडान हुन सकेन। कृपया पुनः प्रयास गर्नुहोस्।',
      ok: false,
    };
  }
}

export function buildComplaintsContextSummary(complaints: Complaint[]): string {
  const total = complaints.length;
  const pending = complaints.filter((c) => c.status === 'pending').length;
  const progress = complaints.filter((c) => c.status === 'progress').length;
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
