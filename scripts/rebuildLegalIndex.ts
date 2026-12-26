import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'nepal_laws_local_ai');
const STRUCTURED_PATH = path.join(DATA_DIR, 'laws_structured.json');
const CHUNKS_PATH = path.join(DATA_DIR, 'laws_chunks.jsonl');
const SUPPLEMENTAL_CHUNKS_PATH = path.join(DATA_DIR, 'project_pdf_chunks.jsonl');
const INGESTION_REPORT_PATH = path.join(DATA_DIR, 'project_pdf_ingestion_report.json');
const INDEX_PATH = path.join(DATA_DIR, 'legal_index.json');
const PROCEDURES_PATH = path.join(DATA_DIR, 'nvc_procedures.json');
const CHECKPOINT_PATH = path.join(DATA_DIR, '.rebuild_checkpoint.json');
const MANIFEST_PATH = path.join(DATA_DIR, 'legal_index_manifest.json');

export const LEGAL_INDEX_VERSION = '2.0.0';

function sha256File(file: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function combinedSourceHash(): string {
  const primary = fs.existsSync(CHUNKS_PATH) ? fs.readFileSync(CHUNKS_PATH) : Buffer.from('');
  const supplemental = fs.existsSync(SUPPLEMENTAL_CHUNKS_PATH)
    ? fs.readFileSync(SUPPLEMENTAL_CHUNKS_PATH)
    : Buffer.from('');
  return crypto.createHash('sha256').update(primary).update(Buffer.from('\n')).update(supplemental).digest('hex');
}

function promoteFile(target: string, temporary: string) {
  const backup = `${target}.atomic-backup-${Date.now()}`;
  if (fs.existsSync(target)) fs.renameSync(target, backup);
  try {
    fs.renameSync(temporary, target);
  } catch (error) {
    if (fs.existsSync(backup)) fs.renameSync(backup, target);
    throw error;
  }
  if (fs.existsSync(backup)) fs.rmSync(backup);
}

interface RawSubSection {
  नं?: string;
  text?: string;
}

interface RawSection {
  दफा_नं?: string;
  नियम_नं?: string;
  शीर्षक?: string;
  text?: string;
  प्रारम्भिक_पाठ?: string;
  उपदफा?: RawSubSection[];
  text_integrity_status?: string;
  verification_method?: string;
}

interface RawChapter {
  परिच्छेद_नं?: string | null;
  शीर्षक?: string | null;
  दफा?: RawSection[];
  नियम?: RawSection[];
}

interface RawAct {
  id: string;
  नाम: string;
  प्रकार?: string;
  प्रस्तावना_तथा_अग्रपाठ?: string;
  परिच्छेद?: RawChapter[];
  द्रष्टव्य?: string;
  structured_kb?: Record<string, unknown>;
}

interface RawChunk {
  id: string;
  ऐन: string;
  परिच्छेद?: string | null;
  दफा?: string | null;
  उपदफा?: string | null;
  भाग?: number | null;
  text: string;
  text_integrity_status?: string;
  verification_method?: string;
  verification_status?: 'verification_pending' | 'verified' | 'rejected';
}

const NEPALI_DIGITS: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
};

export function normalizeDigits(input?: string | null): string {
  if (!input) return '';
  return String(input).replace(/[०-९]/g, (d) => NEPALI_DIGITS[d] || d).trim();
}

function extractActYear(actName: string): string | null {
  const m = actName.match(/([०-९0-9]{4})\s*$/);
  return m ? m[1] : null;
}

function extractClauses(text: string): string[] {
  const matches = text.match(/\([क-ह]\)/g) || [];
  return [...new Set(matches.map((m) => m.replace(/[()]/g, '')))];
}

