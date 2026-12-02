'use client';

import { useRef, useState } from 'react';
import { Icon } from '@/components/icon';
import { DemandaRowCard } from '@/app/dashboard/subi/subi-view';
import { buscarDemandas } from '@/app/dashboard/subi/actions';
import type { DemandaRow } from '@/lib/demandas';
import type { CoresClientes } from '@/lib/cliente-cor';

/** Sem acento e minúsculo, para "valeria" achar "Valéria". */
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const MAX = 30;

/**
 * Pesquisa em todas as demandas (em qualquer aba, no celular e no computador).
 * Carrega a lista só na primeira vez que a pessoa usa a busca.
 */
export function BuscaDemandas({ today, reviewer, cores }: { today: string; reviewer: boolean; cores?: CoresClientes }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<DemandaRow[] | null>(null);
  const [erro, setErro] = useState('');
  const loading = useRef(false);

  function carregar() {
    if (rows || loading.current) return;
    loading.current = true;
    buscarDemandas().then((r) => {
      loading.current = false;
      if (r.ok) setRows(r.rows); else setErro(r.error);
    });
  }

  const termos = norm(q).split(/\s+/).filter(Boolean);
  const achou = termos.length && rows
    ? rows.filter((r) => { const t = norm([r.cliente, r.title, r.tipo, r.para, r.status, r.pedidoPor ?? ''].join(' ')); return termos.every((x) => t.includes(x)); })
      .sort((a, b) => Number(b.estado === 'aberta') - Number(a.estado === 'aberta') || Number(b.late) - Number(a.late) || (a.due ?? '9').localeCompare(b.due ?? '9'))
    : [];

  return (
    <div style={{ marginBottom: termos.length ? 18 : 4 }}>
      <div className="subi-busca">
        <Icon name="search" />
        <input className="input" type="search" inputMode="search" enterKeyHint="search" value={q}
          onFocus={carregar} onChange={(e) => { setQ(e.target.value); carregar(); }}
          placeholder="Pesquisar demanda: cliente, título, pessoa…" aria-label="Pesquisar demandas" />
        {q && <button type="button" className="btn sm ghost" onClick={() => setQ('')} aria-label="Limpar a busca"><Icon name="x" /></button>}
      </div>
      {termos.length > 0 && (
        erro ? <p className="small" style={{ color: 'var(--late)' }}>{erro}</p>
        : !rows ? <p className="small muted">Procurando…</p>
        : !achou.length ? <p className="small muted">Nada encontrado com “{q.trim()}”.</p>
        : (
          <>
            <p className="small muted" style={{ margin: '0 0 8px' }}>{achou.length} demanda{achou.length > 1 ? 's' : ''}{achou.length > MAX ? ` (mostrando ${MAX})` : ''}</p>
            <div className="alt-list">{achou.slice(0, MAX).map((r) => <DemandaRowCard key={`${r.kind}:${r.id}`} r={r} today={today} reviewer={reviewer} showPedidoPor cores={cores} />)}</div>
          </>
        )
      )}
    </div>
  );
}
