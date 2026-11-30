'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '@/components/icon';
import { Conversa } from '@/components/admin/conversa';
import { EditarBtn } from '@/components/admin/editar-demanda';
import { fmtDate } from '@/lib/format';
import { dayLabel } from '@/lib/alteracoes';
import type { DemandaRow } from '@/lib/demandas';

type Filtro = 'andamento' | 'conferir' | 'concluidas' | 'todas';

/** Onde a demanda é conferida/acompanhada (dentro de Demandas sempre que dá). */
function hrefFor(r: DemandaRow, reviewer: boolean) {
  if (!reviewer) return '/dashboard/demandas?aba=fazer';
  if (r.estado === 'conferir' && r.kind !== 'alteracao') return '/dashboard/demandas?aba=conferir';
  if (r.kind === 'alteracao') return '/dashboard/alteracoes';
  if (r.kind === 'planejamento') return '/dashboard/planejamento';
  return '/dashboard/demandas?aba=equipe';
}

export function SubiView({ rows, error, today, reviewer, bare = false }: { rows: DemandaRow[]; error: string | null; today: string; reviewer: boolean; bare?: boolean }) {
  const andamento = rows.filter((r) => r.estado === 'aberta');
  const conferir = rows.filter((r) => r.estado === 'conferir');
  const concluidas = rows.filter((r) => r.estado === 'concluida');
  const late = andamento.filter((r) => r.late).length;
  const [filtro, setFiltro] = useState<Filtro>(conferir.length ? 'conferir' : 'andamento');
  const list = (filtro === 'andamento' ? andamento : filtro === 'conferir' ? conferir : filtro === 'concluidas' ? concluidas : rows)
    // em andamento: atrasadas primeiro, depois pelo prazo
    .slice().sort((a, b) => (filtro === 'andamento' ? Number(b.late) - Number(a.late) || (a.due ?? '9').localeCompare(b.due ?? '9') : 0));

  return (
    <>
      {!bare && (
        <div className="hello">
          <div><p className="eyebrow">O que eu pedi</p><h1>Demandas que eu <b>subi</b></h1></div>
        </div>
      )}
      {error && <div className="card empty" style={{ marginBottom: 16 }}><p style={{ margin: 0 }}>Algumas demandas não carregaram: {error}</p></div>}
      <p className="muted small" style={{ margin: bare ? '-8px 0 16px' : '-14px 0 16px' }}>Tudo o que você pediu para a equipe nos últimos 60 dias. Dá para editar enquanto não fechou e conversar com quem está fazendo.</p>

      <div className="subi-sum">
        <button type="button" className={`${late ? 'late' : ''}${filtro === 'andamento' ? ' on' : ''}`} onClick={() => setFiltro('andamento')}>
          <b>{andamento.length}</b><span>Em andamento{late ? ` · ${late} atrasada${late > 1 ? 's' : ''}` : ''}</span>
        </button>
        <button type="button" className={`conf${filtro === 'conferir' ? ' on' : ''}`} onClick={() => setFiltro('conferir')}>
          <b>{conferir.length}</b><span>Entregues · falta conferir</span>
        </button>
        <button type="button" className={`ok${filtro === 'concluidas' ? ' on' : ''}`} onClick={() => setFiltro('concluidas')}>
          <b>{concluidas.length}</b><span>Concluídas</span>
        </button>
        <button type="button" className={filtro === 'todas' ? 'on' : ''} onClick={() => setFiltro('todas')}>
          <b>{rows.length}</b><span>Todas</span>
        </button>
      </div>

      {!list.length && <div className="card empty"><p style={{ margin: 0 }}>{rows.length ? 'Nada aqui agora.' : 'Quando você pedir alguma coisa para a equipe, ela aparece aqui.'}</p></div>}
      <div className="alt-list">
        {list.map((r) => <DemandaRowCard key={`${r.kind}:${r.id}`} r={r} today={today} reviewer={reviewer} />)}
      </div>
    </>
  );
}

/** Uma demanda na lista: tipo, título, para quem, prazo, entrega, editar, abrir e mensagens. */
export function DemandaRowCard({ r, today, reviewer, showPedidoPor = false }: { r: DemandaRow; today: string; reviewer: boolean; showPedidoPor?: boolean }) {
  return (
      <section className={`card alt-card subi-row${r.estado === 'concluida' || r.estado === 'cancelada' ? ' quiet' : ''}`}>
        <div className="alt-body">
          <div className="alt-head">
            <div style={{ minWidth: 0 }}>
              <div className="alt-title"><span className="subi-tag">{r.tipo}</span>{r.title}</div>
            </div>
            <span className={`status ${r.late ? 'atraso' : r.estado === 'conferir' ? 'alt-rev' : r.estado === 'concluida' ? 'aprovado' : r.estado === 'cancelada' ? '' : 'ajustes'}`}>
              {r.late ? `Atrasada · era ${dayLabel(r.due)}` : r.status}
            </span>
          </div>
          <div className="subi-meta">
            <span>Para: <b>{r.para}</b></span>
            {r.due && <span>Prazo: <b style={r.late ? { color: 'var(--late)' } : undefined}>{dayLabel(r.due, true)}</b>{r.due === today && r.estado === 'aberta' ? ' (hoje)' : ''}</span>}
            {r.entregue && <span>Entregue: <b>{fmtDate(r.entregue)}</b></span>}
            <span>Pedido{showPedidoPor && r.pedidoPor ? ` por ${r.pedidoPor}` : ''} em {fmtDate(r.criado)}</span>
          </div>
          <div className="row">
            {(r.estado === 'aberta' || r.estado === 'conferir') && <EditarBtn kind={r.kind} id={r.id} />}
            <Link className={`btn sm ${r.estado === 'conferir' ? '' : 'ghost'}`} href={hrefFor(r, reviewer)}>
              <Icon name={r.estado === 'conferir' ? 'check' : 'eye'} />{r.estado === 'conferir' ? 'Conferir' : 'Abrir'}
            </Link>
          </div>
          <Conversa kind={r.kind} id={r.id} />
        </div>
      </section>
  );
}
