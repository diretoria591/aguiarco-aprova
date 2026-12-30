'use client';

import { useEffect, useState } from 'react';
import { portalSupabase } from '@/lib/portal';
import { montarAndamento, type AndamentoItem, type AndamentoRow } from '@/lib/andamento';
import { monthLabel, todayYMD } from '@/lib/format';

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const ddmm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;
const dia = (ymd: string) => DIAS[new Date(`${ymd}T12:00:00Z`).getUTCDay()];

/** Carrega o "Em andamento" do cliente (o que a equipe está preparando e quando ele recebe). */
export function useAndamento(token: string, supabase: ReturnType<typeof portalSupabase>, cliente: string, calendarios = true) {
  const [itens, setItens] = useState<AndamentoItem[] | null>(null);
  useEffect(() => {
    supabase.rpc('portal_andamento', { p_token: token }).then(({ data, error }) => {
      if (error) return setItens([]);
      setItens(montarAndamento((data ?? []) as AndamentoRow[], cliente, todayYMD(), calendarios));
    }, () => setItens([]));
  }, [supabase, token, cliente, calendarios]);
  return itens;
}

/** Botão no topo: leva até a lista no fim da página. */
export function BotaoAndamento({ itens }: { itens: AndamentoItem[] | null }) {
  if (!itens?.length) return null;
  return (
    <button type="button" className="pand-btn" onClick={() => document.getElementById('em-andamento')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
      <span className="ic">⏳</span>
      <span className="tx"><b>Em andamento</b><span>{itens.length} entrega{itens.length > 1 ? 's' : ''} sendo preparada{itens.length > 1 ? 's' : ''}</span></span>
      <span className="go">Ver</span>
    </button>
  );
}

/** Lista no fim da página, agrupada: em finalização e por mês. */
export function EmAndamento({ itens }: { itens: AndamentoItem[] | null }) {
  if (!itens?.length) return null;
  const grupos: [string, AndamentoItem[]][] = [];
  for (const i of itens) {
    const g = i.data ? monthLabel(i.data.slice(0, 7)).replace(/ \d{4}$/, '') : 'Em finalização';
    const last = grupos[grupos.length - 1];
    if (last && last[0] === g) last[1].push(i); else grupos.push([g, [i]]);
  }
  return (
    <section className="card pand" id="em-andamento">
      <h2>Em andamento</h2>
      <p className="sub">O que a equipe está preparando para você e quando você recebe.</p>
      {grupos.map(([g, lista]) => (
        <div key={g}>
          <div className="grp">{g}</div>
          {lista.map((i, k) => (
            <div key={k} className="item">
              <div className="emo" aria-hidden>{i.emoji}</div>
              <div className="tx"><b>{i.titulo}</b>{i.data ? (i.sub && <span>{i.sub}</span>) : <span className="st">Em finalização</span>}</div>
              <div className="dt">{i.data ? <><b>{ddmm(i.data)}</b><span>{dia(i.data)}</span></> : <b>Em breve</b>}</div>
            </div>
          ))}
        </div>
      ))}
      <p className="foot">As datas são previsões e podem mudar. Qualquer dúvida, é só falar com a gente.</p>
    </section>
  );
}
