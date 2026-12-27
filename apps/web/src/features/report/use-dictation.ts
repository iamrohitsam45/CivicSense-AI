'use client';
import type { Language } from '@civicsense/shared-types';
import { useEffect, useRef, useState } from 'react';

interface Recognition { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; abort(): void; onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null }
const LOCALE = { en: 'en-IN', kn: 'kn-IN', hi: 'hi-IN' } as const;
const ctor = () => (typeof window === 'undefined' ? undefined : ((window as unknown as Record<string, unknown>).SpeechRecognition ?? (window as unknown as Record<string, unknown>).webkitSpeechRecognition) as (new () => Recognition) | undefined);

/** Speech becomes text in the browser. CivicSense receives only the text, never audio. */
export function useDictation(language: Language, onText: (t: string) => void) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  useEffect(() => () => rec.current?.abort(), []);
  const toggle = () => {
    if (listening) return rec.current?.stop();
    const C = ctor();
    if (!C) return setError('Voice input is not supported in this browser. Chrome, Edge and Safari support it.');
    const r = new C();
    Object.assign(r, { lang: LOCALE[language], interimResults: false, continuous: true });
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i]!.isFinal) onText(e.results[i]![0]!.transcript.trim());
    };
    r.onerror = (e) => setError(e.error === 'not-allowed' ? 'Microphone permission is off. You can type instead.' : 'I could not hear that. Try again or type instead.');
    r.onend = () => setListening(false);
    rec.current = r;
    setError(null);
    r.start();
    setListening(true);
  };
  return { listening, toggle, error };
}
