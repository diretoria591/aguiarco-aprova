'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icon';
import { PedirTexto } from '@/components/admin/pedir-texto';
import { DesignCard, EnviarDesign } from '@/components/admin/design-ui';
import { DesignLive } from '@/components/admin/design-live';
import { PedirAgendamento, PedirPerfil, PerfilCard } from '@/components/admin/perfil-ui';
import { NovoPlan, PlanCard } from '@/app/dashboard/planejamento/planejamento-view';
import { RevisarCard } from '@/app/dashboard/roteiros/pedidos/pedidos-view';
import { DemandaRowCard, SubiView } from '@/app/dashboard/subi/subi-view';
import type { Doer } from '@/lib/alteracoes';
import type { Writer, PedidoRoteiro, PedidoTipo } from '@/lib/pedidos-roteiro';
import type { DesignPedido, Designer } from '@/lib/design';
import type { Estrategista, Planejamento } from '@/lib/planejamento';
import type { PerfilPedido } from '@/lib/perfil';
import type { DemandaRow } from '@/lib/demandas';
import type { QuadroCard } from '@/lib/quadro';
import { Quadro } from '@/components/admin/quadro';
import type { CoresClientes } from '@/lib/cliente-cor';
import { BuscaDemandas } from '@/components/admin/busca-demandas';
import { DriveProvider, type DrivesClientes } from '@/components/admin/cliente-drive';
import { ClienteChips, MesNav, type ClienteOpcao } from '@/components/admin/filtros-demanda';
import { DemandaCompacta } from '@/components/admin/demanda-compacta';
import { DesignStatusTag } from '@/components/admin/design-ui';
import { designTitle } from '@/lib/design';
import { colunaOf, dataApresentacao, planTitle } from '@/lib/planejamento';
import { dayLabel } from '@/lib/alteracoes';
import type { AgendarGrupo, RelatorioDemanda } from '@/lib/rotina-server';
import { fmtDate, monthName, ymdOf } from '@/lib/format';
import { EdicoesPedidas, PedirEdicao, type Editora } from '@/components/admin/edicoes-ui';
import type { EdicaoPedido } from '@/lib/edicoes';
import { TarefaItem, type Tarefa } from '@/components/admin/tarefa-ui';

export type Prazo = 'hoje' | 'semana' | 'tudo';
export type HubAba = 'fazer' | 'pedi' | 'nova' | 'quadro' | 'conferir' | 'equipe' | 'concluidas';

const ABAS: Record<HubAba, { label: string; icon: IconName; hint: string }> = {
  fazer: { label: 'Para eu fazer', icon: 'check', hint: 'Tudo o que está com você: textos, artes, alterações, perfil, planejamento, relatórios e agendamentos.' },
  pedi: { label: 'Que eu pedi', icon: 'send', hint: '' },
  nova: { label: 'Nova demanda', icon: 'plus', hint: 'Escolha o que você precisa.' },
  quadro: { label: 'Quadro da equipe', icon: 'layers', hint: 'A equipe toda pelo prazo: vencido, vence hoje, amanhã e até a próxima semana. Clique no cartão para abrir.' },
  conferir: { label: 'Conferir', icon: 'eye', hint: 'Entregas esperando você ou o João conferirem.' },
  concluidas: { label: 'Concluídas', icon: 'check', hint: 'O que foi entregue, por quem e quando. As mais recentes primeiro.' },
  equipe: { label: 'Equipe', icon: 'users', hint: 'O que cada pessoa tem aberto agora. Atrasadas primeiro.' },
};

type C = { id: string; name: string };
type NovaKey = 'texto' | 'roteiro' | 'stories' | 'design' | 'edicao' | 'perfil' | 'agendamento' | 'planejamento';
const NOVAS: { key: NovaKey; icon: IconName; title: string; sub: string; reviewer?: boolean; editora?: boolean }[] = [
  { key: 'texto', icon: 'text', title: 'Pedido de texto', sub: 'copy, legenda ou texto' },
  { key: 'roteiro', icon: 'video', title: 'Roteiro de vídeo', sub: 'roteiros do mês ou avulsos' },
  { key: 'stories', icon: 'layers', title: 'Direcionamento de stories', sub: 'sequência com objetivo e período' },
  { key: 'design', icon: 'image', title: 'Pedido de design', sub: 'arte de feed, carrossel, capa ou story' },
  { key: 'edicao', icon: 'play', title: 'Pedir vídeo para a Letícia', sub: 'edição de vídeo (Reels, TikTok)', reviewer: true, editora: true },
  { key: 'perfil', icon: 'users', title: 'Alteração no perfil', sub: 'foto, bio, link, fixar post' },
  { key: 'agendamento', icon: 'calendar', title: 'Pedido de agendamento', sub: 'agendar ou repostar conteúdos (ex.: no TikTok)' },
  { key: 'planejamento', icon: 'doc', title: 'Planejamento estratégico', sub: 'para a estrategista do cliente', reviewer: true },
];
const TEXTO_TIPOS: Record<'texto' | 'roteiro' | 'stories', PedidoTipo[]> = { texto: ['copy', 'legenda', 'texto'], roteiro: ['roteiro'], stories: ['stories'] };

