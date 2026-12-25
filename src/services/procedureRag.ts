import fs from 'fs';
import path from 'path';
import { LEGAL_DATA_DIR } from './dataPaths';

const PROCEDURES_PATH = path.join(LEGAL_DATA_DIR, 'nvc_procedures.json');

export interface ProcedureRule {
  id: string;
  stage: string;
  condition: string;
  committeeDecision: string;
  investigationProcedure: string;
  rationale: string;
  sourceBasis: string;
}

export interface ProcedureRecommendation {
  committeeDecision: string;
  alternativeDecisions: string[];
  decisionRationale: string;
  investigationProcedure: string;
  requiredDocuments: string[];
  legalAndProceduralReferences: string[];
}

export interface ProceduralKnowledgeSource {
  id: string;
  title: string;
  rules: string[];
}

export interface ProcedureContext {
  offenceCategory: string;
  priority: 'उच्च' | 'मध्यम' | 'न्यून';
  isIncomplete: boolean;
  isOutOfJurisdiction: boolean;
  isAddressedToCiaa: boolean;
  isAddressedToOtherAgency: boolean;
  needsFieldInspection: boolean;
  hasSufficientFactsForAction: boolean;
  needsMultiPartyInvestigation: boolean;
  description: string;
  location?: string;
  ministry?: string;
}

function publicReference(reference: string): boolean {
  return !reference.includes('src/data/nepalData.ts');
}

const VERIFIED_DECISIONS = {
  BULLET_RESPONSE: 'उजुरीमा उल्लेखित विषयमा बुँदागत रुपमा राय प्रतिक्रिया माग गर्ने।',
  DOCS_AND_RESPONSE: 'सम्बद्ध विवरण कागजात सहित राय/प्रतिक्रिया माग गर्ने।',
  INVESTIGATE_AND_REPORT: 'उजुरीमा उल्लेखित विषयमा छानविन गरी राय सहितको प्रतिवेदन पठाउन लेखी पठाउने।',
  FORM_TEAM: 'उजुरीमा उल्लेखित विषयमा छानविन गर्न टोली गठन गर्ने।',
  ACTION_AND_INFO: 'आवश्यक छानविन तथा कारबाही गरी केन्द्रलाई जानकारी गराउन लेखी पठाउने।',
  INVESTIGATE_AND_ACT: 'आवश्यक छानविन गरी कारबाही गर्न लेखी पठाउने।',
  CIAA_HOLD:
    'अख्तियार दुरुपयोग अनुसन्धान आयोगलाई सम्बोधन गरी केन्द्रलाई बोधार्थ दिइएकोमा सो आयोगबाट समेत छानविन भैरहेको हुनसक्ने भएकोले पछि थप आधार प्रमाण फेला परेमा वा थप उजुरी प्राप्त भएमा सोही बमोजिम हुने नै हुँदा हाल तामेलीमा राख्ने।',
  OTHER_AGENCY_FORWARD:
    'अन्य निकायलाई सम्बोधन गरी केन्द्रलाई बोधार्थ दिइएकोमा आवश्यक छानविन तथा कारबाही गरी केन्द्रलाई जानकारी गराउन सो निकायमा लेखी पठाउने।',
  INCOMPLETE_HOLD:
    'उजुरीमा उल्लेखित व्यहोरा स्पष्ट नभएकोले पछि थप स्पष्ट व्यहोराको उजुरी प्राप्त हुन आएमा सोही बमोजिम हुने नै हुँदा हाल उजुरीलाई तामेलीमा राख्ने।',
  EVIDENCE_HOLD:
    'उजुरीका सम्बन्धमा पछि थप आधार प्रमाण फेला परेमा सोही बमोजिम हुने नै हुँदा हाल उजुरीलाई तामेलीमा राख्ने।',
};

let cachedProceduresMeta: {
  verified_statutory_sources?: string[];
  missing_workspace_documents?: string[];
  procedural_stages?: Array<{ id: string; title: string; rules: string[] }>;
} | null = null;

function loadProceduresMeta() {
  if (cachedProceduresMeta) return cachedProceduresMeta;
  try {
    if (fs.existsSync(PROCEDURES_PATH)) {
      cachedProceduresMeta = JSON.parse(fs.readFileSync(PROCEDURES_PATH, 'utf8'));
      return cachedProceduresMeta!;
    }
  } catch {
    // ignore read failure and return empty metadata
  }
  cachedProceduresMeta = {};
  return cachedProceduresMeta;
}

