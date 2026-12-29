'use client';
import { sujeitoMulta } from '@/lib/recesso';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Icon } from '@/components/icon';
import { useUI } from '@/components/ui';
import { useMe } from '@/components/admin/me';
import { Linkify } from '@/components/linkify';
import { AskBox, ClientTabs, MediaModal, MediaStrip, ObsBox, Thumb, Trail } from '@/components/admin/alteracoes-ui';
import { UploadForm } from '@/components/admin/upload-form';
import { PrintCliente } from '@/components/admin/print-cliente';
import { TYPES } from '@/lib/constants';
import { firstName } from '@/lib/format';
import { splitMedia } from '@/lib/media';
import { dayLabel, etapasOf, prazoAviso, STAGED_PREFIX, type Alteracao, type Etapa, type Plan, type PlanRef } from '@/lib/alteracoes';
import type { Client, Post, PostFormat, PostMedia } from '@/lib/types';
import { finishEtapa } from '../alteracoes/actions';
import { DemandasTutorial } from '@/components/admin/demandas-tutorial';
import type { PedidoRoteiro, Writer } from '@/lib/pedidos-roteiro';
import { PedidosTexto, type DesignData } from './roteiros-escrever';
import { Conversa } from '@/components/admin/conversa';
import { PerfilCard } from '@/components/admin/perfil-ui';
import { perfilCliente, tipoLabel, type PerfilPedido } from '@/lib/perfil';
import { DemandaCompacta } from '@/components/admin/demanda-compacta';
import type { CoresClientes } from '@/lib/cliente-cor';

type AltRow = Alteracao & { posts: Post; clients: Client };
type State = 'vez' | 'depois' | 'entregue';

/** Conteúdo como está na versão em andamento (o que a pessoa anterior já fez). */
export function baseMaterial(a: Alteracao & { posts: Post }): Post {
  if (!a.plan) return a.posts;
  const live = new Map(a.posts.post_media.map((m) => [m.id, m]));
  const staged = new Map((a.alteracao_media ?? []).map((m) => [m.id, m]));
  const pick = (r: { src: 'live' | 'staged'; id: string }): PostMedia | null => {
    if (r.src === 'live') return live.get(r.id) ?? null;
    const m = staged.get(r.id);
    return m ? { ...m, id: `${STAGED_PREFIX}${m.id}` } : null;
  };
  const items = a.plan.items.flatMap((r, i) => { const m = pick(r); return m ? [{ ...m, order_index: i }] : []; });
  const cover = a.plan.cover ? pick(a.plan.cover) : null;
  return { ...a.posts, caption: a.plan.caption, post_media: [...items, ...(cover ? [{ ...cover, order_index: -1 }] : [])] };
}

type Pedidos = { rows: PedidoRoteiro[]; asked: PedidoRoteiro[]; writers: Writer[]; clients: { id: string; name: string }[]; month: string };

type Item = { a: AltRow; etapa: Etapa; state: State };
/** Alterações do mesmo cliente juntas (na ordem em que aparecem). */
function agrupar(list: Item[]): Item[][] {
  const m = new Map<string, Item[]>();
  for (const x of list) m.set(x.a.client_id, [...(m.get(x.a.client_id) ?? []), x]);
  return [...m.values()];
}

