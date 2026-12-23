import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  formatComplaintFromSheet,
  getFromGoogleSheets,
  setApiSessionToken,
} from '../src/services/sheetsApi';
import type { Complaint } from '../src/types/nvc';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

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

test(
  'Server proxy retrieves real decided complaint without browser complaint array',
  {
    skip:
      !process.env.NVC_TEST_USERNAME ||
      !process.env.NVC_TEST_PASSWORD,
  },
  async () => {
    const auth = await getFromGoogleSheets<unknown>('authenticateUser', {
      username: process.env.NVC_TEST_USERNAME,
      password: process.env.NVC_TEST_PASSWORD,
      expectedRole: 'admin',
    });
    assert.equal(auth.success, true, auth.message);
    assert.ok(auth.sessionToken);
    setApiSessionToken(auth.sessionToken);

    const sheetResponse = await getFromGoogleSheets<Record<string, unknown>[]>(
      'getComplaints'
    );
    assert.equal(sheetResponse.success, true, sheetResponse.message);
    const complaints = (sheetResponse.data || [])
      .map(formatComplaintFromSheet)
      .filter((complaint): complaint is Complaint => Boolean(complaint));
    const decided = complaints.find(
      (complaint) =>
        Boolean(complaint.description) &&
        Boolean(complaint.decision || complaint.finalDecision)
    );
    assert.ok(decided, 'No decided complaint row found');

    const port = '3211';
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
      const resp = await fetch(
        `http://127.0.0.1:${port}/api/ai/institutional-decisions`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: {
              description: decided.description,
              accused: decided.accused,
              ministry: decided.ministry,
              district: decided.district,
              location: decided.location,
              complaintDate: decided.date,
            },
            user: {
              id: 'admin',
              username: 'admin',
              name: 'Admin',
              role: 'admin',
              sessionToken: auth.sessionToken,
            },
          }),
        }
      );

      const contentType = resp.headers.get('content-type') || '';
      const text = await resp.text();
      assert.match(contentType, /application\/json/i);
      assert.equal(text.trim().startsWith('<'), false);
      const parsed = JSON.parse(text) as {
        success?: boolean;
        data?: {
          matches?: Array<{
            complaintId?: string;
            finalDecision?: string;
          }>;
        };
        error?: unknown;
      };
      assert.equal(parsed.success, true);
      assert.equal(parsed.error, null);
      const match = parsed.data?.matches?.find(
        (item) => item.complaintId === decided.id
      );
      assert.ok(match, `Server proxy did not retrieve ${decided.id}`);
      assert.equal(match.finalDecision, decided.decision || decided.finalDecision);
    } finally {
      child.kill('SIGTERM');
      await new Promise((resolve) => setTimeout(resolve, 250));
      if (!child.killed && child.exitCode === null) {
        child.kill('SIGKILL');
      }
      assert.equal(stderr.includes('EADDRINUSE'), false, stderr);
    }
  }
);
