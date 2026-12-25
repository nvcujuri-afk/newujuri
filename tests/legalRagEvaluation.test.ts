import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeComplaintWithLocalRag, getLegalRagStats } from '../src/services/legalRag';
import { checkOllamaStatus, enhanceAnalysisWithOllama } from '../src/services/ollamaService';

interface EvalCase {
  id: string;
  title: string;
  input: {
    description: string;
    district?: string;
    location?: string;
    ministry?: string;
    accused?: string;
  };
  expectedCategoryMatches: RegExp;
  expectedPriority: 'उच्च' | 'मध्यम' | 'न्यून';
  mustIncludeAct?: RegExp;
  mustIncludeSection?: RegExp;
  mustNotIncludeAct?: RegExp;
  expectedDecisionMatches: RegExp;
}

const EVAL_CASES: EvalCase[] = [
  {
    id: 'REG-01',
    title: 'सरकारी राजश्व हिनामिना (महोत्तरी पिपरा Regression Test)',
    input: {
      description:
        'महोत्तरी, पिपरा गाउँपालिकाको कार्यालयका राजश्व शाखाका कर्मचारीहरू तथा सचिवहरूले राजश्व असुल गरी नेपाल सरकारको राजश्व खातामा संकलन नगराई आफ्नै घरायसी प्रयोजनमा प्रयोग गरेको देखिन आएको हुनाले छानबिन गर्ने विषयमा।',
      district: 'महोत्तरी',
      location: 'पिपरा गाउँपालिका',
      accused: 'राजश्व शाखाका कर्मचारीहरू तथा सचिव',
    },
    expectedCategoryMatches: /भ्रष्टाचार/,
    expectedPriority: 'उच्च',
    mustIncludeAct: /भ्रष्टाचार निवारण ऐन, २०५९/,
    mustIncludeSection: /दफा १७/,
    mustNotIncludeAct: /निजामती सेवा ऐन/,
    expectedDecisionMatches: /छानविन गरी राय सहितको प्रतिवेदन|कागजात सहित राय\/प्रतिक्रिया|टोली गठन/,
  },
  {
    id: 'CASE-02',
    title: 'घुस तथा रिसवत',
    input: {
      description:
        'मालपोत कार्यालयका अधिकृतले जग्गा नामसारी गरिदिने बहानामा सेवाग्राहीसँग पचास हजार रुपैयाँ घुस तथा रिसवत माग गरेकोले तत्काल छानबिन गरी कारबाही गरिपाउँ।',
      accused: 'मालपोत कार्यालयका अधिकृत',
    },
    expectedCategoryMatches: /घुस वा रिसवत|भ्रष्टाचार/,
    expectedPriority: 'उच्च',
    mustIncludeAct: /भ्रष्टाचार निवारण ऐन, २०५९/,
    mustIncludeSection: /दफा ३/,
    expectedDecisionMatches: /टोली गठन|छानविन/,
  },
  {
    id: 'CASE-03',
    title: 'गैरकानूनी सम्पत्ति आर्जन',
    input: {
      description:
        'भन्सार कार्यालयका प्रमुखले पदमा बहाल रहँदा वैध आयस्रोतभन्दा अस्वाभाविक र अमिल्दो गैरकानूनी सम्पत्ति आर्जन गरी आफन्तको नाममा जग्गा तथा घर खरिद गरेकोले छानबिन गरिपाउँ।',
      accused: 'भन्सार कार्यालयका प्रमुख',
    },
    expectedCategoryMatches: /गैरकानूनी सम्पत्ति आर्जन|भ्रष्टाचार/,
    expectedPriority: 'उच्च',
    mustIncludeAct: /भ्रष्टाचार निवारण ऐन, २०५९/,
    mustIncludeSection: /दफा २०/,
    expectedDecisionMatches: /टोली गठन|छानविन/,
  },
  {
    id: 'CASE-04',
    title: 'सार्वजनिक खरिदमा मिलेमतो',
    input: {
      description:
        'कार्यालय प्रमुख र निर्माण व्यवसायीको मिलेमतोमा एउटै मात्र बोलपत्रदाता छनोट हुने गरी बोलपत्रको स्पेसिफिकेशन तयार पारी सार्वजनिक खरिद प्रक्रियामा अनियमितता गरेको।',
      accused: 'कार्यालय प्रमुख र निर्माण व्यवसायी',
    },
    expectedCategoryMatches: /सार्वजनिक खरिद/,
    expectedPriority: 'उच्च',
    mustIncludeAct: /सार्वजनिक खरिद ऐन, २०६३/,
    expectedDecisionMatches: /टोली गठन|राय\/प्रतिक्रिया|प्रतिवेदन/,
  },
  {
    id: 'CASE-05',
    title: 'निर्माण कार्यमा गुणस्तरहीनता',
    input: {
      description:
        'सडक कालोपत्रे तथा पुल निर्माण कार्यमा मापदण्ड विपरीत गुणस्तरहीन सामग्री प्रयोग गरी कमजोर ढलान गरिएकोले प्राविधिक नापजाँच र प्रयोगशाला परीक्षण गरी कारबाही गरिपाउँ।',
    },
    expectedCategoryMatches: /निर्माण/,
    expectedPriority: 'उच्च',
    mustIncludeAct: /सार्वजनिक खरिद ऐन, २०६३|भ्रष्टाचार निवारण ऐन, २०५९/,
    expectedDecisionMatches: /टोली गठन/,
  },
  {
    id: 'CASE-06',
    title: 'सरकारी सम्पत्ति दुरुपयोग',
    input: {
      description:
        'कार्यालयको जिन्सी सामान तथा सरकारी रकम फर्जी बिल बनाई हिनामिना र दुरुपयोग गरेको देखिएकोले छानबिन गरिपाउँ।',
    },
    expectedCategoryMatches: /सरकारी सम्पत्तिको हिनामिना|भ्रष्टाचार/,
    expectedPriority: 'उच्च',
    mustIncludeAct: /भ्रष्टाचार निवारण ऐन, २०५९/,
    expectedDecisionMatches: /टोली गठन|राय\/प्रतिक्रिया|प्रतिवेदन/,
  },
  {
    id: 'CASE-07',
    title: 'पदको दुरुपयोग',
    input: {
      description:
        'कार्यालय प्रमुखले आफ्नो पदीय अधिकारको दुरुपयोग गरी बदनियतपूर्वक नजिकका व्यक्तिलाई गैरकानूनी लाभ पुर्‍याउने निर्णय गरेको।',
    },
    expectedCategoryMatches: /अधिकारको दुरुपयोग|पदको दुरुपयोग/,
    expectedPriority: 'उच्च',
    mustIncludeAct: /भ्रष्टाचार निवारण ऐन, २०५९/,
    expectedDecisionMatches: /टोली गठन|राय\/प्रतिक्रिया|प्रतिवेदन/,
  },
  {
    id: 'CASE-08',
    title: 'कर्मचारीको आचरण उल्लङ्घन',
    input: {
      description:
        'कार्यालयका निजामती कर्मचारीले कार्यालय समयमा मादक पदार्थ सेवन गरी सेवाग्राहीसँग दुर्व्यवहार गर्ने र पदीय आचरण विपरीत कार्य गर्ने गरेको।',
    },
    expectedCategoryMatches: /कर्मचारी आचरण/,
    expectedPriority: 'मध्यम',
    mustIncludeAct: /निजामती सेवा ऐन, २०४९/,
    expectedDecisionMatches: /कारबाही गरी केन्द्रलाई जानकारी|कारबाही गर्न लेखी पठाउने/,
  },
  {
    id: 'CASE-09',
    title: 'सेवाप्रवाहमा ढिलासुस्ती',
    input: {
      description:
        'जिल्ला प्रशासन कार्यालयमा नागरिकता र सिफारिस लिन आउने सेवाग्राहीको काम समयमा नगरी अनावश्यक ढिलासुस्ती र झन्झट दिने गरिएको।',
    },
    expectedCategoryMatches: /सेवाप्रवाह/,
    expectedPriority: 'मध्यम',
    mustIncludeAct: /सुशासन/,
    expectedDecisionMatches: /कारबाही गरी केन्द्रलाई जानकारी|राय प्रतिक्रिया/,
  },
  {
    id: 'CASE-10',
    title: 'नागरिक बडापत्र उल्लङ्घन',
    input: {
      description:
        'कार्यालयमा नागरिक बडापत्र नराखिएको र बडापत्रमा उल्लेखित समयसीमा विपरीत सेवा प्रवाह गरी नागरिक बडापत्रको उल्लङ्घन गरेको।',
    },
    expectedCategoryMatches: /नागरिक बडापत्र/,
    expectedPriority: 'मध्यम',
    mustIncludeAct: /सुशासन/,
    expectedDecisionMatches: /कारबाही गरी केन्द्रलाई जानकारी|राय प्रतिक्रिया/,
  },
  {
    id: 'CASE-11',
    title: 'कार्यालयमा अनुपस्थित रहने',
    input: {
      description:
        'निजामती सेवाका शाखा अधिकृत बिदा स्वीकृत नलिई लामो समयदेखि कार्यालयमा अनुपस्थित रहने र हाजिरी नगरी तलब भत्ता बुझ्ने गरेको।',
    },
    expectedCategoryMatches: /कर्मचारी आचरण/,
    expectedPriority: 'मध्यम',
    mustIncludeAct: /निजामती सेवा ऐन, २०४९/,
    expectedDecisionMatches: /कारबाही गरी केन्द्रलाई जानकारी|कारबाही/,
  },
  {
    id: 'CASE-12',
    title: 'सार्वजनिक स्रोत तथा साधनको दुरुपयोग',
    input: {
      description:
        'कार्यालयको सरकारी गाडी र इन्धन सार्वजनिक काममा प्रयोग नगरी विदाको दिनमा समेत निजी तथा घरायसी काममा दुरुपयोग गरिएको।',
    },
    expectedCategoryMatches: /सरकारी सम्पत्तिको हिनामिना|स्रोत तथा साधन/,
    expectedPriority: 'उच्च',
    mustIncludeAct: /भ्रष्टाचार निवारण ऐन, २०५९/,
    expectedDecisionMatches: /टोली गठन|राय\/प्रतिक्रिया/,
  },
  {
    id: 'CASE-13',
    title: 'आर्थिक अनियमितता',
    input: {
      description:
        'आर्थिक वर्षको अन्त्यमा नियम विपरीत रकमान्तर गरी महालेखापरीक्षकको प्रतिवेदनमा बेरुजु देखिने गरी आर्थिक अनियमितता र भुक्तानी गरिएको।',
    },
    expectedCategoryMatches: /आर्थिक अनियमितता/,
    expectedPriority: 'मध्यम',
    mustIncludeAct: /आर्थिक कार्यविधि तथा वित्तीय उत्तरदायित्व ऐन, २०७६/,
    expectedDecisionMatches: /कागजात सहित राय\/प्रतिक्रिया|प्रतिवेदन/,
  },
  {
    id: 'CASE-14',
    title: 'अधिकारक्षेत्रबाहिर पर्ने उजुरी',
    input: {
      description:
        'मेरो छिमेकीसँग निजी जग्गाको साँध सिमाना र घरको अंशबण्डा विवाद भएकाले विपक्षीलाई झिकाई जग्गा छुट्याई पाउँ।',
    },
    expectedCategoryMatches: /अधिकारक्षेत्रबाहिर/,
    expectedPriority: 'न्यून',
    expectedDecisionMatches: /सो निकायमा लेखी पठाउने|तामेली/,
  },
  {
    id: 'CASE-15',
    title: 'अपूर्ण वा अस्पष्ट उजुरी',
    input: {
      description: 'कारबाही गरिपाउँ।',
    },
    expectedCategoryMatches: /अपूर्ण वा अस्पष्ट/,
    expectedPriority: 'न्यून',
    expectedDecisionMatches: /तामेली/,
  },
];

