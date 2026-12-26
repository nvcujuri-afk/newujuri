import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyAiQueryIntent, routeAiQuery } from '../src/services/aiQueryRouter';
import { retrieveLegalSourcesForQuestion } from '../src/services/legalRag';
import { validateLegalCitation } from '../src/services/ollamaService';

test('routes regulation technical-testing question to legal context only', () => {
  const query =
    'सतर्कता केन्द्रको नियमावली अनुसार प्राविधिक परीक्षणमा के के कुराको परीक्षण गरिन्छ?';
  assert.equal(classifyAiQueryIntent(query), 'LEGAL_QUERY');
  assert.deepEqual(routeAiQuery(query), {
    intent: 'LEGAL_QUERY',
    useLegalSources: true,
    useComplaintContext: false,
    useHistory: false,
  });
});

test('routes complaint analytics without legal sources', () => {
  const query = 'हाल प्रणालीमा कुल कति उजुरी दर्ता भएका छन्?';
  assert.equal(classifyAiQueryIntent(query), 'COMPLAINT_QUERY');
  assert.deepEqual(routeAiQuery(query), {
    intent: 'COMPLAINT_QUERY',
    useLegalSources: false,
    useComplaintContext: true,
    useHistory: true,
  });
});

test('routes complaint legal analysis to legal sources without complaint summary', () => {
  const query = 'यो उजुरीको कानूनी विश्लेषण गरी सम्बन्धित दफा बताउनुहोस्।';
  assert.equal(classifyAiQueryIntent(query), 'COMPLAINT_LEGAL_ANALYSIS');
  assert.equal(routeAiQuery(query).useLegalSources, true);
  assert.equal(routeAiQuery(query).useComplaintContext, false);
});

test('retrieves NVC regulation sources for technical-testing legal query', () => {
  const query =
    'सतर्कता केन्द्रको नियमावली अनुसार प्राविधिक परीक्षणमा के के कुराको परीक्षण गरिन्छ?';
  const sources = retrieveLegalSourcesForQuestion(query);

  assert.ok(sources.length > 0);
  assert.ok(
    sources.some(
      (source) =>
        source.name.includes('रा.स.के.') &&
        source.name.includes('नियमावली') &&
        Boolean(source.chunkId)
    )
  );
});

test('rejects hallucinated legal provision citation', () => {
  const sources = retrieveLegalSourcesForQuestion(
    'सतर्कता केन्द्रको नियमावली अनुसार प्राविधिक परीक्षणमा के के कुराको परीक्षण गरिन्छ?'
  );
  assert.equal(
    validateLegalCitation(
      'रा.स.के. (कार्य संचालन) नियमावली, २०६५ को नियम ९९ अनुसार...',
      sources
    ),
    false
  );
  assert.equal(
    validateLegalCitation(
      'रा.स.के. (कार्य संचालन) नियमावली, २०६५ को नियम २६ अनुसार...',
      sources
    ),
    true
  );
});
