'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icon';
import { PedirTexto } from '@/components/admin/pedir-texto';
import { DesignCard, EnviarDesign } from '@/components/admin/design-ui';
import { DesignLive } from '@/components/admin/design-live';
import { PedirPerfil, PerfilCard } from '@/components/admin/perfil-ui';
import { NovoPlan, PlanCard } from '@/app/dashboard/planejamento/planejamento-view';
import { RevisarCard } from '@/app/dashboard/roteiros/pedidos/pedidos-view';
import { DemandaRowCard, SubiView } from '@/app/dashboard/subi/subi-view';
import type { Doer } from '@/lib/alteracoes';
import type { Writer, PedidoRoteiro, PedidoTipo } from '@/lib/pedidos-roteiro';
import type { DesignPedido, Designer } from '@/lib/design';
import type { Estrategista, Planejamento } from '@/lib/planejamento';
import type { PerfilPedido } from '@/lib/perfil';
import type { DemandaRow } from '@/lib/demandas';

export type HubAba = 'fazer' | 'pedi' | 'nova' | 'conferir' | 'equipe';

const ABAS: Record<HubAba, { label: string; icon: IconName; hint: string }> = {
  fazer: { label: 'Para eu fazer', icon: 'check', hint: 'Tudo o que está com você: textos, artes, alterações, perfil e planejamento.' },
  pedi: { label: 'Que eu pedi', icon: 'send', hint: '' },
  nova: { label: 'Nova demanda', icon: 'plus', hint: 'Escolha o que você precisa.' },
  conferir: { label: 'Conferir', icon: 'eye', hint: 'Entregas esperando você ou o João conferirem.' },
  equipe: { label: 'Equipe', icon: 'users', hint: 'O que cada pessoa tem aberto agora. Atrasadas primeiro.' },
};

type C = { id: string; name: string };
type NovaKey = 'texto' | 'roteiro' | 'stories' | 'design' | 'perfil' | 'planejamento';
const NOVAS: { key: NovaKey; icon: IconName; title: string; sub: string; reviewer?: boolean }[] = [
  { key: 'texto', icon: 'text', title: 'Pedido de texto', sub: 'copy, legenda ou texto' },
  { key: 'roteiro', icon: 'video', title: 'Roteiro de vídeo', sub: 'roteiros do mês ou avulsos' },
  { key: 'stories', icon: 'layers', title: 'Direcionamento de stories', sub: 'sequência com objetivo e período' },
  { key: 'design', icon: 'image', title: 'Pedido de design', sub: 'arte de feed, carrossel, capa ou story' },
  { key: 'perfil', icon: 'users', title: 'Alteração no perfil', sub: 'foto, bio, link, fixar post' },
  { key: 'planejamento', icon: 'doc', title: 'Planejamento estratégico', sub: 'para a estrategista do cliente', reviewer: true },
];
const TEXTO_TIPOS: Record<'texto' | 'roteiro' | 'stories', PedidoTipo[]> = { texto: ['copy', 'legenda', 'texto'], roteiro: ['roteiro'], stories: ['stories'] };

