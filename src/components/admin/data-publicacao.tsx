'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { addDays } from '@/lib/alteracoes';
import { fmtDay, todayYMD } from '@/lib/format';
import type { PostFormat } from '@/lib/types';

/** Stories, destaque e texto não ocupam o dia do feed. */
const FORA_DO_FEED: PostFormat[] = ['stories', 'destaque', 'texto'];
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const dia = (ymd: string) => `${SEMANA[new Date(`${ymd}T12:00:00Z`).getUTCDay()]}, ${fmtDay(ymd)}`;

/** As datas livres mais perto da escolhida (de hoje em diante), da mais perto para a mais longe. */
export function datasLivres(escolhida: string, ocupadas: Set<string>, n = 3, hoje = todayYMD()) {
  const out: string[] = [];
  for (let k = 1; k <= 60 && out.length < n; k++) {
    for (const d of [addDays(escolhida, k), addDays(escolhida, -k)]) {
      if (d >= hoje && !ocupadas.has(d) && out.length < n) out.push(d);
    }
  }
  return out.sort();
}

/**
 * Data de publicação do material novo: avisa se o cliente já tem post no feed nesse dia
 * e mostra as datas livres mais próximas. Para postar no mesmo dia, marca "mesmo assim".
 */
export function DataPublicacao({ clientId, format, inicial, onConflito }: {
  clientId: string; format: PostFormat; inicial?: string | null; onConflito: (bloqueia: boolean) => void;
}) {
  const [data, setData] = useState(inicial ?? '');
  const [ocupadas, setOcupadas] = useState<Map<string, string[]> | null>(null);
  const [mesmoAssim, setMesmoAssim] = useState(false);
  const conta = !FORA_DO_FEED.includes(format);

  useEffect(() => {
    let vivo = true;
    const hoje = todayYMD();
    createClient().from('posts').select('title, format, scheduled_date')
      .eq('client_id', clientId).neq('status', 'rejected').eq('is_roteiro', false)
      .gte('scheduled_date', addDays(hoje, -1)).lte('scheduled_date', addDays(hoje, 180))
      .then(({ data: rows }) => {
        if (!vivo) return;
        const m = new Map<string, string[]>();
        for (const p of (rows ?? []) as { title: string; format: PostFormat; scheduled_date: string }[]) {
          if (FORA_DO_FEED.includes(p.format)) continue;
          const d = p.scheduled_date.slice(0, 10);
          m.set(d, [...(m.get(d) ?? []), p.title]);
        }
        setOcupadas(m);
      });
    return () => { vivo = false; };
  }, [clientId]);

  const titulos = conta && data && ocupadas ? ocupadas.get(data) ?? [] : [];
  const conflito = titulos.length > 0;
  useEffect(() => { onConflito(conflito && !mesmoAssim); }, [conflito, mesmoAssim, onConflito]);
  const livres = conflito && ocupadas ? datasLivres(data, new Set(ocupadas.keys())) : [];

  return (
    <div className="field">
      <label>Data prevista de publicação <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
      <input className="input" type="date" name="scheduled_date" value={data} style={{ maxWidth: 220 }}
        onChange={(e) => { setData(e.target.value); setMesmoAssim(false); }} />
      {conflito && (
        <div className="note red" style={{ marginTop: 8, display: 'grid', gap: 8 }}>
          <span><b>{dia(data)} já tem post:</b> {titulos.map((t) => `“${t}”`).join(', ')}.</span>
          {livres.length > 0 && (
            <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              Datas livres mais próximas:
              {livres.map((d) => <button key={d} type="button" className="btn sm line" onClick={() => { setData(d); setMesmoAssim(false); }}>{dia(d)}</button>)}
            </span>
          )}
          <label className="small" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" checked={mesmoAssim} onChange={(e) => setMesmoAssim(e.target.checked)} /> Postar no mesmo dia mesmo assim
          </label>
        </div>
      )}
    </div>
  );
}
