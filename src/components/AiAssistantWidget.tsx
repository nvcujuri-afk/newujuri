import React, { useMemo, useRef, useState } from 'react';
import { Bot, Send, Sparkles, X } from 'lucide-react';
import { buildComplaintsContextSummary, chatWithNvcAssistant } from '../services/aiService';
import type { Complaint } from '../types/nvc';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

const QUICK_PROMPTS = [
  'हालको उजुरी अवस्थाको संक्षिप्त सारांश दिनुहोस्',
  'भ्रष्टाचार निवारण ऐन अनुसार छानविनको प्रक्रिया के हो?',
  'तामेली वा सुझाव/निर्देशन निर्णय कहिले गरिन्छ?',
];

export function AiAssistantWidget({ complaints }: { complaints: Complaint[] }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      text: 'नमस्कार! म NVC AI सहायक हुँ। उजुरीको तथ्याङ्क, कानूनी प्रावधान वा छानविन कार्यविधिबारे सोध्न सक्नुहुन्छ।',
    },
  ]);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const contextSummary = useMemo(() => buildComplaintsContextSummary(complaints), [complaints]);

  const sendMessage = async (textToSend: string) => {
    const clean = textToSend.trim();
    if (!clean || loading) return;

    const nextMessages: ChatMessage[] = [...messages, { role: 'user', text: clean }];
    setMessages(nextMessages);
    setInput('');
    setLoading(true);

    setTimeout(() => {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
    }, 50);

    const result = await chatWithNvcAssistant(clean, contextSummary, messages);
    setMessages((prev) => [...prev, { role: 'assistant', text: result.reply }]);
    setLoading(false);

    setTimeout(() => {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
    }, 50);
  };

  return (
    <div className="no-print fixed bottom-5 right-5 z-50">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex items-center gap-2 rounded-full bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white shadow-lg transition hover:bg-blue-800"
        >
          <Sparkles className="h-4 w-4" />
          <span>NVC AI सहायक</span>
        </button>
      ) : (
        <div className="flex h-[480px] w-[350px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-900 px-4 py-3 text-white dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-blue-400" />
              <div>
                <p className="text-xs font-semibold">NVC AI सहायक</p>
                <p className="text-[10px] text-slate-300">कानूनी तथा उजुरी विश्लेषण सहयोगी</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
              aria-label="बन्द गर्नुहोस्"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-3.5 text-xs">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-3 py-2 leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-blue-700 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-start">
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                  जवाफ तयार हुँदैछ...
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-slate-100 px-3 py-2 dark:border-slate-800">
            <div className="mb-2 flex flex-wrap gap-1">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendMessage(q)}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {q}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage(input);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="प्रश्न लेख्नुहोस्..."
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="rounded-lg bg-blue-700 p-2 text-white hover:bg-blue-800 disabled:opacity-50"
                aria-label="पठाउनुहोस्"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
