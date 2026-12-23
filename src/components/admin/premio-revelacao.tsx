'use client';

import { Fragment, useEffect, useState } from 'react';
import { todayYMD } from '@/lib/format';
import { createClient } from '@/lib/supabase/client';
import { REVELACOES, type Cartao, type Publico, type Revelacao } from '@/lib/premios';

/*
 * Revelações (prêmio do ranking, dicas…): cartões que aparecem assim que a pessoa abre o Aprova,
 * uma vez por pessoa. Viram para o lado ao tocar. O conteúdo fica em lib/premios.ts.
 * ?premio no endereço mostra de novo a do prêmio do mês; ?rever=<id> mostra qualquer uma.
 */
const CONFETE = ['#ff5c8a', '#ffc94d', '#4dd4c6', '#9b7bff', '#e9dfb9', '#ffffff'];

/** registra quem viu (e quem foi até o último cartão) */
async function registrar(profileId: string, id: string, terminou: boolean) {
  const db = createClient().from('premio_vistos');
  if (terminou) await db.upsert({ profile_id: profileId, mes: id, terminou: true });
  else await db.upsert({ profile_id: profileId, mes: id }, { onConflict: 'profile_id,mes', ignoreDuplicates: true });
}

/** **negrito** */
function rico(t: string) {
  return t.split(/\*\*(.+?)\*\*/g).map((p, i) => (i % 2 ? <b key={i} className="premio-forte">{p}</b> : <Fragment key={i}>{p}</Fragment>));
}

export function PremioRevelacao({ profileId, publico, pausado }: { profileId: string; publico: Publico | null; pausado?: boolean }) {
  const [fila, setFila] = useState<Revelacao[]>([]);
  const [c, setC] = useState(0);

  useEffect(() => {
    if (!publico) return;
    const hoje = todayYMD();
    const q = new URLSearchParams(window.location.search);
    const rever = q.get('rever') ?? (q.has('premio') ? hoje.slice(0, 7) : null);
    const lista: Revelacao[] = [];
    for (const r of REVELACOES) {
      if (!r.publico.includes(publico)) continue;
      if (hoje < (publico === 'dona' ? r.donaDesde : r.desde) || hoje > r.ate) continue;
      let visto = false;
      try { visto = !!localStorage.getItem(`premio:${r.id}:${profileId}`); } catch { /* sem storage: mostra */ }
      // já tinha visto (antes do registro existir): conta como visto
      if (visto) registrar(profileId, r.id, false).catch(() => {});
      if (!visto || r.id === rever) lista.push(r);
    }
    setFila(lista);
  }, [profileId, publico]);

  const atual = fila[0];
  const atualId = atual?.id;
  useEffect(() => { if (atualId && !pausado) registrar(profileId, atualId, false).catch(() => {}); }, [atualId, pausado, profileId]);
  if (!atual || pausado) return null;
  const total = atual.cartoes.length;
  const fechar = () => {
    try { localStorage.setItem(`premio:${atual.id}:${profileId}`, '1'); } catch { /* ok */ }
    setC(0);
    setFila(fila.slice(1));
  };
  const prox = () => {
    if (c >= total - 1) return fechar();
    if (c + 1 === total - 1) registrar(profileId, atual.id, true).catch(() => {});
    setC(c + 1);
  };
  const st = (i: number): React.CSSProperties => {
    if (i < c) return { transform: 'translateX(-140%) rotate(-14deg)', opacity: 0, zIndex: 10 - i };
    const k = i - c;
    return { transform: `translateY(${k * 30}px) scale(${1 - k * 0.05})`, opacity: k > 2 ? 0 : 1, zIndex: 10 - i };
  };
  const cartao = (k: Cartao, i: number) => (
    <button key={i} type="button" onClick={prox} className={`premio-card premio-${k.tema}`} style={st(i)}>
      <div className="premio-corpo">
        <span className="premio-eyebrow">{k.eyebrow}</span>
        {k.icone === 'flor' && (
          <div className={`premio-icone${c === i ? ' premio-pop' : ''}`}>
            <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#380f15" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 21c-4-2-7-5-7-9 2 0 4 1 5 3 0-4 1-7 2-9 1 2 2 5 2 9 1-2 3-3 5-3 0 4-3 7-7 9z" /></svg>
          </div>
        )}
        {k.serif
          ? <h2 className="premio-serif">{k.serif}</h2>
          : <h2 className="premio-h">{k.digitado && <span className={i === c ? 'premio-type' : 'premio-done'}>{k.digitado}</span>}{k.digitado && k.titulo && <br />}{k.titulo}</h2>}
        {k.textos.map((t, j) => <p key={j}>{rico(t)}</p>)}
        {k.mini && <p className="premio-mini">{rico(k.mini)}</p>}
      </div>
      <span className="premio-dica">{i === total - 1 ? 'Toque para fechar' : 'Toque para virar →'}</span>
    </button>
  );

  return (
    <div className="premio-fundo" role="dialog" aria-modal="true" aria-label={atual.nome}>
      <div className="premio-box">
        <div className="premio-topo">
          <span>Ranking Aguiar&amp;Co</span>
          <span>{c + 1} / {total}</span>
          <button type="button" className="premio-x" onClick={fechar} aria-label="Fechar">×</button>
        </div>
        <div className="premio-pilha">{atual.cartoes.map(cartao)}</div>
        <div className="premio-pontos" aria-hidden="true">
          {atual.cartoes.map((_, i) => <span key={i} className={i === c ? 'on' : ''} />)}
        </div>
        {c === total - 1 && (
          <div className="premio-confete" aria-hidden="true">
            {Array.from({ length: 24 }, (_, i) => (
              <span key={i} style={{ left: `${(i * 41) % 100}%`, background: CONFETE[i % CONFETE.length], animationDelay: `${((i * 0.37) % 2.4).toFixed(2)}s` }} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