export function DemandasView({ rows, error, meId, name, cliente, today, days, hours, pedidos, design, perfil = [], bare = false, foco = false, topo, cores }: {
  rows: AltRow[]; error: string | null; meId: string; name: string; cliente: string | null; today: string; days: number[]; hours: string; pedidos?: Pedidos; design?: DesignData;
  /** alterações no perfil da pessoa */
  perfil?: PerfilPedido[];
  /** dentro da aba Demandas: sem o título e sem o botão de pedir (pedir fica em "Nova demanda") */
  bare?: boolean;
  /** só uma demanda aberta pelo quadro: sem o texto de cima */
  foco?: boolean;
  /** o que mais a pessoa tem para fazer (artes, planejamentos), logo no começo */
  topo?: React.ReactNode;
  /** cor de cada cliente (cards resumidos) */
  cores?: CoresClientes;
}) {
  const roteiros = pedidos?.rows ?? [];
  const [help, setHelp] = useState(false);
  const list = useMemo(() => rows.map((a) => {
    const mine = etapasOf(a).filter((e) => e.profile_id === meId);
    const vez = mine.find((e) => e.status === 'fazendo' && a.status === 'fazendo');
    const etapa = vez ?? mine.find((e) => e.status === 'aguardando') ?? mine[mine.length - 1];
    const state: State = vez ? 'vez' : etapa?.status === 'aguardando' ? 'depois' : 'entregue';
    return { a, etapa: etapa!, state };
  }).filter((x) => x.etapa), [rows, meId]);

  const clients = useMemo(() => {
    const m = new Map<string, { id: string; name: string; logo_url: string | null; n: number; late: number }>();
    for (const { a, etapa, state } of list) {
      const c = m.get(a.client_id) ?? { id: a.client_id, name: a.clients.name, logo_url: a.clients.logo_url, n: 0, late: 0 };
      if (state === 'vez') { c.n++; if (etapa.due_date && etapa.due_date < today) c.late++; }
      m.set(a.client_id, c);
    }
    // quem tem coisa para fazer aparece primeiro
    return [...m.values()].sort((x, y) => (y.n - x.n) || x.name.localeCompare(y.name, 'pt-BR'));
  }, [list, today]);
  const current = clients.find((c) => c.id === cliente)?.id ?? clients[0]?.id ?? null;
  const total = list.filter((x) => x.state === 'vez').length;
  const order: Record<State, number> = { vez: 0, depois: 1, entregue: 2 };
  // dentro da aba Demandas o cliente é escolhido nos botões coloridos do topo: aqui mostra todas
  const shown = list.filter((x) => bare || x.a.client_id === current).sort((x, y) => order[x.state] - order[y.state] || (x.etapa.due_date ?? '').localeCompare(y.etapa.due_date ?? ''));

  return (
    <>
      {!bare && (
        <div className="hello">
          <div><p className="eyebrow">Para você</p><h1>Minhas <b>demandas</b></h1></div>
          <button type="button" className="btn line sm" onClick={() => setHelp(true)}><Icon name="sparkle" />Como funciona</button>
        </div>
      )}
      {help && <DemandasTutorial name={firstName(name)} days={days} hours={hours} profileId={meId} save={false} onClose={() => setHelp(false)} />}
      {error && <div className="card empty" style={{ marginBottom: 16 }}><p style={{ margin: 0 }}>Não foi possível carregar: {error}</p></div>}
      {!foco && <p className="muted small" style={{ margin: bare ? '-8px 0 16px' : '-14px 0 16px' }}>
        {total ? `${firstName(name)}, você tem alteraç${total > 1 ? 'ões' : 'ão'} para fazer. Escolha o cliente.` : roteiros.some((r) => r.status === 'fazendo') ? 'Nenhuma alteração agora.' : 'Nada para fazer agora.'}
        {' '}O cliente só vê depois da revisão da Kim ou do João.
        {bare && <>{' '}<button type="button" className="btn ghost sm" style={{ padding: '0 6px' }} onClick={() => setHelp(true)}>Como funciona</button></>}
      </p>}
      {topo}
      {pedidos && <PedidosTexto rows={pedidos.rows} asked={pedidos.asked} today={today} month={pedidos.month} meId={meId} writers={pedidos.writers} clients={pedidos.clients} design={design} semPedir={bare} cores={cores} />}
      {perfil.length > 0 && (
        <section className="rp-section">
          <h2>Alterações no perfil</h2>
          <div className="alt-list">{perfil.map((p) => {
            const late = p.status === 'fazendo' && !!p.due_date && p.due_date < today;
            return (
              <DemandaCompacta key={p.id} alvo={`perfil:${p.id}`} cliente={perfilCliente(p)} tipo="Perfil" cores={cores} aberta={p.status === 'fazendo' && !!p.back_note}
                titulo={[(p.redes ?? []).join(', '), (p.itens ?? []).map((i) => tipoLabel(i.tipo).toLowerCase()).join(', ')].filter(Boolean).join(' · ')}
                status={p.status === 'revisao' ? <span className="status alt-rev">Falta conferir</span>
                  : <span className={`status ${late ? 'atraso' : 'ajustes'}`}>{late ? `Atrasado · era ${dayLabel(p.due_date)}` : `Prazo ${dayLabel(p.due_date)}`}</span>}>
                <PerfilCard p={p} today={today} meId={meId} reviewer={!!design?.reviewer} />
              </DemandaCompacta>
            );
          })}</div>
        </section>
      )}
      {(bare ? shown.length > 0 : roteiros.length > 0 || (pedidos?.asked.length ?? 0) > 0) && <h2 style={{ fontSize: 16, fontWeight: 600, margin: '0 0 10px' }}>Alterações{bare && shown.length ? ` · ${shown.filter((x) => x.state === 'vez').length}` : ''}</h2>}
      {!bare && <ClientTabs clients={clients} current={current} hrefFor={(id) => `/dashboard/demandas?cliente=${id}`} />}
      {!current && !bare && <div className="card empty"><p style={{ margin: 0 }}>Quando a Kim ou o João encaminharem uma alteração para você, ela aparece aqui e chega no seu e-mail.</p></div>}
      <div className="alt-list">
        {(bare ? agrupar(shown) : shown.map((x) => [x])).map((g) => {
          const item = ({ a, etapa, state }: Item) => {
            const late = state === 'vez' && !!etapa.due_date && etapa.due_date < today;
            return (
              <DemandaCompacta key={a.id} alvo={`alteracao:${a.id}`} cliente={a.clients.name} tipo="Alteração" titulo={a.nome?.trim() || a.posts.title} cores={cores} multa={state === 'vez' && sujeitoMulta(etapa.due_date, today)} aberta={state === 'vez' && !!etapa.back_note}
                status={state === 'vez' ? <span className={`status ${late ? 'atraso' : 'ajustes'}`}>{late ? `Atrasado · era ${dayLabel(etapa.due_date)}` : etapa.due_date ? `Prazo ${dayLabel(etapa.due_date)}` : 'Sua vez'}</span>
                  : state === 'depois' ? <span className="status">Depois · {dayLabel(etapa.due_date)}</span> : <span className="status aprovado">Entregue</span>}>
                <DemandaCard a={a} etapa={etapa} state={state} meId={meId} today={today} />
              </DemandaCompacta>
            );
          };
          if (g.length === 1) return item(g[0]);
          // várias alterações do mesmo cliente: um cartão só, que abre a lista
          const vez = g.filter((x) => x.state === 'vez');
          const due = vez.map((x) => x.etapa.due_date).filter((d): d is string => !!d).sort()[0] ?? null;
          const late = !!due && due < today;
          const cli = g[0].a.clients.name;
          return (
            <DemandaCompacta key={`g:${g[0].a.client_id}`} alvo={g.map((x) => `alteracao:${x.a.id}`)} cliente={cli} tipo="Alterações" cores={cores} multa={sujeitoMulta(due, today)}
              titulo={`Alterações ${cli} · ${g.length} conteúdo${g.length > 1 ? 's' : ''}`}
              aberta={vez.some((x) => !!x.etapa.back_note)}
              status={vez.length
                ? <span className={`status ${late ? 'atraso' : 'ajustes'}`}>{late ? `Atrasado · era ${dayLabel(due)}` : due ? `${vez.length} para fazer · prazo ${dayLabel(due)}` : `${vez.length} para fazer`}</span>
                : <span className="status">{g.every((x) => x.state === 'entregue') ? 'Entregues' : 'Depois'}</span>}>
              <div className="alt-list">{g.map(item)}</div>
            </DemandaCompacta>
          );
        })}
      </div>
    </>
  );
}