function inferLegalCategory(actName: string, text: string): string {
  if (/भ्रष्टाचार|अख्तियार|सम्पत्ति शुद्धिकरण|विशेष अदालत/.test(actName)) return 'भ्रष्टाचार नियन्त्रण तथा अख्तियार';
  if (/सार्वजनिक खरिद|निर्माण व्यवसाय|आर्थिक कार्यविधि|लेखापरीक्षण/.test(actName)) return 'सार्वजनिक खरिद तथा आर्थिक प्रशासन';
  if (/निजामती|कर्मचारी|प्रहरी|सशस्त्र|सैनिक|शिक्षा|स्वास्थ्य सेवा/.test(actName)) return 'सार्वजनिक सेवा तथा कर्मचारी कानून';
  if (/स्थानीय सरकार|स्थानीय प्रशासन|प्रदेश|सङ्घ/.test(actName)) return 'स्थानीय तथा संघीय शासन';
  if (/राजश्व|कर|भन्सार|अन्तः शुल्क|मूल्य अभिवृद्धि/.test(actName)) return 'राजश्व तथा कर कानून';
  if (/सुशासन|सूचनाको हक|अनुगमन तथा मूल्याङ्कन/.test(actName)) return 'सुशासन, पारदर्शिता तथा अनुगमन';
  if (/मुलुकी|फौजदारी|देवानी/.test(actName)) return 'सामान्य फौजदारी तथा देवानी संहिता';
  if (/भ्रष्टाचार|रिसवत|घुस|हिनामिना/.test(text)) return 'भ्रष्टाचार सम्बन्धी व्यवस्था';
  return 'क्षेत्रगत विशेष कानून';
}

interface ConceptRule {
  concept: string;
  offence: string;
  indexKey: string;
  pattern: RegExp;
}

const CONCEPT_RULES: ConceptRule[] = [
  {
    concept: 'सार्वजनिक सम्पत्तिको हिनामिना वा दुरुपयोग',
    offence: 'सरकारी सम्पत्तिको हिनामिना वा दुरुपयोग',
    indexKey: 'public_property_misappropriation_index',
    pattern: /हिनामिना|दुरुपयोग|मासेमा|सरकारी सम्पत्ति|सार्वजनिक सम्पत्ति|कब्जा|हानी\s*नोक्सानी|हानि\s*पुर्‍याउने/,
  },
  {
    concept: 'राजश्व अपचलन वा चुहावट',
    offence: 'राजस्व चुहावट वा अपचलन',
    indexKey: 'revenue_misappropriation_index',
    pattern: /राजश्व|राजस्व|कर\s*असुली|दाखिला|चुहावट|सरकारी\s*कोष|राजस्व\s*खाता|दस्तुर/,
  },
  {
    concept: 'रिसवत वा घुस लेनदेन',
    offence: 'घुस वा रिसवत',
    indexKey: 'bribery_index',
    pattern: /रिसवत|रिश्वत|घुस|रकम\s*लिई|बकस|नजराना/,
  },
  {
    concept: 'भ्रष्टाचार तथा गैरकानूनी सम्पत्ति',
    offence: 'भ्रष्टाचार',
    indexKey: 'corruption_index',
    pattern: /भ्रष्टाचार|अस्वाभाविक\s*सम्पत्ति|गैरकानूनी\s*लाभ|गैरकानूनी\s*सम्पत्ति|गलत\s*लिखत|झुट्टा\s*विवरण/,
  },
  {
    concept: 'सार्वजनिक खरिद तथा ठेक्का अनियमितता',
    offence: 'सार्वजनिक खरिद तथा ठेक्कापट्टामा अनियमितता',
    indexKey: 'procurement_irregularity_index',
    pattern: /बोलपत्र|खरिद|ठेक्का|लागत\s*अनुमान|प्रस्ताव|बोलकबोल|गुणस्तर|निर्माण\s*कार्य|कालो\s*सूची/,
  },
  {
    concept: 'अधिकार वा पदको दुरुपयोग',
    offence: 'अधिकारको दुरुपयोग',
    indexKey: 'abuse_of_authority_index',
    pattern: /अधिकारको\s*दुरुपयोग|पदीय\s*दुरुपयोग|ओहदा|अधिकारक्षेत्र|बदनियत/,
  },
  {
    concept: 'कर्मचारी आचरण र अनुशासन',
    offence: 'कर्मचारी आचरणसम्बन्धी कसुर',
    indexKey: 'employee_conduct_index',
    pattern: /आचरण|विभागीय\s*सजाय|गैरहाजिर|अनुपस्थित|अनुशासन|चेतावनी|नसिहत|बर्खास्त|समयपालन/,
  },
  {
    concept: 'नागरिक सेवा प्रवाह तथा सुशासन',
    offence: 'सेवाप्रवाहमा अनियमितता',
    indexKey: 'public_service_delivery_index',
    pattern: /नागरिक\s*बडापत्र|सेवा\s*प्रवाह|ढिलासुस्ती|गुनासो|जिम्मेवारी|पारदर्शिता|उत्तरदायित्व|सतर्कता/,
  },
];

