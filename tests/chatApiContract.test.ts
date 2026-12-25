import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chatWithNvcAssistant } from '../src/services/aiService';
import { chatWithOllama } from '../src/services/ollamaService';
import type { SuggestedLaw } from '../src/types/nvc';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function waitForServer(url: string, timeoutMs = 30000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('Server did not become ready');
}

test('chat API answers with verified Central RAG sources when Ollama is unavailable', async () => {
  const port = '3211';
  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: port,
      NODE_ENV: 'production',
      OLLAMA_BASE_URL: 'http://127.0.0.1:1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr?.on('data', (chunk) => {
    stderr += chunk.toString();
  });

  try {
    await waitForServer(`http://127.0.0.1:${port}/api/health`);
    const ask = async (message: string) => {
      const response = await fetch(`http://127.0.0.1:${port}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, contextSummary: '', history: [] }),
      });
      return {
        response,
        result: (await response.json()) as {
          success?: boolean;
          reply?: string;
          model?: string;
          retrievedSources?: Array<{
            name?: string;
            section?: string;
            subsection?: string;
            verified?: boolean;
            chunkId?: string;
          }>;
          retrievedProcedures?: Array<{ id?: string }>;
        },
      };
    };

    const procurement = await ask(
      'सार्वजनिक खरिद प्रक्रियामा मिलेमतो भएमा कुन कानुनी व्यवस्था लागू हुन्छ?'
    );
    assert.equal(procurement.response.status, 200);
    assert.equal(procurement.result.success, true);
    assert.equal(procurement.result.model, 'verified-local-rag');
    assert.match(procurement.result.reply || '', /सार्वजनिक खरिद ऐन/);
    assert.ok(
      procurement.result.retrievedSources?.some(
        (source) => source.verified && source.chunkId && source.name?.includes('सार्वजनिक खरिद')
      )
    );
    assert.equal(procurement.result.retrievedProcedures?.length, 0);

    const corruptionProcess = await ask(
      'भ्रष्टाचार निवारण ऐन अनुसार छानविनको प्रक्रिया के हो?'
    );
    assert.equal(corruptionProcess.response.status, 200);
    assert.equal(corruptionProcess.result.model, 'verified-procedure-rag');
    assert.match(corruptionProcess.result.reply || '', /प्रारम्भिक अध्ययन|प्रारम्भिक छानबिन/);
    assert.match(corruptionProcess.result.reply || '', /भ्रष्टाचार निवारण ऐन/);
    assert.match(corruptionProcess.result.reply || '', /नियम ५/);
    assert.ok(
      corruptionProcess.result.retrievedSources?.some(
        (source) =>
          source.verified &&
          source.name?.includes('भ्रष्टाचार निवारण ऐन') &&
          source.section === 'दफा ३८'
      )
    );
    assert.doesNotMatch(corruptionProcess.result.reply || '', /सुशासन \(व्यवस्थापन/);

    const disposition = await ask('तामेली वा सुझाव/निर्देशन निर्णय कहिले गरिन्छ?');
    assert.equal(disposition.response.status, 200);
    assert.equal(disposition.result.model, 'verified-procedure-rag');
    assert.match(disposition.result.reply || '', /तामेलीमा राख्ने अवस्था/);
    assert.match(disposition.result.reply || '', /सुझाव\/निर्देशन वा कारबाहीको अवस्था/);
    assert.match(disposition.result.reply || '', /निर्देशिका, २०६८/);
    assert.match(disposition.result.reply || '', /सत्य–तथ्यमा आधारित नदेखिएमा/);
    assert.match(disposition.result.reply || '', /विषयवस्तुको गाम्भीर्यता/);
    assert.doesNotMatch(disposition.result.reply || '', /सुशासन \(व्यवस्थापन/);

    const nvcMandate = await ask('सतर्कता केन्द्रको काम के के हुन?');
    assert.equal(nvcMandate.response.status, 200);
    assert.equal(nvcMandate.result.model, 'verified-legal-rag');
    assert.match(nvcMandate.result.reply || '', /दफा ३८\(१\)/);
    assert.match(nvcMandate.result.reply || '', /सम्पत्ति विवरण र आयको अनुगमन/);
    assert.match(nvcMandate.result.reply || '', /उजुरी पेटिका/);
    assert.match(nvcMandate.result.reply || '', /प्राविधिक परीक्षण/);
    assert.doesNotMatch(nvcMandate.result.reply || '', /निर्मान|छिन्द/);
    assert.doesNotMatch(nvcMandate.result.reply || '', /सतकन/);
    assert.match(nvcMandate.result.reply || '', /दफा ३८\(१\)\(ख\) को शब्द अशुद्ध/);
    assert.ok(
      nvcMandate.result.retrievedSources?.some(
        (source) =>
          source.verified &&
          source.name?.includes('भ्रष्टाचार निवारण ऐन') &&
          source.section === 'दफा ३८' &&
          source.subsection === 'उपदफा १'
      )
    );
  } finally {
    child.kill('SIGTERM');
    await new Promise((resolve) => setTimeout(resolve, 250));
    if (!child.killed && child.exitCode === null) {
      child.kill('SIGKILL');
    }
    assert.equal(stderr.includes('EADDRINUSE'), false, stderr);
  }
});

test('chat widget displays a JSON API error instead of masking it as a connection failure', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({ success: false, error: 'स्थानीय AI सहायक हाल उपलब्ध छैन।' }),
      { status: 503, headers: { 'Content-Type': 'application/json' } }
    );

  try {
    const result = await chatWithNvcAssistant('प्रश्न', '', []);
    assert.equal(result.ok, false);
    assert.equal(result.reply, 'स्थानीय AI सहायक हाल उपलब्ध छैन।');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('chat API falls back to verified sources when Ollama generation fails', async () => {
  const originalFetch = globalThis.fetch;
  const originalModel = process.env.LOCAL_LLM_MODEL;
  process.env.LOCAL_LLM_MODEL = 'missing-model';
  let requestedModel = '';
  globalThis.fetch = async (input, init) => {
    if (String(input).endsWith('/api/tags')) {
      return new Response(JSON.stringify({ models: [{ name: 'available-model' }] }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }
    requestedModel = JSON.parse(String(init?.body)).model;
    return new Response('generation failed', { status: 503 });
  };

  const verifiedSource: SuggestedLaw = {
    name: 'सार्वजनिक खरिद ऐन, २०६३',
    section: 'दफा ४',
    description: 'खरिद कार्यको विवरण तयार गर्नुपर्ने कानुनी व्यवस्था।',
    verified: true,
    chunkId: 'test-legal-chunk',
  };

  try {
    const result = await chatWithOllama(
      'सार्वजनिक खरिद ऐनको दफा ४ के हो?',
      '',
      [],
      [verifiedSource]
    );
    assert.equal(requestedModel, 'available-model');
    assert.equal(result.ok, true);
    assert.equal(result.model, 'verified-local-rag');
    assert.match(result.reply, /सार्वजनिक खरिद ऐन, २०६३/);
    assert.match(result.reply, /स्रोत खण्ड test-legal-chunk/);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalModel === undefined) {
      delete process.env.LOCAL_LLM_MODEL;
    } else {
      process.env.LOCAL_LLM_MODEL = originalModel;
    }
  }
});

test('chat API rejects a repetitive model answer even when it contains a citation', async () => {
  const originalFetch = globalThis.fetch;
  const originalModel = process.env.LOCAL_LLM_MODEL;
  process.env.LOCAL_LLM_MODEL = 'available-model';
  globalThis.fetch = async (input) => {
    if (String(input).endsWith('/api/tags')) {
      return new Response(JSON.stringify({ models: [{ name: 'available-model' }] }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(
      JSON.stringify({
        response:
          'निर्मान बारे अधिकार बारे छिन्द र निर्मान बारे अधिकार बारे छिन्द र निर्मान बारे अधिकार बारे छिन्द। सार्वजनिक खरिद ऐन, २०६३ दफा ४।',
      }),
      { headers: { 'Content-Type': 'application/json' } }
    );
  };

  try {
    const result = await chatWithOllama(
      'सार्वजनिक खरिद ऐनको दफा ४ के हो?',
      '',
      [],
      [
        {
          name: 'सार्वजनिक खरिद ऐन, २०६३',
          section: 'दफा ४',
          description: 'मालसामान तथा निर्माण कार्यको विवरण तयार गर्नुपर्ने।',
          verified: true,
          chunkId: 'test-legal-chunk',
        },
      ]
    );
    assert.equal(result.model, 'verified-local-rag');
    assert.doesNotMatch(result.reply, /निर्मान|छिन्द/);
    assert.match(result.reply, /मालसामान तथा निर्माण कार्यको विवरण/);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalModel === undefined) {
      delete process.env.LOCAL_LLM_MODEL;
    } else {
      process.env.LOCAL_LLM_MODEL = originalModel;
    }
  }
});
