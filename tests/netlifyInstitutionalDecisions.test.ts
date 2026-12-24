import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  formatComplaintFromSheet,
  getFromGoogleSheets,
  setApiSessionToken,
} from '../src/services/sheetsApi';
import type { Complaint } from '../src/types/nvc';

const AUDIT_PATH = path.join(
  os.tmpdir(),
  `newujuri-institutional-retrieval-${process.pid}.jsonl`
);
process.env.NVC_AUDIT_PATH = AUDIT_PATH;
const { handler } = await import(
  '../netlify/functions/ai-institutional-decisions'
);

test.after(() => {
  fs.rmSync(AUDIT_PATH, { force: true });
});

test('Netlify institutional decisions function returns JSON match', async () => {
  const response = await handler({
    httpMethod: 'POST',
    body: JSON.stringify({
      query: {
        description:
          'कार्यालय प्रमुख र निर्माण व्यवसायीको मिलेमतोमा एउटै मात्र बोलपत्रदाता छनोट हुने गरी सार्वजनिक खरिद प्रक्रियामा अनियमितता गरेको।',
        accused: 'कार्यालय प्रमुख',
      },
      complaints: [
        {
          id: 'NVC-TEST-001',
          date: '2082-03-01',
          complainant: 'उजुरीकर्ता',
          accused: 'कार्यालय प्रमुख',
          description:
            'कार्यालय प्रमुख र निर्माण व्यवसायीको मिलेमतोमा बोलपत्रको स्पेसिफिकेशन तयार गरी एउटै बोलपत्रदाता छनोट गरेको।',
          shakha: 'खरिद तथा सम्पत्ति शाखा',
          mahashakha: 'प्रशासन महाशाखा',
          status: 'resolved',
          source: 'internal',
          committeeDecision: 'राय/प्रतिक्रिया माग गर्ने।',
          decision: 'छानबिन गर्न टोली गठन गर्ने।',
          decisionDate: '2082-05-10',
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

  assert.equal(response.statusCode, 200);
  assert.match(response.headers['Content-Type'], /application\/json/i);
  const parsed = JSON.parse(response.body) as {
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
  assert.ok(
    parsed.data?.matches?.some(
      (match) =>
        match.complaintId === 'NVC-TEST-001' &&
        match.finalDecision === 'छानबिन गर्न टोली गठन गर्ने।'
    )
  );
  assert.equal(fs.existsSync(AUDIT_PATH), false);
});

test('Netlify institutional decisions function rejects missing session', async () => {
  const response = await handler({
    httpMethod: 'POST',
    body: JSON.stringify({
      query: {
        description: 'सार्वजनिक खरिद प्रक्रियामा मिलेमतो भएको।',
      },
      user: {
        id: 'admin',
        username: 'admin',
        name: 'Admin',
        role: 'admin',
      },
    }),
  });

  assert.equal(response.statusCode, 401);
  const parsed = JSON.parse(response.body) as {
    success?: boolean;
    error?: { code?: string };
  };
  assert.equal(parsed.success, false);
  assert.equal(parsed.error?.code, 'SESSION_EXPIRED');
});

test('Netlify institutional function returns JSON for an invalid Sheets response', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('<html>login required</html>');
  try {
    const response = await handler({
      httpMethod: 'POST',
      body: JSON.stringify({
        query: {
          description: 'A valid complaint description.',
        },
        user: {
          id: 'admin',
          username: 'admin',
          name: 'Admin',
          role: 'admin',
          sessionToken: 'test-session-token',
        },
      }),
    });

    assert.equal(response.statusCode, 503);
    assert.match(response.headers['Content-Type'], /application\/json/i);
    const parsed = JSON.parse(response.body) as {
      success?: boolean;
      error?: { code?: string; requestId?: string };
    };
    assert.equal(parsed.success, false);
    assert.equal(parsed.error?.code, 'SOURCE_INVALID_RESPONSE');
    assert.ok(parsed.error?.requestId);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Netlify institutional function distinguishes a Sheets network failure', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new TypeError('sensitive request details');
  };
  try {
    const response = await handler({
      httpMethod: 'POST',
      body: JSON.stringify({
        query: {
          description: 'A valid complaint description.',
        },
        user: {
          id: 'admin',
          username: 'admin',
          name: 'Admin',
          role: 'admin',
          sessionToken: 'test-session-token',
        },
      }),
    });

    assert.equal(response.statusCode, 503);
    const parsed = JSON.parse(response.body) as {
      success?: boolean;
      error?: { code?: string; message?: string };
    };
    assert.equal(parsed.success, false);
    assert.equal(parsed.error?.code, 'SOURCE_NETWORK_ERROR');
    assert.match(parsed.error?.message || '', /जडान हुन सकेन/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test(
  'Netlify institutional function fetches a real decided complaint from Sheets',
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

    const response = await handler({
      httpMethod: 'POST',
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
    });

    assert.equal(response.statusCode, 200);
    const parsed = JSON.parse(response.body) as {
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
    assert.ok(match, `Netlify function did not retrieve ${decided.id}`);
    assert.equal(match.finalDecision, decided.decision || decided.finalDecision);
  }
);
