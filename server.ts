import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  analyzeComplaintWithCentralRag,
  createDecisionSuggestion,
  createDetailedLegalAnalysis,
  getCentralRagStats,
  retrieveLegalKnowledge,
  submitQualityFeedback,
  validateAiSourceConsistency,
  type FeedbackRating,
} from './src/services/centralRag';
import { analyzeInstitutionalDecisions } from './src/services/institutionalDecision';
import { formatComplaintFromSheet } from './src/services/sheetsApi';
import type { Complaint } from './src/types/nvc';
import { chatWithOllama, checkOllamaStatus, enhanceAnalysisWithOllama } from './src/services/ollamaService';
import {
  getLegalTextAuditReport,
  resolveLegalPdf,
  submitLegalTextVerification,
  type VerificationStatus,
} from './src/services/legalVerification';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const SHEETS_WEB_APP_URL =
  process.env.VITE_GOOGLE_SHEETS_URL?.trim() ||
  'https://script.google.com/macros/s/AKfycbwhTvlnGTDa2YzZjDw6U7z1KJyIZ3BvmY7j-7LCZmDqw_lSGDyhTFGFRzKG3_Fu1fCWRg/exec';
const SHEETS_API_KEY =
  process.env.GOOGLE_SHEETS_API_KEY?.trim() || 'nvc2026secretkey';

