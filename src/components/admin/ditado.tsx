'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/icon';

type Rec = {
  lang: string; continuous: boolean; interimResults: boolean;
  start: () => void; stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null;
};

/** Botão de microfone: fala e o texto entra no campo (reconhecimento de voz do próprio navegador, em português). */
export function Ditado({ onText, label = 'Falar' }: { onText: (t: string) => void; label?: string }) {
  const [ok, setOk] = useState(false);
  const [on, setOn] = useState(false);
  const [erro, setErro] = useState('');
  const rec = useRef<Rec | null>(null);
  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    setOk(!!(w.SpeechRecognition || w.webkitSpeechRecognition));
    return () => rec.current?.stop();
  }, []);
  if (!ok) return null;
  function start() {
    const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const C = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!C) return;
    const r = new C();
    r.lang = 'pt-BR'; r.continuous = true; r.interimResults = false;
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript.trim();
        if (e.results[i].isFinal && t) onText(t);
      }
    };
    r.onerror = (e) => setErro(e.error === 'not-allowed' ? 'Libere o microfone no navegador.' : 'Não consegui ouvir. Tente de novo.');
    r.onend = () => setOn(false);
    rec.current = r; setErro(''); setOn(true);
    r.start();
  }
  return (
    <span className="row" style={{ gap: 6, alignItems: 'center' }}>
      <button type="button" className={`btn sm ${on ? '' : 'line'}`} onClick={() => (on ? rec.current?.stop() : start())} aria-pressed={on}>
        <Icon name={on ? 'check' : 'mic'} />{on ? 'Parar' : label}
      </button>
      {on && <small className="muted">Ouvindo… fale normalmente.</small>}
      {erro && <small style={{ color: 'var(--late)' }}>{erro}</small>}
    </span>
  );
}
