import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function createAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function alignInvestigationProcedure(committeeDecision: string, modelProcedure: string): string {
  const d = String(committeeDecision || '').trim();
  if (!d) return modelProcedure || '';
  const pairs: Array<{ re: RegExp; proc: string }> = [
    {
      re: /अख्तियार दुरुपयोग अनुसन्धान आयोगलाई सम्बोधन/i,
      proc: 'अख्तियार दुरुपयोग अनुसन्धान आयोगसँग समन्वय राख्दै केन्द्रलाई बोधार्थ अभिलेख गर्ने; थप आधार प्रमाण वा उजुरी प्राप्त भएपछि समितिमा पुनः प्रस्तुत गर्ने।',
    },
    {
      re: /अन्य निकायलाई सम्बोधन गरी केन्द्रलाई बोधार्थ.*सो निकायमा लेखी पठाउने/i,
      proc: 'सम्बोधित अन्य निकायमा आवश्यक छानविन तथा कारबाही गरी केन्द्रलाई जानकारी आउने गरी लेखी पठाउने; प्रतिवेदन प्राप्त भएपछि अभिलेख तथा अनुगमन गर्ने।',
    },
    {
      re: /उजुरीमा उल्लेखित व्यहोरा स्पष्ट नभएकोले.*तामेलीमा राख्ने/i,
      proc: 'उजुरीमा उल्लेखित व्यहोरा स्पष्ट नभएकोले तामेलीमा राखी थप स्पष्ट विवरण सहितको उजुरी प्राप्त भएपछि छानविन प्रक्रिया सञ्चालन गर्ने।',
    },
    {
      re: /उजुरीका सम्बन्धमा पछि थप आधार प्रमाण फेला परेमा.*तामेलीमा राख्ने/i,
      proc: 'थप आधार प्रमाण प्राप्त भएपछि सोही बमोजिम कारबाही हुने सम्भावनाका लागि उजुरीलाई तामेलीमा राखी नियमित अनुगमन गर्ने।',
    },
    {
      re: /छानविन गर्न टोली गठन गर्ने/i,
      proc: 'उजुरीमा उल्लेखित विषयमा छानविन गर्न समितिबाट टोली गठन गरी कार्यदिशा, समयसीमा र प्रतिवेदन ढाँचा तोकी अनुसन्धान अघि बढाउने।',
    },
    {
      re: /छानविन गरी राय सहितको प्रतिवेदन पठाउन लेखी पठाउने/i,
      proc: 'उजुरीमा उल्लेखित विषयमा छानविन गरी राय सहितको प्रतिवेदन तयार पारी सम्बन्धित निकाय वा केन्द्रमा पठाउने प्रकृया पूरा गर्ने।',
    },
    {
      re: /आवश्यक छानविन गरी कारबाही गर्न लेखी पठाउने/i,
      proc: 'आवश्यक छानविन सम्पन्न गरी निष्कर्षसहित कानुन बमोजिम कारबाही अघि बढाउने प्रक्रिया (प्रमाण सङ्कलन, तथ्य विश्लेषण, निर्णय) अगाडि बढाउने।',
    },
    {
      re: /आवश्यक छानविन तथा कारबाही गरी केन्द्रलाई जानकारी गराउन लेखी पठाउने/i,
      proc: 'छानविन तथा कारबाही गरी प्राप्त नतिजा र जानकारी केन्द्रमा पेश गर्न आवश्यक पत्राचार र प्रतिवेदन तयार गर्ने प्रकृया अघि बढाउने।',
    },
    {
      re: /सम्बद्ध विवरण कागजात सहित राय\/?प्रतिक्रिया माग गर्ने/i,
      proc: 'सम्बद्ध विवरण कागजात सहित राय/प्रतिक्रिया माग गरी छानविन अघि बढाउने।',
    },
    {
      re: /बुँदागत रुपमा राय प्रतिक्रिया माग गर्ने/i,
      proc: 'उजुरीमा उल्लेखित विषयमा बुँदागत रुपमा राय/प्रतिक्रिया माग गरी प्राप्त जवाफका आधारमा छानविन गर्ने।',
    },
  ];

  for (const pair of pairs) {
    if (pair.re.test(d)) return pair.proc;
  }
  return modelProcedure || '';
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'nvc-dashboard' });
  });

  app.post('/api/ai/analyze', async (req: Request, res: Response) => {
    try {
      const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      const actsHint = typeof req.body?.actsHint === 'string' ? req.body.actsHint.trim() : '';
      if (!description || description.length < 5) {
        res.status(400).json({ success: false, error: 'विश्लेषणका लागि उजुरीको विवरण आवश्यक छ।' });
        return;
      }

      const ai = createAiClient();
      if (!ai) {
        res.status(503).json({
          success: false,
          error: 'GEMINI_API_KEY कन्फिगर गरिएको छैन।',
        });
        return;
      }

      const prompt = `तपाईं राष्ट्रिय सतर्कता केन्द्र (नेपाल सरकार) को उजुरी विश्लेषण विशेषज्ञ हुनुहुन्छ। तल दिइएको उजुरीको विवरण पढेर नेपालको प्रचलित ऐन, नियम र कानूनहरूको आधारमा विश्लेषण गरी JSON ढाँचामा उत्तर दिनुहोस्:

1. priority: "उच्च", "मध्यम", वा "न्यून"
2. classification: उजुरीको वर्ग (जस्तै: भ्रष्टाचार, सार्वजनिक खरिद/ठेक्का, पूर्वाधार निर्माण, सेवा प्रवाह, कर्मचारी आचरण, नीति/निर्णय प्रक्रिया, अन्य)
3. summary: उजुरीको संक्षिप्त सारांश (नेपालीमा, २-३ वाक्य)
4. suggestedLaws: नेपालका विद्यमान ऐन, संहिता वा नियमावलीहरू र तिनका विशिष्ट दफा/नियम नम्बरसहित (कम्तीमा २, बढीमा ५ वटा)
5. committeeDecision: तलको सूचीमध्ये सबैभन्दा उपयुक्त एउटा मात्र निर्णय प्रस्ताव छानी जस्ताको तस्तै लेख्नुहोस्:
   - उजुरीमा उल्लेखित विषयमा बुँदागत रुपमा राय प्रतिक्रिया माग गर्ने।
   - सम्बद्ध विवरण कागजात सहित राय/प्रतिक्रिया माग गर्ने।
   - आवश्यक छानविन तथा कारबाही गरी केन्द्रलाई जानकारी गराउन लेखी पठाउने।
   - आवश्यक छानविन गरी कारबाही गर्न लेखी पठाउने।
   - उजुरीमा उल्लेखित विषयमा छानविन गरी राय सहितको प्रतिवेदन पठाउन लेखी पठाउने।
   - उजुरीमा उल्लेखित विषयमा छानविन गर्न टोली गठन गर्ने।
   - अख्तियार दुरुपयोग अनुसन्धान आयोगलाई सम्बोधन गरी केन्द्रलाई बोधार्थ दिइएकोमा सो आयोगबाट समेत छानविन भैरहेको हुनसक्ने भएकोले पछि थप आधार प्रमाण फेला परेमा वा थप उजुरी प्राप्त भएमा सोही बमोजिम हुने नै हुँदा हाल तामेलीमा राख्ने।
   - अन्य निकायलाई सम्बोधन गरी केन्द्रलाई बोधार्थ दिइएकोमा आवश्यक छानविन तथा कारबाही गरी केन्द्रलाई जानकारी गराउन सो निकायमा लेखी पठाउने।
   - उजुरीका सम्बन्धमा पछि थप आधार प्रमाण फेला परेमा सोही बमोजिम हुने नै हुँदा हाल उजुरीलाई तामेलीमा राख्ने।
   - उजुरीमा उल्लेखित व्यहोरा स्पष्ट नभएकोले पछि थप स्पष्ट व्यहोराको उजुरी प्राप्त हुन आएमा सोही बमोजिम हुने नै हुँदा हाल उजुरीलाई तामेलीमा राख्ने।
6. investigationProcedure: माथि छानिएको committeeDecision सँग पूर्ण मेल खाने चरणबद्ध छानविन प्रकृया।

${actsHint ? `सन्दर्भ ऐन सूची:\n${actsHint}\n` : ''}
उजुरीको विवरण:
${description}`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              priority: { type: Type.STRING },
              classification: { type: Type.STRING },
              summary: { type: Type.STRING },
              committeeDecision: { type: Type.STRING },
              investigationProcedure: { type: Type.STRING },
              suggestedLaws: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    section: { type: Type.STRING },
                    description: { type: Type.STRING },
                  },
                  required: ['name', 'section', 'description'],
                },
              },
            },
            required: [
              'priority',
              'classification',
              'summary',
              'committeeDecision',
              'investigationProcedure',
              'suggestedLaws',
            ],
          },
        },
      });

      const rawText = response.text || '{}';
      const parsed = JSON.parse(rawText) as {
        priority?: string;
        classification?: string;
        summary?: string;
        committeeDecision?: string;
        investigationProcedure?: string;
        suggestedLaws?: Array<{ name: string; section?: string; description?: string }>;
      };

      const committeeDecision = parsed.committeeDecision || '';
      const investigationProcedure = alignInvestigationProcedure(
        committeeDecision,
        parsed.investigationProcedure || ''
      );

      res.json({
        success: true,
        priority: parsed.priority || 'मध्यम',
        classification: parsed.classification || 'अन्य',
        summary: parsed.summary || '',
        committeeDecision,
        investigationProcedure,
        suggestedLaws: Array.isArray(parsed.suggestedLaws) ? parsed.suggestedLaws : [],
        source: 'gemini',
      });
    } catch (error) {
      console.error('AI analyze error:', error);
      res.status(500).json({
        success: false,
        error: 'AI विश्लेषण सेवामा त्रुटि देखियो।',
      });
    }
  });

  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    try {
      const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      const contextSummary =
        typeof req.body?.contextSummary === 'string' ? req.body.contextSummary.trim() : '';
      const history = Array.isArray(req.body?.history) ? req.body.history.slice(-6) : [];

      if (!message) {
        res.status(400).json({ success: false, error: 'सन्देश खाली छ।' });
        return;
      }

      const ai = createAiClient();
      if (!ai) {
        res.status(503).json({
          success: false,
          error: 'GEMINI_API_KEY कन्फिगर गरिएको छैन।',
        });
        return;
      }

      const conversationHistory = history
        .map((item: { role?: string; text?: string }) => {
          const speaker = item.role === 'user' ? 'प्रयोगकर्ता' : 'सहायक';
          return `${speaker}: ${String(item.text || '')}`;
        })
        .join('\n');

      const prompt = `${contextSummary ? `प्रणालीको हालको तथ्याङ्क सन्दर्भ:\n${contextSummary}\n\n` : ''}${
        conversationHistory ? `अघिल्लो संवाद:\n${conversationHistory}\n\n` : ''
      }प्रयोगकर्ताको प्रश्न: ${message}`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'तपाईं राष्ट्रिय सतर्कता केन्द्र (National Vigilance Centre, Nepal) को उजुरी व्यवस्थापन प्रणालीका लागि NVC AI सहायक हुनुहुन्छ। स्पष्ट, शिष्ट, र संक्षिप्त नेपाली (वा प्रयोगकर्ताले अंग्रेजीमा सोधे अंग्रेजी) मा उत्तर दिनुहोस्। तथ्याङ्क सोधिएमा दिइएको प्रणाली सन्दर्भमा आधारित सही संख्या मात्र बताउनुहोस्। अनावश्यक अनुमान नगर्नुहोस्।',
        },
      });

      res.json({
        success: true,
        reply: response.text || 'माफ गर्नुहोस्, हाल उत्तर तयार गर्न सकिएन।',
      });
    } catch (error) {
      console.error('AI chat error:', error);
      res.status(500).json({
        success: false,
        error: 'AI सहायकसँग जडान हुन सकेन।',
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NVC Dashboard server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
