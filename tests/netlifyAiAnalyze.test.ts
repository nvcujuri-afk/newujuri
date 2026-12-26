import test from 'node:test';
import assert from 'node:assert/strict';
import { handler } from '../netlify/functions/ai-analyze';

test('Netlify AI analyze function returns a JSON analysis', async () => {
  const response = await handler({
    httpMethod: 'POST',
    body: JSON.stringify({
      description:
        'कार्यालय प्रमुख र निर्माण व्यवसायीको मिलेमतोमा एउटै मात्र बोलपत्रदाता छनोट हुने गरी सार्वजनिक खरिद प्रक्रियामा अनियमितता गरेको।',
      accused: 'कार्यालय प्रमुख र निर्माण व्यवसायी',
      complaintDate: '2082-12-10',
    }),
  });

  assert.equal(response.statusCode, 200);
  assert.match(response.headers['Content-Type'], /application\/json/i);
  const parsed = JSON.parse(response.body) as {
    success?: boolean;
    classification?: string;
    suggestedLaws?: Array<{ name?: string; chunkId?: string }>;
    centralRag?: { engine?: string };
  };
  assert.equal(parsed.success, true);
  assert.ok(parsed.classification);
  assert.ok(parsed.suggestedLaws?.length);
  assert.ok(parsed.suggestedLaws?.every((law) => Boolean(law.chunkId)));
  assert.equal(parsed.centralRag?.engine, 'nvc-central-rag');
});

test('Netlify AI analyze function rejects invalid JSON input', async () => {
  const response = await handler({
    httpMethod: 'POST',
    body: JSON.stringify({ description: 'छोटो' }),
  });

  assert.equal(response.statusCode, 400);
  const parsed = JSON.parse(response.body) as {
    success?: boolean;
    error?: { code?: string };
  };
  assert.equal(parsed.success, false);
  assert.equal(parsed.error?.code, 'INVALID_DESCRIPTION');
});

test('Netlify AI analyze function returns source-safe fallback JSON', async () => {
  const previous = process.env.NVC_LEGAL_DATA_DIR;
  process.env.NVC_LEGAL_DATA_DIR = '/definitely/missing/nvc/legal-data';
  try {
    const { handler } = await import('../netlify/functions/ai-analyze');
    const response = await handler({
      httpMethod: 'POST',
      body: JSON.stringify({
        description: 'परीक्षण उजुरी विवरण पर्याप्त लामो छ भन्ने अवस्था',
      }),
    });
    assert.equal(response.statusCode, 200);
    const parsed = JSON.parse(response.body) as {
      success?: boolean;
      source?: string;
      suggestedLaws?: unknown[];
    };
    assert.equal(parsed.success, true);
    assert.ok(['fallback', 'ollama-rag', 'local-rag'].includes(parsed.source || ''));
  } finally {
    if (previous === undefined) delete process.env.NVC_LEGAL_DATA_DIR;
    else process.env.NVC_LEGAL_DATA_DIR = previous;
  }
});
