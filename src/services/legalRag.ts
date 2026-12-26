import fs from 'fs';
import path from 'path';
import type { AiAnalysisResult, SuggestedLaw } from '../types/nvc';
import { LEGAL_DATA_DIR } from './dataPaths';
import { recommendProcedureAndDecision } from './procedureRag';
import { getLegalChunkVerificationStatus } from './legalVerification';

const DATA_DIR = LEGAL_DATA_DIR;
const CHUNKS_PATH = path.join(DATA_DIR, 'laws_chunks.jsonl');
const PROJECT_PDF_CHUNKS_PATH = path.join(DATA_DIR, 'project_pdf_chunks.jsonl');
const INDEX_PATH = path.join(DATA_DIR, 'legal_index.json');
const VECTOR_INDEX_PATH = path.join(DATA_DIR, 'legal_vector_index.json');
const INDEX_MANIFEST_PATH = path.join(DATA_DIR, 'legal_index_manifest.json');
const EXPECTED_INDEX_VERSION = '2.0.0';
const OLLAMA_URL = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
const EMBEDDING_MODEL = process.env.LOCAL_EMBEDDING_MODEL || 'nomic-embed-text';

export interface EnrichedLegalChunk {
  chunk_id: string;
  document_id: string | null;
  act_name: string;
  act_year: string | null;
  document_type: string;
  section_number: string | null;
  section_number_norm: string | null;
  section_title: string | null;
  subsection_number: string | null;
  clause_number: string[] | null;
  parent_section_id: string | null;
  legal_category: string;
  legal_concepts: string[];
  offence_type: string[];
  applicable_person: string[];
  legal_text: string;
  source_document: string;
  amendment_status: string;
  verification_status?: 'verification_pending' | 'verified' | 'rejected';
  text_integrity_status?: string;
  verification_method?: string;
  source_page?: number | string | null;
  retrieval_eligible?: boolean;
}

interface LegalIndexFile {
  version: string;
  built_at: string;
  source_acts_count: number;
  total_chunks_count: number;
  domain_indices: Record<string, string[]>;
  act_lookup: Record<string, { document_id: string; act_year: string | null; document_type: string; chunk_ids: string[] }>;
  section_lookup: Record<string, string[]>;
}

export interface ComplaintAnalysisInput {
  description: string;
  ministry?: string;
  district?: string;
  location?: string;
  accused?: string;
}

export interface SemanticUnderstanding {
  allegedConduct: string;
  involvedAssetOrAmount: string;
  potentialBeneficiary: string;
  accusedRole: 'local_level' | 'civil_service' | 'contractor' | 'public_entity' | 'private_dispute' | 'unknown';
  accusedRoleLabel: string;
  malafideIndicators: string[];
  evidenceMentioned: string[];
  legalConcepts: string[];
  domainIndexKeys: string[];
  isIncomplete: boolean;
  isOutOfJurisdiction: boolean;
  isAddressedToCiaa: boolean;
  isAddressedToOtherAgency: boolean;
}

export interface OffenceAssessment {
  primaryCategory: string;
  secondaryCategory?: string;
  identifiedOffences: string[];
  priority: 'उच्च' | 'मध्यम' | 'न्यून';
  priorityReason: string;
  needsFieldInspection: boolean;
  needsMultiPartyInvestigation: boolean;
  hasSufficientFactsForAction: boolean;
}

const NEPALI_DIGITS: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
};

function normalizeDigits(s?: string | null): string {
  if (!s) return '';
  return String(s).replace(/[०-९]/g, (d) => NEPALI_DIGITS[d] || d).trim();
}

function hasLegacyFontEncoding(chunk: EnrichedLegalChunk): boolean {
  if (!chunk.document_id?.startsWith('pdf-')) return false;
  if (chunk.text_integrity_status === 'encoding_suspected_legacy_font') return true;
  if (chunk.retrieval_eligible === false || !/[\u0900-\u097f]/.test(chunk.act_name)) return false;

  const text = chunk.legal_text || '';
  const devanagariCount = (text.match(/[\u0900-\u097f]/g) || []).length;
  const latinCount = (text.match(/[A-Za-z]/g) || []).length;
  const letterCount = devanagariCount + latinCount;
  return letterCount >= 120 && devanagariCount / letterCount < 0.15 && latinCount / letterCount > 0.65;
}

function isSearchableChunk(chunk: EnrichedLegalChunk): boolean {
  return chunk.retrieval_eligible !== false && !hasLegacyFontEncoding(chunk);
}

function hasMeaningfulQueryOverlap(
  chunk: EnrichedLegalChunk,
  baseTokens: string[],
  expandedTokens: string[]
): boolean {
  const documentTokens = new Set(tokenize(`${chunk.section_title || ''} ${chunk.legal_text}`));
  const toMeaningfulTerm = (token: string) => {
    const normalized = token.replace(/(?:हरू|हरु)?(?:लाई|बाट|देखि|सम्म|सँग|मा|को|का|की|ले)$/u, '');
    return normalized.length >= 3 && !BROAD_RETRIEVAL_TERMS.has(normalized)
      ? normalized
      : '';
  };
  const documentTerms = new Set([...documentTokens].map(toMeaningfulTerm).filter(Boolean));
  const directTerms = new Set(baseTokens.map(toMeaningfulTerm).filter(Boolean));
  const expandedQuery = new Set(
    [...baseTokens, ...expandedTokens].map(toMeaningfulTerm).filter(Boolean)
  );
  const directMatches = [...directTerms].filter((token) => documentTerms.has(token)).length;
  const expandedMatches = [...expandedQuery].filter((token) => documentTerms.has(token)).length;
  return directMatches >= 2 || (directMatches >= 1 && expandedMatches >= 3) || expandedMatches >= 4;
}

const STOPWORDS = new Set([
  'र', 'वा', 'तथा', 'एवं', 'को', 'का', 'की', 'मा', 'ले', 'लाई', 'बाट', 'देखि', 'सम्म',
  'भए', 'भएको', 'गरे', 'गरेको', 'गर्ने', 'गरिने', 'हुने', 'हुन', 'छ', 'छन्', 'थियो', 'हो',
  'यो', 'त्यो', 'यी', 'सो', 'उक्त', 'कुनै', 'सबै', 'अन्य', 'आफ्नो', 'आफ्नै', 'लागि',
  'बमोजिम', 'अनुसार', 'सम्बन्धी', 'विषयमा', 'बारे', 'तर', 'पनि', 'भने', 'भनी', 'गरी',
]);

const BROAD_RETRIEVAL_TERMS = new Set([
  'कार्यालय', 'कर्मचारी', 'सरकारी', 'सार्वजनिक', 'काम', 'कार्य', 'व्यवस्था',
  'सम्बन्ध', 'सम्बन्धित', 'सेवा', 'समय', 'कुनै', 'व्यक्ति', 'ऐन', 'नियम',
]);