export function DemandasHub({ aba, abas, reviewer, meId, today, children, fazer, pedi, nova, novo, conferir, equipe }: {
  aba: HubAba; abas: HubAba[]; reviewer: boolean; meId: string; today: string; children?: ReactNode;
  fazer?: { artes: DesignPedido[]; planos: Planejamento[] };
  pedi?: { rows: DemandaRow[]; error: string | null };
  nova?: { writers: Writer[]; designers: Designer[]; doers: Doer[]; estrategistas: Estrategista[]; clients: C[]; planClients: { id: string; name: string; strategist_id: string | null }[]; month: string };
  novo?: string | null;
  conferir?: { textos: PedidoRoteiro[]; artes: DesignPedido[]; perfis: PerfilPedido[]; alteracoes: number };
  equipe?: { rows: DemandaRow[]; team: { id: string; name: string; nickname: string | null; max_por_dia: number | null }[] };
}) {
  return (
    <>
      <div className="hello">
        <div><p className="eyebrow">Tudo num lugar só</p><h1><b>Demandas</b></h1></div>
        {aba !== 'nova' && <Link className="btn" href="/dashboard/demandas?aba=nova"><Icon name="plus" />Nova demanda</Link>}
      </div>
      <div className="tabs" role="tablist">
        {abas.map((k) => (
          <Link key={k} href={`/dashboard/demandas?aba=${k}`} className={`tab${k === aba ? ' on' : ''}`} role="tab" aria-selected={k === aba}>
            {ABAS[k].label}
          </Link>
        ))}
      </div>
      {ABAS[aba].hint && aba !== 'fazer' && <p className="muted small" style={{ margin: '-8px 0 14px' }}>{ABAS[aba].hint}</p>}

      {aba === 'fazer' && fazer && (
        <>
          {fazer.artes.length > 0 && (
            <section className="rp-section">
              <DesignLive />
              <h2>Artes para fazer · {fazer.artes.filter((d) => d.status !== 'revisao').length}</h2>
              <div className="alt-list">{fazer.artes.map((d) => <DesignCard key={d.id} d={d} today={today} meId={meId} reviewer={reviewer} />)}</div>
            </section>
          )}
          {fazer.planos.length > 0 && (
            <section className="rp-section">
              <h2>Planejamento estratégico · {fazer.planos.length}</h2>
              <div className="alt-list">{fazer.planos.map((p) => <PlanCard key={p.id} p={p} today={today} meId={meId} reviewer={reviewer} />)}</div>
            </section>
          )}
          {children}
        </>
      )}

      {aba === 'pedi' && pedi && <SubiView bare rows={pedi.rows} error={pedi.error} today={today} reviewer={reviewer} />}

      {aba === 'nova' && nova && <Nova nova={nova} reviewer={reviewer} meId={meId} today={today} novo={novo ?? null} />}

      {aba === 'conferir' && conferir && <Conferir c={conferir} today={today} meId={meId} />}

      {aba === 'equipe' && equipe && <Equipe rows={equipe.rows} team={equipe.team} today={today} />}
    </>
  );
}

function Nova({ nova, reviewer, meId, today, novo }: {
  nova: NonNullable<Parameters<typeof DemandasHub>[0]['nova']>; reviewer: boolean; meId: string; today: string; novo: string | null;
}) {
  const list = NOVAS.filter((n) => !n.reviewer || reviewer);
  const [sel, setSel] = useState<NovaKey | null>(list.some((n) => n.key === novo) ? (novo as NovaKey) : null);
  const cur = list.find((n) => n.key === sel) ?? null;
  const done = () => setSel(null);
  return (
    <>
      <div className="nova-grid">
        {list.map((n) => (
          <button key={n.key} type="button" className={`plan-tile${sel === n.key ? ' on' : ''}`} onClick={() => setSel(sel === n.key ? null : n.key)} aria-pressed={sel === n.key}>
            <Icon name={n.icon} /><b>{n.title}</b><span>{n.sub}</span>
          </button>
        ))}
      </div>
      {cur && (
        <section className="rp-section">
          <div className="rp-head" style={{ marginBottom: 8 }}><h2 style={{ margin: 0, fontSize: 16, color: 'var(--ink)' }}>{cur.title}</h2>
            <button className="btn sm ghost" onClick={done}><Icon name="x" />Fechar</button></div>
          {(cur.key === 'texto' || cur.key === 'roteiro' || cur.key === 'stories') && (
            <PedirTexto key={cur.key} tipos={TEXTO_TIPOS[cur.key]} writers={nova.writers} clients={nova.clients} today={today} month={nova.month} meId={meId} peer={!reviewer} onDone={done} />
          )}
          {cur.key === 'design' && <EnviarDesign clients={nova.clients} designers={nova.designers} today={today} onDone={done} />}
          {cur.key === 'perfil' && <PedirPerfil doers={nova.doers} clients={nova.clients} today={today} onDone={done} />}
          {cur.key === 'planejamento' && <NovoPlan estrategistas={nova.estrategistas} clients={nova.planClients} today={today} month={nova.month} onDone={done} />}
        </section>
      )}
      {!cur && <p className="small muted" style={{ margin: 0 }}>Depois de pedir, acompanhe em <Link href="/dashboard/demandas?aba=pedi">Que eu pedi</Link>: prazo, entrega, editar e mensagens.</p>}
      {reviewer && (
        <p className="small muted" style={{ margin: '10px 0 0' }}>
          Roteiros que saem todo mês pelo contrato: <Link href="/dashboard/roteiros/pedidos?aba=fixos">Demandas fixas</Link>
          {' · '}<Link href="/dashboard/roteiros/pedidos?aba=enviados">Textos enviados e recebidos</Link>
        </p>
      )}
    </>
  );
}

