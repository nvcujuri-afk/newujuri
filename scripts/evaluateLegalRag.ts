import { retrieveLegalSourcesForQuestion } from '../src/services/legalRag';
import { classifyAiQueryIntent } from '../src/services/aiQueryRouter';

const cases = [
  {
    query: 'सतर्कता केन्द्रको नियमावली अनुसार प्राविधिक परीक्षणमा के के कुराको परीक्षण गरिन्छ?',
    intent: 'LEGAL_QUERY',
    document: 'रा.स.के. (कार्य संचालन) नियमावली',
  },
  {
    query: 'राष्ट्रिय सतर्कता केन्द्रको प्रमुख कानूनी अधिकार के हो?',
    intent: 'LEGAL_QUERY',
    document: 'भ्रष्टाचार निवारण ऐन',
  },
  {
    query: 'भ्रष्टाचार निवारण ऐनको दफा ३८ मा केन्द्रका काम के छन्?',
    intent: 'LEGAL_QUERY',
    document: 'भ्रष्टाचार निवारण ऐन',
  },
  {
    query: 'यस विशेष अध्यागमन नियममा दफा ९९९ को व्यवस्था के छ?',
    intent: 'LEGAL_QUERY',
    document: null,
  },
];

let failed = 0;
for (const testCase of cases) {
  const intent = classifyAiQueryIntent(testCase.query);
  const sources = retrieveLegalSourcesForQuestion(testCase.query);
  const documentMatch =
    testCase.document === null
      ? sources.length === 0
      : sources.some((source) => source.name.includes(testCase.document));
  const citationMatch = sources.some((source) => Boolean(source.chunkId));
  const negativePass =
    testCase.document === null
      ? sources.length === 0
      : true;
  const passed =
    intent === testCase.intent &&
    documentMatch &&
    (testCase.document === null ? negativePass : citationMatch);
  console.log(`${passed ? 'PASS' : 'FAIL'} ${testCase.query}`);
  if (!passed) failed++;
  if (sources.length === 0) console.log('  No retrieved sources');
}
process.exitCode = failed ? 1 : 0;