async function fetchOfficialComplaints(sessionToken: string): Promise<Complaint[]> {
  const url = new URL(SHEETS_WEB_APP_URL);
  url.searchParams.set('action', 'getComplaints');
  url.searchParams.set('apiKey', SHEETS_API_KEY);
  url.searchParams.set('authToken', sessionToken);
  url.searchParams.set('t', String(Date.now()));

  const resp = await fetch(url, {
    method: 'GET',
    cache: 'no-store',
  });
  const text = await resp.text();
  const trimmed = text.trim();
  if (!resp.ok) {
    throw new Error(`Google Sheets HTTP ${resp.status}`);
  }
  if (!trimmed || trimmed.startsWith('<')) {
    throw new Error('Google Sheets returned HTML or an empty response');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error('Google Sheets returned invalid JSON');
  }

  const rawRows =
    Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { data?: unknown }).data)
        ? (parsed as { data: unknown[] }).data
        : null;
  if (!rawRows) {
    throw new Error('Google Sheets complaint response has no data array');
  }

  return rawRows
    .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object')
    .map(formatComplaintFromSheet)
    .filter((complaint): complaint is Complaint => Boolean(complaint));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Warm up local legal RAG index at startup
  try {
    const ragStats = getCentralRagStats();
    console.log('Central Legal RAG initialized:', ragStats);
  } catch (err) {
    console.warn('Local Legal RAG warmup warning:', err);
  }

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'nvc-dashboard' });
  });

  app.get('/api/ai/health', async (_req: Request, res: Response) => {
    try {
      const ollama = await checkOllamaStatus();
      const rag = getCentralRagStats();
      res.json({ ok: true, ollama, rag });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'AI health check failed',
      });
    }
  });

  app.post('/api/ai/analyze', async (req: Request, res: Response) => {
    try {
      const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      const ministry = typeof req.body?.ministry === 'string' ? req.body.ministry.trim() : undefined;
      const district = typeof req.body?.district === 'string' ? req.body.district.trim() : undefined;
      const location = typeof req.body?.location === 'string' ? req.body.location.trim() : undefined;
      const accused = typeof req.body?.accused === 'string' ? req.body.accused.trim() : undefined;

      if (!description || description.length < 5) {
        res.status(400).json({ success: false, error: 'विश्लेषणका लागि उजुरीको विवरण आवश्यक छ।' });
        return;
      }

      const ragResult = analyzeComplaintWithCentralRag({
        description,
        ministry,
        district,
        location,
        accused,
        complaintDate:
          typeof req.body?.complaintDate === 'string'
            ? req.body.complaintDate.trim() || undefined
            : undefined,
        currentDate:
          typeof req.body?.currentDate === 'string'
            ? req.body.currentDate.trim() || undefined
            : undefined,
      });

      const finalResult = await enhanceAnalysisWithOllama(
        { description, ministry, district, location, accused },
        ragResult
      );

      res.json({
        success: true,
        ...finalResult,
        centralRag: ragResult.centralRag,
      });
    } catch (error) {
      console.error('Local AI analyze error:', error);
      res.status(500).json({
        success: false,
        error: 'स्थानीय AI कानूनी विश्लेषण सेवामा त्रुटि देखियो।',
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

      const complaintDate =
        typeof req.body?.complaintDate === 'string'
          ? req.body.complaintDate.trim() || undefined
          : undefined;
      const currentDate =
        typeof req.body?.currentDate === 'string'
          ? req.body.currentDate.trim() || undefined
          : undefined;
      const ragResult = retrieveLegalKnowledge(message, { complaintDate, currentDate });
      const result = await chatWithOllama(
        message,
        contextSummary,
        history,
        ragResult.suggestedLaws
      );
      if (!result.ok) {
        res.status(503).json({
          success: false,
          error: result.error || 'स्थानीय Ollama सहायक हाल उपलब्ध छैन।',
        });
        return;
      }

      res.json({
        success: true,
        reply: result.reply,
        model: result.model,
        retrievedSources: ragResult.suggestedLaws,
        centralRag: ragResult.centralRag,
      });
    } catch (error) {
      console.error('Local AI chat error:', error);
      res.status(500).json({
        success: false,
        error: 'स्थानीय AI सहायकसँग जडान हुन सकेन।',
      });
    }
  });

  app.post('/api/ai/suggest', (req: Request, res: Response) => {
    try {
      const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      if (!description || description.length < 5) {
        res.status(400).json({ success: false, error: 'निर्णय सुझावका लागि उजुरी विवरण आवश्यक छ।' });
        return;
      }

      const result = createDecisionSuggestion({
        description,
        ministry:
          typeof req.body?.ministry === 'string' ? req.body.ministry.trim() || undefined : undefined,
        district:
          typeof req.body?.district === 'string' ? req.body.district.trim() || undefined : undefined,
        location:
          typeof req.body?.location === 'string' ? req.body.location.trim() || undefined : undefined,
        accused:
          typeof req.body?.accused === 'string' ? req.body.accused.trim() || undefined : undefined,
        complaintDate:
          typeof req.body?.complaintDate === 'string'
            ? req.body.complaintDate.trim() || undefined
            : undefined,
        currentDate:
          typeof req.body?.currentDate === 'string'
            ? req.body.currentDate.trim() || undefined
            : undefined,
      });
      res.json({ success: true, ...result });
    } catch (error) {
      console.error('AI decision suggestion error:', error);
      res.status(500).json({
        success: false,
        error: 'कानुनी तथा निर्णय सुझाव सेवामा त्रुटि देखियो।',
      });
    }
  });

  app.post('/api/ai/legal-analysis', (req: Request, res: Response) => {
    try {
      const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      if (!description || description.length < 5) {
        res.status(400).json({ success: false, error: 'कानुनी विश्लेषणका लागि उजुरी विवरण आवश्यक छ।' });
        return;
      }

      const result = createDetailedLegalAnalysis({
        description,
        ministry:
          typeof req.body?.ministry === 'string' ? req.body.ministry.trim() || undefined : undefined,
        district:
          typeof req.body?.district === 'string' ? req.body.district.trim() || undefined : undefined,
        location:
          typeof req.body?.location === 'string' ? req.body.location.trim() || undefined : undefined,
        accused:
          typeof req.body?.accused === 'string' ? req.body.accused.trim() || undefined : undefined,
        complaintDate:
          typeof req.body?.complaintDate === 'string'
            ? req.body.complaintDate.trim() || undefined
            : undefined,
        currentDate:
          typeof req.body?.currentDate === 'string'
            ? req.body.currentDate.trim() || undefined
            : undefined,
      });
      res.json({ success: true, ...result });
    } catch (error) {
      console.error('AI legal analysis error:', error);
      res.status(500).json({
        success: false,
        error: 'विस्तृत कानुनी विश्लेषण सेवामा त्रुटि देखियो।',
      });
    }
  });

  app.post('/api/ai/qa', (req: Request, res: Response) => {
    try {
      const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      if (!description || description.length < 5) {
        res.status(400).json({ success: false, error: 'QA परीक्षणका लागि प्रश्न आवश्यक छ।' });
        return;
      }

      const result = validateAiSourceConsistency({
        description,
        complaintDate:
          typeof req.body?.complaintDate === 'string'
            ? req.body.complaintDate.trim() || undefined
            : undefined,
        currentDate:
          typeof req.body?.currentDate === 'string'
            ? req.body.currentDate.trim() || undefined
            : undefined,
      });

      res.json({ success: true, qa: result });
    } catch (error) {
      console.error('AI source QA error:', error);
      res.status(500).json({
        success: false,
        error: 'AI स्रोत QA परीक्षणमा त्रुटि देखियो।',
      });

    }
  });

  app.post('/api/ai/institutional-decisions', async (req: Request, res: Response) => {
    const requestId = crypto.randomUUID();
    try {
      const query = req.body?.query;
      const complaints = req.body?.complaints;
      const user = req.body?.user;
      const description =
        typeof query?.description === 'string' ? query.description.trim() : '';
      if (!description || description.length < 5) {
        res.status(400).json({
          success: false,
          data: null,
          error: {
            code: 'INVALID_QUERY',
            message: 'उजुरी विवरण आवश्यक छ।',
            requestId,
          },
        });
        return;
      }
      if (!user || typeof user.username !== 'string') {
        res.status(400).json({
          success: false,
          data: null,
          error: {
            code: 'INVALID_RETRIEVAL_CONTEXT',
            message: 'पहुँच र अभिलेख जानकारी आवश्यक छ।',
            requestId,
          },
        });
        return;
      }

      let complaintRecords: Complaint[];
      if (Array.isArray(complaints) && complaints.length > 0) {
        complaintRecords = complaints;
      } else {
        const sessionToken =
          typeof user.sessionToken === 'string' ? user.sessionToken.trim() : '';
        if (!sessionToken) {
          res.status(401).json({
            success: false,
            data: null,
            error: {
              code: 'SESSION_EXPIRED',
              message: 'प्रमाणीकरण सत्र समाप्त भएको छ। पुनः लगइन गर्नुहोस्।',
              requestId,
            },
          });
          return;
        }
        complaintRecords = await fetchOfficialComplaints(sessionToken);
      }

      const analysis = analyzeInstitutionalDecisions(
        {
          description,
          accused: typeof query.accused === 'string' ? query.accused.trim() : undefined,
          ministry: typeof query.ministry === 'string' ? query.ministry.trim() : undefined,
          district: typeof query.district === 'string' ? query.district.trim() : undefined,
          location: typeof query.location === 'string' ? query.location.trim() : undefined,
          complaintDate:
            typeof query.complaintDate === 'string'
              ? query.complaintDate.trim() || undefined
              : undefined,
        },
        complaintRecords,
        user
      );
      res.json({ success: true, data: analysis, error: null });
    } catch (error) {
      console.error(
        `[institutional-decisions][${requestId}] retrieval failed`,
        error
      );
      res.status(500).json({
        success: false,
        data: null,
        error: {
          code: 'COMPLAINT_RETRIEVAL_FAILED',
          message: 'समान प्रकृतिका पुराना उजुरी खोज्न सकिएन।',
          requestId,
        },
      });
    }
  });

  app.post('/api/ai/feedback', (req: Request, res: Response) => {
    try {
      const validRatings: FeedbackRating[] = [
        'सही',
        'आंशिक रूपमा सही',
        'सुधार आवश्यक',
        'गलत कानुनी स्रोत',
        'थप प्रमाण आवश्यक',
      ];
      const rating = req.body?.rating;
      if (!validRatings.includes(rating)) {
        res.status(400).json({ success: false, error: 'मान्य समीक्षा मूल्याङ्कन आवश्यक छ।' });
        return;
      }

      const record = submitQualityFeedback({
        analysisId:
          typeof req.body?.analysisId === 'string' ? req.body.analysisId.trim() : undefined,
        reviewedBy:
          typeof req.body?.reviewedBy === 'string' ? req.body.reviewedBy.trim() : '',
        rating,
        notes: typeof req.body?.notes === 'string' ? req.body.notes.trim() : undefined,
        chunkIds: Array.isArray(req.body?.chunkIds)
          ? req.body.chunkIds.filter((id: unknown): id is string => typeof id === 'string')
          : undefined,
        issueType:
          typeof req.body?.issueType === 'string' ? req.body.issueType.trim() : undefined,
      });

      res.status(201).json({ success: true, feedback: record });
    } catch (error) {
      console.error('AI feedback error:', error);
      res.status(400).json({
        success: false,
        error: error instanceof Error ? error.message : 'समीक्षा Feedback सुरक्षित हुन सकेन।',
      });
    }
  });

  app.get('/api/legal-verification/audit', (_req: Request, res: Response) => {
    try {
      res.json({ success: true, report: getLegalTextAuditReport() });
    } catch (error) {
      res.status(404).json({
        success: false,
        error: error instanceof Error ? error.message : 'Audit report unavailable',
      });
    }
  });

  app.get('/api/legal-verification/pdf/:actName', (req: Request, res: Response) => {
    try {
      res.sendFile(resolveLegalPdf(req.params.actName));
    } catch (error) {
      res.status(404).json({
        success: false,
        error: error instanceof Error ? error.message : 'Original PDF unavailable',
      });
    }
  });

  app.post('/api/legal-verification/verify', (req: Request, res: Response) => {
    try {
      const status = req.body?.status as VerificationStatus;
      if (status !== 'verified' && status !== 'rejected') {
        res.status(400).json({ success: false, error: 'Invalid verification status' });
        return;
      }
      const record = submitLegalTextVerification({
        chunkId: typeof req.body?.chunkId === 'string' ? req.body.chunkId.trim() : '',
        actName: typeof req.body?.actName === 'string' ? req.body.actName.trim() : '',
        sectionNumber:
          typeof req.body?.sectionNumber === 'string'
            ? req.body.sectionNumber.trim()
            : undefined,
        status,
        reviewer: typeof req.body?.reviewer === 'string' ? req.body.reviewer.trim() : '',
        sourceMatch: req.body?.sourceMatch === true,
        correctedText:
          typeof req.body?.correctedText === 'string'
            ? req.body.correctedText.trim()
            : undefined,
        notes: typeof req.body?.notes === 'string' ? req.body.notes.trim() : undefined,
      });
      res.status(201).json({ success: true, verification: record });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: error instanceof Error ? error.message : 'Verification failed',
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