function Conferir({ c, today, meId }: { c: NonNullable<Parameters<typeof DemandasHub>[0]['conferir']>; today: string; meId: string }) {
  const total = c.textos.length + c.artes.length + c.perfis.length + c.alteracoes;
  return (
    <>
      {!total && <div className="card empty"><p style={{ margin: 0 }}>Nada esperando conferência agora.</p></div>}
      {c.alteracoes > 0 && (
        <div className="alt-back" style={{ marginBottom: 14 }}>
          <b>{c.alteracoes} alteraç{c.alteracoes > 1 ? 'ões' : 'ão'} de post para revisar.</b> <Link href="/dashboard/alteracoes">Abrir Alterações</Link>
        </div>
      )}
      {c.textos.length > 0 && (
        <section className="rp-section"><h2>Textos · {c.textos.length}</h2>
          <div className="alt-list">{c.textos.map((p) => <RevisarCard key={p.id} p={p} />)}</div>
        </section>
      )}
      {c.artes.length > 0 && (
        <section className="rp-section"><h2>Artes · {c.artes.length}</h2>
          <div className="alt-list">{c.artes.map((d) => <DesignCard key={d.id} d={d} today={today} meId={meId} reviewer showDesigner />)}</div>
        </section>
      )}
      {c.perfis.length > 0 && (
        <section className="rp-section"><h2>Alterações no perfil · {c.perfis.length}</h2>
          <div className="alt-list">{c.perfis.map((p) => <PerfilCard key={p.id} p={p} today={today} meId={meId} reviewer />)}</div>
        </section>
      )}
    </>
  );
}

/** O que cada pessoa tem aberto, separado por pessoa (atrasadas primeiro). */
function Equipe({ rows, team, today }: { rows: DemandaRow[]; team: { id: string; name: string; nickname: string | null; max_por_dia: number | null }[]; today: string }) {
  const byId = new Map(team.map((t) => [t.id, t]));
  const groups = new Map<string, DemandaRow[]>();
  for (const r of rows) {
    const k = r.paraIds?.[0] ?? '';
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const nome = (id: string) => {
    const t = byId.get(id);
    return t ? (t.nickname || '').trim() || t.name.split(/\s+/)[0] : 'Sem pessoa';
  };
  const list = [...groups.entries()]
    .map(([id, rs]) => ({ id, rs: rs.sort((a, b) => Number(b.late) - Number(a.late) || (a.due ?? '9').localeCompare(b.due ?? '9')), late: rs.filter((r) => r.late).length }))
    .sort((a, b) => b.late - a.late || b.rs.length - a.rs.length);
  if (!list.length) return <div className="card empty"><p style={{ margin: 0 }}>Ninguém tem demanda aberta agora.</p></div>;
  return (
    <>
      {list.map((g) => {
        const t = byId.get(g.id);
        const hoje = g.rs.filter((r) => r.due === today && r.estado === 'aberta').length;
        return (
          <section key={g.id || 'sem'} className="equipe-pessoa">
            <h2>
              {nome(g.id)}
              <span className="status ajustes">{g.rs.length} aberta{g.rs.length > 1 ? 's' : ''}</span>
              {g.late > 0 && <span className="status atraso">{g.late} atrasada{g.late > 1 ? 's' : ''}</span>}
              <span className="small muted">hoje: {hoje}{t?.max_por_dia ? ` de ${t.max_por_dia}` : ''}</span>
            </h2>
            <div className="alt-list">{g.rs.map((r) => <DemandaRowCard key={`${r.kind}:${r.id}`} r={r} today={today} reviewer showPedidoPor />)}</div>
          </section>
        );
      })}
    </>
  );
}
