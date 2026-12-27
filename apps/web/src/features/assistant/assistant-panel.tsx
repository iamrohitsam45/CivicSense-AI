'use client';
import type { ChatReplyDto, Language } from '@civicsense/shared-types';
import { SendHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { SimulatedBadge } from '@/components/badges';
import { Button, Input, Select } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-store';
import { cn } from '@/lib/utils';

type Msg = { role: 'user'; content: string } | { role: 'assistant'; content: string; reply?: ChatReplyDto };
const ASK: Record<Language, string[]> = {
  en: ['How do I report an issue?', 'What is the status of my complaints?', 'Which department handles garbage?'],
  kn: ['ಸಮಸ್ಯೆ ವರದಿ ಮಾಡುವುದು ಹೇಗೆ?', 'ನನ್ನ ದೂರುಗಳ ಸ್ಥಿತಿ ಏನು?', 'ಯಾವ ಸಮಸ್ಯೆಗೆ ಯಾವ ಇಲಾಖೆ?'],
  hi: ['शिकायत कैसे दर्ज करें?', 'मेरी शिकायत की स्थिति क्या है?', 'किस समस्या के लिए कौन सा विभाग?'],
};
const BASIS = { SOURCED: 'Answered from the sources below', ACCOUNT_DATA: 'From your own reports', AI_SUGGESTION: 'AI suggestion, not verified', NO_ANSWER: 'No matching source' } as const;

export function AssistantPanel({ compact = false }: { compact?: boolean }) {
  const saved = useAuth((s) => s.user?.language) ?? 'en';
  const [pick, setPick] = useState<Language | null>(null);
  const language = pick ?? saved;
  const [log, setLog] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { if (log.length) end.current?.scrollIntoView({ block: 'nearest' }); }, [log]);
  const send = async (message: string) => {
    if (!message.trim() || busy) return;
    const history = log.slice(-6).map(({ role, content }) => ({ role, content }));
    setLog((l) => [...l, { role: 'user', content: message }]);
    setText('');
    setBusy(true);
    try {
      const reply = await api<ChatReplyDto>('/ai/chat', { json: { message, language, history } });
      setLog((l) => [...l, { role: 'assistant', content: reply.answer, reply }]);
    } catch (e) {
      setLog((l) => [...l, { role: 'assistant', content: (e as Error).message }]);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-xl border bg-surface">
      <div role="log" aria-label="Conversation" tabIndex={0} className={cn('grid content-start gap-4 overflow-y-auto p-4', compact ? 'max-h-80' : 'h-[56dvh]')}>
        {log.length === 0 && <div className="flex flex-wrap gap-2">{ASK[language].map((q) => <button key={q} type="button" lang={language} onClick={() => send(q)} className="rounded-lg border px-3 py-2 text-left font-semibold hover:bg-raised">{q}</button>)}</div>}
        {log.map((m, i) => m.role === 'user' ? <p key={i} className="max-w-[85%] justify-self-end rounded-2xl rounded-br-sm bg-brand px-4 py-2 text-brand-ink">{m.content}</p> : (
          <div key={i} className="max-w-[92%] justify-self-start">
            <p lang={m.reply?.language} className="whitespace-pre-wrap rounded-2xl rounded-bl-sm bg-raised px-4 py-3">{m.content}</p>
            {m.reply && <div className="mt-1.5 grid gap-1 text-[0.95rem] text-muted">
              <p className="flex flex-wrap items-center gap-2">{BASIS[m.reply.basis]}{m.reply.simulated && <SimulatedBadge>Simulated assistant</SimulatedBadge>}</p>
              {m.reply.sources.map((s) => <p key={s.title}>{s.url ? <a className="font-semibold underline" href={s.url} target="_blank" rel="noreferrer">{s.title}</a> : <span className="font-semibold">{s.title}</span>} ({s.kind === 'PUBLIC_INFORMATION' ? 'public information' : 'CivicSense guide'}, checked {new Date(s.reviewedAt).toLocaleDateString('en-IN')})</p>)}
            </div>}
          </div>
        ))}
        {busy && <p role="status" className="text-muted">Looking that up</p>}
        <div ref={end} />
      </div>
      <form className="flex flex-wrap gap-2 border-t p-3" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        <Select aria-label="Assistant language" className="w-auto" value={language} onChange={(e) => setPick(e.target.value as Language)}><option value="en">English</option><option value="kn">ಕನ್ನಡ</option><option value="hi">हिन्दी</option></Select>
        <Input aria-label="Your question" className="min-w-40 flex-1" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask about reporting or a ticket" />
        <Button type="submit" size="icon" aria-label="Send question" disabled={!text.trim() || busy}><SendHorizontal aria-hidden /></Button>
      </form>
    </div>
  );
}