function extractConceptsAndOffences(actName: string, text: string): {
  concepts: string[];
  offences: string[];
  indexKeys: string[];
} {
  const combined = `${actName} ${text}`;
  const concepts = new Set<string>();
  const offences = new Set<string>();
  const indexKeys = new Set<string>();

  for (const rule of CONCEPT_RULES) {
    if (rule.pattern.test(combined)) {
      concepts.add(rule.concept);
      offences.add(rule.offence);
      indexKeys.add(rule.indexKey);
    }
  }
  return {
    concepts: [...concepts],
    offences: [...offences],
    indexKeys: [...indexKeys],
  };
}

function inferApplicablePerson(actName: string, text: string): string[] {
  const combined = `${actName} ${text}`;
  const persons = new Set<string>();
  if (/राष्ट्रसेवक/.test(combined)) persons.add('राष्ट्रसेवक');
  if (/सार्वजनिक\s*पद\s*धारण/.test(combined)) persons.add('सार्वजनिक पद धारण गरेको व्यक्ति');
  if (/निजामती\s*कर्मचारी/.test(combined)) persons.add('निजामती कर्मचारी');
  if (/स्थानीय\s*तह|गाउँपालिका|नगरपालिका|प्रमुख\s*प्रशासकीय/.test(combined)) persons.add('स्थानीय तहका पदाधिकारी तथा कर्मचारी');
  if (/बोलपत्रदाता|निर्माण\s*व्यवसायी|आपूर्तिकर्ता|परामर्शदाता/.test(combined)) persons.add('निर्माण व्यवसायी / आपूर्तिकर्ता');
  if (/सङ्गठित\s*संस्था|सार्वजनिक\s*संस्था/.test(combined)) persons.add('सार्वजनिक संस्थाका पदाधिकारी/कर्मचारी');
  if (persons.size === 0 && /कर्मचारी|अधिकृत|कार्यालय\s*प्रमुख/.test(combined)) persons.add('सरकारी/सार्वजनिक कर्मचारी');
  return [...persons];
}

function extractAmendmentStatus(note?: string): string {
  if (!note || !note.trim()) return 'प्रचलित (स्रोत दस्तावेजमा संशोधन टिप्पणी उल्लेख नभएको)';
  if (/खारेज/.test(note)) return 'खारेज/संशोधन टिप्पणी सहित — मूल पाठ जाँच गर्नुहोस्';
  if (/संशोधन/.test(note)) return 'संशोधन सहित प्रचलित';
  return note.slice(0, 140).trim();
}

function extractSectionTitleFromText(text: string, secNo?: string | null): string | null {
  const firstLine = (text || '').split('\n')[0] || '';
  const m = firstLine.match(/(?:दफा|नियम)\s*[०-९0-9]+[क-ह]*\s*[:\-–]\s*(.+)$/);
  if (m) return m[1].trim();
  if (secNo && firstLine.includes('|')) {
    const afterPipe = firstLine.split('|').slice(1).join('|').trim();
    return afterPipe.replace(/^(?:दफा|नियम)\s*[०-९0-9]+[क-ह]*\s*[:\-–]?\s*/, '').trim() || null;
  }
  return null;
}

