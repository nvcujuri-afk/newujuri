import test from 'node:test';
import assert from 'node:assert/strict';
import type { Complaint, User } from '../src/types/nvc';
import { analyzeInstitutionalDecisions } from '../src/services/institutionalDecision';

function complaint(
  id: string,
  description: string,
  overrides: Partial<Complaint> = {}
): Complaint {
  return {
    id,
    date: '2082-03-01',
    complainant: 'उजुरीकर्ता',
    accused: 'कार्यालय प्रमुख',
    description,
    shakha: 'खरिद तथा सम्पत्ति शाखा',
    mahashakha: 'प्रशासन महाशाखा',
    status: 'resolved',
    source: 'internal',
    ...overrides,
  };
}

const admin: User = {
  id: 'admin',
  username: 'admin',
  name: 'Admin',
  role: 'admin',
};

test('Institutional decision retrieval combines nature, facts and legal sections', () => {
  const query = {
    description:
      'कार्यालय प्रमुख र निर्माण व्यवसायीको मिलेमतोमा एउटै मात्र बोलपत्रदाता छनोट हुने गरी सार्वजनिक खरिद प्रक्रियामा अनियमितता गरेको।',
    accused: 'कार्यालय प्रमुख',
    complaintDate: '2082-12-10',
  };
  const complaints = [
    complaint(
      'NVC-2082-001',
      'कार्यालय प्रमुख र निर्माण व्यवसायीको मिलेमतोमा बोलपत्रको स्पेसिफिकेशन तयार गरी एउटै बोलपत्रदाता छनोट गरेको।',
      {
        committeeDecision: 'सम्बद्ध विवरण कागजात सहित राय/प्रतिक्रिया माग गर्ने।',
        decision: 'सम्बन्धित निकायबाट राय/प्रतिक्रिया प्राप्त गरी छानबिन गर्ने।',
        decisionDate: '2082-05-10',
      }
    ),
  ];

  const result = analyzeInstitutionalDecisions(query, complaints, admin);

  assert.equal(result.source, 'official-complaint-record');
  assert.equal(result.centralRag.repositories[0], 'complaint-case');
  assert.ok(result.matches.length > 0);
  assert.ok(result.matches[0].similarityPercent >= 20);
  assert.ok(result.matches[0].matchingLegalSections.length > 0);
  assert.equal(result.matches[0].finalDecision, complaints[0].decision);
});

test('Decision variance warns without declaring a prior decision wrong', () => {
  const query = {
    description:
      'सार्वजनिक खरिद प्रक्रियामा मिलेमतो भएमा किन फरक निर्णय हुन सक्छ?',
  };
  const complaints = [
    complaint('NVC-2082-010', 'सार्वजनिक खरिदमा मिलेमतो र अनियमितता भएको।', {
      decision: 'छानबिन गर्न टोली गठन गर्ने।',
    }),
    complaint('NVC-2082-011', 'सार्वजनिक खरिदमा मिलेमतो र अनियमितता भएको।', {
      decision: 'सम्बन्धित निकायबाट राय/प्रतिक्रिया माग गर्ने।',
    }),
  ];

  const result = analyzeInstitutionalDecisions(query, complaints, admin);

  assert.ok(result.varianceWarning);
  assert.match(result.varianceWarning, /गलत वा अनुचित निर्णय/);
  assert.equal(result.decisionDifferences.length, 2);
});

test('Role-based permission filter excludes inaccessible complaints', () => {
  const user: User = {
    id: 'shakha',
    username: 'shakha',
    name: 'Shakha',
    role: 'shakha',
    shakha: 'खरिद तथा सम्पत्ति शाखा',
  };
  const complaints = [
    complaint('NVC-2082-020', 'सार्वजनिक खरिदमा मिलेमतो भएको।', {
      shakha: 'खरिद तथा सम्पत्ति शाखा',
    }),
    complaint('NVC-2082-021', 'सार्वजनिक खरिदमा मिलेमतो भएको।', {
      shakha: 'अन्य शाखा',
    }),
  ];

  const result = analyzeInstitutionalDecisions(
    { description: 'सार्वजनिक खरिदमा मिलेमतो भएको।' },
    complaints,
    user
  );

  assert.ok(result.matches.every((match) => match.complaintId === 'NVC-2082-020'));
});
