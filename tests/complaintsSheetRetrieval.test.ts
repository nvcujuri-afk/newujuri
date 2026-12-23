import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatComplaintFromSheet,
  getFromGoogleSheets,
  setApiSessionToken,
} from '../src/services/sheetsApi';
import { analyzeInstitutionalDecisions } from '../src/services/institutionalDecision';
import type { Complaint, User } from '../src/types/nvc';

test(
  'Real Complaints Sheet decision row is retrieved by institutional search',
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

    const response = await getFromGoogleSheets<Record<string, unknown>[]>(
      'getComplaints'
    );
    assert.equal(response.success, true, response.message);
    assert.ok(Array.isArray(response.data));

    const complaints = (response.data || [])
      .map(formatComplaintFromSheet)
      .filter((complaint): complaint is Complaint => Boolean(complaint));
    const decided = complaints.find(
      (complaint) =>
        Boolean(complaint.description) &&
        Boolean(complaint.decision || complaint.finalDecision)
    );
    assert.ok(decided, 'No decided complaint row found in the real Complaints Sheet');

    const admin: User = {
      id: 'admin',
      username: 'admin',
      name: 'Admin',
      role: 'admin',
    };
    const result = analyzeInstitutionalDecisions(
      {
        description: decided.description,
        accused: decided.accused,
        ministry: decided.ministry,
        district: decided.district,
        location: decided.location,
        complaintDate: decided.date,
      },
      complaints,
      admin
    );

    assert.ok(
      result.matches.some((match) => match.complaintId === decided.id),
      `Expected ${decided.id} in institutional retrieval`
    );
    const aiDisplayedDecision = result.matches.find(
      (match) => match.complaintId === decided.id
    )?.finalDecision;
    const sheetFinalDecision = (decided.decision || decided.finalDecision || '').trim();
    assert.ok(aiDisplayedDecision);
    assert.equal(
      aiDisplayedDecision,
      sheetFinalDecision,
      `AI display differs from Complaints Sheet final decision for ${decided.id}`
    );
  }
);
