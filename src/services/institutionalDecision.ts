import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Complaint, User } from '../types/nvc';
import { analyzeComplaintWithCentralRag } from './centralRag';
import { LEGAL_DATA_DIR } from './dataPaths';
import { assessOffenceAndRisk, understandComplaint } from './legalRag';

const MAX_LEGAL_RERANK_CANDIDATES = 120;

const AUDIT_PATH =
  process.env.NVC_AUDIT_PATH?.trim() ||
  (process.env.NETLIFY
    ? path.join(os.tmpdir(), 'institutional_retrieval_audit.jsonl')
    : path.join(LEGAL_DATA_DIR, 'institutional_retrieval_audit.jsonl'));

export interface InstitutionalDecisionQuery {
  description: string;
  accused?: string;
  ministry?: string;
  district?: string;
  location?: string;
  complaintDate?: string;
}

export interface InstitutionalDecisionMatch {
  complaintId: string;
  complaintDate: string;
  dateNepali?: string;
  summary: string;
  similarityPercent: number;
  matchedTerms: string[];
  matchingLegalSections: string[];
  natureMatch: string;
  factsMatch: string;
  committeeDecision?: string;
  finalDecision?: string;
  finalDecisionType?: string;
  decisionDate?: string;
  remarks?: string;
  shakha?: string;
  mahashakha?: string;
  status?: string;
  investigationDetails?: string;
  instructions?: string;
  decisionUnavailable: boolean;
  detailAvailable: boolean;
}

export interface InstitutionalDecisionAnalysis {
  query: InstitutionalDecisionQuery;
  matches: InstitutionalDecisionMatch[];
  summary: string;
  comparison: string[];
  varianceWarning?: string;
  decisionDifferences: string[];
  disclaimer: string;
  source: 'official-complaint-record';
  centralRag: {
    engine: 'nvc-central-rag';
    repositories: ['complaint-case'];
    decisionSupportOnly: true;
  };
}

const STOPWORDS = new Set([
  'र', 'वा', 'तथा', 'को', 'का', 'की', 'मा', 'ले', 'लाई', 'बाट', 'देखि', 'सम्म',
  'भएको', 'गरेको', 'गर्ने', 'हुने', 'छ', 'यो', 'त्यो', 'उक्त', 'लागि',
]);

