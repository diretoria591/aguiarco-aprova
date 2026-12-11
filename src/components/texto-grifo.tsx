'use client';

import { useRef } from 'react';

/** Campo de recado com botão "Grifar": envolve o trecho selecionado em **…**, que aparece grifado. */
export function TextoGrifo({ value, onChange, id, placeholder, autoFocus, rows = 5 }: {
  value: string; onChange: (v: string) => void; id?: string; placeholder?: string; autoFocus?: boolean; rows?: number;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  function grifar() {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const sel = value.slice(a, b);
    const txt = sel.trim() || 'texto grifado';
    const lead = sel.length - sel.trimStart().length;
    const trail = sel.length - sel.trimEnd().length;
    const novo = `${value.slice(0, a)}${sel.slice(0, lead)}**${txt}**${sel.slice(sel.length - trail || sel.length)}${value.slice(b)}`;
    onChange(novo);
    requestAnimationFrame(() => {
      el.focus();
      const ini = a + lead + 2;
      el.setSelectionRange(ini, ini + txt.length);
    });
  }
  return (
    <div className="texto-grifo">
      <textarea ref={ref} id={id} className="textarea" value={value} rows={rows} placeholder={placeholder} autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)} />
      <div className="texto-grifo-bar">
        <button type="button" className="btn line sm" onMouseDown={(e) => e.preventDefault()} onClick={grifar}><mark className="grifo">Grifar</mark></button>
        <span className="small muted">Selecione um trecho e clique para grifar. Pule linha para separar parágrafos. Links viram clicáveis.</span>
      </div>
    </div>
  );
}