function rebuildAll() {
  console.log('Reading laws_structured.json and laws_chunks.jsonl...');
  const structured: RawAct[] = JSON.parse(fs.readFileSync(STRUCTURED_PATH, 'utf8'));
  const chunkLines = fs.readFileSync(CHUNKS_PATH, 'utf8').split('\n').filter(Boolean);

  fs.writeFileSync(
    CHECKPOINT_PATH,
    JSON.stringify({ stage: 'started', timestamp: new Date().toISOString(), totalChunks: chunkLines.length }, null, 2)
  );

  // Build lookup map from structured acts: actName -> sectionNumber -> metadata
  const actMetaMap = new Map<string, {
    docId: string;
    type: string;
    year: string | null;
    preamble: string;
    note: string;
    amendmentStatus: string;
    sections: Map<string, {
      title: string | null;
      chapter: string | null;
      fullText: string;
      textIntegrityStatus?: string;
      verificationMethod?: string;
    }>;
  }>();

  for (const act of structured) {
    const secMap = new Map<string, {
      title: string | null;
      chapter: string | null;
      fullText: string;
      textIntegrityStatus?: string;
      verificationMethod?: string;
    }>();
    const actConcepts = new Set<string>();
    const actOffences = new Set<string>();
    const actPersons = new Set<string>();

    for (const ch of act.परिच्छेद || []) {
      const chLabel = [ch.परिच्छेद_नं, ch.शीर्षक].filter(Boolean).join(' ').trim() || null;
      const secs = ch.दफा || ch.नियम || [];
      for (const s of secs) {
        const sNo = normalizeDigits(s.दफा_नं || s.नियम_नं || '');
        const sText = s.text || '';
        if (sNo) {
          secMap.set(sNo, {
            title: s.शीर्षक || null,
            chapter: chLabel,
            fullText: sText,
            textIntegrityStatus: s.text_integrity_status,
            verificationMethod: s.verification_method,
          });
        }
        const info = extractConceptsAndOffences(act.नाम, `${s.शीर्षक || ''} ${sText}`);
        info.concepts.forEach((c) => actConcepts.add(c));
        info.offences.forEach((o) => actOffences.add(o));
        inferApplicablePerson(act.नाम, sText).forEach((p) => actPersons.add(p));
      }
    }

    const year = extractActYear(act.नाम);
    const amendmentStatus = extractAmendmentStatus(act.द्रष्टव्य);

    actMetaMap.set(act.नाम, {
      docId: act.id,
      type: act.प्रकार || 'ऐन',
      year,
      preamble: act.प्रस्तावना_तथा_अग्रपाठ || '',
      note: act.द्रष्टव्य || '',
      amendmentStatus,
      sections: secMap,
    });

    // Enrich structured act without mutating original fields
    act.structured_kb = {
      ऐनको_नाम: act.नाम,
      ऐनको_साल: year,
      प्रकार: act.प्रकार || 'ऐन',
      प्रस्तावना_तथा_उद्देश्य: act.प्रस्तावना_तथा_अग्रपाठ ? act.प्रस्तावना_तथा_अग्रपाठ.slice(0, 600) : null,
      सम्बन्धित_कसुर: [...actOffences],
      सम्बन्धित_कानूनी_अवधारणा: [...actConcepts],
      सम्बन्धित_व्यक्ति_वा_निकाय: [...actPersons],
      संशोधन_तथा_वर्तमान_अवस्था: amendmentStatus,
      परिच्छेद_संख्या: (act.परिच्छेद || []).length,
      दफा_संख्या: secMap.size,
    };
  }

  // Process chunks with deduplication and parent-child metadata
  const seenDedupKeys = new Set<string>();
  const enrichedLines: string[] = [];
  let deduplicatedCount = 0;

  const domainIndices: Record<string, string[]> = {
    corruption_index: [],
    public_property_misappropriation_index: [],
    revenue_misappropriation_index: [],
    bribery_index: [],
    procurement_irregularity_index: [],
    abuse_of_authority_index: [],
    employee_conduct_index: [],
    public_service_delivery_index: [],
  };

  const actLookup: Record<string, { document_id: string; act_year: string | null; document_type: string; chunk_ids: string[] }> = {};
  const sectionLookup: Record<string, string[]> = {};

  for (let i = 0; i < chunkLines.length; i++) {
    const raw: RawChunk = JSON.parse(chunkLines[i]);
    const actName = raw.ऐन;
    const actMeta = actMetaMap.get(actName);
    const secNoRaw = raw.दफा || null;
    const secNoNorm = normalizeDigits(secNoRaw);
    const subSecRaw = raw.उपदफा || null;
    const subSecNorm = normalizeDigits(subSecRaw);

    const dedupKey = `${actName}|${secNoNorm}|${subSecNorm}|${(raw.text || '').trim()}`;
    if (seenDedupKeys.has(dedupKey)) {
      deduplicatedCount++;
      continue;
    }
    seenDedupKeys.add(dedupKey);

    const secInfo = actMeta?.sections.get(secNoNorm);
    const sectionTitle = secInfo?.title || extractSectionTitleFromText(raw.text, secNoRaw);
    const clauses = extractClauses(raw.text);
    const { concepts, offences, indexKeys } = extractConceptsAndOffences(actName, `${sectionTitle || ''} ${raw.text}`);
    const applicablePerson = inferApplicablePerson(actName, raw.text);
    const legalCategory = inferLegalCategory(actName, raw.text);

    const enriched = {
      // Preserve original fields for full backward compatibility
      id: raw.id,
      ऐन: raw.ऐन,
      परिच्छेद: raw.परिच्छेद ?? secInfo?.chapter ?? null,
      दफा: raw.दफा ?? null,
      उपदफा: raw.उपदफा ?? null,
      भाग: raw.भाग ?? null,
      text: raw.text,
      // Standardized enriched metadata (5.1)
      chunk_id: raw.id,
      document_id: actMeta?.docId || null,
      act_name: actName,
      act_year: actMeta?.year || extractActYear(actName),
      document_type: actMeta?.type || (actName.includes('नियमावली') ? 'नियमावली' : 'ऐन'),
      section_number: secNoRaw,
      section_number_norm: secNoNorm || null,
      section_title: sectionTitle,
      subsection_number: subSecRaw,
      clause_number: clauses.length > 0 ? clauses : null,
      parent_section_id: actMeta?.docId && secNoNorm ? `${actMeta.docId}-sec-${secNoNorm}` : null,
      legal_category: legalCategory,
      legal_concepts: concepts,
      offence_type: offences,
      applicable_person: applicablePerson,
      legal_text: raw.text,
      source_document: 'nepal_laws_local_ai/laws_structured.json',
      source_page: raw.परिच्छेद ?? secInfo?.chapter ?? null,
      effective_date: null,
      amendment_status: actMeta?.amendmentStatus || 'प्रचलित (स्रोत दस्तावेजमा संशोधन टिप्पणी उल्लेख नभएको)',
      text_integrity_status:
        secInfo?.textIntegrityStatus || raw.text_integrity_status || null,
      verification_method:
        secInfo?.verificationMethod || raw.verification_method || null,
      // New material is searchable immediately, but must be reviewed by an admin
      // before it can be used as a verified legal source.
      verification_status:
        raw.verification_status ||
        (secInfo?.textIntegrityStatus === 'source_verified' || raw.text_integrity_status === 'source_verified'
          ? 'verified'
          : 'verification_pending'),
    };

    enrichedLines.push(JSON.stringify(enriched));

    // Populate indices
    for (const key of indexKeys) {
      if (domainIndices[key]) {
        domainIndices[key].push(enriched.chunk_id);
      }
    }

    if (!actLookup[actName]) {
      actLookup[actName] = {
        document_id: enriched.document_id || '',
        act_year: enriched.act_year,
        document_type: enriched.document_type,
        chunk_ids: [],
      };
    }
    actLookup[actName].chunk_ids.push(enriched.chunk_id);

    if (secNoNorm) {
      const sKey = `${actName}::${secNoNorm}`;
      if (!sectionLookup[sKey]) sectionLookup[sKey] = [];
      sectionLookup[sKey].push(enriched.chunk_id);
    }
  }

  // Write enriched files
  const chunksTemporary = `${CHUNKS_PATH}.rebuild-${Date.now()}`;
  const structuredTemporary = `${STRUCTURED_PATH}.rebuild-${Date.now()}`;
  fs.writeFileSync(chunksTemporary, enrichedLines.join('\n') + '\n', 'utf8');
  fs.writeFileSync(structuredTemporary, JSON.stringify(structured, null, 2), 'utf8');
  promoteFile(CHUNKS_PATH, chunksTemporary);
  promoteFile(STRUCTURED_PATH, structuredTemporary);

  const indexPayload = {
    version: LEGAL_INDEX_VERSION,
    built_at: new Date().toISOString(),
    source_acts_count: structured.length,
    total_chunks_count: enrichedLines.length,
    deduplicated_removed: deduplicatedCount,
    source_chunks_sha256: sha256File(CHUNKS_PATH),
    structured_source_sha256: sha256File(STRUCTURED_PATH),
    domain_indices: domainIndices,
    act_lookup: actLookup,
    section_lookup: sectionLookup,
  };
  const indexTemporary = `${INDEX_PATH}.rebuild-${Date.now()}`;
  fs.writeFileSync(indexTemporary, JSON.stringify(indexPayload, null, 2), 'utf8');
  promoteFile(INDEX_PATH, indexTemporary);

  // Preserve nvc_procedures.json if already built with NVC Rules 2065 & Directives 2068
  if (!fs.existsSync(PROCEDURES_PATH)) {
    const pca = structured.find((a) => (a.नाम || '').includes('भ्रष्टाचार निवारण ऐन, २०५९'));
    const goodGov = structured.find((a) => (a.नाम || '').includes('सुशासन (व्यवस्थापन तथा सञ्चालन) ऐन, २०६४'));

    const nvcProcedures = {
      version: LEGAL_INDEX_VERSION,
      built_at: new Date().toISOString(),
      verified_statutory_sources: [
        pca ? `${pca.नाम} (दफा ३७, ३८)` : 'भ्रष्टाचार निवारण ऐन, २०५९',
        goodGov ? `${goodGov.नाम}` : 'सुशासन (व्यवस्थापन तथा सञ्चालन) ऐन, २०६४',
        'प्रणालीमा विद्यमान स्वीकृत समिति निर्णय ढाँचा',
      ],
      missing_workspace_documents: [],
      nvc_mandate_summary:
        'भ्रष्टाचार निवारण ऐन, २०५९ को दफा ३७ र ३८ अनुसार राष्ट्रिय सतर्कता केन्द्र प्रधानमन्त्रीको प्रत्यक्ष रेखदेख र नियन्त्रणमा रहने निकाय हो।',
    };
    fs.writeFileSync(PROCEDURES_PATH, JSON.stringify(nvcProcedures, null, 2), 'utf8');
  }

  fs.writeFileSync(
    CHECKPOINT_PATH,
    JSON.stringify({
      stage: 'completed',
      timestamp: new Date().toISOString(),
      version: LEGAL_INDEX_VERSION,
      acts: structured.length,
      chunks: enrichedLines.length,
      deduplicatedRemoved: deduplicatedCount,
    }, null, 2)
  );
  const existingManifest = fs.existsSync(MANIFEST_PATH)
    ? JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
    : {};
  const manifest = {
    ...existingManifest,
    version: 1,
    updated_at: new Date().toISOString(),
    source_hash: combinedSourceHash(),
    bm25_index_source_hash: combinedSourceHash(),
    ingestion_report_sha256: fs.existsSync(INGESTION_REPORT_PATH)
      ? crypto.createHash('sha256').update(fs.readFileSync(INGESTION_REPORT_PATH)).digest('hex')
      : '',
    bm25_index: {
      file: path.basename(INDEX_PATH),
      sha256: sha256File(INDEX_PATH),
    },
  };
  fs.writeFileSync(`${MANIFEST_PATH}.tmp`, JSON.stringify(manifest, null, 2), 'utf8');
  fs.renameSync(`${MANIFEST_PATH}.tmp`, MANIFEST_PATH);

  console.log('Rebuild completed:', {
    version: LEGAL_INDEX_VERSION,
    acts: structured.length,
    chunks: enrichedLines.length,
    deduplicatedRemoved: deduplicatedCount,
    domainIndexCounts: Object.fromEntries(
      Object.entries(domainIndices).map(([k, v]) => [k, v.length])
    ),
  });
}

rebuildAll();