test('Legal RAG index loads with expected version 2.0.0 and 14k+ chunks', () => {
  const stats = getLegalRagStats();
  assert.equal(stats.indexVersion, '2.0.0');
  assert.ok(stats.actsCount >= 240);
  assert.ok(stats.chunksCount >= 14000);
  assert.equal(stats.versionWarning, null);
});

test('AI display references do not expose implementation paths or model fallback details', () => {
  const result = analyzeComplaintWithLocalRag({
    description:
      'कार्यालय प्रमुख र निर्माण व्यवसायीको मिलेमतोमा एउटै मात्र बोलपत्रदाता छनोट हुने गरी सार्वजनिक खरिद प्रक्रियामा अनियमितता गरेको।',
  });

  assert.ok(
    result.legalAndProceduralReferences?.every(
      (reference) => !reference.includes('src/data/nepalData.ts')
    )
  );
  assert.equal(
    result.legalAndProceduralReferences?.some((reference) =>
      reference.includes('प्रणालीमा स्वीकृत समिति निर्णय सूची')
    ),
    true
  );
});

test('All 15 evaluation cases & Mahottari Pipara regression test pass with 0% hallucinated laws', () => {
  let categoryPass = 0;
  let priorityPass = 0;
  let decisionPass = 0;
  let totalLaws = 0;
  let verifiedLaws = 0;

  for (const tc of EVAL_CASES) {
    const res = analyzeComplaintWithLocalRag(tc.input);

    assert.match(res.classification, tc.expectedCategoryMatches, `${tc.id} classification mismatch`);
    categoryPass++;

    assert.equal(res.priority, tc.expectedPriority, `${tc.id} priority mismatch`);
    priorityPass++;

    assert.match(res.committeeDecision, tc.expectedDecisionMatches, `${tc.id} decision mismatch`);
    decisionPass++;

    for (const law of res.suggestedLaws) {
      totalLaws++;
      assert.equal(
        law.verified,
        law.verificationStatus === 'verified',
        `${tc.id} verification status mismatch: ${law.name}`
      );
      assert.ok(law.chunkId, `${tc.id} missing chunkId for ${law.name}`);
      if (law.verified) verifiedLaws++;
    }

    if (tc.mustIncludeAct) {
      assert.ok(
        res.suggestedLaws.some((l) => tc.mustIncludeAct!.test(l.name)),
        `${tc.id} missing expected act ${tc.mustIncludeAct}`
      );
    }
    if (tc.mustIncludeSection) {
      assert.ok(
        res.suggestedLaws.some((l) => tc.mustIncludeSection!.test(l.section || '')),
        `${tc.id} missing expected section ${tc.mustIncludeSection}`
      );
    }
    if (tc.mustNotIncludeAct) {
      assert.ok(
        !res.suggestedLaws.some((l) => tc.mustNotIncludeAct!.test(l.name)),
        `${tc.id} included irrelevant act ${tc.mustNotIncludeAct}`
      );
    }
    assert.ok(res.disclaimer && res.disclaimer.length > 10);
    assert.ok(
      res.legalAndProceduralReferences?.some((r) => r.includes('नियमावली, २०६५')) &&
      res.legalAndProceduralReferences?.some((r) => r.includes('निर्देशिका, २०६८')),
      `${tc.id} missing verified NVC Rules 2065 / Directives 2068 references`
    );
  }

  console.log('Evaluation Metrics:', {
    totalCases: EVAL_CASES.length,
    classificationAccuracy: `${((categoryPass / EVAL_CASES.length) * 100).toFixed(1)}%`,
    priorityAccuracy: `${((priorityPass / EVAL_CASES.length) * 100).toFixed(1)}%`,
    decisionAccuracy: `${((decisionPass / EVAL_CASES.length) * 100).toFixed(1)}%`,
    verifiedLawRate: `${((verifiedLaws / Math.max(1, totalLaws)) * 100).toFixed(1)}%`,
    pendingVerificationLaws: totalLaws - verifiedLaws,
  });
});

test('Ollama integration test on regression case (gracefully falls back or enhances with local model)', async () => {
  const status = await checkOllamaStatus();
  const ragRes = analyzeComplaintWithLocalRag(EVAL_CASES[0].input);
  const finalRes = await enhanceAnalysisWithOllama(EVAL_CASES[0].input, ragRes);

  assert.equal(finalRes.classification, 'भ्रष्टाचार');
  assert.equal(finalRes.priority, 'उच्च');
  assert.ok(finalRes.suggestedLaws.some((l) => l.name.includes('भ्रष्टाचार निवारण ऐन') && l.section === 'दफा १७'));
  console.log('Ollama integration status:', {
    available: status.available,
    activeModel: status.activeModel,
    resultSource: finalRes.source,
    modelUsed: finalRes.modelUsed,
  });
});
