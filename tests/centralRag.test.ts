import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeComplaintWithCentralRag,
  createDecisionSuggestion,
  createDetailedLegalAnalysis,
  retrieveLegalKnowledge,
  validateAiSourceConsistency,
} from '../src/services/centralRag';
import { getLegalRagStats, retrieveLegalSourcesForQuestion } from '../src/services/legalRag';
import { getProjectPdfReviewChunks } from '../src/services/legalVerification';

test('Central RAG preserves source verification and temporal metadata', () => {
  const result = analyzeComplaintWithCentralRag({
    description:
      'मालपोत कार्यालयका अधिकृतले जग्गा नामसारी गरिदिने बहानामा सेवाग्राहीसँग पचास हजार रुपैयाँ घुस तथा रिसवत माग गरेकोले छानबिन गरिपाउँ।',
    complaintDate: '2082-02-10',
    currentDate: '2082-12-10',
  });

  assert.equal(result.centralRag.engine, 'nvc-central-rag');
  assert.equal(result.centralRag.decisionSupportOnly, true);
  assert.equal(result.centralRag.temporalValidity.status, 'unverified');
  assert.equal(result.centralRag.temporalValidity.complaintDate, '2082-02-10');
  assert.equal(result.centralRag.temporalValidity.currentDate, '2082-12-10');
  assert.ok(result.suggestedLaws.length > 0);
  assert.ok(
    result.suggestedLaws.every(
      (law) => law.verified === (law.verificationStatus === 'verified')
    )
  );
  assert.ok(result.suggestedLaws.every((law) => law.sourceRepository === 'legal-knowledge'));
  assert.ok(result.suggestedLaws.every((law) => Boolean(law.chunkId)));
});

test('Central RAG chat retrieval returns citation-ready legal sources', () => {
  const result = retrieveLegalKnowledge(
    'सार्वजनिक खरिद प्रक्रियामा मिलेमतो भएमा कुन कानुनी व्यवस्था लागू हुन्छ?',
    { complaintDate: '2082-03-01', currentDate: '2082-12-10' }
  );

  assert.ok(result.suggestedLaws.length > 0);
  assert.ok(result.suggestedLaws.some((law) => law.name.includes('सार्वजनिक खरिद')));
  assert.ok(result.suggestedLaws.every((law) => law.chunkId && law.documentType));
  assert.deepEqual(result.centralRag.repositories, ['legal-knowledge']);
});

test('public procurement analysis includes Act and Regulation references', () => {
  const result = analyzeComplaintWithCentralRag({
    description:
      'सार्वजनिक खरिद बोलपत्रमा मिलेमतो, लागत अनुमान र ठेक्का प्रक्रिया अनियमितता भएको उजुरी',
    district: 'काठमाडौं',
  });

  assert.ok(
    result.suggestedLaws.some((law) => law.name.includes('सार्वजनिक खरिद ऐन, २०६३')),
    'Public Procurement Act missing'
  );
  assert.ok(
    result.suggestedLaws.some((law) => law.name.includes('सार्वजनिक खरिद नियमावली, २०६४')),
    'Public Procurement Regulations missing'
  );
});

test('Supplemental PDF search excludes legacy-font text and validates exact section citations', () => {
  const stats = getLegalRagStats();
  assert.ok(stats.searchableSupplementalPdfChunksCount <= stats.supplementalPdfChunksCount);
  assert.ok(stats.encodingBlockedSupplementalPdfChunksCount <= stats.supplementalPdfChunksCount);

  if (stats.encodingBlockedSupplementalPdfLaws.length > 0) {
    const reviewPages = getProjectPdfReviewChunks(stats.encodingBlockedSupplementalPdfLaws[0]);
    assert.ok(reviewPages.length > 0);
    assert.ok(
      reviewPages.some((page) => page.text_integrity_status === 'encoding_suspected_legacy_font')
    );
  }

  const legacyFontSources = retrieveLegalSourcesForQuestion(
    'रा.स.के. कार्य व्यवस्थापन निर्देशिका, २०६८'
  );
  assert.equal(
    legacyFontSources.some((law) => law.name.includes('कार्य व्यवस्थापन')),
    false
  );

  const sectionSources = retrieveLegalSourcesForQuestion(
    'मुलुकी देवानी कार्यविधि संहिता, २०७४ दफा ४'
  );
  assert.ok(
    sectionSources.every((law) => /दफा\s*४(?![०-९0-9])/.test(law.description)),
    'an exact-section query must not cite unrelated page chunks'
  );
});

test('Decision suggestion and detailed analysis use the shared legal repository', () => {
  const input = {
    description:
      'कार्यालय प्रमुख र निर्माण व्यवसायीको मिलेमतोमा एउटै मात्र बोलपत्रदाता छनोट हुने गरी सार्वजनिक खरिद प्रक्रियामा अनियमितता गरेको।',
    accused: 'कार्यालय प्रमुख र निर्माण व्यवसायी',
    complaintDate: '2082-03-01',
    currentDate: '2082-12-10',
  };
  const suggestion = createDecisionSuggestion(input);
  const analysis = createDetailedLegalAnalysis(input);

  assert.equal(suggestion.mode, 'decision-suggestion');
  assert.equal(analysis.mode, 'legal-analysis');
  assert.ok(suggestion.recommendedDecision.length > 0);
  assert.ok(suggestion.evidenceNeeded.length > 0);
  assert.ok(suggestion.legalBasis.every((law) => law.sourceRepository === 'legal-knowledge'));
  assert.ok(analysis.legalFindings.length > 0);
  assert.ok(analysis.legalBasis.every((law) => law.chunkId));
  assert.equal(suggestion.centralRag.engine, 'nvc-central-rag');
  assert.equal(analysis.centralRag.engine, 'nvc-central-rag');
});

test('QA confirms chatbot, suggestion and analysis share the same legal chunks', () => {
  const result = validateAiSourceConsistency({
    description:
      'सार्वजनिक खरिद प्रक्रियामा मिलेमतो भएमा कुन कानुनी व्यवस्था लागू हुन्छ?',
    complaintDate: '2082-03-01',
    currentDate: '2082-12-10',
  });

  assert.equal(result.passed, true);
  assert.ok(result.sharedChunkIds.length > 0);
  assert.deepEqual(result.useCases.chatbot, result.useCases.decisionSuggestion);
  assert.deepEqual(result.useCases.chatbot, result.useCases.legalAnalysis);
  assert.deepEqual(result.missingByUseCase, {
    chatbot: [],
    decisionSuggestion: [],
    legalAnalysis: [],
  });
});