function tokenize(text: string): string[] {
  const cleaned = (text || '')
    .toLowerCase()
    .replace(/[।,.;:!?'"()\[\]{}\/\\\-–—|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return [];
  return cleaned
    .split(' ')
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

// Semantic synonym / concept expansion for plain Nepali -> legal Nepali
const SEMANTIC_CONCEPT_EXPANSIONS: Array<{
  pattern: RegExp;
  concepts: string[];
  domainKeys: string[];
  extraTerms: string[];
}> = [
  {
    pattern: /राजश्व|राजस्व|कर\s*असुली|दस्तुर|दाखिला\s*नग|खातामा\s*जम्मा\s*न|घरायसी\s*प्रयोजन|निजी\s*प्रयोजन|खल्तीमा/,
    concepts: ['राजश्व अपचलन वा चुहावट', 'सार्वजनिक सम्पत्तिको हिनामिना वा दुरुपयोग', 'भ्रष्टाचार तथा गैरकानूनी सम्पत्ति'],
    domainKeys: ['revenue_misappropriation_index', 'public_property_misappropriation_index', 'corruption_index'],
    extraTerms: ['हिनामिना', 'दुरुपयोग', 'बदनियतपूर्वक', 'सरकारी सम्पत्ति', 'राजश्व', 'दाखिला', 'सजाय'],
  },
  {
    pattern: /घुस|रिसवत|रिश्वत|पैसा\s*माग|कमिसन|कमिसनखोरी|बकस|नजराना/,
    concepts: ['रिसवत वा घुस लेनदेन', 'भ्रष्टाचार तथा गैरकानूनी सम्पत्ति'],
    domainKeys: ['bribery_index', 'corruption_index'],
    extraTerms: ['रिश्वत', 'रिसवत', 'राष्ट्रसेवक', 'ओहदा', 'सजाय', 'भ्रष्टाचार'],
  },
  {
    pattern: /अस्वाभाविक\s*सम्पत्ति|गैरकानूनी\s*सम्पत्ति|आम्दानी\s*भन्दा\s*बढी|सम्पत्ति\s*आर्जन|सम्पत्ति\s*विवरण/,
    concepts: ['भ्रष्टाचार तथा गैरकानूनी सम्पत्ति'],
    domainKeys: ['corruption_index'],
    extraTerms: ['अस्वाभाविक', 'सम्पत्ति', 'आर्जन', 'अमिल्दो', 'स्रोत'],
  },
  {
    pattern: /खरिद|ठेक्का|बोलपत्र|टेण्डर|मिलेमतो|स्पेसिफिकेशन|लागत\s*अनुमान|कोटेशन|आपूर्ति/,
    concepts: ['सार्वजनिक खरिद तथा ठेक्का अनियमितता'],
    domainKeys: ['procurement_irregularity_index', 'corruption_index'],
    extraTerms: ['सार्वजनिक खरिद', 'बोलपत्र', 'प्रतिस्पर्धा', 'लागत अनुमान', 'ठेक्का'],
  },
  {
    pattern: /सडक|पुल|भवन|निर्माण|गुणस्तरहीन|कमसल|नापजाँच|उपभोक्ता\s*समिति|आयोजना|सिंचाइ|खानेपानी/,
    concepts: ['सार्वजनिक खरिद तथा ठेक्का अनियमितता', 'सार्वजनिक सम्पत्तिको हिनामिना वा दुरुपयोग'],
    domainKeys: ['procurement_irregularity_index', 'public_property_misappropriation_index'],
    extraTerms: ['निर्माण', 'गुणस्तर', 'अनुगमन', 'परीक्षण', 'हिनामिना'],
  },
  {
    pattern: /हिनामिना|दुरुपयोग|गाडी|सवारी|इन्धन|जिन्सी|सरकारी\s*सम्पत्ति|सरकारी\s*रकम|बेरुजु|फर्जी\s*बिल|नक्कली\s*बिल/,
    concepts: ['सार्वजनिक सम्पत्तिको हिनामिना वा दुरुपयोग', 'भ्रष्टाचार तथा गैरकानूनी सम्पत्ति'],
    domainKeys: ['public_property_misappropriation_index', 'corruption_index'],
    extraTerms: ['हिनामिना', 'दुरुपयोग', 'सरकारी सम्पत्ति', 'गलत लिखत', 'बदनियत'],
  },
  {
    pattern: /पदको\s*दुरुपयोग|अधिकारको\s*दुरुपयोग|अधिकारक्षेत्र|बदनियत|पक्षपात|मनपरी|गैरकानूनी\s*निर्णय/,
    concepts: ['अधिकार वा पदको दुरुपयोग'],
    domainKeys: ['abuse_of_authority_index', 'corruption_index'],
    extraTerms: ['गैरकानूनी लाभ', 'हानि', 'बदनियत', 'ओहदा', 'अधिकार'],
  },
  {
    pattern: /अनुपस्थित|गैरहाजिर|हाजिरी|पोशाक|समयपालन|आचरण|दुर्व्यवहार|कार्यालय\s*नआउने|बिदा\s*नलिई/,
    concepts: ['कर्मचारी आचरण र अनुशासन'],
    domainKeys: ['employee_conduct_index'],
    extraTerms: ['आचरण', 'समय', 'हाजिरी', 'विभागीय सजाय', 'अनुशासन'],
  },
  {
    pattern: /नागरिक\s*बडापत्र|सेवा\s*प्रवाह|ढिलासुस्ती|झन्झट|सेवाग्राही|सुनुवाइ|गुनासो|सूचना\s*नदिएको/,
    concepts: ['नागरिक सेवा प्रवाह तथा सुशासन'],
    domainKeys: ['public_service_delivery_index'],
    extraTerms: ['नागरिक बडापत्र', 'सेवा', 'सुशासन', 'जिम्मेवारी', 'उत्तरदायित्व'],
  },
];

// Singleton BM25 + Index Store
class LocalLegalRagStore {
  private chunks: EnrichedLegalChunk[] = [];
  private chunkById = new Map<string, EnrichedLegalChunk>();
  private sectionChunks = new Map<string, Array<{ index: number; chunk: EnrichedLegalChunk }>>();
  private actNames = new Set<string>();
  private actNameMatches = new Map<string, string[]>();
  private indexMeta: LegalIndexFile | null = null;
  private invertedIndex = new Map<string, Array<{ idx: number; tf: number }>>();
  private docLengths: number[] = [];
  private avgDocLen = 1;
  private searchableChunkCount = 0;
  private loaded = false;
  public versionWarning: string | null = null;

  ensureLoaded() {
    if (this.loaded) return;
    if (!fs.existsSync(CHUNKS_PATH)) {
      throw new Error(`Legal chunks file not found at ${CHUNKS_PATH}`);
    }
    if (fs.existsSync(INDEX_PATH)) {
      this.indexMeta = JSON.parse(fs.readFileSync(INDEX_PATH, 'utf8')) as LegalIndexFile;
      if (this.indexMeta.version !== EXPECTED_INDEX_VERSION) {
        this.versionWarning = `Index version mismatch (found ${this.indexMeta.version}, expected ${EXPECTED_INDEX_VERSION})`;
      }
    } else {
      this.versionWarning = 'legal_index.json not found — running without prebuilt domain index';
    }

    const lines = fs.readFileSync(CHUNKS_PATH, 'utf8').split('\n').filter(Boolean);
    if (fs.existsSync(PROJECT_PDF_CHUNKS_PATH)) {
      lines.push(...fs.readFileSync(PROJECT_PDF_CHUNKS_PATH, 'utf8').split('\n').filter(Boolean));
    }
    let totalLen = 0;

    for (let i = 0; i < lines.length; i++) {
      const c = JSON.parse(lines[i]) as EnrichedLegalChunk;
      this.chunks.push(c);
      this.chunkById.set(c.chunk_id, c);
      this.actNames.add(c.act_name);
      const searchableChunk = isSearchableChunk(c);
      if (c.section_number_norm && searchableChunk) {
        const key = `${c.act_name}::${c.section_number_norm}`;
        const sectionChunks = this.sectionChunks.get(key) || [];
        sectionChunks.push({ index: i, chunk: c });
        this.sectionChunks.set(key, sectionChunks);
      }

      const searchable = searchableChunk
        ? `${c.act_name} ${c.section_title || ''} ${c.legal_text}`
        : '';
      const tokens = tokenize(searchable);
      this.docLengths.push(tokens.length);
      if (tokens.length > 0) this.searchableChunkCount++;
      totalLen += tokens.length;

      const tfMap = new Map<string, number>();
      for (const tok of tokens) {
        tfMap.set(tok, (tfMap.get(tok) || 0) + 1);
      }
      for (const [tok, tf] of tfMap.entries()) {
        let postings = this.invertedIndex.get(tok);
        if (!postings) {
          postings = [];
          this.invertedIndex.set(tok, postings);
        }
        postings.push({ idx: i, tf });
      }
    }

    this.avgDocLen = this.searchableChunkCount > 0 ? totalLen / this.searchableChunkCount : 1;
    this.loaded = true;
  }

  getStats() {
    this.ensureLoaded();
    const supplementalActCount = new Set(
      this.chunks.filter((chunk) => chunk.document_id?.startsWith('pdf-')).map((chunk) => chunk.act_name)
    ).size;
    const supplementalChunks = this.chunks.filter((chunk) => chunk.document_id?.startsWith('pdf-'));
    const encodingBlockedChunks = supplementalChunks.filter(hasLegacyFontEncoding);
    return {
      indexVersion: this.indexMeta?.version || 'unversioned',
      actsCount: (this.indexMeta?.source_acts_count || 0) + supplementalActCount,
      chunksCount: this.chunks.length,
      supplementalPdfChunksCount: supplementalChunks.length,
      searchableSupplementalPdfChunksCount: supplementalChunks.filter(isSearchableChunk).length,
      encodingBlockedSupplementalPdfChunksCount: encodingBlockedChunks.length,
      encodingBlockedSupplementalPdfLaws: [...new Set(encodingBlockedChunks.map((chunk) => chunk.act_name))],
      verificationPendingPdfLaws: new Set(
        supplementalChunks
          .filter((chunk) => chunkVerificationStatus(chunk) === 'verification_pending')
          .map((chunk) => chunk.act_name)
      ).size,
      versionWarning: this.versionWarning,
    };
  }

  getChunkById(id: string): EnrichedLegalChunk | undefined {
    this.ensureLoaded();
    return this.chunkById.get(id);
  }

  getChunks(): EnrichedLegalChunk[] {
    this.ensureLoaded();
    return this.chunks;
  }

  findExactSection(actNameSubstr: string, sectionNum: string): EnrichedLegalChunk[] {
    this.ensureLoaded();
    const normSec = normalizeDigits(sectionNum);
    let matchingActNames = this.actNameMatches.get(actNameSubstr);
    if (!matchingActNames) {
      matchingActNames = [...this.actNames].filter((name) => name.includes(actNameSubstr));
      this.actNameMatches.set(actNameSubstr, matchingActNames);
    }

    return matchingActNames
      .flatMap((actName) => this.sectionChunks.get(`${actName}::${normSec}`) || [])
      .filter(({ chunk }) => isSearchableChunk(chunk))
      .sort((a, b) => a.index - b.index)
      .map(({ chunk }) => chunk);
  }

  bm25Search(queryTokens: string[], topK = 40): Array<{ chunk: EnrichedLegalChunk; score: number }> {
    this.ensureLoaded();
    const N = this.searchableChunkCount;
    const k1 = 1.5;
    const b = 0.75;
    const scores = new Map<number, number>();
    const uniqueTokens = [...new Set(queryTokens)];

    for (const tok of uniqueTokens) {
      const postings = this.invertedIndex.get(tok);
      if (!postings) continue;
      const df = postings.length;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      for (const { idx, tf } of postings) {
        const dl = this.docLengths[idx];
        const denom = tf + k1 * (1 - b + (b * dl) / this.avgDocLen);
        const s = idf * ((tf * (k1 + 1)) / denom);
        scores.set(idx, (scores.get(idx) || 0) + s);
      }
    }

    return [...scores.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, topK)
      .map(([idx, score]) => ({ chunk: this.chunks[idx], score }));
  }

  findNamedActs(query: string): string[] {
    this.ensureLoaded();
    const normalizedQuery = normalizeDigits(query).toLowerCase();
    const asksNvcRules =
      /(सतर्कता\s*केन्द्र|रा\.?स\.?के\.?|nvc)/i.test(normalizedQuery) &&
      /नियमावली|कार्य\s*सञ्चालन/.test(normalizedQuery);
    const asksNvcDirective =
      /(सतर्कता\s*केन्द्र|रा\.?स\.?के\.?|nvc)/i.test(normalizedQuery) &&
      /निर्देशिका|कार्य\s*व्यवस्थापन/.test(normalizedQuery);
    return [...this.actNames].filter((actName) => {
      const normalizedActName = normalizeDigits(actName).toLowerCase();
      const actNameWithoutYear = normalizedActName.replace(/,?\s*\d{4}.*$/, '').trim();
      const isNvcRules = /रा\.?स\.?के\.?\s*\(कार्य संचालन\)\s*नियमावली/.test(
        normalizedActName
      );
      const isNvcDirective = /रा\.?स\.?के\.?\s*\(कार्य व्यवस्थापन\)\s*निर्देशिका/.test(
        normalizedActName
      );
      return (
        normalizedQuery.includes(normalizedActName) ||
        (actNameWithoutYear.length >= 10 && normalizedQuery.includes(actNameWithoutYear)) ||
        (asksNvcRules && isNvcRules) ||
        (asksNvcDirective && isNvcDirective)
      );
    });
  }

  bm25SearchWithinActs(
    queryTokens: string[],
    actNames: string[],
    topK = 5
  ): Array<{ chunk: EnrichedLegalChunk; score: number }> {
    const matchingActs = new Set(actNames);
    return this.bm25Search(queryTokens, this.chunks.length)
      .filter(({ chunk }) => matchingActs.has(chunk.act_name))
      .slice(0, topK);
  }

  domainIndexCandidates(domainKeys: string[], limitPerKey = 80): EnrichedLegalChunk[] {
    this.ensureLoaded();
    if (!this.indexMeta) return [];
    const seen = new Set<string>();
    const out: EnrichedLegalChunk[] = [];
    for (const key of domainKeys) {
      const ids = this.indexMeta.domain_indices[key] || [];
      for (let i = 0; i < Math.min(ids.length, limitPerKey); i++) {
        const cid = ids[i];
        if (seen.has(cid)) continue;
        seen.add(cid);
        const chunk = this.chunkById.get(cid);
        if (chunk && isSearchableChunk(chunk)) out.push(chunk);
      }
    }
    return out;
  }
}

const ragStore = new LocalLegalRagStore();

function chunkVerificationStatus(chunk: EnrichedLegalChunk) {
  const indexedStatus = chunk.verification_status ||
    (chunk.text_integrity_status === 'source_verified' && chunk.verification_method === 'pdf_ocr_side_by_side'
      ? 'verified'
      : 'verification_pending');
  return getLegalChunkVerificationStatus(chunk.chunk_id, indexedStatus);
}

export function getLegalRagStats() {
  return ragStore.getStats();
}

export function understandComplaint(input: ComplaintAnalysisInput): SemanticUnderstanding {
  const fullText = [input.description, input.accused, input.ministry, input.location, input.district]
    .filter(Boolean)
    .join(' ');
  const desc = (input.description || '').trim();

  const isIncomplete =
    desc.length < 25 ||
    (/^(छानबिन|कारबाही|उजुरी|हेरियोस्|अस्पष्ट|जानकारी)\s*[।.]*$/.test(desc)) ||
    (desc.split(/\s+/).length < 5 && !/(घुस|रिसवत|हिनामिना|खरिद|राजश्व|राजस्व|सम्पत्ति)/.test(desc));

  const isAddressedToCiaa =
    /अख्तियार दुरुपयोग अनुसन्धान आयोगलाई सम्बोधन|अख्तियार.*बोधार्थ/i.test(desc);

  const isPrivateCivil =
    /(अंशबण्डा|साँध\s*सिमाना|घरेलु\s*झगडा|लेनदेन\s*विवाद|निजी\s*जग्गा\s*विवाद|छिमेकी|सम्बन्ध\s*विच्छेद|अदालतमा\s*विचाराधीन)/.test(desc) &&
    !/(राष्ट्रसेवक|कर्मचारी|कार्यालय|सरकारी|गाउँपालिका|नगरपालिका|मन्त्रालय|अधिकृत|प्रमुख)/.test(fullText);

  const isOutOfJurisdiction = isPrivateCivil;
  const isAddressedToOtherAgency =
    !isAddressedToCiaa &&
    /(नेपाल\s*प्रहरीमा\s*निवेदन|अदालतमा\s*मुद्दा\s*चलेको|निर्वाचन\s*आयोगको\s*क्षेत्राधिकार)/.test(desc);

  let accusedRole: SemanticUnderstanding['accusedRole'] = 'unknown';
  let accusedRoleLabel = 'सार्वजनिक पद धारण गरेको पदाधिकारी वा कर्मचारी';
  if (isPrivateCivil) {
    accusedRole = 'private_dispute';
    accusedRoleLabel = 'निजी व्यक्ति (सार्वजनिक निकाय बाहिर)';
  } else if (/(गाउँपालिका|नगरपालिका|महानगरपालिका|उपमहानगरपालिका|वडा\s*कार्यालय|स्थानीय\s*तह|वडा\s*सचिव|गाउँपालिका\s*सचिव)/.test(fullText)) {
    accusedRole = 'local_level';
    accusedRoleLabel = 'स्थानीय तहका पदाधिकारी तथा कर्मचारी';
  } else if (/(निर्माण\s*व्यवसायी|ठेकेदार|आपूर्तिकर्ता|कम्पनी|परामर्शदाता)/.test(fullText)) {
    accusedRole = 'contractor';
    accusedRoleLabel = 'निर्माण व्यवसायी / आपूर्तिकर्ता तथा सम्बन्धित कार्यालय';
  } else if (/(निजामती|मन्त्रालय|विभाग|जिल्ला\s*प्रशासन|मालपोत|नापी|भन्सार|कर\s*कार्यालय|अधिकृत|शाखा\s*प्रमुख|कार्यालय\s*प्रमुख)/.test(fullText)) {
    accusedRole = 'civil_service';
    accusedRoleLabel = 'निजामती सेवा / सरकारी कार्यालयका कर्मचारी';
  } else if (/(अस्पताल|विद्यालय|प्राधिकरण|संस्थान|बोर्ड|विश्वविद्यालय|समिति)/.test(fullText)) {
    accusedRole = 'public_entity';
    accusedRoleLabel = 'सार्वजनिक संस्थाका पदाधिकारी तथा कर्मचारी';
  }

  const legalConcepts = new Set<string>();
  const domainIndexKeys = new Set<string>();
  for (const exp of SEMANTIC_CONCEPT_EXPANSIONS) {
    if (exp.pattern.test(fullText)) {
      exp.concepts.forEach((c) => legalConcepts.add(c));
      exp.domainKeys.forEach((k) => domainIndexKeys.add(k));
    }
  }

  const malafideIndicators: string[] = [];
  if (/आफ्नै\s*घरायसी|निजी\s*प्रयोजन|आफ्नो\s*खाता|खल्ती/.test(desc)) {
    malafideIndicators.push('सरकारी/सार्वजनिक रकम व्यक्तिगत प्रयोजनमा प्रयोग गरेको आरोप');
  }
  if (/दाखिला\s*नग|जम्मा\s*नग|संकलन\s*नगराई/.test(desc)) {
    malafideIndicators.push('असुल भएको रकम सरकारी खातामा दाखिला नगरेको आरोप');
  }
  if (/मिलेमतो|सेटिङ|बदनियत|नक्कली|फर्जी|झुट्टा/.test(desc)) {
    malafideIndicators.push('बदनियत वा मिलेमतोमा अनियमितता गरेको आरोप');
  }
  if (/घुस|रिसवत|पैसा\s*माग/.test(desc)) {
    malafideIndicators.push('रिसवत/घुस लेनदेनको आरोप');
  }

  let involvedAssetOrAmount = 'उजुरीमा स्पष्ट रकम नखुलेको तर सार्वजनिक स्रोत/सेवासँग सम्बन्धित';
  if (/राजश्व|राजस्व/.test(desc)) {
    involvedAssetOrAmount = 'सार्वजनिक/सरकारी राजश्व रकम';
  } else if (/रकम|बजेट|भुक्तानी|लाख|करोड|हजार/.test(desc)) {
    involvedAssetOrAmount = 'सरकारी/सार्वजनिक बजेट तथा भुक्तानी रकम';
  } else if (/गाडी|सवारी|जग्गा|सम्पत्ति|जिन्सी|इन्धन/.test(desc)) {
    involvedAssetOrAmount = 'सरकारी/सार्वजनिक चल-अचल सम्पत्ति';
  }

  const evidenceMentioned: string[] = [];
  if (/रसिद|बिल|भौचर|भिडियो|अडियो|फोटो|कागजात|प्रतिवेदन|प्रमाण/.test(desc)) {
    evidenceMentioned.push('उजुरीमा प्रारम्भिक अभिलेख/प्रमाणको संकेत उल्लेख');
  } else {
    evidenceMentioned.push('प्रारम्भिक उजुरी व्यहोरा मात्र (थप कागजात संकलन आवश्यक)');
  }

  const allegedConduct =
    desc.length > 220 ? `${desc.slice(0, 217)}...` : desc;

  return {
    allegedConduct,
    involvedAssetOrAmount,
    potentialBeneficiary: /आफ्नै|व्यक्तिगत|घरायसी|ठेकेदार|आफन्त/.test(desc)
      ? 'आरोपित कर्मचारी/पदाधिकारी वा निजसँग सम्बन्धित पक्ष'
      : 'अस्पष्ट / छानबिनबाट यकिन हुने',
    accusedRole,
    accusedRoleLabel,
    malafideIndicators,
    evidenceMentioned,
    legalConcepts: [...legalConcepts],
    domainIndexKeys: [...domainIndexKeys],
    isIncomplete,
    isOutOfJurisdiction,
    isAddressedToCiaa,
    isAddressedToOtherAgency,
  };
}

export function assessOffenceAndRisk(
  input: ComplaintAnalysisInput,
  understanding: SemanticUnderstanding
): OffenceAssessment {
  const text = `${input.description} ${input.accused || ''} ${input.ministry || ''}`;

  if (understanding.isIncomplete) {
    return {
      primaryCategory: 'अपूर्ण वा अस्पष्ट उजुरी',
      identifiedOffences: ['तथ्य र आरोप स्पष्ट नखुलेको उजुरी'],
      priority: 'न्यून',
      priorityReason: 'उजुरीमा आरोपित व्यक्ति, निकाय र अनियमितताको स्पष्ट तथ्य नखुलेकाले तत्काल गम्भीरता यकिन गर्न नसकिने।',
      needsFieldInspection: false,
      needsMultiPartyInvestigation: false,
      hasSufficientFactsForAction: false,
    };
  }

  if (understanding.isOutOfJurisdiction) {
    return {
      primaryCategory: 'अधिकारक्षेत्रबाहिर पर्ने उजुरी',
      identifiedOffences: ['राष्ट्रिय सतर्कता केन्द्रको कार्यक्षेत्रभन्दा बाहिरको निजी/देवानी विवाद'],
      priority: 'न्यून',
      priorityReason: 'प्रस्तुत विषय निजी वा अन्य निकायको क्षेत्राधिकारभित्र पर्ने देखिएकोले केन्द्रको प्रत्यक्ष छानबिन आवश्यक नहुने।',
      needsFieldInspection: false,
      needsMultiPartyInvestigation: false,
      hasSufficientFactsForAction: false,
    };
  }

  const offences: string[] = [];
  let primaryCategory = 'कार्यालय सञ्चालन तथा प्रशासनिक अनियमितता';
  let secondaryCategory: string | undefined;
  let priority: 'उच्च' | 'मध्यम' | 'न्यून' = 'मध्यम';
  let priorityReason = 'प्रारम्भिक तथ्य विश्लेषण गरी सम्बन्धित निकायबाट विवरण र राय प्रतिक्रिया माग गर्नुपर्ने देखिन्छ।';
  let needsFieldInspection = false;
  let needsMultiPartyInvestigation = false;
  let hasSufficientFactsForAction = false;

  const isRevenueMisuse =
    /(राजश्व|राजस्व|कर|दस्तुर)/.test(text) &&
    /(दाखिला\s*नग|जम्मा\s*नग|संकलन\s*नगराई|घरायसी|निजी\s*प्रयोजन|हिनामिना|दुरुपयोग|अपचलन|खल्ती)/.test(text);
  const isBribery = /(घुस|रिसवत|रिश्वत|पैसा\s*माग|कमिसन\s*माग)/.test(text);
  const isIllegalAssets = /(गैरकानूनी\s*सम्पत्ति|अस्वाभाविक\s*सम्पत्ति|आम्दानी\s*भन्दा\s*बढी|अवैध\s*सम्पत्ति)/.test(text);
  const isProcurement = /(खरिद|ठेक्का|बोलपत्र|टेण्डर|मिलेमतो|लागत\s*अनुमान|स्पेसिफिकेशन)/.test(text);
  const isConstruction = /(सडक|पुल|भवन|निर्माण|गुणस्तरहीन|कमसल|नापजाँच|उपभोक्ता\s*समिति|ढलान)/.test(text);
  const isAbuseOfAuthority = /(पदको\s*दुरुपयोग|अधिकारको\s*दुरुपयोग|पदीय\s*अधिकारको\s*दुरुपयोग|बदनियत|गैरकानूनी\s*निर्णय|पक्षपात)/.test(text);
  const isPropertyMisuse =
    /(हिनामिना|सरकारी\s*सम्पत्ति|सरकारी\s*गाडी|सवारी\s*साधन|इन्धन|फर्जी\s*बिल|नक्कली\s*बिल|सरकारी\s*रकम|जिन्सी)/.test(text) ||
    (/दुरुपयोग/.test(text) && !/(पदको\s*दुरुपयोग|अधिकारको\s*दुरुपयोग|पदीय\s*अधिकारको\s*दुरुपयोग)/.test(text));
  const isFinancialIrregularity = /(बेरुजु|आर्थिक\s*अनियमितता|लेखापरीक्षण|भुक्तानी\s*अनियमित|बजेट\s*दुरुपयोग)/.test(text);
  const isCharterOrService = /(नागरिक\s*बडापत्र|सेवा\s*प्रवाह|ढिलासुस्ती|सेवाग्राही|समयमा\s*काम\s*नगर्ने)/.test(text);
  const isEmployeeConduct = /(अनुपस्थित|गैरहाजिर|हाजिरी|पोशाक|समयपालन|आचरण|कार्यालय\s*नआउने|मादक\s*पदार्थ)/.test(text);

  if (isBribery) {
    primaryCategory = 'घुस वा रिसवत';
    secondaryCategory = 'भ्रष्टाचार';
    offences.push('रिसवत (घुस) लिने वा माग गर्ने सम्बन्धी भ्रष्टाचार कसुर');
    priority = 'उच्च';
    priorityReason = 'सार्वजनिक सेवा वा कार्यसम्पादनका क्रममा रिसवत/घुसको प्रत्यक्ष आरोप रहेकाले प्रमाण नष्ट हुन नदिन तत्काल उच्च प्राथमिकतामा छानबिन आवश्यक छ।';
    needsMultiPartyInvestigation = true;
  } else if (isIllegalAssets) {
    primaryCategory = 'गैरकानूनी सम्पत्ति आर्जन';
    secondaryCategory = 'भ्रष्टाचार';
    offences.push('पदमा बहाल रहँदा वैध आयस्रोतभन्दा अमिल्दो र अस्वाभाविक सम्पत्ति आर्जन गरेको सम्भावित कसुर');
    priority = 'उच्च';
    priorityReason = 'सार्वजनिक पद धारण गरेको व्यक्तिले अस्वाभाविक सम्पत्ति आर्जन गरेको गम्भीर आरोप भएकाले सम्पत्ति विवरण र आयस्रोतको गहन छानबिन आवश्यक छ।';
    needsMultiPartyInvestigation = true;
  } else if (isRevenueMisuse) {
    primaryCategory = 'भ्रष्टाचार';
    secondaryCategory = 'सरकारी सम्पत्तिको हिनामिना वा दुरुपयोग तथा राजस्व अपचलन';
    offences.push(
      'सार्वजनिक/सरकारी राजश्व असुल गरी सरकारी खातामा दाखिला नगरी व्यक्तिगत प्रयोजनमा प्रयोग गरेको सम्भावित कसुर',
      'सरकारी सम्पत्तिको बदनियतपूर्वक हिनामिना वा दुरुपयोग (भ्रष्टाचार सम्बन्धी कसुर)'
    );
    priority = 'उच्च';
    priorityReason = 'असुल भएको सार्वजनिक राजश्व सरकारी खातामा दाखिला नगरी व्यक्तिगत प्रयोजनमा प्रयोग गरेको गम्भीर आरोप रहेकाले सरकारी कोष र सार्वजनिक हितमा प्रत्यक्ष क्षति पुग्ने जोखिम उच्च छ।';
    needsMultiPartyInvestigation = true;
  } else if (isPropertyMisuse) {
    primaryCategory = 'सरकारी सम्पत्तिको हिनामिना वा दुरुपयोग';
    secondaryCategory = 'भ्रष्टाचार';
    offences.push('सरकारी/सार्वजनिक सम्पत्ति, रकम वा साधनको बदनियतपूर्वक हिनामिना वा दुरुपयोग');
    priority = 'उच्च';
    priorityReason = 'सरकारी सम्पत्ति वा रकमको हिनामिना र दुरुपयोगबाट सार्वजनिक कोषमा प्रत्यक्ष हानि नोक्सानी पुग्ने सम्भावना उच्च रहेको छ।';
    needsMultiPartyInvestigation = true;
  } else if (isProcurement) {
    primaryCategory = 'सार्वजनिक खरिद तथा ठेक्कापट्टामा अनियमितता';
    secondaryCategory = isConstruction ? 'सार्वजनिक निर्माण तथा विकास आयोजनामा अनियमितता' : 'भ्रष्टाचार';
    offences.push('सार्वजनिक खरिद प्रक्रियामा प्रतिस्पर्धा सीमित गर्ने, मिलेमतो वा लागत अनुमान/बोलपत्रमा अनियमितता');
    priority = 'उच्च';
    priorityReason = 'सार्वजनिक खरिद तथा ठेक्कापट्टामा हुने मिलेमतोले ठूलो सार्वजनिक रकमको दुरुपयोग र राज्यलाई हानि पुर्‍याउने उच्च जोखिम रहन्छ।';
    needsMultiPartyInvestigation = true;
    needsFieldInspection = isConstruction;
  } else if (isConstruction) {
    primaryCategory = 'सार्वजनिक निर्माण तथा विकास आयोजनामा अनियमितता';
    secondaryCategory = 'सार्वजनिक स्रोत तथा साधनको दुरुपयोग';
    offences.push('सार्वजनिक निर्माण कार्यमा गुणस्तरहीन सामग्री प्रयोग, मापदण्ड विपरीत निर्माण वा नापजाँच अनियमितता');
    priority = 'उच्च';
    priorityReason = 'विकास आयोजनाको गुणस्तरहीन निर्माणले सार्वजनिक सुरक्षा र सरकारी लगानीमा गम्भीर असर पार्ने भएकाले तत्काल प्राविधिक परीक्षण आवश्यक छ।';
    needsFieldInspection = true;
  } else if (isAbuseOfAuthority) {
    primaryCategory = 'अधिकारको दुरुपयोग';
    secondaryCategory = 'पदको दुरुपयोग';
    offences.push('पदीय अधिकारको दुरुपयोग गरी गैरकानूनी लाभ वा हानि पुर्‍याउने कार्य');
    priority = 'उच्च';
    priorityReason = 'जिम्मेवार पदाधिकारीबाट पदीय अधिकारको दुरुपयोग भएको आरोप रहेकाले समयमै छानबिन नगरे थप अनियमितता हुन सक्ने जोखिम छ।';
    needsMultiPartyInvestigation = true;
  } else if (isFinancialIrregularity) {
    primaryCategory = 'आर्थिक अनियमितता';
    secondaryCategory = 'सार्वजनिक स्रोत तथा साधनको दुरुपयोग';
    offences.push('वित्तीय अनुशासन उल्लङ्घन, बेरुजु वा प्रचलित आर्थिक कार्यविधि विपरीत खर्च/भुक्तानी');
    priority = 'मध्यम';
    priorityReason = 'आर्थिक कार्यविधि तथा वित्तीय उत्तरदायित्व विपरीत खर्च वा भुक्तानी भएको विषयमा लेखा अभिलेख र कागजात परीक्षण गर्नुपर्ने देखिन्छ।';
  } else if (isEmployeeConduct) {
    primaryCategory = 'कर्मचारी आचरणसम्बन्धी कसुर';
    if (isCharterOrService) {
      secondaryCategory = 'सेवाप्रवाहमा अनियमितता';
    }
    offences.push('कार्यालय समयपालना, नियमित उपस्थिति वा पदीय आचरणसम्बन्धी अनुशासन उल्लङ्घन');
    priority = 'मध्यम';
    priorityReason = 'कर्मचारीको नियमित उपस्थिति वा आचरण उल्लङ्घनले कार्यालयको सेवा प्रवाह प्रभावित हुने भएकाले विभागीय छानबिन आवश्यक छ।';
    hasSufficientFactsForAction = true;
  } else if (isCharterOrService) {
    primaryCategory = /नागरिक\s*बडापत्र/.test(text)
      ? 'नागरिक बडापत्र तथा सेवा प्रवाह उल्लङ्घन'
      : 'सेवाप्रवाहमा अनियमितता';
    offences.push('नागरिक बडापत्र वा निर्धारित समयसीमा विपरीत सेवा प्रवाहमा ढिलासुस्ती र लापरवाही');
    priority = 'मध्यम';
    priorityReason = 'सेवाग्राहीको हक र सार्वजनिक सेवा प्रवाहमा प्रत्यक्ष असर परेकोले सम्बन्धित कार्यालयबाट तत्काल सुधार र जवाफ माग गर्नुपर्ने देखिन्छ।';
    hasSufficientFactsForAction = true;
  } else {
    offences.push('प्रशासनिक कार्यसम्पादन वा प्रचलित कानूनको परिपालना सम्बन्धी सम्भावित अनियमितता');
    priority = 'मध्यम';
    priorityReason = 'उजुरीको तथ्य र प्रशासनिक अनियमितताको यकिन गर्न सम्बन्धित निकायबाट विवरण तथा राय प्रतिक्रिया माग गर्नुपर्ने देखिन्छ।';
  }

  return {
    primaryCategory,
    secondaryCategory,
    identifiedOffences: offences,
    priority,
    priorityReason,
    needsFieldInspection,
    needsMultiPartyInvestigation,
    hasSufficientFactsForAction,
  };
}

interface VerifiedLawCandidate {
  chunk: EnrichedLegalChunk;
  rrfScore: number;
  role: 'प्राथमिक' | 'सहायक' | 'प्रक्रियागत';
  relevanceNote: string;
}

interface ActAnchor {
  actSubstr: string;
  sections: string[];
  role: 'प्राथमिक' | 'सहायक' | 'प्रक्रियागत';
  categories: string[];
  requireRole?: SemanticUnderstanding['accusedRole'][];
  note: string;
}

// Precision anchors that point to exact sections in laws_chunks.jsonl, verified against real text
const VERIFIED_ACT_ANCHORS: ActAnchor[] = [
  {
    actSubstr: 'भ्रष्टाचार निवारण ऐन, २०५९',
    sections: ['१७', '३', '८', '९', '२०'],
    role: 'प्राथमिक',
    categories: ['भ्रष्टाचार', 'सरकारी सम्पत्तिको हिनामिना वा दुरुपयोग', 'घुस वा रिसवत', 'गैरकानूनी सम्पत्ति आर्जन', 'अधिकारको दुरुपयोग', 'पदको दुरुपयोग'],
    note: 'भ्रष्टाचारजन्य कसुर र सजायको प्रत्यक्ष कानूनी आधार',
  },
  {
    actSubstr: 'भ्रष्टाचार निवारण ऐन, २०५९',
    sections: ['३८'],
    role: 'प्रक्रियागत',
    categories: ['भ्रष्टाचार', 'सरकारी सम्पत्तिको हिनामिना वा दुरुपयोग', 'सार्वजनिक खरिद तथा ठेक्कापट्टामा अनियमितता', 'सार्वजनिक निर्माण तथा विकास आयोजनामा अनियमितता', 'सेवाप्रवाहमा अनियमितता'],
    note: 'राष्ट्रिय सतर्कता केन्द्रको निगरानी, अनुगमन र छानबिन क्षेत्राधिकार',
  },
  {
    actSubstr: 'सार्वजनिक खरिद ऐन, २०६३',
    sections: ['४', '५', '८', '१४', '६३'],
    role: 'प्राथमिक',
    categories: ['सार्वजनिक खरिद तथा ठेक्कापट्टामा अनियमितता', 'सार्वजनिक निर्माण तथा विकास आयोजनामा अनियमितता'],
    note: 'मालसामान/निर्माणको विवरण, लागत अनुमान, खरिद विधि छनौट, बोलपत्र आव्हान र कालोसूची सम्बन्धी प्राथमिक कानूनी व्यवस्था',
  },
  {
    actSubstr: 'सार्वजनिक खरिद नियमावली, २०६४',
    sections: ['१०', '३१', '६१'],
    role: 'सहायक',
    categories: ['सार्वजनिक खरिद तथा ठेक्कापट्टामा अनियमितता', 'सार्वजनिक निर्माण तथा विकास आयोजनामा अनियमितता'],
    note: 'निर्माण कार्यको लागत अनुमान, बोलपत्र माध्यमबाट खरिद र बोलपत्र मूल्याङ्कन सम्बन्धी नियमावली व्यवस्था',
  },
  {
    actSubstr: 'आर्थिक कार्यविधि तथा वित्तीय उत्तरदायित्व ऐन, २०७६',
    sections: ['२२', '३७', '४३'],
    role: 'सहायक',
    categories: ['भ्रष्टाचार', 'सरकारी सम्पत्तिको हिनामिना वा दुरुपयोग', 'आर्थिक अनियमितता'],
    note: 'सरकारी कोष, राजश्व दाखिला र वित्तीय उत्तरदायित्व सम्बन्धी व्यवस्था',
  },
  {
    actSubstr: 'स्थानीय सरकार सञ्चालन ऐन, २०७४',
    sections: ['७३', '७७', '८४'],
    role: 'सहायक',
    categories: ['भ्रष्टाचार', 'सरकारी सम्पत्तिको हिनामिना वा दुरुपयोग', 'सार्वजनिक निर्माण तथा विकास आयोजनामा अनियमितता', 'सेवाप्रवाहमा अनियमितता'],
    requireRole: ['local_level'],
    note: 'स्थानीय तहको राजश्व, कोष, योजना तथा प्रशासनिक उत्तरदायित्व',
  },
  {
    actSubstr: 'सुशासन (व्यवस्थापन तथा सञ्चालन) ऐन, २०६४',
    sections: ['२५', '२६', '३७'],
    role: 'प्राथमिक',
    categories: ['नागरिक बडापत्र तथा सेवा प्रवाह उल्लङ्घन', 'सेवाप्रवाहमा अनियमितता', 'कार्यालय सञ्चालन तथा प्रशासनिक अनियमितता'],
    note: 'नागरिक बडापत्र, पारदर्शी सेवा प्रवाह र प्रशासनिक उत्तरदायित्व',
  },
  {
    actSubstr: 'निजामती सेवा ऐन, २०४९',
    sections: ['४१', '४२', '५९', '६१'],
    role: 'सहायक',
    categories: ['कर्मचारी आचरणसम्बन्धी कसुर'],
    requireRole: ['civil_service', 'local_level'],
    note: 'सम्बन्धित कर्मचारीको सेवाको कानूनी हैसियत निजामती सेवा अन्तर्गत रहेमा मात्र आचरण र विभागीय कारबाहीमा लागू हुने',
  },
];

const MIN_RRF_SCORE_FOR_UNANCHORED_LAWS = 0.018;

function summarizeLegalProvision(chunk: EnrichedLegalChunk): string {
  const clean = chunk.legal_text.replace(/\s+/g, ' ').trim();
  if (clean.length <= 240) return clean;
  return `${clean.slice(0, 237)}...`;
}

export function retrieveAndVerifyLaws(
  input: ComplaintAnalysisInput,
  understanding: SemanticUnderstanding,
  offence: OffenceAssessment
): SuggestedLaw[] {
  if (understanding.isIncomplete || understanding.isOutOfJurisdiction) {
    return [];
  }

  ragStore.ensureLoaded();

  // Build expanded query tokens (Signals 1-5)
  const baseTokens = tokenize(`${input.description} ${input.accused || ''} ${input.ministry || ''}`);
  const expandedTokens = [...baseTokens];
  for (const exp of SEMANTIC_CONCEPT_EXPANSIONS) {
    if (exp.pattern.test(input.description)) {
      expandedTokens.push(...exp.extraTerms);
    }
  }

  // Signal 1: BM25 retrieval
  const bm25Results = ragStore.bm25Search(expandedTokens, 50);

  // Signal 2: Domain Knowledge Index candidates
  const domainCandidates = ragStore.domainIndexCandidates(understanding.domainIndexKeys, 80);

  // Signal 3: Reciprocal Rank Fusion (RRF)
  const rrfScores = new Map<string, { chunk: EnrichedLegalChunk; score: number }>();
  const K = 60;

  bm25Results.forEach((item, rank) => {
    const prev = rrfScores.get(item.chunk.chunk_id);
    const add = 1 / (K + rank + 1);
    rrfScores.set(item.chunk.chunk_id, {
      chunk: item.chunk,
      score: (prev?.score || 0) + add,
    });
  });

  domainCandidates.forEach((chunk, rank) => {
    const prev = rrfScores.get(chunk.chunk_id);
    const add = 0.8 / (K + rank + 1);
    rrfScores.set(chunk.chunk_id, {
      chunk: chunk,
      score: (prev?.score || 0) + add,
    });
  });

  // Signal 4: Exact Act & Section Anchors + Verification
  const verified: VerifiedLawCandidate[] = [];
  const usedKeys = new Set<string>();

  for (const anchor of VERIFIED_ACT_ANCHORS) {
    if (!anchor.categories.includes(offence.primaryCategory) &&
        !(offence.secondaryCategory && anchor.categories.includes(offence.secondaryCategory))) {
      continue;
    }
    if (anchor.requireRole && !anchor.requireRole.includes(understanding.accusedRole)) {
      // Allow निजामती सेवा ऐन only if explicitly civil_service or if local_level with explicit caveat
      if (!(anchor.actSubstr.includes('निजामती') && understanding.accusedRole === 'unknown' && offence.primaryCategory === 'कर्मचारी आचरणसम्बन्धी कसुर')) {
        continue;
      }
    }

    for (const sec of anchor.sections) {
      // For revenue misappropriation, prioritize दफा १७ and दफा ३ of भ्रष्टाचार निवारण ऐन
      if (
        anchor.actSubstr.includes('भ्रष्टाचार निवारण ऐन') &&
        offence.primaryCategory === 'भ्रष्टाचार' &&
        /राजश्व|राजस्व/.test(input.description) &&
        !['१७', '३', '३८'].includes(sec)
      ) {
        continue;
      }
      if (
        anchor.actSubstr.includes('भ्रष्टाचार निवारण ऐन') &&
        offence.primaryCategory === 'घुस वा रिसवत' &&
        !['३', '३८'].includes(sec)
      ) {
        continue;
      }
      if (
        anchor.actSubstr.includes('भ्रष्टाचार निवारण ऐन') &&
        offence.primaryCategory === 'गैरकानूनी सम्पत्ति आर्जन' &&
        !['२०', '३८'].includes(sec)
      ) {
        continue;
      }

      const exactChunks = ragStore.findExactSection(anchor.actSubstr, sec);
      if (exactChunks.length === 0) continue;
      const bestChunk = exactChunks[0];
      const dedupKey = `${bestChunk.act_name}::${bestChunk.section_number_norm}`;
      if (usedKeys.has(dedupKey)) continue;
      usedKeys.add(dedupKey);

      const rrfEntry = rrfScores.get(bestChunk.chunk_id);
      verified.push({
        chunk: bestChunk,
        rrfScore:
          (rrfEntry?.score || 0) + 0.015 +
          (anchor.categories.includes(offence.primaryCategory) ? 0.005 : 0),
        role: anchor.role,
        relevanceNote: anchor.note,
      });
    }
  }

  // Add relevant RRF candidates from the full indexed corpus; diversity is applied after scoring.
  const sortedRrf = [...rrfScores.values()].sort((a, b) => b.score - a.score);
  for (const item of sortedRrf) {
    const c = item.chunk;
    const dedupKey = c.section_number_norm
      ? `${c.act_name}::${c.section_number_norm}`
      : `${c.act_name}::${c.chunk_id}`;
    if (usedKeys.has(dedupKey)) continue;

    // Relevance filter: must share offence or concept with complaint
    const sharesOffence = c.offence_type.some((o) =>
      o.includes(offence.primaryCategory) || offence.primaryCategory.includes(o)
    );
    const sharesConcept = c.legal_concepts.some((lc) => understanding.legalConcepts.includes(lc));
    const matchesComplaintText = hasMeaningfulQueryOverlap(c, baseTokens, expandedTokens);
    const matchingExtractedPage =
      c.document_id?.startsWith('pdf-') === true &&
      !c.section_number_norm &&
      isSearchableChunk(c) &&
      item.score >= 0.009 &&
      matchesComplaintText;
    if (
      (!sharesOffence && !sharesConcept && !matchingExtractedPage) ||
      !matchesComplaintText ||
      (!matchingExtractedPage && item.score < MIN_RRF_SCORE_FOR_UNANCHORED_LAWS)
    ) {
      continue;
    }

    usedKeys.add(dedupKey);
    verified.push({
      chunk: c,
      rrfScore: item.score,
      role: 'सहायक',
      relevanceNote: c.section_title || 'उजुरीको तथ्यसँग सम्बन्धित कानूनी व्यवस्था',
    });
  }

  // Rank by relevance, then cap each law at two provisions to preserve cross-law coverage.
  verified.sort((a, b) => b.rrfScore - a.rrfScore);
  const balanced: VerifiedLawCandidate[] = [];
  const perAct = new Map<string, number>();
  for (const candidate of verified) {
    const count = perAct.get(candidate.chunk.act_name) || 0;
    if (count >= 2) continue;
    if (chunkVerificationStatus(candidate.chunk) === 'rejected') continue;
    balanced.push(candidate);
    perAct.set(candidate.chunk.act_name, count + 1);
    if (balanced.length >= 8) break;
  }

  return balanced
    .map((v) => ({
    name: v.chunk.act_name,
    actYear: v.chunk.act_year || undefined,
    section: v.chunk.section_number
      ? `${v.chunk.document_type === 'नियमावली' ? 'नियम' : 'दफा'} ${v.chunk.section_number}`
      : undefined,
    subsection: v.chunk.subsection_number ? `उपदफा ${v.chunk.subsection_number}` : undefined,
    role: v.role,
    description: summarizeLegalProvision(v.chunk),
    relevance: v.relevanceNote,
    verified: chunkVerificationStatus(v.chunk) === 'verified',
    verificationStatus: chunkVerificationStatus(v.chunk),
    chunkId: v.chunk.chunk_id,
    amendmentStatus: v.chunk.amendment_status,
    score: Number(v.rrfScore.toFixed(4)),
    documentType: v.chunk.document_type,
    sourcePage: v.chunk.source_page ?? undefined,
    sourceRepository: 'legal-knowledge',
    }));
}

function toQuestionLaw(chunk: EnrichedLegalChunk, score: number): SuggestedLaw {
  const text = chunk.legal_text.replace(/\s+/g, ' ').trim();
  const inferredSection = inferSupplementalSection(chunk);
  return {
    name: chunk.act_name,
    actYear: chunk.act_year || undefined,
    section: (chunk.section_number || inferredSection)
      ? `${chunk.document_type === 'नियमावली' ? 'नियम' : 'दफा'} ${chunk.section_number || inferredSection}`
      : undefined,
    subsection: chunk.subsection_number ? `उपदफा ${chunk.subsection_number}` : undefined,
    description: text.length > 3000 ? `${text.slice(0, 2997)}...` : text,
    relevance: chunk.section_title || undefined,
    verified: chunkVerificationStatus(chunk) === 'verified',
    verificationStatus: chunkVerificationStatus(chunk),
    chunkId: chunk.chunk_id,
    amendmentStatus: chunk.amendment_status,
    score: Number(score.toFixed(4)),
    documentType: chunk.document_type,
    sourcePage: chunk.source_page ?? undefined,
    sourceRepository: 'legal-knowledge',
  };
}

function inferSupplementalSection(chunk: EnrichedLegalChunk): string {
  if (!chunk.document_id?.startsWith('pdf-')) return '';
  const match = chunk.legal_text.match(
    /(?:^|\n)\s*(?:[०-९0-9]+\s*[.)]|(?:दफा|नियम|धारा)\s*[०-९0-9]+)/
  );
  if (!match) return '';
  return (
    match[0].match(/[०-९0-9]+/)?.[0] || ''
  );
}

function containsSectionReference(chunk: EnrichedLegalChunk, sectionNumber: string): boolean {
  const normalizedSection = normalizeDigits(sectionNumber).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const normalizedText = normalizeDigits(chunk.legal_text);
  return new RegExp(`(?:दफा|नियम|धारा)\\s*${normalizedSection}(?![0-9])`).test(normalizedText);
}

export function isNvcMandateQuestion(query: string): boolean {
  return (
    /राष्ट्रिय\s*सतर्कता\s*केन्द्र|सतर्कता\s*केन्द्र|\bNVC\b/i.test(query) &&
    /काम|कर्तव्य|अधिकार|भूमिका|जिम्मेवारी|गर्छ|कार्य|mandate|responsibilit|function/i.test(query)
  );
}

export function retrieveLegalSourcesForQuestion(query: string): SuggestedLaw[] {
  const normalizedQuery = normalizeDigits(query);
  if (isNvcMandateQuestion(query)) {
    return ragStore
      .findExactSection('भ्रष्टाचार निवारण ऐन, २०५९', '३८')
      .map((chunk) => toQuestionLaw(chunk, 1));
  }

  const namedActs = ragStore.findNamedActs(normalizedQuery);
  if (namedActs.length > 0) {
    const sectionNumber = normalizedQuery.match(/(?:दफा|नियम|धारा)\s*(\d+[क-ञ]?)/)?.[1];
    const prioritizedSections =
      !sectionNumber &&
      namedActs.some((actName) => actName.includes('भ्रष्टाचार निवारण ऐन')) &&
      /(छानबिन|छानविन|अनुसन्धान|प्रक्रिया|केन्द्र)/.test(normalizedQuery)
        ? ['३८', '३७']
        : [];
    const exactChunks = (sectionNumber
      ? namedActs.flatMap((actName) => ragStore.findExactSection(actName, sectionNumber))
      : prioritizedSections.flatMap((section) =>
          namedActs
            .filter((actName) => actName.includes('भ्रष्टाचार निवारण ऐन'))
            .flatMap((actName) => ragStore.findExactSection(actName, section))
        )
    ).map((chunk) => ({ chunk, score: 1 }));
    const rankedChunks = ragStore
      .bm25SearchWithinActs(tokenize(query), namedActs, 20)
      .filter(
        ({ chunk }) =>
          !sectionNumber ||
          chunk.section_number_norm === normalizeDigits(sectionNumber) ||
          containsSectionReference(chunk, sectionNumber)
      )
      .slice(0, 5);
    const uniqueChunks = new Map<string, { chunk: EnrichedLegalChunk; score: number }>();
    for (const candidate of [...exactChunks, ...rankedChunks]) {
      const existing = uniqueChunks.get(candidate.chunk.chunk_id);
      if (!existing || candidate.score > existing.score) {
        uniqueChunks.set(candidate.chunk.chunk_id, candidate);
      }
    }
    return [...uniqueChunks.values()]
      .slice(0, 5)
      .filter(({ chunk }) => chunkVerificationStatus(chunk) !== 'rejected')
      .map(({ chunk, score }) => toQuestionLaw(chunk, score));
  }

  const input = { description: query };
  const understanding = understandComplaint(input);
  if (understanding.legalConcepts.length === 0) return [];
  return retrieveAndVerifyLaws(input, understanding, assessOffenceAndRisk(input, understanding));
}

function cosineSimilarity(left: number[], right: number[]): number {
  if (!left.length || left.length !== right.length) return -1;
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let i = 0; i < left.length; i++) {
    dot += left[i] * right[i];
    leftNorm += left[i] * left[i];
    rightNorm += right[i] * right[i];
  }
  if (!leftNorm || !rightNorm) return -1;
  return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
}

async function embedQuery(text: string): Promise<number[] | null> {
  try {
    const response = await fetch(`${OLLAMA_URL}/api/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: EMBEDDING_MODEL, input: text }),
    });
    if (!response.ok) return null;
    const payload = await response.json() as { embeddings?: number[][] };
    return Array.isArray(payload.embeddings?.[0]) ? payload.embeddings[0] : null;
  } catch {
    return null;
  }
}

export async function retrieveHybridLegalSourcesForQuestion(query: string): Promise<SuggestedLaw[]> {
  const bm25Sources = retrieveLegalSourcesForQuestion(query);
  if (!fs.existsSync(VECTOR_INDEX_PATH)) return bm25Sources;

  const vectorIndex = JSON.parse(fs.readFileSync(VECTOR_INDEX_PATH, 'utf8')) as {
    embedding_model?: string;
    dimension?: number;
    source_hash?: string;
    vectors?: Array<{ chunk_id: string; vector: number[] }>;
  };
  const manifest = fs.existsSync(INDEX_MANIFEST_PATH)
    ? JSON.parse(fs.readFileSync(INDEX_MANIFEST_PATH, 'utf8'))
    : null;
  if (
    !manifest ||
    manifest.source_hash !== vectorIndex.source_hash ||
    manifest.source_hash !== manifest.bm25_index_source_hash
  ) {
    return bm25Sources;
  }
  if (
    vectorIndex.embedding_model !== EMBEDDING_MODEL ||
    !Array.isArray(vectorIndex.vectors) ||
    vectorIndex.dimension !== vectorIndex.vectors[0]?.vector.length
  ) {
    return bm25Sources;
  }

  const queryVector = await embedQuery(query);
  if (!queryVector || queryVector.length !== vectorIndex.dimension) return bm25Sources;

  const vectorHits = [...vectorIndex.vectors]
    .map((entry) => ({
      chunkId: entry.chunk_id,
      score: cosineSimilarity(queryVector, entry.vector),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 20);
  const ranks = new Map<string, number>();
  bm25Sources.forEach((source, index) => {
    if (source.chunkId) ranks.set(source.chunkId, index + 1);
  });
  const fused = new Map<string, number>();
  bm25Sources.forEach((source, index) => {
    if (source.chunkId) fused.set(source.chunkId, 1 / (60 + index + 1));
  });
  const chunkById = new Map(
    ragStore.getChunks().map((chunk) => [chunk.chunk_id, chunk])
  );
  const allowedActNames = new Set(bm25Sources.map((source) => source.name));
  vectorHits.forEach((hit, index) => {
    const chunk = chunkById.get(hit.chunkId);
    if (!chunk || !allowedActNames.has(chunk.act_name) || hit.score < 0.25) return;
    fused.set(hit.chunkId, (fused.get(hit.chunkId) || 0) + 1 / (60 + index + 1));
  });
  return [...fused.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([chunkId]) => {
      const bm25 = bm25Sources.find((source) => source.chunkId === chunkId);
      if (bm25) return bm25;
      const chunk = chunkById.get(chunkId);
      return chunk ? toQuestionLaw(chunk, fused.get(chunkId) || 0) : null;
    })
    .filter((source): source is SuggestedLaw => Boolean(source));
}

export function analyzeComplaintWithLocalRag(input: ComplaintAnalysisInput): AiAnalysisResult {
  const understanding = understandComplaint(input);
  const offence = assessOffenceAndRisk(input, understanding);
  const suggestedLaws = retrieveAndVerifyLaws(input, understanding, offence);

  const procedure = recommendProcedureAndDecision({
    offenceCategory: offence.primaryCategory,
    priority: offence.priority,
    isIncomplete: understanding.isIncomplete,
    isOutOfJurisdiction: understanding.isOutOfJurisdiction,
    isAddressedToCiaa: understanding.isAddressedToCiaa,
    isAddressedToOtherAgency: understanding.isAddressedToOtherAgency,
    needsFieldInspection: offence.needsFieldInspection,
    hasSufficientFactsForAction: offence.hasSufficientFactsForAction,
    needsMultiPartyInvestigation: offence.needsMultiPartyInvestigation,
    description: input.description,
    location: input.location,
    ministry: input.ministry,
  });

  // Concise administrative summary (aiming for ~300-650 chars)
  const locationPrefix = [input.district, input.location].filter(Boolean).join(', ');
  const summaryParts = [
    locationPrefix ? `${locationPrefix} क्षेत्रसँग सम्बन्धित ` : '',
    `उजुरीमा ${understanding.accusedRoleLabel}उपर ${understanding.allegedConduct}`,
    understanding.malafideIndicators.length > 0
      ? ` (${understanding.malafideIndicators[0]})`
      : '',
    `। आरोप पुष्टि भएमा ${offence.identifiedOffences[0]} आकर्षित हुन सक्ने देखिन्छ।`,
  ];
  const summary = summaryParts.join('').slice(0, 700);

  let aiConfidence: 'उच्च' | 'मध्यम' | 'न्यून' = 'मध्यम';
  const hasVerifiedLaw = suggestedLaws.some((law) => law.verified);
  let confidenceReason = hasVerifiedLaw
    ? 'स्रोत प्रमाणीकरण भएका स्थानीय कानूनी अंशका आधारमा प्रारम्भिक विश्लेषण गरिएको छ।'
    : 'सम्बन्धित कानूनी अंशको स्रोत प्रमाणीकरण बाँकी रहेकाले यो विश्लेषण प्रारम्भिक मात्र हो।';
  if (understanding.isIncomplete || !hasVerifiedLaw) {
    aiConfidence = 'न्यून';
    confidenceReason = understanding.isIncomplete
      ? 'उजुरीमा पर्याप्त तथ्य र विवरण नखुलेकाले उच्च विश्वासका साथ कानूनी निष्कर्ष निकाल्न सकिएन।'
      : hasVerifiedLaw
        ? confidenceReason
        : 'स्थानीय स्रोतबाट सम्भावित कानूनी अंश भेटिए पनि तिनको स्रोत प्रमाणीकरण बाँकी छ; थप समीक्षा आवश्यक छ।';
  } else if (suggestedLaws.some((l) => l.role === 'प्राथमिक' && l.verified) && understanding.legalConcepts.length > 0) {
    aiConfidence = 'उच्च';
    confidenceReason = 'उजुरीको तथ्य, कानूनी अवधारणा र स्थानीय कानूनी ज्ञानस्रोतका वास्तविक दफाबीच प्रत्यक्ष मेल देखिएको छ।';
  }

  return {
    priority: offence.priority,
    priorityReason: offence.priorityReason,
    classification: offence.primaryCategory,
    secondaryClassification: offence.secondaryCategory,
    summary,
    identifiedOffences: offence.identifiedOffences,
    suggestedLaws,
    noVerifiedLawMessage:
      !hasVerifiedLaw
        ? 'स्थानीय स्रोतका सम्भावित सान्दर्भिक अंश भेटिएका छन्, तर स्रोत प्रमाणीकरण नभएकाले तिनलाई प्रमाणित कानुनी आधार मान्न मिल्दैन।'
        : undefined,
    requiredDocuments: procedure.requiredDocuments,
    committeeDecision: procedure.committeeDecision,
    alternativeDecisions: procedure.alternativeDecisions,
    decisionRationale: procedure.decisionRationale,
    investigationProcedure: procedure.investigationProcedure,
    legalAndProceduralReferences: procedure.legalAndProceduralReferences,
    aiConfidence,
    confidenceReason,
    disclaimer:
      'यो AI बाट तयार पारिएको प्रारम्भिक विश्लेषण र सुझाव मात्र हो; यो समितिको अन्तिम निर्णय वा आधिकारिक कानूनी राय होइन।',
    source: 'local-rag',
    semanticUnderstanding: {
      allegedConduct: understanding.allegedConduct,
      involvedAssetOrAmount: understanding.involvedAssetOrAmount,
      accusedRoleLabel: understanding.accusedRoleLabel,
      legalConcepts: understanding.legalConcepts,
    },
  };
}