const linkLabel = (u: string) =>
  /docs\.google\.com\/document/.test(u) ? 'Google Docs' : /docs\.google\.com\/spreadsheets/.test(u) ? 'Planilha' : /drive\.google\.com/.test(u) ? 'Drive' : /canva\./.test(u) ? 'Canva' : 'Link';

/** O que a pessoa anterior fez: recado, resumo, links e arquivos que ela anexou e a legenda nova. */
function FeitoAntes({ a, prev }: { a: AltRow; prev: Etapa[] }) {
  const noPlano = new Set((a.plan?.items ?? []).concat(a.plan?.cover ? [a.plan.cover] : []).filter((r) => r.src === 'staged').map((r) => r.id));
  const novos = (a.alteracao_media ?? []).filter((m) => noPlano.has(m.id));
  const links = novos.filter((m) => m.file_type.startsWith('embed/') || !m.storage_path);
  const arquivos = novos.filter((m) => !links.includes(m));
  const legendaNova = !!a.plan && (a.plan.caption ?? '').trim() !== (a.posts.caption ?? '').trim();
  const nomes = prev.map((p) => p.name).join(' e ');
  return (
    <div className="alt-hand">
      <b>{nomes} já {prev.length > 1 ? 'fizeram a parte delas' : 'fez a parte dela'}.</b>
      {prev.map((p) => (
        <div key={p.id} className="alt-hand-item">
          {prev.length > 1 && <b>{p.name}: </b>}
          {p.summary && <span>{p.summary}</span>}
          {p.note && <div><b>Recado:</b> “<Linkify text={p.note} />”</div>}
        </div>
      ))}
      {links.length > 0 && (
        <div className="alt-hand-item">
          <b>{links.length === 1 ? 'Link anexado' : 'Links anexados'}:</b>
          <ul>
            {links.map((m) => {
              const u = m.file_url || m.file_name;
              return <li key={m.id}><a href={u} target="_blank" rel="noopener noreferrer">{linkLabel(u)}: {u.length > 70 ? `${u.slice(0, 70)}…` : u}</a></li>;
            })}
          </ul>
        </div>
      )}
      {arquivos.length > 0 && (
        <div className="alt-hand-item">
          <b>{arquivos.length === 1 ? 'Arquivo novo' : 'Arquivos novos'}:</b>{' '}
          {arquivos.map((m, i) => <span key={m.id}>{i ? ', ' : ''}<a href={m.file_url} target="_blank" rel="noopener noreferrer">{m.file_name}</a></span>)}
        </div>
      )}
      {legendaNova && (
        <details className="alt-hand-item">
          <summary><b>Legenda alterada</b> · ver a nova</summary>
          <div className="alt-hand-cap">{a.plan!.caption}</div>
        </details>
      )}
      {!links.length && !arquivos.length && !legendaNova && !prev.some((p) => p.note || p.summary) && (
        <div className="alt-hand-item muted">Não deixou recado nem anexou nada novo. Se faltar algo, fale com {prev[prev.length - 1].name.split(/\s+/)[0]} ou com quem encaminhou.</div>
      )}
    </div>
  );
}