export function DemandasHub({ aba, abas, reviewer, meId, today, children, fazer, pedi, nova, novo, conferir, equipe, cores, drives, filtros, quadro, quadroRows, concluidas, edicoes }: {
  aba: HubAba; abas: HubAba[]; reviewer: boolean; meId: string; today: string; children?: ReactNode;
  /** cor de cada cliente */
  cores?: CoresClientes;
  /** pasta de fotos e vídeos de cada cliente no Drive */
  drives?: DrivesClientes;
  /** Para eu fazer: botões de cliente e mês (filtro no servidor, pela URL) */
  filtros?: {
    opcoes: ClienteOpcao[]; cliente: string; mes: string; atual: string;
    /** o que a pessoa escolheu e o que está aparecendo (sem nada hoje, aparece a semana) */
    prazo: Prazo; mostrando: Prazo; vazioHoje: boolean; fimSemana: string;
    contagem: { hoje: number; atrasadas: number; semana: number; tudo: number };
  };
  fazer?: { artes: DesignPedido[]; planos: Planejamento[]; relatorios?: RelatorioDemanda[]; agendar?: AgendarGrupo[]; tarefas?: Tarefa[] };
  pedi?: { rows: DemandaRow[]; error: string | null };
  nova?: { writers: Writer[]; designers: Designer[]; doers: Doer[]; estrategistas: Estrategista[]; clients: C[]; planClients: { id: string; name: string; strategist_id: string | null }[]; month: string };
  novo?: string | null;
  conferir?: { textos: PedidoRoteiro[]; artes: DesignPedido[]; perfis: PerfilPedido[]; alteracoes: number };
  equipe?: { rows: DemandaRow[]; team: { id: string; name: string; nickname: string | null; max_por_dia: number | null }[] };
  quadro?: QuadroCard[];
  /** demandas abertas completas do quadro (abrem ao clicar) */
  quadroRows?: DemandaRow[];
  /** entregues nos últimos `dias` dias */
  concluidas?: { rows: DemandaRow[]; dias: number; team: { id: string; name: string }[]; error: string | null };
  /** editora de vídeos (Letícia) e os pedidos de edição (só Kim e João) */
  edicoes?: { editora: Editora; pedidos: EdicaoPedido[] } | null;
}) {
  return (
    <DriveProvider value={drives}>
      <div className="hello">
        <div><p className="eyebrow">Tudo num lugar só</p><h1><b>Demandas</b></h1></div>
        {aba !== 'nova' && <Link className="btn" href="/dashboard/demandas?aba=nova"><Icon name="plus" />Nova demanda</Link>}
      </div>
      <div className="tabs" role="tablist">
        {abas.map((k) => (
          <Link key={k} href={`/dashboard/demandas?aba=${k}`} className={`tab${k === aba ? ' on' : ''}`} role="tab" aria-selected={k === aba}>
            {k === 'quadro' && !reviewer ? 'Meu quadro' : ABAS[k].label}
          </Link>
        ))}
      </div>
      {aba !== 'nova' && aba !== 'pedi' && <BuscaDemandas today={today} reviewer={reviewer} cores={cores} />}
      {ABAS[aba].hint && aba !== 'fazer' && <p className="muted small" style={{ margin: '-8px 0 14px' }}>
        {aba === 'quadro' && !reviewer ? 'Suas demandas pelo prazo: vencido, vence hoje, amanhã e até a próxima semana. Clique no cartão para abrir.' : ABAS[aba].hint}
      </p>}

      {aba === 'fazer' && fazer && (
        <>
          {filtros && (() => {
            const url = (cliente: string, mes: string, prazo: Prazo = filtros.prazo) =>
              `/dashboard/demandas?aba=fazer${prazo !== 'hoje' ? `&prazo=${prazo}` : ''}${cliente ? `&cliente=${encodeURIComponent(cliente)}` : ''}${mes && prazo === 'tudo' ? `&mes=${mes}` : ''}`;
            const c = filtros.contagem;
            const PRAZOS: { k: Prazo; label: string; n: number; hot?: boolean }[] = [
              { k: 'hoje', label: 'Entregar hoje', n: c.hoje, hot: c.atrasadas > 0 },
              { k: 'semana', label: 'Esta semana', n: c.semana },
              { k: 'tudo', label: 'Tudo', n: c.tudo },
            ];
            return (
              <>
                <div className="prazo-tabs" role="tablist" aria-label="Prazo">
                  {PRAZOS.map((p) => (
                    <Link key={p.k} href={url(filtros.cliente, filtros.mes, p.k)} scroll={false} role="tab" aria-selected={filtros.prazo === p.k}
                      className={`prazo-tab${filtros.prazo === p.k ? ' on' : ''}${p.hot ? ' hot' : ''}`}>
                      {p.label} <span>{p.n}</span>
                    </Link>
                  ))}
                </div>
                {filtros.prazo === 'hoje' && !filtros.vazioHoje && (
                  <p className="prazo-msg">
                    {c.atrasadas > 0
                      ? <><b>Prioridade: {c.atrasadas} atrasada{c.atrasadas > 1 ? 's' : ''}.</b> Comece por elas (estão em vermelho) e depois o que vence hoje.</>
                      : <><b>Foco de hoje:</b> {c.hoje} demanda{c.hoje > 1 ? 's' : ''} para entregar hoje. O resto da semana está em “Esta semana”.</>}
                  </p>
                )}
                {filtros.vazioHoje && (
                  <p className="prazo-msg ok">
                    <b>Nada para entregar hoje.</b>{' '}
                    {c.semana > 0
                      ? <>Que tal adiantar? Aqui está o que vence até {dayLabel(filtros.fimSemana, true)}, começando pelo prazo mais perto.</>
                      : <>E nada até {dayLabel(filtros.fimSemana, true)} também. {c.tudo > 0 ? <>Veja o que vem depois em <Link href={url(filtros.cliente, '', 'tudo')}>Tudo</Link>.</> : 'Tudo em dia!'}</>}
                  </p>
                )}
                {filtros.prazo === 'semana' && (
                  <p className="prazo-msg">O que vence até {dayLabel(filtros.fimSemana, true)} (e o que está atrasado). Dá para adiantar, começando pelo prazo mais perto.</p>
                )}
                {filtros.prazo === 'tudo' && <MesNav valor={filtros.mes} atual={filtros.atual} href={(m) => url(filtros.cliente, m)} dica={filtros.mes ? 'pelo prazo de cada demanda' : undefined} />}
                <ClienteChips itens={filtros.opcoes} valor={filtros.cliente} cores={cores} href={(cl) => url(cl, filtros.mes)} />
              </>
            );
          })()}
          {!!fazer.tarefas?.length && (
            <section className="rp-section">
              <h2>Tarefas · {fazer.tarefas.length}</h2>
              <div className="alt-list">{fazer.tarefas.map((t) => <TarefaItem key={t.id} t={t} today={today} cores={cores} />)}</div>
            </section>
          )}
          {!!fazer.agendar?.length && (
            <section className="rp-section">
              <h2>Agendar · {fazer.agendar.length} cliente{fazer.agendar.length > 1 ? 's' : ''}</h2>
              <div className="alt-list">{fazer.agendar.map((g) => <AgendarItem key={g.client_id} g={g} today={today} cores={cores} />)}</div>
            </section>
          )}
          {!!fazer.relatorios?.length && (
            <section className="rp-section">
              <h2>Relatórios do mês · {fazer.relatorios.length}</h2>
              <div className="alt-list">{fazer.relatorios.map((r) => <RelatorioItem key={r.client_id} r={r} today={today} cores={cores} />)}</div>
            </section>
          )}
          {fazer.artes.length > 0 && (
            <section className="rp-section">
              <DesignLive />
              <h2>Artes para fazer · {fazer.artes.filter((d) => d.status !== 'revisao').length}</h2>
              <div className="alt-list">{fazer.artes.map((d) => (
                <DemandaCompacta key={d.id} alvo={`design:${d.id}`} cliente={d.clients?.name ?? 'Cliente'} tipo="Arte" titulo={designTitle(d).split(' · ').slice(1).join(' · ')} cores={cores}
                  aberta={d.status === 'fazendo' && !!d.back_note} status={<DesignStatusTag d={d} today={today} />}>
                  <DesignCard d={d} today={today} meId={meId} reviewer={reviewer} />
                </DemandaCompacta>
              ))}</div>
            </section>
          )}
          {fazer.planos.length > 0 && (
            <section className="rp-section">
              <h2>Planejamento estratégico · {fazer.planos.length}</h2>
              <div className="alt-list">{fazer.planos.map((p) => {
                const late = p.status === 'fazendo' && !!p.due_date && p.due_date < today;
                const quando = dataApresentacao(p);
                return (
                  <DemandaCompacta key={p.id} alvo={`planejamento:${p.id}`} cliente={p.clients?.name ?? 'Cliente'} tipo="Planejamento" titulo={planTitle(p)} cores={cores}
                    status={colunaOf(p) === 'fazer'
                      ? <span className={`status ${late ? 'atraso' : 'ajustes'}`}>{late ? `Atrasado · era ${dayLabel(p.due_date)}` : `Prazo ${dayLabel(p.due_date)}`}</span>
                      : <span className="status alt-rev">{quando ? `Apresentar ${dayLabel(quando)}` : 'Marcar apresentação'}</span>}>
                    <PlanCard p={p} today={today} meId={meId} reviewer={reviewer} />
                  </DemandaCompacta>
                );
              })}</div>
            </section>
          )}
          {children}
        </>
      )}

      {aba === 'pedi' && edicoes && <EdicoesPedidas editora={edicoes.editora} pedidos={edicoes.pedidos} today={today} />}
      {aba === 'pedi' && pedi && <SubiView bare rows={pedi.rows} error={pedi.error} today={today} reviewer={reviewer} cores={cores} />}

      {aba === 'nova' && nova && <Nova nova={nova} reviewer={reviewer} meId={meId} today={today} novo={novo ?? null} editora={edicoes?.editora ?? null} />}

      {aba === 'conferir' && conferir && <Conferir c={conferir} today={today} meId={meId} />}

      {aba === 'quadro' && quadro && <Quadro cards={quadro} rows={quadroRows} today={today} cores={cores} equipe={reviewer} />}

      {aba === 'concluidas' && concluidas && <Concluidas c={concluidas} reviewer={reviewer} today={today} cores={cores} />}

      {aba === 'equipe' && equipe && <Equipe rows={equipe.rows} team={equipe.team} today={today} cores={cores} />}
    </DriveProvider>
  );
}