export function buildRequiredDocuments(ctx: ProcedureContext): string[] {
  const cat = ctx.offenceCategory;
  const text = ctx.description;
  const docs: string[] = [];

  if (cat.includes('राजस्व') || /राजश्व|राजस्व|रसिद|दाखिला/.test(text)) {
    docs.push(
      'राजश्व असुली रसिद तथा ठेलीको प्रमाणित प्रतिलिपि',
      'राजश्व दाखिला विवरण तथा बैंक दाखिला भौचर / बैंक स्टेटमेन्ट',
      'राजश्व संकलन तथा दाखिला रजिस्टर / नगद किताब',
      'सम्बन्धित कर्मचारी तथा सचिवको कार्यविवरण, जिम्मेवारी र अधिकार विवरण',
      'आन्तरिक तथा अन्तिम लेखापरीक्षण प्रतिवेदन'
    );
  } else if (cat.includes('खरिद') || cat.includes('ठेक्का') || /बोलपत्र|खरिद|ठेक्का/.test(text)) {
    docs.push(
      'खरिद गुरुयोजना तथा वार्षिक खरिद योजना',
      'लागत अनुमान, स्पेसिफिकेशन र बोलपत्र कागजात (Bidding Document)',
      'बोलपत्र मूल्याङ्कन समितिको प्रतिवेदन र निर्णय पुस्तिका',
      'सम्झौता पत्र, कार्यसम्पादन जमानत तथा भुक्तानी बिल भर्पाई'
    );
  } else if (cat.includes('निर्माण') || /सडक|पुल|भवन|गुणस्तर|निर्माण/.test(text)) {
    docs.push(
      'स्वीकृत डिजाइन, ड्रइङ तथा लागत अनुमान',
      'नापी किताब (MB), रनिङ बिल तथा भुक्तानी विवरण',
      'निर्माण सामग्रीको प्रयोगशाला परीक्षण (Lab Test) प्रतिवेदन',
      'प्राविधिक सुपरिवेक्षण तथा कार्यसम्पन्न प्रतिवेदन'
    );
  } else if (cat.includes('घुस') || cat.includes('रिसवत') || cat.includes('गैरकानूनी सम्पत्ति')) {
    docs.push(
      'सम्बन्धित पदाधिकारी/कर्मचारीको पदस्थापन तथा कार्यविवरण',
      'आरोपित कार्यसँग सम्बन्धित फाइल, निर्णय र टिप्पणी आदेश',
      'सम्पत्ति विवरण दाखिला अभिलेख तथा आय-व्यय स्रोत विवरण (आवश्यकतानुसार)',
      'प्रारम्भिक उजुरीसँग सम्बन्धित प्रमाणित कागजात वा अडियो/भिडियो/रसिद'
    );
  } else if (cat.includes('सम्पत्ति') || /हिनामिना|दुरुपयोग|गाडी|सवारी|जिन्सी/.test(text)) {
    docs.push(
      'जिन्सी खाता, मौज्दात विवरण तथा लगबुक',
      'सरकारी सम्पत्ति/सवारी साधन प्रयोगको स्वीकृति तथा इन्धन खर्च विवरण',
      'नगद/बैंक मौज्दात तथा भुक्तानी भौचर',
      'सम्बन्धित जिम्मेवार कर्मचारीको स्पष्टीकरण र कार्यालय अभिलेख'
    );
  } else if (cat.includes('आचरण') || cat.includes('अनुपस्थित') || cat.includes('सेवा') || cat.includes('बडापत्र')) {
    docs.push(
      'कर्मचारी हाजिरी अभिलेख (ई-हाजिरी वा हाजिरी रजिस्टर) तथा बिदा स्वीकृति विवरण',
      'कार्यालयको नागरिक बडापत्र र सेवा प्रवाह समयतालिका',
      'सेवाग्राहीको निवेदन दर्ता तथा फर्छ्यौट अभिलेख',
      'सम्बन्धित कर्मचारीको स्पष्टीकरण तथा कार्यालय प्रमुखको टिप्पणी'
    );
  } else {
    docs.push(
      'उजुरीमा उल्लेखित विषयसँग सम्बन्धित निर्णय, टिप्पणी आदेश र अभिलेख',
      'सम्बन्धित कार्यालय/पदाधिकारीको लिखित राय प्रतिक्रिया',
      'उजुरीको तथ्य पुष्टि गर्ने प्रमाणित कागजात'
    );
  }

  return docs;
}

