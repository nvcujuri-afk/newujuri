import React, { useMemo, useState } from 'react';
import { AlertCircle, Mic, MicOff, Scale, Sparkles } from 'lucide-react';
import {
  ACTIVE_SHAKHA_CODES,
  COMMITTEE_DECISION_OPTIONS,
  COMPLAINT_SOURCES,
  DISTRICTS_BY_PROVINCE,
  MINISTRIES,
  MUNICIPALITIES_BY_PROVINCE,
  PROVINCES,
  SHAKHA,
  parentMahashakhaForShakha,
} from '../data/nepalData';
import {
  analyzeComplaintWithAi,
  analyzeInstitutionalDecisionsWithAi,
} from '../services/aiService';
import { generateComplaintId } from '../services/sheetsApi';
import type {
  AiAnalysisResult,
  Complaint,
  InstitutionalDecisionAnalysis,
  User,
} from '../types/nvc';
import { findSimilarComplaints } from '../utils/exportUtils';
import { formatBSDateDisplay, getCurrentNepaliDate } from '../utils/nepaliCalendar';
import { NepaliDatePicker } from './ui/Primitives';

interface NewComplaintFormProps {
  user: User;
  existingComplaints: Complaint[];
  onSaveComplaint: (complaint: Complaint) => Promise<boolean>;
  onCancel: () => void;
  onNotify: (text: string, variant?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function NewComplaintForm({
  user,
  existingComplaints,
  onSaveComplaint,
  onCancel,
  onNotify,
}: NewComplaintFormProps) {
  const [suggestedId] = useState(generateComplaintId);
  const [id, setId] = useState('');
  const [date, setDate] = useState(getCurrentNepaliDate);
  const [source, setSource] = useState('internal');
  const [complainant, setComplainant] = useState('');
  const [accused, setAccused] = useState('');
  const [ministry, setMinistry] = useState('');
  const [shakha, setShakha] = useState(user.shakha || SHAKHA.INFO_COLLECTION);
  const [provinceId, setProvinceId] = useState<string>('');
  const [district, setDistrict] = useState('');
  const [location, setLocation] = useState('');
  const [ward, setWard] = useState('');
  const [description, setDescription] = useState('');
  const [committeeDecision, setCommitteeDecision] = useState('');
  const [remarks, setRemarks] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<AiAnalysisResult | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [institutionalAnalysis, setInstitutionalAnalysis] =
    useState<InstitutionalDecisionAnalysis | null>(null);
  const [institutionalError, setInstitutionalError] = useState<string | null>(null);
  const [expandedInstitutionalId, setExpandedInstitutionalId] = useState<string | null>(null);
  const [analyzedKey, setAnalyzedKey] = useState<string>('');
  const [listening, setListening] = useState(false);

  const currentAnalysisKey = useMemo(
    () =>
      JSON.stringify({
        description: description.trim(),
        ministry: ministry.trim(),
        district: district.trim(),
        location: location.trim(),
        accused: accused.trim(),
        complaintDate: date,
      }),
    [description, ministry, district, location, accused, date]
  );

  const isAiStale = Boolean(aiResult && analyzedKey && analyzedKey !== currentAnalysisKey);

  const similarMatches = useMemo(
    () => findSimilarComplaints(description, accused, existingComplaints, 3),
    [description, accused, existingComplaints]
  );

  const provinceName = provinceId ? PROVINCES[Number(provinceId)] : '';
  const availableDistricts = provinceId ? DISTRICTS_BY_PROVINCE[Number(provinceId)] || [] : [];
  const availableMunicipalities =
    provinceId && district ? MUNICIPALITIES_BY_PROVINCE[Number(provinceId)]?.[district] || [] : [];

  const handleAnalyze = async () => {
    if (description.trim().length < 10) {
      onNotify('AI विश्लेषणका लागि कम्तीमा १० अक्षरको उजुरी विवरण लेख्नुहोस्।', 'warning');
      return;
    }
    if (aiResult && analyzedKey === currentAnalysisKey) {
      onNotify('यसै व्यहोराको AI विश्लेषण पहिले नै तयार छ। विवरण परिवर्तन भएमा पुनः विश्लेषण हुनेछ।', 'info');
      return;
    }
    setAiLoading(true);
    setAiError(null);
    setInstitutionalAnalysis(null);
    setInstitutionalError(null);
    try {
      const result = await analyzeComplaintWithAi({
        description,
        ministry,
        district,
        location,
        accused,
        complaintDate: date,
      });
      setAiResult(result);
      setAnalyzedKey(currentAnalysisKey);
      try {
        const institutional = await analyzeInstitutionalDecisionsWithAi(
          {
            description,
            ministry,
            district,
            location,
            accused,
            complaintDate: date,
          },
          user
        );
        setInstitutionalAnalysis(institutional);
      } catch (error) {
        setInstitutionalError(
          error instanceof Error
            ? error.message
            : 'पूर्वनिर्णय तुलना उपलब्ध हुन सकेन।'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI विश्लेषण असफल भयो।';
      setAiError(msg);
      onNotify(msg, 'error');
    } finally {
      setAiLoading(false);
    }
  };

  const handleApplyAiSuggestions = (decisionOverride?: string) => {
    if (!aiResult) return;
    const chosenDecision = decisionOverride || aiResult.committeeDecision;
    if (chosenDecision) {
      setCommitteeDecision(chosenDecision);
    }
    if (aiResult.investigationProcedure) {
      const procLine = `प्रस्तावित छानबिन: ${aiResult.investigationProcedure}`;
      setRemarks((prev) => {
        if (!prev) return procLine;
        if (prev.includes(procLine)) return prev;
        return `${prev}\n${procLine}`;
      });
    }
    onNotify('AI सुझाव फारममा लागू गरियो (तपाईंले आवश्यकताअनुसार सम्पादन गर्न सक्नुहुन्छ)।', 'success');
  };

  const handleVoiceDictation = () => {
    const SpeechRec =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;

    if (!SpeechRec || typeof SpeechRec !== 'function') {
      onNotify('यस ब्राउजरमा नेपाली भ्वाइस टाइपिङ उपलब्ध छैन।', 'warning');
      return;
    }

    const recognition = new (SpeechRec as new () => {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    })();
    recognition.lang = 'ne-NP';
    recognition.interimResults = false;
    setListening(true);
    recognition.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setDescription((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognition.onerror = () => {
      setListening(false);
      onNotify('आवाज पहिचान गर्न सकिएन।', 'error');
    };
    recognition.onend = () => setListening(false);
    recognition.start();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!complainant.trim() || !description.trim()) {
      onNotify('उजुरीकर्ताको नाम र उजुरीको विवरण अनिवार्य छ।', 'warning');
      return;
    }

    setSubmitting(true);
    const complaint: Complaint = {
      id: id.trim() || suggestedId,
      date: date || getCurrentNepaliDate(),
      dateNepali: date || getCurrentNepaliDate(),
      complainant: complainant.trim(),
      accused: accused.trim(),
      description: description.trim(),
      shakha,
      mahashakha: parentMahashakhaForShakha(shakha),
      status: 'pending',
      committeeDecision: committeeDecision.trim(),
      remarks: remarks.trim(),
      source,
      province: provinceName,
      district,
      location,
      ward: ward.trim(),
      ministry,
      assignedShakha: shakha,
      assignedDate: date || getCurrentNepaliDate(),
      createdBy: user.name || user.username,
      createdAt: new Date().toISOString(),
    };

    const ok = await onSaveComplaint(complaint);
    setSubmitting(false);
    if (ok) {
      onCancel();
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="border-b border-slate-100 pb-3 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            नयाँ उजुरी दर्ता फारम
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            प्रचलित ढाँचा अनुसार उजुरी दर्ता गरी सम्बन्धित शाखा र समितिको निर्णय प्रस्ताव प्रविष्ट गर्नुहोस्
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium">उजुरी दर्ता नं *</label>
            <input
              type="text"
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder={suggestedId}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">दर्ता मिति (वि.सं.) *</label>
            <NepaliDatePicker value={date} onChange={setDate} required />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">उजुरीको माध्यम</label>
            <select
              value={source}
              onChange={(e) => setSource(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              {COMPLAINT_SOURCES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">उजुरीकर्ताको नाम</label>
            <input
              type="text"
              value={complainant}
              onChange={(e) => setComplainant(e.target.value)}
              placeholder="उजुरीकर्ताको नाम वा गोप्य"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">विपक्षी / आरोपित निकाय वा व्यक्ति *</label>
            <input
              type="text"
              required
              value={accused}
              onChange={(e) => setAccused(e.target.value)}
              placeholder="कार्यालय, पदाधिकारी वा निर्माण व्यवसायी"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">सम्बन्धित मन्त्रालय / निकाय</label>
            <select
              value={ministry}
              onChange={(e) => setMinistry(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">छान्नुहोस्</option>
              {MINISTRIES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">सम्बन्धित शाखा *</label>
            <select
              value={shakha}
              onChange={(e) => setShakha(e.target.value)}
              disabled={user.role === 'shakha'}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950"
            >
              {ACTIVE_SHAKHA_CODES.map((code) => (
                <option key={code} value={SHAKHA[code]}>
                  {SHAKHA[code]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Location Row */}
        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium">प्रदेश</label>
            <select
              value={provinceId}
              onChange={(e) => {
                setProvinceId(e.target.value);
                setDistrict('');
                setLocation('');
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">छान्नुहोस्</option>
              {Object.entries(PROVINCES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">जिल्ला</label>
            <select
              value={district}
              onChange={(e) => {
                setDistrict(e.target.value);
                setLocation('');
              }}
              disabled={!provinceId}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">छान्नुहोस्</option>
              {availableDistricts.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">स्थानीय तह</label>
            <select
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              disabled={!district}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">छान्नुहोस्</option>
              {availableMunicipalities.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">वडा नं.</label>
            <input
              type="text"
              value={ward}
              onChange={(e) => setWard(e.target.value)}
              placeholder="उदा: ५"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label className="text-xs font-medium">उजुरीको संक्षिप्त विवरण *</label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleVoiceDictation}
                className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${
                  listening
                    ? 'border-red-600 bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                    : 'border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                {listening ? <MicOff className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
                <span>{listening ? 'सुन्दैछ...' : 'आवाजबाट लेख्नुहोस्'}</span>
              </button>
              <button
                type="button"
                onClick={handleAnalyze}
                disabled={aiLoading}
                className="inline-flex items-center gap-1 rounded bg-blue-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                <Sparkles className="h-3 w-3" />
                <span>{aiLoading ? 'विश्लेषण हुँदैछ...' : 'AI कानूनी विश्लेषण'}</span>
              </button>
            </div>
          </div>
          <textarea
            rows={4}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="उजुरीको तथ्यगत व्यहोरा, अनियमितताको प्रकृति र मागदावी उल्लेख गर्नुहोस्..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium">समितिको निर्णय प्रस्ताव</label>
          <select
            value={committeeDecision}
            onChange={(e) => setCommitteeDecision(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">प्रस्तावित निर्णय छान्नुहोस् वा तल लेख्नुहोस्</option>
            {COMMITTEE_DECISION_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium">कैफियत / छानबिन निर्देशन</label>
          <textarea
            rows={2}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="थप आवश्यक टिप्पणी वा निर्देशन..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium dark:border-slate-700"
          >
            रद्द गर्नुहोस्
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-blue-700 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
          >
            {submitting ? 'दर्ता हुँदैछ...' : 'उजुरी दर्ता गर्नुहोस्'}
          </button>
        </div>
      </form>

      {/* Right Intelligence Sidebar: Similar Complaints + AI Legal Assistant */}
      <aside className="space-y-4 lg:col-span-4">
        {/* Similar Complaint Detector */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
            <AlertCircle className="h-4 w-4 text-amber-600" />
            <span>मिल्दोजुल्दो उजुरी जाँच</span>
          </div>
          {similarMatches.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              विपक्षी वा विवरण लेख्दा प्रणालीमा रहेका समान प्रकृतिका पुराना उजुरीहरू यहाँ देखिनेछन्।
            </p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {similarMatches.map(({ complaint, score }) => (
                <div
                  key={complaint.id}
                  className="rounded-lg border border-amber-200 bg-amber-50/60 p-2.5 text-xs dark:border-amber-900/50 dark:bg-amber-950/30"
                >
                  <div className="flex items-center justify-between font-mono text-[11px] font-semibold">
                    <span>{complaint.id}</span>
                    <span className="tabular-nums text-amber-800 dark:text-amber-300">
                      {score}% मेल
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-slate-700 dark:text-slate-300">
                    {complaint.description}
                  </p>
                  <p className="mt-1 text-[10px] text-slate-500">
                    {formatBSDateDisplay(complaint.date)} · {complaint.shakha}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* AI Legal & Committee Analysis Box */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
              <Scale className="h-4 w-4 text-blue-600" />
              <span>AI कानूनी तथा निर्णय सुझाव</span>
            </div>
            {aiResult && (
              <button
                type="button"
                onClick={() => handleApplyAiSuggestions()}
                className="text-[11px] font-semibold text-blue-700 hover:underline dark:text-blue-400"
              >
                फारममा लागू गर्नुहोस्
              </button>
            )}
          </div>

          {aiError && (
            <div className="mt-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200">
              {aiError}
            </div>
          )}

          {isAiStale && (
            <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
              उजुरीको विवरण वा निकाय परिवर्तन भएको छ — अद्यावधिक नतिजाका लागि पुनः <strong>AI कानूनी विश्लेषण</strong> थिच्नुहोस्।
            </div>
          )}

          {!aiResult ? (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              विवरण लेखिसकेपछि <strong>AI कानूनी विश्लेषण</strong> थिच्नुहोस् — यसले प्राथमिकता, वर्ग,
              नेपालका प्रचलित ऐन/दफा र समिति निर्णय प्रस्ताव सुझाव दिनेछ।
            </p>
          ) : (
            <div className="mt-3 space-y-3 text-xs">
              <div className="space-y-1 rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-950">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong>१. प्राथमिकता:</strong>{' '}
                    <span
                      className={
                        aiResult.priority === 'उच्च'
                          ? 'font-bold text-red-600 dark:text-red-400'
                          : aiResult.priority === 'मध्यम'
                          ? 'font-bold text-amber-600 dark:text-amber-400'
                          : 'font-bold text-emerald-700 dark:text-emerald-400'
                      }
                    >
                      {aiResult.priority}
                    </span>
                  </span>
                  <span>
                    <strong>२. वर्ग:</strong> <strong>{aiResult.classification}</strong>
                  </span>
                </div>
                {aiResult.secondaryClassification && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    <strong>३. सहायक वर्ग:</strong> {aiResult.secondaryClassification}
                  </p>
                )}
                {aiResult.priorityReason && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    {aiResult.priorityReason}
                  </p>
                )}
              </div>

              {aiResult.summary && (
                <div>
                  <p className="font-semibold text-slate-700 dark:text-slate-300">
                    ४. उजुरीको विश्लेषण तथा सारांश
                  </p>
                  <p className="mt-0.5 text-slate-600 dark:text-slate-400">{aiResult.summary}</p>
                </div>
              )}

              {aiResult.identifiedOffences && aiResult.identifiedOffences.length > 0 && (
                <div>
                  <p className="font-semibold text-slate-700 dark:text-slate-300">
                    ५. पहिचान भएका सम्भावित कसुर
                  </p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-slate-600 dark:text-slate-400">
                    {aiResult.identifiedOffences.map((off, idx) => (
                      <li key={idx}>{off}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  ६. कानूनी आधार तथा सम्बन्धित दफाहरू
                </p>
                {aiResult.suggestedLaws.length > 0 ? (
                  <ul className="mt-1 space-y-1.5">
                    {aiResult.suggestedLaws.map((law, idx) => (
                      <li
                        key={idx}
                        className="rounded border border-slate-200 p-2 dark:border-slate-800"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <p className="font-semibold text-slate-800 dark:text-slate-200">
                            {law.name} {law.section ? `(${law.section})` : ''}
                          </p>
                          {law.role && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                              {law.role}
                            </span>
                          )}
                          {law.verificationStatus === 'verification_pending' && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                              Verification Pending · समीक्षा आवश्यक
                            </span>
                          )}
                          {law.verificationStatus === 'rejected' && (
                            <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-medium text-red-800 dark:bg-red-950/40 dark:text-red-300">
                              अस्वीकृत
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                          {law.description}
                        </p>
                        {law.relevance && (
                          <p className="mt-0.5 text-[10px] text-blue-700 dark:text-blue-400">
                            सम्बन्ध: {law.relevance}
                          </p>
                        )}
                        {law.sourcePage && (
                          <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                            स्रोत पृष्ठ: {law.sourcePage}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                    {aiResult.noVerifiedLawMessage ||
                      'उपलब्ध स्थानीय कानूनी स्रोतबाट सान्दर्भिक दफा पुष्टि हुन सकेन।'}
                  </p>
                )}
              </div>

              {aiResult.requiredDocuments && aiResult.requiredDocuments.length > 0 && (
                <div>
                  <p className="font-semibold text-slate-700 dark:text-slate-300">
                    ७. थप पुष्टि गर्नुपर्ने तथ्य तथा कागजात
                  </p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-slate-600 dark:text-slate-400">
                    {aiResult.requiredDocuments.map((doc, idx) => (
                      <li key={idx}>{doc}</li>
                    ))}
                  </ul>
                </div>
              )}

              {aiResult.investigationProcedure && (
                <div>
                  <p className="font-semibold text-slate-700 dark:text-slate-300">
                    ८. छानबिनको उपयुक्त प्रक्रिया
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                    {aiResult.investigationProcedure}
                  </p>
                </div>
              )}

              {aiResult.committeeDecision && (
                <div>
                  <p className="font-semibold text-slate-700 dark:text-slate-300">
                    ९. प्रस्तावित समिति निर्णय
                  </p>
                  <p className="mt-0.5 rounded bg-blue-50 p-2 text-blue-950 dark:bg-blue-950/50 dark:text-blue-200">
                    {aiResult.committeeDecision}
                  </p>
                  {aiResult.decisionRationale && (
                    <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                      औचित्य: {aiResult.decisionRationale}
                    </p>
                  )}
                  {aiResult.alternativeDecisions && aiResult.alternativeDecisions.length > 0 && (
                    <div className="mt-1.5 space-y-1">
                      <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        वैकल्पिक निर्णयहरू:
                      </p>
                      {aiResult.alternativeDecisions.map((alt, idx) => (
                        <div
                          key={idx}
                          className="flex items-start justify-between gap-2 rounded border border-slate-200 px-2 py-1 text-[11px] dark:border-slate-800"
                        >
                          <span className="text-slate-600 dark:text-slate-400">{alt}</span>
                          <button
                            type="button"
                            onClick={() => handleApplyAiSuggestions(alt)}
                            className="shrink-0 font-semibold text-blue-700 hover:underline dark:text-blue-400"
                          >
                            लागू
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {aiResult.legalAndProceduralReferences && aiResult.legalAndProceduralReferences.length > 0 && (
                <div>
                  <p className="font-semibold text-slate-700 dark:text-slate-300">
                    १०. कानूनी तथा प्रक्रियागत सन्दर्भ
                  </p>
                  <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-[10px] text-slate-500 dark:text-slate-400">
                    {aiResult.legalAndProceduralReferences
                      .filter((reference) => !reference.includes('src/data/nepalData.ts'))
                      .map((r, idx) => (
                        <li key={idx}>{r}</li>
                      ))}
                  </ul>
                </div>
              )}

              {institutionalAnalysis && !isAiStale && (
                <div>
                  <p className="font-semibold text-slate-700 dark:text-slate-300">
                    ११. समान प्रकृतिका पूर्वउजुरी तथा केन्द्रका निर्णयहरू
                  </p>
                  <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                    {institutionalAnalysis.summary}
                  </p>

                  {institutionalAnalysis.varianceWarning && (
                    <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                      <p className="font-semibold">पूर्वनिर्णयसँगको एकरूपता परीक्षण</p>
                      <p className="mt-0.5">{institutionalAnalysis.varianceWarning}</p>
                    </div>
                  )}

                  {institutionalAnalysis.matches.length === 0 ? (
                    <p className="mt-2 rounded-lg border border-slate-200 p-2 text-[11px] text-slate-500 dark:border-slate-800">
                      पर्याप्त समानता भएको पूर्वउजुरी भेटिएन। जसलाई जबरजस्ती समान देखाइँदैन।
                    </p>
                  ) : (
                    <div className="mt-2 space-y-2">
                      {institutionalAnalysis.matches.map((match) => {
                        const expanded = expandedInstitutionalId === match.complaintId;
                        return (
                          <div
                            key={match.complaintId}
                            className="rounded-lg border border-slate-200 p-2 dark:border-slate-800"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                                  उजुरी दर्ता नं. {match.complaintId}
                                </p>
                                <p className="text-[10px] text-slate-500">
                                  दर्ता मिति: {formatBSDateDisplay(match.complaintDate)}
                                  {match.dateNepali ? ` / ${match.dateNepali}` : ''}
                                </p>
                              </div>
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                                {match.similarityPercent}% समानता
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                              {match.summary}
                            </p>
                            <p className="mt-1 text-[10px] text-blue-700 dark:text-blue-400">
                              समानताको आधार: {match.natureMatch} {match.factsMatch}
                            </p>
                            <div className="mt-1.5 grid gap-1 text-[10px] text-slate-600 dark:text-slate-400">
                              <p>
                                <strong>समितिको निर्णय:</strong>{' '}
                                {match.committeeDecision || 'अभिलेख उपलब्ध छैन'}
                              </p>
                              <p>
                                <strong>अन्तिम निर्णय:</strong>{' '}
                                {match.finalDecision ||
                                  'यस उजुरीको अन्तिम निर्णय अभिलेख उपलब्ध छैन'}
                              </p>
                              {match.finalDecisionType && (
                                <p>
                                  <strong>निर्णयको प्रकार:</strong> {match.finalDecisionType}
                                </p>
                              )}
                              {match.decisionDate && (
                                <p>
                                  <strong>निर्णय मिति:</strong>{' '}
                                  {formatBSDateDisplay(match.decisionDate)}
                                </p>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedInstitutionalId(expanded ? null : match.complaintId)
                              }
                              className="mt-1.5 text-[10px] font-semibold text-blue-700 hover:underline dark:text-blue-400"
                            >
                              {expanded ? 'विस्तृत विवरण बन्द गर्नुहोस्' : 'विस्तृत विवरण हेर्नुहोस्'}
                            </button>
                            {expanded && (
                              <div className="mt-2 space-y-1 border-t border-slate-200 pt-2 text-[10px] text-slate-600 dark:border-slate-800 dark:text-slate-400">
                                {match.matchingLegalSections.length > 0 && (
                                  <p>
                                    <strong>सम्बन्धित कानुनी दफा:</strong>{' '}
                                    {match.matchingLegalSections.join(', ')}
                                  </p>
                                )}
                                {match.investigationDetails && (
                                  <p>
                                    <strong>छानबिनको विवरण:</strong> {match.investigationDetails}
                                  </p>
                                )}
                                {match.instructions && (
                                  <p>
                                    <strong>निर्देशन:</strong> {match.instructions}
                                  </p>
                                )}
                                {match.remarks && (
                                  <p>
                                    <strong>कैफियत:</strong> {match.remarks}
                                  </p>
                                )}
                                <p>
                                  <strong>शाखा / महाशाखा:</strong>{' '}
                                  {[match.shakha, match.mahashakha].filter(Boolean).join(' / ') ||
                                    'उल्लेख नभएको'}
                                </p>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {institutionalAnalysis.comparison.length > 0 && (
                    <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[10px] text-slate-500 dark:text-slate-400">
                      {institutionalAnalysis.comparison.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-2 text-[10px] italic text-slate-500 dark:text-slate-400">
                    {institutionalAnalysis.disclaimer}
                  </p>
                </div>
              )}

              {institutionalError && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  {institutionalError}
                </p>
              )}

              {aiResult.aiConfidence && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-[11px] dark:border-slate-800 dark:bg-slate-950">
                  <p>
                    <strong>११. AI विश्वासस्तर:</strong> {aiResult.aiConfidence}
                  </p>
                  {aiResult.confidenceReason && (
                    <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                      {aiResult.confidenceReason}
                    </p>
                  )}
                  {aiResult.disclaimer && (
                    <p className="mt-1 text-[10px] italic text-slate-500 dark:text-slate-400">
                      {aiResult.disclaimer}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