function tokenize(text: string): string[] {
  return (text || '')
    .toLowerCase()
    .replace(/[।,.;:!?'"()\[\]{}\/\\\-–—|]+/g, ' ')
    .split(/\s+/)
    .map((term) => term.trim())
    .filter((term) => term.length >= 3 && !STOPWORDS.has(term));
}

function normalizeDecision(text?: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[।,.;:!?]+/g, '')
    .trim();
}

function permissionAllows(user: User, complaint: Complaint): boolean {
  if (user.role === 'admin') return true;
  if (user.role === 'mahashakha') {
    return Boolean(user.mahashakha && complaint.mahashakha === user.mahashakha);
  }
  if (user.role === 'shakha') {
    return Boolean(user.shakha && complaint.shakha === user.shakha);
  }
  if (user.role === 'officer') {
    return Boolean(
      user.username &&
      (complaint.assignedTo === user.username ||
        complaint.assignedTo === user.employeeId ||
        complaint.createdBy === user.username)
    );
  }
  return false;
}

function safePermissionFilter(user: User, complaints: Complaint[]): Complaint[] {
  return complaints.filter((complaint) => permissionAllows(user, complaint));
}

function legalSectionKey(law: { name: string; section?: string }): string {
  return `${law.name}::${law.section || ''}`;
}

function decisionText(complaint: Complaint): string | undefined {
  return complaint.decision?.trim() || complaint.finalDecision?.trim() || undefined;
}

function buildMatch(
  query: InstitutionalDecisionQuery,
  queryLawKeys: Set<string>,
  complaint: Complaint,
  complaintLawKeys: Set<string>,
  queryClassification: string,
  complaintClassification: string
): InstitutionalDecisionMatch | null {
  const queryTokens = new Set(tokenize([
    query.description,
    query.accused || '',
    query.ministry || '',
    query.district || '',
    query.location || '',
  ].join(' ')));
  const complaintTokens = new Set(tokenize([
    complaint.description,
    complaint.accused,
    complaint.ministry || '',
    complaint.district || '',
    complaint.location || '',
  ].join(' ')));
  const matchedTerms = [...queryTokens].filter((term) => complaintTokens.has(term));
  const commonLawKeys = [...queryLawKeys].filter((key) => complaintLawKeys.has(key));
  const natureMatch = queryClassification === complaintClassification;

  const factScore = matchedTerms.length / Math.max(queryTokens.size, 1);
  const lawScore = commonLawKeys.length / Math.max(queryLawKeys.size, 1);
  const natureScore = natureMatch ? 1 : 0;
  const accusedScore =
    query.accused && complaint.accused &&
    query.accused.toLowerCase().trim() === complaint.accused.toLowerCase().trim()
      ? 1
      : 0;
  const score = Math.round(
    Math.min(
      100,
      factScore * 45 + lawScore * 30 + natureScore * 15 + accusedScore * 10
    )
  );

  const isCandidate =
    matchedTerms.length >= 2 ||
    commonLawKeys.length >= 1 ||
    (natureMatch && matchedTerms.length >= 1) ||
    accusedScore === 1;
  if (!isCandidate || score < 20) return null;

  const finalDecision = decisionText(complaint);
  return {
    complaintId: complaint.id,
    complaintDate: complaint.date,
    dateNepali: complaint.dateNepali,
    summary: complaint.description,
    similarityPercent: score,
    matchedTerms: matchedTerms.slice(0, 8),
    matchingLegalSections: commonLawKeys.slice(0, 8),
    natureMatch: natureMatch
      ? `उजुरीको प्रकृति ${complaintClassification} सँग मेल खान्छ।`
      : `उजुरीको प्रकृति ${complaintClassification} रूपमा वर्गीकृत भएको छ।`,
    factsMatch:
      matchedTerms.length > 0
        ? `समान तथ्य शब्दहरू: ${matchedTerms.slice(0, 8).join(', ')}`
        : 'प्रत्यक्ष तथ्य शब्दहरू पर्याप्त रूपमा मेल खाएनन्।',
    committeeDecision: complaint.committeeDecision,
    finalDecision,
    finalDecisionType: complaint.finalDecision,
    decisionDate: complaint.decisionDate,
    remarks: complaint.remarks,
    shakha: complaint.shakha,
    mahashakha: complaint.mahashakha,
    status: complaint.status,
    investigationDetails: complaint.investigationDetails,
    instructions: complaint.instructions,
    decisionUnavailable: !finalDecision,
    detailAvailable: true,
  };
}

function writeAudit(
  user: User,
  query: InstitutionalDecisionQuery,
  matches: InstitutionalDecisionMatch[]
) {
  const record = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    username: user.username,
    role: user.role,
    queryDescription: query.description.slice(0, 300),
    returnedComplaintIds: matches.map((match) => match.complaintId),
    resultCount: matches.length,
  };
  fs.mkdirSync(path.dirname(AUDIT_PATH), { recursive: true });
  fs.appendFileSync(AUDIT_PATH, `${JSON.stringify(record)}\n`, 'utf8');
}