export function recommendProcedureAndDecision(ctx: ProcedureContext): ProcedureRecommendation {
  const meta = loadProceduresMeta();
  const refs: string[] = [
    ...(meta.verified_statutory_sources || [
      'भ्रष्टाचार निवारण ऐन, २०५९ (दफा ३७, ३८)',
      'राष्ट्रिय सतर्कता केन्द्र (कार्य संचालन) नियमावली, २०६५',
      'राष्ट्रिय सतर्कता केन्द्र (कार्य व्यवस्थापन) निर्देशिका, २०६८',
    ]),
  ].filter(publicReference);

  const getStageRule = (stageId: string): string => {
    const st = meta.procedural_stages?.find((s) => s.id === stageId);
    return st?.rules?.[0] || '';
  };

  const requiredDocuments = buildRequiredDocuments(ctx);

  // Condition: Incomplete / vague complaint
  if (ctx.isIncomplete) {
    const stageRule = getStageRule('disposal_and_archiving');
    return {
      committeeDecision: VERIFIED_DECISIONS.INCOMPLETE_HOLD,
      alternativeDecisions: [VERIFIED_DECISIONS.BULLET_RESPONSE, VERIFIED_DECISIONS.EVIDENCE_HOLD],
      decisionRationale:
        'निर्देशिका, २०६८ को दफा ५.१(क) र ३.२ अनुसार प्रारम्भिक छानबिनमा आरोपित निकाय, घटना वा तथ्यगत आधार स्पष्ट नखुलेकाले थप स्पष्ट विवरण प्राप्त भएपछि कारबाही गर्ने गरी तामेलीमा राख्नु उपयुक्त हुन्छ।',
      investigationProcedure:
        'निर्देशिका, २०६८ दफा ४.१(ख) र ५.१(क) बमोजिम प्रारम्भिक अध्ययनमा तथ्य अपुग देखिएकोले कारण खोली प्रमुख अधिकृत समक्ष पेश गरी तामेलीमा राखी अभिलेखीकरण गर्ने र थप स्पष्ट विवरण प्राप्त भएमा पुनः छानबिन प्रक्रिया सञ्चालन गर्ने।',
      requiredDocuments: ['स्पष्ट आरोपित व्यक्ति/निकाय र घटनाको मिति/स्थान खुल्ने थप विवरण', 'प्रारम्भिक प्रमाण वा कागजात'],
      legalAndProceduralReferences: stageRule ? [...refs, stageRule] : refs,
    };
  }

  // Condition: Addressed to CIAA (बोधार्थ to NVC)
  if (ctx.isAddressedToCiaa) {
    const stageRule = getStageRule('other_agency_jurisdiction');
    return {
      committeeDecision: VERIFIED_DECISIONS.CIAA_HOLD,
      alternativeDecisions: [VERIFIED_DECISIONS.OTHER_AGENCY_FORWARD],
      decisionRationale:
        'निर्देशिका, २०६८ को दफा ५.१(च) बमोजिम अख्तियार दुरुपयोग अनुसन्धान आयोगलाई सम्बोधन गरी केन्द्रलाई बोधार्थ दिइएको उजुरीमा आयोगबाट कारबाही भइरहेको हुन सक्ने व्यहोरा खोली छायाप्रति सहित आयोगमा पत्राचार गरी तामेलीमा राख्नु उपयुक्त हुन्छ।',
      investigationProcedure:
        'निर्देशिका, २०६८ दफा ५.१(च) र (छ) अनुसार आयोगबाट कारबाही भइरहेको हुन सक्ने व्यहोरा खोली उजुरीको छायाप्रति सहित अख्तियार दुरुपयोग अनुसन्धान आयोगमा पत्राचार गरी प्रमुख अधिकृतको स्वीकृतिमा तामेलीमा राख्ने।',
      requiredDocuments,
      legalAndProceduralReferences: stageRule ? [...refs, stageRule] : refs,
    };
  }

  // Condition: Out of NVC jurisdiction or addressed to another competent agency
  if (ctx.isOutOfJurisdiction || ctx.isAddressedToOtherAgency) {
    const stageRule = getStageRule('other_agency_jurisdiction');
    return {
      committeeDecision: VERIFIED_DECISIONS.OTHER_AGENCY_FORWARD,
      alternativeDecisions: [VERIFIED_DECISIONS.INVESTIGATE_AND_ACT, VERIFIED_DECISIONS.EVIDENCE_HOLD],
      decisionRationale:
        'निर्देशिका, २०६८ को दफा ५.१(झ) र (ञ) अनुसार केन्द्रको प्रत्यक्ष कार्यक्षेत्रभन्दा बाहिर वा अन्य निकायलाई सम्बोधित उजुरी आवश्यक छानबिन एवं कारबाही गरी केन्द्रलाई जानकारी पठाउन सम्बन्धित निकायमा लेखी पठाई तामेलीमा राख्नु उपयुक्त हुन्छ।',
      investigationProcedure:
        'निर्देशिका, २०६८ दफा ५.१(झ) बमोजिम प्रमुख अधिकृतको स्वीकृति लिई उजुरीको प्रतिलिपि सहित सम्बन्धित अधिकारप्राप्त निकायमा छानबिन तथा कारबाही गरी जानकारी पठाउन पत्राचार गर्ने र प्राप्त जानकारी पश्चात् तामेलीमा राख्ने।',
      requiredDocuments,
      legalAndProceduralReferences: stageRule ? [...refs, stageRule] : refs,
    };
  }

  // Condition D: Field / technical inspection needed (infrastructure, construction quality, field verification)
  if (ctx.needsFieldInspection) {
    const stageRule = getStageRule('field_inspection');
    return {
      committeeDecision: VERIFIED_DECISIONS.FORM_TEAM,
      alternativeDecisions: [
        VERIFIED_DECISIONS.INVESTIGATE_AND_REPORT,
        VERIFIED_DECISIONS.DOCS_AND_RESPONSE,
      ],
      decisionRationale:
        'नियमावली, २०६५ को नियम १३–२४ र निर्देशिका, २०६८ को दफा ६.५ तथा ८.१ बमोजिम निर्माण कार्य वा स्थलगत वास्तविकताको प्राविधिक परीक्षण, नापजाँच र प्रयोगशाला परीक्षण बिना अनियमितता यकिन गर्न नसकिने भएकाले टोली गठन गर्नु उपयुक्त हुन्छ।',
      investigationProcedure:
        'भ्रष्टाचार निवारण ऐन, २०५९ दफा ३८, नियमावली, २०६५ नियम १२–२४ तथा निर्देशिका, २०६८ दफा ४.८, ६.५ र ८.१३ बमोजिम स्वीकृत कार्यविवरण (TOR) सहित प्राविधिक तथा छानबिन टोली खटाई स्थलगत निरीक्षण, नापजाँच र प्रयोगशाला परीक्षण गरी ७ दिनभित्र प्रतिवेदन पेश गर्ने।',
      requiredDocuments,
      legalAndProceduralReferences: stageRule ? [...refs, stageRule] : refs,
    };
  }

  // Condition C: Serious / multi-party / high-risk corruption or bribery
  if (ctx.priority === 'उच्च' && (ctx.needsMultiPartyInvestigation || ctx.offenceCategory === 'भ्रष्टाचार' || ctx.offenceCategory === 'घुस वा रिसवत' || ctx.offenceCategory === 'गैरकानूनी सम्पत्ति आर्जन')) {
    // For revenue misappropriation or office-level accounting audit, office investigation report + docs/team are both relevant
    if (/राजस्व|राजश्व|दाखिला|रसिद|गाउँपालिका|नगरपालिका/.test(ctx.description)) {
      const stageRule = getStageRule('investigation_directive');
      return {
        committeeDecision: VERIFIED_DECISIONS.INVESTIGATE_AND_REPORT,
        alternativeDecisions: [
          VERIFIED_DECISIONS.DOCS_AND_RESPONSE,
          VERIFIED_DECISIONS.FORM_TEAM,
        ],
        decisionRationale:
          'निर्देशिका, २०६८ को दफा ४.१(ग) र (घ)(२) तथा नियमावली, २०६५ को नियम ५ बमोजिम सरकारी राजश्व असुली, बैंक दाखिला र रसिद अभिलेखको वास्तविकता सम्बन्धित निकायबाट तत्काल छानबिन गरी प्रमाणित कागजात र राय सहितको प्रतिवेदन माग गर्नु व्यावहारिक हुन्छ।',
        investigationProcedure:
          'निर्देशिका, २०६८ दफा ४.१(घ)(२) र ४.२–४.३ बमोजिम प्रमुख अधिकृतको स्वीकृतिमा राजश्व असुली, दाखिला र खर्चसम्बन्धी प्रमाणित अभिलेख सहित छानबिन प्रतिवेदन पठाउन निश्चित म्याद तोकी पत्राचार गर्ने (जवाफ नआएमा १५ र ७ दिने ताकेता); कसुर देखिएमा नियमावली नियम ८(३) अनुसार अख्तियार दुरुपयोग अनुसन्धान आयोगमा लेखी पठाउने।',
        requiredDocuments,
        legalAndProceduralReferences: stageRule ? [...refs, stageRule] : refs,
      };
    }

    const stageRule = getStageRule('investigation_team');
    return {
      committeeDecision: VERIFIED_DECISIONS.FORM_TEAM,
      alternativeDecisions: [
        VERIFIED_DECISIONS.DOCS_AND_RESPONSE,
        VERIFIED_DECISIONS.INVESTIGATE_AND_REPORT,
      ],
      decisionRationale:
        'नियमावली, २०६५ को नियम १२ र निर्देशिका, २०६८ को दफा ४.८ बमोजिम गम्भीर प्रकृतिको भ्रष्टाचार वा बहुपक्षीय अनियमिततामा अधिकृत स्तरको संयोजकत्वमा छानबिन/अन्वेषण टोली गठन गरी तथ्य र प्रमाण सङ्कलन गर्नु उपयुक्त हुन्छ।',
      investigationProcedure:
        'निर्देशिका, २०६८ दफा ४.५, ४.८ र ६.७ तथा नियमावली, २०६५ नियम १२ बमोजिम अधिकृत स्तरको संयोजकत्वमा छानबिन टोली गठन गरी कार्यविवरण (TOR) सहित विवरण/कागजात सङ्कलन र कार्य सम्पन्न भएको ७ दिनभित्र राय सहितको प्रतिवेदन पेश गर्ने।',
      requiredDocuments,
      legalAndProceduralReferences: stageRule ? [...refs, stageRule] : refs,
    };
  }

  // Condition E: Sufficient facts for administrative/disciplinary action (e.g., clear employee attendance/conduct)
  if (ctx.hasSufficientFactsForAction) {
    const stageRule = getStageRule('forward_for_action');
    return {
      committeeDecision: VERIFIED_DECISIONS.ACTION_AND_INFO,
      alternativeDecisions: [
        VERIFIED_DECISIONS.INVESTIGATE_AND_ACT,
        VERIFIED_DECISIONS.BULLET_RESPONSE,
      ],
      decisionRationale:
        'नियमावली, २०६५ को नियम ८(२)-(३) र निर्देशिका, २०६८ को दफा ४.१(घ)(३) तथा ५.१(घ) बमोजिम कर्मचारी आचरण वा सेवा प्रवाहसम्बन्धी विषयमा सम्बन्धित निकायबाट छानबिन तथा कानून बमोजिम कारबाही गरी केन्द्रलाई जानकारी मगाउनु प्रभावकारी हुन्छ।',
      investigationProcedure:
        'निर्देशिका, २०६८ दफा ४.१(घ)(३) र नियमावली, २०६५ नियम ८ बमोजिम सम्बन्धित कार्यालय वा तालुक निकायमा आवश्यक छानबिन तथा प्रचलित कानून बमोजिम कारबाही गरी सोको जानकारी केन्द्रमा पठाउन लेखी पठाउने; सुधार नभएमा अख्तियारवाला समक्ष लेखी पठाउने।',
      requiredDocuments,
      legalAndProceduralReferences: stageRule ? [...refs, stageRule] : refs,
    };
  }

  // Condition A / B: Default preliminary documents & response
  if (ctx.priority === 'मध्यम') {
    const stageRule = getStageRule('request_documents');
    return {
      committeeDecision: VERIFIED_DECISIONS.DOCS_AND_RESPONSE,
      alternativeDecisions: [
        VERIFIED_DECISIONS.INVESTIGATE_AND_REPORT,
        VERIFIED_DECISIONS.BULLET_RESPONSE,
      ],
      decisionRationale:
        'निर्देशिका, २०६८ को दफा ४.१(ग) र नियमावली, २०६५ को नियम ५ बमोजिम प्रारम्भिक उजुरीबाटै निष्कर्षमा पुग्न पर्याप्त प्रमाण संलग्न नदेखिएकाले सम्बद्ध कागजात र राय प्रतिक्रिया माग गरी तथ्य यकिन गर्नु उपयुक्त हुन्छ।',
      investigationProcedure:
        'निर्देशिका, २०६८ दफा ४.१(ग) र ४.२ अनुसार निश्चित म्याद तोकी सम्बन्धित कार्यालयबाट प्रमाणित विवरण र कागजात सहित बुँदागत राय/प्रतिक्रिया माग गर्ने (जवाफ नआएमा १५ र ७ दिने ताकेता) र नियमावली नियम २९ अनुसार ६ महिनाभित्र टुङ्गो लगाउने।',
      requiredDocuments,
      legalAndProceduralReferences: stageRule ? [...refs, stageRule] : refs,
    };
  }

  const stageRule = getStageRule('request_opinion_response');
  return {
    committeeDecision: VERIFIED_DECISIONS.BULLET_RESPONSE,
    alternativeDecisions: [
      VERIFIED_DECISIONS.DOCS_AND_RESPONSE,
      VERIFIED_DECISIONS.EVIDENCE_HOLD,
    ],
    decisionRationale:
      'निर्देशिका, २०६८ को दफा ४.१(ग) र (घ)(२) अनुसार न्यून जोखिम वा सामान्य प्रकृतिको उजुरी भएकाले सम्बन्धित निकायबाट बुँदागत राय प्रतिक्रिया माग गरी तथ्य स्पष्ट पार्नु उपयुक्त हुन्छ।',
    investigationProcedure:
      'निर्देशिका, २०६८ दफा ४.१–४.२ बमोजिम उजुरीमा उल्लेखित विषयमा बुँदागत राय/प्रतिक्रिया माग गरी प्राप्त विवरणका आधारमा फर्छ्यौट वा तामेली (दफा ५.१) गर्ने।',
    requiredDocuments,
    legalAndProceduralReferences: stageRule ? [...refs, stageRule] : refs,
  };
}

