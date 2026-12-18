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
import { analyzeComplaintWithAi } from '../services/aiService';
import { generateComplaintId } from '../services/sheetsApi';
import type { AiAnalysisResult, Complaint, User } from '../types/nvc';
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
  const [listening, setListening] = useState(false);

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
    setAiLoading(true);
    try {
      const result = await analyzeComplaintWithAi(description);
      setAiResult(result);
    } finally {
      setAiLoading(false);
    }
  };

  const handleApplyAiSuggestions = () => {
    if (!aiResult) return;
    if (aiResult.committeeDecision) {
      setCommitteeDecision(aiResult.committeeDecision);
    }
    if (aiResult.investigationProcedure) {
      setRemarks((prev) =>
        prev ? `${prev}\nप्रस्तावित छानविन: ${aiResult.investigationProcedure}` : `प्रस्तावित छानविन: ${aiResult.investigationProcedure}`
      );
    }
    onNotify('AI सुझाव फारममा लागू गरियो।', 'success');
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
            <label className="mb-1 block text-xs font-medium">उजुरीकर्ताको नाम *</label>
            <input
              type="text"
              required
              value={complainant}
              onChange={(e) => setComplainant(e.target.value)}
              placeholder="उजुरीकर्ताको नाम वा गोप्य"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">विपक्षी / आरोपित निकाय वा व्यक्ति</label>
            <input
              type="text"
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
          <label className="mb-1 block text-xs font-medium">कैफियत / छानबिन निर्देश</label>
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
                onClick={handleApplyAiSuggestions}
                className="text-[11px] font-semibold text-blue-700 hover:underline dark:text-blue-400"
              >
                फारममा लागू गर्नुहोस्
              </button>
            )}
          </div>

          {!aiResult ? (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              विवरण लेखिसकेपछि <strong>AI कानूनी विश्लेषण</strong> थिच्नुहोस् — यसले प्राथमिकता, वर्ग,
              नेपालका प्रचलित ऐन/दफा र समिति निर्णय प्रस्ताव सुझाव दिनेछ।
            </p>
          ) : (
            <div className="mt-3 space-y-3 text-xs">
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-950">
                <span>
                  प्राथमिकता: <strong>{aiResult.priority}</strong>
                </span>
                <span>
                  वर्ग: <strong>{aiResult.classification}</strong>
                </span>
              </div>

              {aiResult.summary && (
                <div>
                  <p className="font-semibold text-slate-700 dark:text-slate-300">सारांश</p>
                  <p className="mt-0.5 text-slate-600 dark:text-slate-400">{aiResult.summary}</p>
                </div>
              )}

              {aiResult.committeeDecision && (
                <div>
                  <p className="font-semibold text-slate-700 dark:text-slate-300">
                    प्रस्तावित समिति निर्णय
                  </p>
                  <p className="mt-0.5 rounded bg-blue-50 p-2 text-blue-950 dark:bg-blue-950/50 dark:text-blue-200">
                    {aiResult.committeeDecision}
                  </p>
                </div>
              )}

              {aiResult.suggestedLaws.length > 0 && (
                <div>
                  <p className="font-semibold text-slate-700 dark:text-slate-300">
                    सम्बन्धित ऐन तथा दफाहरू
                  </p>
                  <ul className="mt-1 space-y-1.5">
                    {aiResult.suggestedLaws.map((law, idx) => (
                      <li
                        key={idx}
                        className="rounded border border-slate-200 p-2 dark:border-slate-800"
                      >
                        <p className="font-semibold text-slate-800 dark:text-slate-200">
                          {law.name} {law.section ? `(${law.section})` : ''}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {law.description}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