function DemandaCard({ a, etapa, state, meId, today }: { a: AltRow; etapa: Etapa; state: State; meId: string; today: string }) {
  const { toast } = useUI();
  const me = useMe();
  const seesClients = (me.sections ?? []).includes('clientes');
  const [open, setOpen] = useState(false);
  const etapas = etapasOf(a);
  const prev = etapas.filter((e) => e.ordem < etapa.ordem && e.status === 'feita');
  const next = etapas.find((e) => e.ordem > etapa.ordem && e.status === 'aguardando');
  const before = etapas.find((e) => e.ordem < etapa.ordem);
  const late = state === 'vez' && !!etapa.due_date && etapa.due_date < today;
  const material = useMemo(() => baseMaterial(a), [a]);
  const items = splitMedia([...material.post_media].sort((x, y) => x.order_index - y.order_index)).items;
  const first = items[0] ?? null;
  const [view, setView] = useState(false);
  const [ask, setAsk] = useState(false);
  // pedido de alteração sem necessidade (erro nosso): conclui sem mudar nada, com o motivo
  const [semMudar, setSemMudar] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [busySem, setBusySem] = useState(false);
  async function resolverSemMudar() {
    const m = motivo.trim();
    if (!m) { toast('Escreva por que não precisava mudar.', 'err'); return; }
    const ref = (x: PostMedia): PlanRef => (x.id.startsWith(STAGED_PREFIX) ? { src: 'staged', id: x.id.slice(STAGED_PREFIX.length) } : { src: 'live', id: x.id });
    const sp = splitMedia([...material.post_media].sort((x, y) => x.order_index - y.order_index));
    const plan: Plan = { caption: material.caption ?? '', items: sp.items.map(ref), cover: sp.cover ? ref(sp.cover) : null };
    setBusySem(true);
    const r = await finishEtapa({ etapaId: etapa.id, plan, note: `✅ Resolvido sem mudar nada: ${m}`, summary: 'Sem alteração: não precisava mudar.' });
    setBusySem(false);
    if (!r.ok) { toast(r.error, 'err'); return; }
    setSemMudar(false);
    toast(next ? `Resolvido sem mudar · passou para ${next.name}` : 'Resolvido sem mudar · foi para a revisão');
    if (r.warning) toast(r.warning, 'err');
  }
  // o print mostra o que o cliente viu quando pediu (a versão publicada, não a que está sendo montada)
  const seen = useMemo(() => splitMedia([...a.posts.post_media].sort((x, y) => x.order_index - y.order_index)).items, [a.posts.post_media]);
  const fmt = TYPES[a.posts.format as PostFormat]?.label ?? a.posts.format;

  const status = state === 'vez'
    ? <span className={`status ${late ? 'atraso' : 'ajustes'}`}>{late ? 'Atrasada · era ' : 'Sua vez · prazo '}{dayLabel(etapa.due_date)}</span>
    : state === 'depois'
      ? <span className="status alt-wait">Depois de {before?.name ?? 'outra pessoa'}</span>
      : <span className="status alt-rev">{a.status === 'revisao' ? 'Em revisão' : 'Entregue'}</span>;

  return (
    <section className={`card alt-card${state !== 'vez' ? ' quiet' : ''}`}>
      <div className="alt-row">
        <Thumb m={first} tag={`v${a.posts.version}`} onOpen={() => setView(true)} label="Abrir o material" />
        {view && <MediaModal items={items} start={0} title={`“${a.posts.title}”`} onClose={() => setView(false)} />}
        <div className="alt-body">
          <div className="alt-head">
            <div style={{ minWidth: 0 }}>
              <div className="alt-title">{fmt} “{a.posts.title}”</div>
              <div className="small muted">Encaminhado por {a.created_by_name}{a.publish_date ? <> · Publicação {dayLabel(a.publish_date, true)}</> : null}</div>
            </div>
            {status}
          </div>
          <Trail etapas={a.alteracao_etapas} review={a.status === 'revisao'} today={today} meId={meId} />
          {state === 'vez' && <PrazoBox aviso={prazoAviso({ due: etapa.due_date, today, next: next ? { name: next.name, due: next.due_date } : null, publish: a.publish_date })} />}
          {state === 'vez' && etapa.back_note && <div className="alt-back"><b>Recado da revisão:</b> <Linkify text={etapa.back_note} /></div>}
          {state === 'vez' && prev.length > 0 && <FeitoAntes a={a} prev={prev} />}
          {state === 'depois' && <p className="small muted" style={{ margin: '0 0 8px' }}>Vem para você quando {before?.name ?? 'a outra pessoa'} terminar. Você recebe um e-mail.</p>}
          <AskBox text={a.request_text} by={a.origem === 'equipe' ? (a.posts.internal_request_by || a.created_by_name) : null} />
          {items.length > 1 && (
            <div className="alt-mat">
              <span className="eyebrow">Material · clique para abrir</span>
              <MediaStrip items={items} title={`“${a.posts.title}”`} small />
            </div>
          )}
          <ObsBox text={a.forward_note} by={a.created_by_name} />
          {state !== 'entregue' && a.request_text && a.origem !== 'equipe' && (
            <div className="alt-unclear">
              <span><b>Não entendeu o que o cliente pediu?</b> Não precisa esperar a Kim ou o João: gere o print e pergunte direto para o cliente.</span>
              <button type="button" className="btn line sm" onClick={() => setAsk(true)}><Icon name="image" />Gerar print para o cliente</button>
            </div>
          )}
          {ask && (
            <PrintCliente client={a.clients} title={a.posts.title} format={fmt} version={a.posts.version}
              ask={a.request_text} items={seen} me={me.name} onClose={() => setAsk(false)} />
          )}
          <div className="row">
            {state === 'vez' && (
              <button type="button" className="btn" onClick={() => setOpen(true)}>
                <Icon name="edit" />Fazer a alteração
              </button>
            )}
            {state === 'vez' && !semMudar && (
              <button type="button" className="btn line sm" onClick={() => setSemMudar(true)} title="O pedido de alteração foi um engano: conclui sem mexer no material">
                <Icon name="check" />Resolvido sem mudar nada
              </button>
            )}
            {seesClients && <Link prefetch={false} className="btn line sm" href={`/dashboard/clientes/${a.client_id}?post=${a.post_id}`}><Icon name="eye" />Ver conteúdo e conversa</Link>}
          </div>
          {state === 'vez' && semMudar && (
            <div className="alt-unclear" style={{ display: 'grid', gap: 8 }}>
              <span><b>Resolvido sem mudar nada</b> · use quando o pedido de alteração foi um engano e o material já está certo. Ele segue {next ? <>para <b>{next.name}</b></> : <>para a <b>revisão da Kim ou do João</b></>} do jeito que está.</span>
              <textarea className="input" rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Por que não precisava mudar? Ex.: a Kim confirmou que foi engano, o texto já estava certo…" />
              <div className="row">
                <button type="button" className="btn sm" disabled={busySem} onClick={resolverSemMudar}><Icon name="check" />{busySem ? 'Salvando…' : 'Confirmar: resolvido sem mudar'}</button>
                <button type="button" className="btn ghost sm" disabled={busySem} onClick={() => setSemMudar(false)}>Voltar</button>
              </div>
            </div>
          )}
          {/* conversa com quem encaminhou (Kim ou João) */}
          <Conversa kind="alteracao" id={a.id} label={`Bate-papo com ${firstName(a.created_by_name || 'quem pediu')}`} />
          {state === 'vez' && (
            <p className="small muted" style={{ margin: '8px 0 0' }}>
              Quando terminar, {next ? <>passa sozinho para <b>{next.name}</b></> : <>vai para a <b>revisão da Kim ou do João</b></>}.
            </p>
          )}
        </div>
      </div>
      {open && (
        <UploadForm
          client={a.clients}
          material={material}
          onClose={() => setOpen(false)}
          stage={{
            alteracaoId: a.id,
            submitLabel: next ? `Terminei, passar para ${next.name}` : 'Entregar para revisão',
            goesTo: next ? `para ${next.name}` : 'para a revisão da Kim ou do João',
            obs: a.forward_note, obsBy: a.created_by_name,
            ...(a.origem === 'equipe' ? { ask: { text: a.request_text, by: a.posts.internal_request_by || a.created_by_name } } : {}),
            onFinish: async (plan, note, summary) => {
              const r = await finishEtapa({ etapaId: etapa.id, plan, note, summary });
              if (!r.ok) { toast(r.error, 'err'); return false; }
              toast(next ? `Passou para ${next.name}` : 'Entregue para revisão');
              if (r.warning) toast(r.warning, 'err');
              return true;
            },
          }}
        />
      )}
    </section>
  );
}

/** Lembrete de prazo: quanto falta e o que um atraso causa para a próxima pessoa. */
function PrazoBox({ aviso }: { aviso: ReturnType<typeof prazoAviso> }) {
  if (!aviso) return null;
  return (
    <div className={`alt-prazo ${aviso.tone}`} role={aviso.tone === 'ok' ? undefined : 'status'}>
      <Icon name={aviso.tone === 'ok' ? 'clock' : 'alert'} />
      <div><b>{aviso.title}</b> {aviso.text}</div>
    </div>
  );
}