export function retrieveProceduralKnowledge(query: string): ProceduralKnowledgeSource[] {
  const text = query.trim().toLowerCase();
  const asksTamele = /तामेली|तामेलि|फर्छ्यौट|फर्छ्योट/.test(text);
  const asksDirective = /सुझाव|निर्देशन|कारबाही|कारवाही|सुधार/.test(text);
  const asksInvestigation =
    /छानबिन|छानविन|अनुसन्धान|जाँचबुझ|कसरी/.test(text) ||
    (/प्रक्रिया|प्रक्रियागत/.test(text) &&
      /उजुरी|केन्द्र|अख्तियार|छानबिन|छानविन|अनुसन्धान|भ्रष्टाचार निवारण ऐन/.test(text));
  if (!asksTamele && !asksDirective && !asksInvestigation) return [];

  const stageIds = new Set<string>();
  if (asksTamele) {
    stageIds.add('disposal_and_archiving');
    stageIds.add('other_agency_jurisdiction');
  }
  if (asksDirective) {
    stageIds.add('nature_and_severity');
    stageIds.add('forward_for_action');
  }
  if (asksInvestigation) {
    stageIds.add('preliminary_examination');
    stageIds.add('request_documents');
    stageIds.add('request_opinion_response');
    stageIds.add('investigation_directive');
    if (/भ्रष्टाचार|अनियमितता|कसुर|टोली|गठन/.test(text)) {
      stageIds.add('investigation_team');
      stageIds.add('forward_for_action');
    }
  }

  return (loadProceduresMeta().procedural_stages || [])
    .filter((stage) => stageIds.has(stage.id) && stage.rules.length > 0)
    .map((stage) => ({
      id: stage.id,
      title: stage.title,
      rules: stage.rules,
    }));
}