export function analyzeInstitutionalDecisions(
  query: InstitutionalDecisionQuery,
  complaints: Complaint[],
  user: User,
  limit = 5,
  options: { persistAudit?: boolean } = {}
): InstitutionalDecisionAnalysis {
  const allowedComplaints = safePermissionFilter(user, complaints);
  const queryResult = analyzeComplaintWithCentralRag(query);
  const queryLawKeys = new Set(
    queryResult.suggestedLaws.map(legalSectionKey)
  );
  const preliminaryCandidates = allowedComplaints
    .map((complaint) => {
      const complaintInput = {
        description: complaint.description,
        accused: complaint.accused,
        ministry: complaint.ministry,
        district: complaint.district,
        location: complaint.location,
      };
      const understanding = understandComplaint(complaintInput);
      const classification = assessOffenceAndRisk(
        complaintInput,
        understanding
      ).primaryCategory;
      const match = buildMatch(
        query,
        new Set(),
        complaint,
        new Set(),
        queryResult.classification,
        classification
      );
      return match || classification === queryResult.classification
        ? { complaint, match }
        : null;
    })
    .filter(
      (
        candidate
      ): candidate is {
        complaint: Complaint;
        match: InstitutionalDecisionMatch | null;
      } => Boolean(candidate)
    );
  const factMatches = preliminaryCandidates
    .filter(
      (
        candidate
      ): candidate is {
        complaint: Complaint;
        match: InstitutionalDecisionMatch;
      } => Boolean(candidate.match)
    )
    .sort((a, b) => b.match.similarityPercent - a.match.similarityPercent);
  const legalOnlyCandidates = preliminaryCandidates.filter(
    (candidate) => !candidate.match
  );
  const factCandidateCount = Math.min(
    MAX_LEGAL_RERANK_CANDIDATES,
    factMatches.length
  );
  const legalCandidateCount = Math.min(
    MAX_LEGAL_RERANK_CANDIDATES - factCandidateCount,
    legalOnlyCandidates.length
  );
  // Sample across the full set so early records do not monopolize legal reranking.
  const sampledLegalCandidates = Array.from(
    { length: legalCandidateCount },
    (_, index) =>
      legalOnlyCandidates[
        Math.floor(
          ((index + 0.5) * legalOnlyCandidates.length) / legalCandidateCount
        )
      ]
  );

  const rerankedMatches = [
    ...factMatches.slice(0, factCandidateCount),
    ...sampledLegalCandidates,
  ]
    .map(({ complaint, match: preliminaryMatch }) => {
      const complaintResult = analyzeComplaintWithCentralRag({
        description: complaint.description,
        accused: complaint.accused,
        ministry: complaint.ministry,
        district: complaint.district,
        location: complaint.location,
        complaintDate: complaint.date,
      });
      return buildMatch(
        query,
        queryLawKeys,
        complaint,
        new Set(complaintResult.suggestedLaws.map(legalSectionKey)),
        queryResult.classification,
        complaintResult.classification
      ) || preliminaryMatch;
    })
    .filter(
      (match): match is InstitutionalDecisionMatch => Boolean(match)
    );
  const matches = [
    ...rerankedMatches,
    ...factMatches
      .slice(factCandidateCount)
      .map(({ match }) => match),
  ]
    .sort((a, b) => b.similarityPercent - a.similarityPercent)
    .slice(0, limit);

  if (options.persistAudit !== false) {
    writeAudit(user, query, matches);
  }

  const decisions = [
    ...new Set(
      matches
        .map((match) => normalizeDecision(match.finalDecision))
        .filter(Boolean)
    ),
  ];
  const hasDecisionVariance = decisions.length > 1;
  const decisionDifferences = matches
    .filter((match) => match.finalDecision)
    .map(
      (match) =>
        `${match.complaintId}: ${match.finalDecision}`
    );

  return {
    query,
    matches,
    summary:
      matches.length > 0
        ? `${matches.length} वटा मिल्दोजुल्दो पूर्वउजुरी भेटियो।`
        : 'पर्याप्त समानता भएको पूर्वउजुरी भेटिएन।',
    comparison:
      matches.length > 0
        ? [
            `नयाँ उजुरीको प्रकृति ${queryResult.classification} रूपमा पहिचान भएको छ।`,
            'तथ्य र प्रकृति मिल्ने अभिलेखलाई पहिले छानेर शीर्ष उम्मेदवारमा समान कानुनी दफा समेत जाँच गरिएको छ।',
            'पुरानो निर्णय संस्थागत सन्दर्भ मात्र हुन्; नयाँ उजुरीमा प्रमाण, कानुनी अवस्था र अधिकारक्षेत्र स्वतन्त्र रूपमा परीक्षण गर्नुपर्छ।',
          ]
        : ['पर्याप्त मिल्दोजुल्दो अभिलेख नभएकाले पूर्वनिर्णयसँग तुलना गर्न सकिएन।'],
    varianceWarning: hasDecisionVariance
      ? 'समान प्रकृतिका पूर्वउजुरीमा फरक निर्णय देखिएको छ। यसलाई गलत वा अनुचित निर्णय भन्ने निष्कर्षका रूपमा लिनु हुँदैन; प्रमाण, लागू कानून, निर्णय मिति, कानुनी अवस्था र अधिकारक्षेत्र जाँच गर्नुहोस्।'
      : undefined,
    decisionDifferences,
    disclaimer:
      'पुरानो निर्णय संस्थागत सन्दर्भ मात्र हो। नयाँ उजुरीका तथ्य, प्रमाण, लागू कानुन, निर्णय मिति तथा अधिकारक्षेत्र स्वतन्त्र रूपमा जाँच गर्नुहोस्।',
    source: 'official-complaint-record',
    centralRag: {
      engine: 'nvc-central-rag',
      repositories: ['complaint-case'],
      decisionSupportOnly: true,
    },
  };
}
