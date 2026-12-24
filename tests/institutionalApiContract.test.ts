import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ApiResponseError,
  parseApiResponse,
} from '../src/services/aiService';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('HTML login/error response is rejected before JSON parsing', async () => {
  const response = new Response('<!DOCTYPE html><html>Login</html>', {
    status: 200,
    headers: { 'Content-Type': 'text/html' },
  });
  await assert.rejects(
    parseApiResponse(response),
    /JSON/
  );
});

test('API error preserves the request ID for diagnostics', async () => {
  const response = new Response(
    JSON.stringify({
      success: false,
      data: null,
      error: {
        code: 'COMPLAINT_RETRIEVAL_FAILED',
        message: 'समान प्रकृतिका पुराना उजुरी खोज्न सकिएन।',
        requestId: 'request-test-123',
      },
    }),
    {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    }
  );

  await assert.rejects(parseApiResponse(response), (error: unknown) => {
    assert.ok(error instanceof ApiResponseError);
    assert.equal(error.requestId, 'request-test-123');
    assert.match(error.message, /request-test-123/);
    return true;
  });
});

async function waitForServer(url: string, timeoutMs = 30000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const resp = await fetch(url);
      if (resp.ok) return;
    } catch {
      // Server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('Server did not become ready');
}

test('Institutional decision API returns JSON contract, not HTML', async () => {
  const port = '3210';
  const child = spawn(
    process.execPath,
    ['--import', 'tsx', 'server.ts'],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        PORT: port,
        NODE_ENV: 'production',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  let stderr = '';
  child.stderr?.on('data', (chunk) => {
    stderr += chunk.toString();
  });

  try {
    await waitForServer(`http://127.0.0.1:${port}/api/health`);
    const resp = await fetch(`http://127.0.0.1:${port}/api/ai/institutional-decisions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: {
          description:
            'सार्वजनिक खरिद प्रक्रियामा मिलेमतो भएकोले छानबिन गरिपाउँ।',
          accused: 'कार्यालय प्रमुख',
        },
        complaints: [
          {
            id: 'NVC-TEST-001',
            date: '2082-03-01',
            complainant: 'उजुरीकर्ता',
            accused: 'कार्यालय प्रमुख',
            description:
              'सार्वजनिक खरिद प्रक्रियामा मिलेमतो र स्पेसिफिकेशन अनियमितता भएको।',
            shakha: 'खरिद तथा सम्पत्ति शाखा',
            mahashakha: 'प्रशासन महाशाखा',
            status: 'resolved',
            source: 'internal',
            decision: 'छानबिन गर्न टोली गठन गर्ने।',
          },
        ],
        user: {
          id: 'admin',
          username: 'admin',
          name: 'Admin',
          role: 'admin',
        },
      }),
    });

    const contentType = resp.headers.get('content-type') || '';
    const text = await resp.text();
    assert.match(contentType, /application\/json/i);
    assert.equal(text.trim().startsWith('<'), false);
    const parsed = JSON.parse(text) as {
      success?: boolean;
      data?: { matches?: Array<{ complaintId?: string }> };
      error?: unknown;
    };
    assert.equal(parsed.success, true);
    assert.equal(parsed.error, null);
    assert.ok(parsed.data?.matches?.some((match) => match.complaintId === 'NVC-TEST-001'));
  } finally {
    child.kill('SIGTERM');
    await new Promise((resolve) => setTimeout(resolve, 250));
    if (!child.killed && child.exitCode === null) {
      child.kill('SIGKILL');
    }
    assert.equal(stderr.includes('EADDRINUSE'), false, stderr);
  }
});