const PERIODOS = [7, 30, 90];
const primeiroNome = (n: string) => n.trim().split(/\s+/)[0] || n;

/** Concluídas: o que a equipe entregou, agrupado por dia. Kim e João filtram por pessoa. */
function Concluidas({ c, reviewer, today, cores }: { c: NonNullable<Parameters<typeof DemandasHub>[0]['concluidas']>; reviewer: boolean; today: string; cores?: CoresClientes }) {
  const [who, setWho] = useState('');
  const quem = c.team.filter((p) => c.rows.some((r) => r.paraIds?.includes(p.id)));
  const rows = c.rows.filter((r) => !who || r.paraIds?.includes(who));
  const dias = new Map<string, DemandaRow[]>();
  for (const r of rows) {
    const d = ymdOf(r.entregue!);
    dias.set(d, [...(dias.get(d) ?? []), r]);
  }
  const ontem = (() => { const d = new Date(`${today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); })();
  const diaLabel = (d: string) => (d === today ? 'Hoje' : d === ontem ? 'Ontem' : dayLabel(d, true));
  return (
    <>
      <div className="chips" style={{ marginBottom: 10, alignItems: 'center' }} role="group" aria-label="Período">
        <span className="small muted">Período:</span>
        {PERIODOS.map((n) => (
          <Link key={n} href={`/dashboard/demandas?aba=concluidas${n === 7 ? '' : `&dias=${n}`}`} scroll={false} className={`chip-opt${c.dias === n ? ' on' : ''}`}>Últimos {n} dias</Link>
        ))}
      </div>
      {reviewer && quem.length > 1 && (
        <div className="chips" style={{ marginBottom: 14, alignItems: 'center' }} role="group" aria-label="Quem fez">
          <span className="small muted">Quem fez:</span>
          <button type="button" className={`chip-opt${!who ? ' on' : ''}`} onClick={() => setWho('')}>Todos</button>
          {quem.map((p) => (
            <button key={p.id} type="button" className={`chip-opt${who === p.id ? ' on' : ''}`} onClick={() => setWho(who === p.id ? '' : p.id)}>
              {primeiroNome(p.name)} <span className="n">{c.rows.filter((r) => r.paraIds?.includes(p.id)).length}</span>
            </button>
          ))}
        </div>
      )}
      {c.error && <p className="sc-err">{c.error}</p>}
      {!rows.length && <div className="card empty"><p>Nada concluído nos últimos {c.dias} dias{who ? ' por essa pessoa' : ''}.</p></div>}
      {[...dias.entries()].map(([d, list]) => (
        <section key={d} className="concl-dia">
          <h3 suppressHydrationWarning>{diaLabel(d)} <span className="muted small">· {list.length} {list.length === 1 ? 'concluída' : 'concluídas'}</span></h3>
          <div className="alt-list">
            {list.map((r) => (
              <div key={`${r.kind}:${r.id}`}>
                <p className="concl-quem small" suppressHydrationWarning>
                  <Icon name="check" /> Concluída por <b>{r.para}</b> · {fmtDate(r.entregue)}
                  {r.due && r.entregue && ymdOf(r.entregue) > r.due ? <span className="concl-atraso"> · entregue depois do prazo ({dayLabel(r.due)})</span> : null}
                </p>
                <DemandaRowCard r={r} today={today} reviewer={reviewer} showPedidoPor cores={cores} />
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

function Nova({ nova, reviewer, meId, today, novo, editora }: {
  nova: NonNullable<Parameters<typeof DemandasHub>[0]['nova']>; reviewer: boolean; meId: string; today: string; novo: string | null; editora: Editora | null;
}) {
  const list = NOVAS.filter((n) => (!n.reviewer || reviewer) && (!n.editora || !!editora))
    .map((n) => (n.key === 'edicao' && editora ? { ...n, title: `Pedir vídeo para a ${editora.nome.split(' ')[0]}` } : n));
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
            <PedirTexto key={cur.key} tipos={TEXTO_TIPOS[cur.key]} writers={nova.writers} clients={nova.clients} today={today} month={nova.month} meId={meId} peer={!reviewer} onDone={done} designers={nova.designers} />
          )}
          {cur.key === 'design' && <EnviarDesign clients={nova.clients} designers={nova.designers} today={today} onDone={done} />}
          {cur.key === 'edicao' && editora && <PedirEdicao editora={editora} clients={nova.clients} today={today} onDone={done} />}
          {cur.key === 'perfil' && <PedirPerfil doers={nova.doers} clients={nova.clients} today={today} onDone={done} />}
          {cur.key === 'agendamento' && <PedirAgendamento doers={nova.doers.some((d) => d.agenda) ? nova.doers.filter((d) => d.agenda) : nova.doers} clients={nova.clients} today={today} onDone={done} />}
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
/** Alterações do mesmo cliente juntas (o resto fica como está, na mesma ordem). */
function agruparAlt(rs: DemandaRow[]): DemandaRow[][] {
  const out: DemandaRow[][] = [];
  const alt = new Map<string, DemandaRow[]>();
  for (const r of rs) {
    if (r.kind !== 'alteracao') { out.push([r]); continue; }
    const g = alt.get(r.cliente);
    if (g) g.push(r); else { const n = [r]; alt.set(r.cliente, n); out.push(n); }
  }
  return out;
}

/** "Alterações Valéria Bichara · 5 conteúdos": abre a lista. */
function AltGrupo({ rs, today, cores }: { rs: DemandaRow[]; today: string; cores?: CoresClientes }) {
  const cli = rs[0].cliente;
  const late = rs.filter((r) => r.late).length;
  const due = rs.map((r) => r.due).filter((d): d is string => !!d).sort()[0] ?? null;
  return (
    <DemandaCompacta cliente={cli} tipo="Alterações" cores={cores} titulo={`Alterações ${cli} · ${rs.length} conteúdos`}
      status={late ? <span className="status atraso">{late} atrasada{late > 1 ? 's' : ''}</span> : due ? <span className="status ajustes">Prazo {dayLabel(due)}</span> : undefined}>
      <div className="alt-list">{rs.map((r) => <DemandaRowCard key={r.id} r={r} today={today} reviewer showPedidoPor cores={cores} />)}</div>
    </DemandaCompacta>
  );
}

function Equipe({ rows, team, today, cores }: { rows: DemandaRow[]; team: { id: string; name: string; nickname: string | null; max_por_dia: number | null }[]; today: string; cores?: CoresClientes }) {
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
            <div className="alt-list">{agruparAlt(g.rs).map((x) => (x.length === 1
              ? <DemandaRowCard key={`${x[0].kind}:${x[0].id}`} r={x[0]} today={today} reviewer showPedidoPor cores={cores} />
              : <AltGrupo key={`g:${x[0].cliente}`} rs={x} today={today} cores={cores} />))}</div>
          </section>
        );
      })}
    </>
  );
}

const FORMATO: Record<string, string> = {
  foto: 'Foto', video: 'Vídeo', reels: 'Reels', carrossel: 'Carrossel', arte: 'Arte', stories: 'Stories', destaque: 'Destaque', texto: 'Texto',
};
const prazoTag = (due: string | null, today: string, semPrazo: string) => {
  if (!due) return <span className="status pendente">{semPrazo}</span>;
  if (due < today) return <span className="status atraso">Atrasado · era {dayLabel(due)}</span>;
  return <span className="status ajustes">{due === today ? 'Hoje' : `Prazo ${dayLabel(due)}`}</span>;
};

/** Tudo de um cliente que ainda precisa ser agendado (some quando todos forem marcados como Agendado). */
function AgendarItem({ g, today, cores }: { g: AgendarGrupo; today: string; cores?: CoresClientes }) {
  const hora = (iso: string | null) => (iso ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '');
  const n = g.posts.length;
  return (
    <DemandaCompacta cliente={g.cliente} tipo="Agendar" cores={cores}
      titulo={`Agendar ${g.cliente} · ${n} conteúdo${n > 1 ? 's' : ''}`}
      status={prazoTag(g.due, today, 'Sem data de publicação')}>
      <div className="card" style={{ padding: '14px 16px', display: 'grid', gap: 10 }}>
        <b>Para agendar · {n} conteúdo{n > 1 ? 's' : ''}</b>
        {g.posts.map((p) => {
          const h = hora(p.publish_at);
          const late = !!p.due && p.due < today;
          return (
            <div key={p.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 10, display: 'grid', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'baseline' }}>
                <span><span className="subi-tag">{FORMATO[p.format] ?? 'Post'}</span> {p.title}</span>
                {prazoTag(p.due, today, 'Sem data')}
              </div>
              <span className="small muted">
                {p.publish ? <>Publica <b>{dayLabel(p.publish, true)}</b>{h ? ` às ${h}` : ''} · agendar até <b style={late ? { color: 'var(--late)' } : undefined}>{dayLabel(p.due, true)}</b></> : 'Sem data de publicação: combine com a Kim.'}
              </span>
              {p.note && <div className="alt-back"><b>Ressalva:</b> {p.note}</div>}
            </div>
          );
        })}
        <p className="small muted" style={{ margin: 0 }}>Os arquivos, as legendas e o botão <b>Agendado</b> ficam na aba Agendamento. Cada conteúdo marcado como Agendado sai daqui.</p>
        <div><Link className="btn sm" href="/dashboard/agendamento"><Icon name="calendar" />Abrir no Agendamento</Link></div>
      </div>
    </DemandaCompacta>
  );
}

/** Relatório do mês de um cliente da estrategista (prazo dia 5; some quando o relatório fica pronto). */
function RelatorioItem({ r, today, cores }: { r: RelatorioDemanda; today: string; cores?: CoresClientes }) {
  return (
    <DemandaCompacta cliente={r.cliente} tipo="Relatório" cores={cores}
      titulo={`Relatório de ${monthName(r.month)}${r.numeros ? ' · números prontos' : ' · aguardando os números'}`}
      status={prazoTag(r.due, today, '')}>
      <div className="card" style={{ padding: '14px 16px', display: 'grid', gap: 8 }}>
        <b>Relatório de {monthName(r.month)} · {r.cliente}</b>
        <span className="small muted">Prazo: <b>{dayLabel(r.due, true)}</b> (todo dia 5). {r.numeros ? 'A Duda já preencheu os números do Instagram.' : 'Os números do Instagram ainda não foram preenchidos pela Duda.'}</span>
        <p className="small muted" style={{ margin: 0 }}>Quando você marcar o relatório como pronto, ele sai daqui. Depois, marque a reunião com o cliente.</p>
        <div><Link className="btn sm" href={`/dashboard/relatorios/${r.client_id}?mes=${r.month}`}><Icon name="doc" />Abrir o relatório</Link></div>
      </div>
    </DemandaCompacta>
  );
}
