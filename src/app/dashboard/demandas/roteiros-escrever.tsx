'use client';

import { avisoEnviarCliente } from '@/components/admin/enviar-cliente-aviso';
import { Linkify } from '@/components/linkify';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/icon';
import { useUI } from '@/components/ui';
import { EnviarLegenda, PedirTexto, type PedirClient } from '@/components/admin/pedir-texto';
import { fmtDate, monthName, todayYMD } from '@/lib/format';
import { NOME_PAIS } from '@/lib/datas-sazonais';
import { dayLabel } from '@/lib/alteracoes';
import { TIPOS, filledItems, materialEhLink, pedidoTitle, perguntaLegenda, periodoLabel, roteiroAutonomo, soDoc, tipoOf, type PedidoRoteiro, type Writer } from '@/lib/pedidos-roteiro';
import { DesignCard, DesignStatusTag, EnviarDesign } from '@/components/admin/design-ui';
import { DemandaCompacta } from '@/components/admin/demanda-compacta';
import { antesDoRecesso, diasAtraso, sujeitoMulta } from '@/lib/recesso';
import type { CoresClientes } from '@/lib/cliente-cor';
import { designTitle } from '@/lib/design';
import { Conversa } from '@/components/admin/conversa';
import { EditarBtn } from '@/components/admin/editar-demanda';
import { DesignLive } from '@/components/admin/design-live';
import { formatosLabel, type DesignPedido, type Designer } from '@/lib/design';
import type { Client } from '@/lib/types';

/** Design: textos entregues que podem ir para a designer e as artes que a pessoa pediu. */
export type DesignData = {
  entregues: PedidoRoteiro[]; designers: Designer[]; artes: DesignPedido[]; ligadas: DesignPedido[]; clients: Client[]; reviewer: boolean;
  /** legendas pedidas a partir dos textos (origem_id) */
  legendas?: PedidoRoteiro[];
};
import { cancelPedido, concluirPedido, savePedido, sendBackPedido } from '../roteiros/pedidos/actions';
import { TextoGrifo } from '@/components/texto-grifo';

/**
 * Pedidos de texto em Minhas demandas: o que a pessoa tem para escrever, o que ela pediu
 * para outra pessoa da equipe e o botão para pedir.
 */
export function PedidosTexto({ rows, asked, today, month, meId, writers, clients, design, semPedir = false, cores }: {
  rows: PedidoRoteiro[]; asked: PedidoRoteiro[]; today: string; month: string; meId: string; writers: Writer[]; clients: PedirClient[]; design?: DesignData;
  /** sem o botão "Pedir…" (dentro da aba Demandas, pedir fica em "Nova demanda") */
  semPedir?: boolean;
  /** cor de cada cliente (cards resumidos) */
  cores?: CoresClientes;
}) {
  const ligadas = (id: string) => (design?.ligadas ?? []).filter((d) => d.pedido_id === id);
  const conferir = (design?.artes ?? []).filter((d) => d.status === 'revisao').length;
  const clientById = new Map((design?.clients ?? []).map((c) => [c.id, c]));
  const [pedir, setPedir] = useState(false);
  const vez = rows.filter((r) => r.status === 'fazendo').length;
  const chegou = asked.filter((r) => r.status === 'revisao').length;
  const canAsk = !semPedir && writers.some((w) => w.id !== meId);
  return (
    <>
      {canAsk && (
        <div className="rp-section">
          {!pedir
            ? <button className="btn line" onClick={() => setPedir(true)}><Icon name="plus" />Pedir roteiro, copy, legenda, texto ou stories para alguém</button>
            : (
              <>
                <div className="rp-head" style={{ marginBottom: 8 }}><h2 style={{ margin: 0, fontSize: 16, color: 'var(--ink)' }}>Pedir para alguém da equipe</h2>
                  <button className="btn sm ghost" onClick={() => setPedir(false)}><Icon name="x" />Fechar</button></div>
                <PedirTexto writers={writers} clients={clients} today={today} month={month} meId={meId} peer onDone={() => setPedir(false)} />
              </>
            )}
        </div>
      )}
      {rows.length > 0 && (
        <section className="rp-section">
          <h2>Para escrever{vez ? ` · ${vez}` : ''}</h2>
          <div className="alt-list">{rows.map((p) => (
            <DemandaCompacta key={p.id} alvo={`roteiro:${p.id}`} cliente={p.clients?.name ?? 'Interno'} tipo={`${TIPOS[tipoOf(p.tipo)].label}${roteiroAutonomo(p) ? ' · autônoma' : ''}`} titulo={semCliente(pedidoTitle(p))} cores={cores}
              proximo={p.status === 'fazendo' && p.depois && !p.depois.design_id ? (p.depois.designer_name || 'o design') : null} recesso={antesDoRecesso(p.due_date, today)} atraso={p.status === 'fazendo' ? diasAtraso(p.due_date, today) : 0} multa={p.status === 'fazendo' && sujeitoMulta(p.due_date, today)}
              aberta={p.status === 'fazendo' && !!p.back_note} status={p.status === 'fazendo' ? <DueStatus p={p} today={today} /> : <span className="status alt-rev">Entregue</span>}>
              <EscreverCard p={p} today={today} meId={meId} design={design} ligadas={ligadas(p.id)} writers={writers} />
            </DemandaCompacta>
          ))}</div>
        </section>
      )}
      {(design?.entregues.length ?? 0) > 0 && (
        <section className="rp-section">
          <h2>Entregues · enviar para design ou legenda</h2>
          <div className="alt-list">{design!.entregues.map((p) => (
            <DemandaCompacta key={p.id} alvo={`roteiro:${p.id}`} cliente={p.clients?.name ?? 'Interno'} tipo={TIPOS[tipoOf(p.tipo)].label} titulo={semCliente(pedidoTitle(p))} cores={cores}
              status={<span className="status aprovado">{ligadas(p.id).length ? 'Em design' : 'Pode ir para design'}</span>}>
              <EscreverCard p={p} today={today} meId={meId} design={design} ligadas={ligadas(p.id)} writers={writers} />
            </DemandaCompacta>
          ))}</div>
        </section>
      )}
      {(design?.artes.length ?? 0) > 0 && (
        <section className="rp-section">
          <DesignLive />
          <h2>Artes que pedi{conferir ? ` · ${conferir} para conferir` : ''}</h2>
          <div className="alt-list">{design!.artes.map((d) => (
            <DemandaCompacta key={d.id} cliente={d.clients?.name ?? 'Cliente'} tipo="Arte" titulo={semCliente(designTitle(d))} cores={cores} status={<DesignStatusTag d={d} today={today} />}>
              <DesignCard d={d} today={today} meId={meId} reviewer={design!.reviewer} showDesigner client={d.client_id ? clientById.get(d.client_id) : null} />
            </DemandaCompacta>
          ))}</div>
        </section>
      )}
      {asked.length > 0 && (
        <section className="rp-section">
          <h2>Pedidos que eu fiz{chegou ? ` · ${chegou} chegou${chegou > 1 ? 'aram' : ''}` : ''}</h2>
          <div className="alt-list">{asked.map((p) => (
            <DemandaCompacta key={p.id} cliente={p.clients?.name ?? 'Interno'} tipo={TIPOS[tipoOf(p.tipo)].label} titulo={semCliente(pedidoTitle(p))} cores={cores}
              status={p.status === 'revisao' ? <span className="status aprovado">Chegou</span> : pronto(p) ? <span className="status aprovado">{p.status === 'enviado' ? 'Enviado' : 'Concluído'}</span> : <DueStatus p={p} today={today} />}>
              <PedidoFeitoCard p={p} today={today} />
            </DemandaCompacta>
          ))}</div>
        </section>
      )}
    </>
  );
}

/** Já entregue e fechado (concluído ou enviado ao cliente): mostra o que foi entregue, sem prazo. */
const pronto = (p: PedidoRoteiro) => p.status === 'concluido' || p.status === 'enviado';

/** Título sem o nome do cliente (o cliente já aparece na bolinha colorida). */
export const semCliente = (t: string) => t.split(' · ').slice(1).join(' · ') || t;

/** Roteiro e calendário de conteúdo: antes de escrever, ler o grupo do cliente. */
const lerGrupo = (p: PedidoRoteiro) => tipoOf(p.tipo) === 'roteiro' || /calend[aá]rio/i.test(`${p.nome ?? ''} ${p.material ?? ''}`);

/** Lembrete do planejamento estratégico: o que foi prometido ao cliente para o mês desta demanda. */
function LembretePlano({ p }: { p: PedidoRoteiro }) {
  const x = p.plano!;
  const mes = monthName(x.ref_month).toLowerCase();
  const Mes = `${mes[0].toUpperCase()}${mes.slice(1)}`;
  const cli = p.clients?.name ?? 'o cliente';
  const linhas = ([['Tema', x.tema], ['Objetivo', x.objetivo], ['Datas', x.datas], ['Campanhas', x.campanhas], ['Ações', x.acoes], ['Quadros fixos', x.quadros]] as const)
    .filter(([, v]) => v.trim());
  return (
    <>
      {!!linhas.length && (
        <div className="alt-ask plano-lembrete">
          <b>🎯 {Mes}: de acordo com o planejamento estratégico, você prometeu para {cli}:</b>
          {linhas.map(([k, v]) => <div key={k} style={{ marginTop: 4, whiteSpace: 'pre-wrap' }}><b>{k}:</b> {v}</div>)}
          {x.fonte_url && <div className="small" style={{ marginTop: 6 }}><a href={x.fonte_url} target="_blank" rel="noopener noreferrer"><Icon name="link" /> Abrir o planejamento{x.fonte_nome ? ` (${x.fonte_nome})` : ''}</a></div>}
        </div>
      )}
      {!!x.briefing?.trim() && todayYMD() >= '2027-01-01' && (
        <div className="alt-ask plano-lembrete">
          <b>📅 {Mes}: {cli} avisou no briefing:</b>
          <div style={{ marginTop: 4, whiteSpace: 'pre-wrap' }}>{x.briefing}</div>
        </div>
      )}
    </>
  );
}

function DatasSazonais({ p }: { p: PedidoRoteiro }) {
  const z = p.sazonais;
  if (!z) return null;
  const nomeMes = (ref: string) => { const m = monthName(ref).toLowerCase(); return `${m[0].toUpperCase()}${m.slice(1)}`; };
  const grava = ['roteiro', 'stories'].includes(tipoOf(p.tipo));
  const adiante = grava ? z.adiante.filter((a) => a.datas.length || a.campanhas.length) : [];
  const lista = (xs: typeof z.mes) => xs.map((x) => <div key={x.dia + x.nome} style={{ marginTop: 3 }}>• <b>{x.dia}</b> {x.nome}{x.dica ? <span className="muted"> · {x.dica}</span> : null}</div>);
  if (!z.mes.length && !adiante.length) return null;
  return (
    <div className="alt-ask sazonal-lembrete">
      {!!z.mes.length && <><b>📆 Datas de {nomeMes(p.ref_month)} ({NOME_PAIS[z.pais] ?? z.pais}):</b>{lista(z.mes)}</>}
      {!!adiante.length && (
        <div style={{ marginTop: z.mes.length ? 10 : 0 }}>
          <b>🎬 Já inclua roteiros para gravar agora e sair nos próximos meses</b> (a gente grava sempre adiantado, para ter fôlego e a campanha pronta com antecedência):
          {adiante.map((a) => (
            <div key={a.ref} style={{ marginTop: 6 }}>
              <b>{nomeMes(a.ref)}:</b>
              {lista(a.datas)}
              {a.campanhas.map((t, i) => <div key={i} style={{ marginTop: 3, whiteSpace: 'pre-wrap' }}>• <b>Campanha do cliente:</b> {t}</div>)}
            </div>
          ))}
        </div>
      )}
      <div style={{ marginTop: 8 }}><mark>✨ Isto é uma sugestão da inteligência artificial. Use a sua criatividade!</mark></div>
    </div>
  );
}

function DueStatus({ p, today }: { p: PedidoRoteiro; today: string }) {
  const late = !!p.due_date && p.due_date < today;
  const hoje = p.due_date === today;
  return <span className={`status ${late ? 'atraso' : 'ajustes'}`}>{late ? `Atrasado · era ${dayLabel(p.due_date)}` : hoje ? 'Prazo hoje' : p.due_date ? `Prazo ${dayLabel(p.due_date)}` : 'Sem prazo'}</span>;
}

function EscreverCard({ p, today, meId, design, ligadas = [], writers = [] }: { p: PedidoRoteiro; today: string; meId?: string; design?: DesignData; ligadas?: DesignPedido[]; writers?: Writer[] }) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const t = TIPOS[tipoOf(p.tipo)];
  const doing = p.status === 'fazendo';
  const [open, setOpen] = useState(false);
  // textos antigos escritos no Aprova continuam; o novo vai só pelo link do Doc
  const itens = p.itens ?? [];
  const [doc, setDoc] = useState(p.doc_url ?? '');
  const [note, setNote] = useState(p.entrega_note ?? '');
  const [busy, setBusy] = useState(false);
  // calendário (a partir de fev/2027): escreveu as legendas? Se não, a legenda vai para a Duda
  const pergunta = perguntaLegenda(p);
  const [legendas0, setLegendas0] = useState<'' | 'sim' | 'nao'>('');
  // direcionamento de stories: só o link do Google Doc
  const doc0 = soDoc(p.tipo);
  // depois de entregar: mandar para design e/ou para legenda (ao mesmo tempo; a legenda fica pronta antes da arte)
  const [envio, setEnvio] = useState<'' | 'design' | 'legenda'>('');
  const legendas = (design?.legendas ?? []).filter((x) => x.origem_id === p.id && x.status !== 'cancelado');
  const prazoLegenda = legendas.map((x) => x.due_date).filter((x): x is string => !!x).sort().pop() ?? null;
  const prazoArte = ligadas.map((x) => x.due_date).filter((x): x is string => !!x).sort()[0] ?? null;
  // texto entregue com link do Doc: pode ir para a designer
  const podeDesign = !!design && !doing && !!p.doc_url && !!p.client_id && (p.profile_id === meId || design.reviewer);
  const backTo = p.peer ? p.created_by_name || 'quem pediu' : 'a revisão da Kim ou do João';

  async function save(deliver: boolean) {
    setBusy(true);
    const r = await savePedido({ id: p.id, itens, docUrl: doc, note, deliver, semLegenda: deliver && pergunta && legendas0 === 'nao' });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(deliver ? (roteiroAutonomo(p) && !p.peer ? 'Roteiro entregue. Agora envie para o cliente.' : `Entregue para ${backTo}${pergunta && legendas0 === 'nao' ? '. As legendas foram para a Duda' : ''}`) : 'Rascunho salvo');
    if (r.warning) toast(r.warning, 'err');
    if (deliver) setOpen(false);
    router.refresh();
    if (deliver) await avisoEnviarCliente(confirm, r.enviarCliente, r.entrega);
  }

  return (
    <section className={`card alt-card${doing || envio ? '' : ' quiet'}`}>
      <div className="alt-body">
        <div className="alt-head">
          <div style={{ minWidth: 0 }}>
            <div className="alt-title">{pedidoTitle(p)}</div>
            <div className="small muted">{t.label} · {p.fixo_id ? 'demanda fixa do contrato' : `pedido por ${p.created_by_name || 'Kim ou João'}`}</div>
          </div>
          {doing ? <DueStatus p={p} today={today} />
            : p.status === 'revisao' ? <span className="status alt-rev">{p.peer ? `Com ${p.created_by_name || 'quem pediu'}` : 'Em revisão'} · entregue {fmtDate(p.delivered_at)}</span>
            : <span className="status aprovado">{p.status === 'enviado' ? 'Enviado ao cliente' : 'Concluído'} · entregue {fmtDate(p.delivered_at)}</span>}
        </div>
        {roteiroAutonomo(p) && (
          <div className="alt-ask autonoma">
            <b>📤 Demanda autônoma:</b> quando terminar, você mesma envia o roteiro direto para {p.clients?.name ?? 'o cliente'} aprovar. Não precisa esperar a Kim ou o João. <b>Se não enviar para o cliente aprovar, a demanda não é considerada concluída.</b>
            {p.clients?.roteiro_entrega?.trim() && <div style={{ marginTop: 6, whiteSpace: 'pre-wrap' }}><b>Como entregar para {p.clients.name}:</b> <Linkify text={p.clients.roteiro_entrega} /></div>}
          </div>
        )}
        {doing && p.back_note && <div className="alt-back"><b>Ajuste pedido:</b> <Linkify text={p.back_note} /></div>}
        {doing && lerGrupo(p) && (
          <div className="alerta-grupo" role="alert"><b>⚠️ Atenção: leia o grupo com o cliente</b> antes de começar. Lá estão os pedidos, as datas e as novidades do cliente que precisam entrar.</div>
        )}
        {doing && p.plano && <LembretePlano p={p} />}
        {doing && <DatasSazonais p={p} />}
        {doing && tipoOf(p.tipo) === 'roteiro' && (
          <div className="alt-ask"><mark><b>📸 Peça as fotos também!</b> O óbvio precisa ser dito: não conte que o videomaker vai lembrar de tirar foto. Se você precisa de fotos específicas, escreva no roteiro quais são e anexe o link de referência.</mark></div>
        )}
        {doc0 && p.objetivo && <div className="alt-ask"><b>Objetivo:</b> {p.objetivo}</div>}
        {doc0 && (p.periodo_inicio || p.periodo_fim) && <div className="alt-ask"><b>Sequência:</b> {periodoLabel(p.periodo_inicio, p.periodo_fim)}</div>}
        {doc0 && p.links && <div className="alt-ask" style={{ whiteSpace: 'pre-wrap' }}><b>Material e links:</b> <Linkify text={p.links} /></div>}
        {materialEhLink(p.material) && <div className="alt-ask"><b>Material:</b> <Linkify text={p.material} /></div>}
        {p.briefing && <div className="alt-ask" style={{ whiteSpace: 'pre-wrap' }}><b>Briefing:</b> <Linkify text={p.briefing} /></div>}
        {!doing && p.doc_url && <div className="small"><a href={p.doc_url} target="_blank" rel="noopener noreferrer"><Icon name="link" /> Abrir documento</a></div>}
        {legendas.map((x) => (
          <div key={x.id} className="small muted">Legenda com <b>{x.assignee_name || 'a equipe'}</b>{x.due_date ? ` · prazo ${dayLabel(x.due_date)}` : ''} · {x.status === 'fazendo' ? 'escrevendo' : 'pronta'}</div>
        ))}
        {ligadas.map((d) => (
          <div key={d.id} className="small muted">Em design com <b>{d.designer_name || 'a designer'}</b> · {formatosLabel(d)}{d.due_date ? ` · prazo ${dayLabel(d.due_date)}` : ''}</div>
        ))}
        {podeDesign && !envio && (
          <div className="row">
            <button className="btn line" onClick={() => setEnvio('design')}><Icon name="image" />Enviar para design</button>
            {writers.some((w) => w.id !== meId) && <button className="btn line" onClick={() => setEnvio('legenda')}><Icon name="text" />Enviar para legenda</button>}
          </div>
        )}
        {podeDesign && envio && (
          <>
            <div className="rp-head"><b style={{ color: 'var(--ink)' }}>{envio === 'design' ? 'Enviar para design' : 'Enviar para legenda'}</b>
              <button className="btn sm ghost" onClick={() => setEnvio('')}><Icon name="x" />Fechar</button></div>
            {envio === 'design'
              ? <EnviarDesign pedidoId={p.id} clientName={p.clients?.name ?? 'Cliente'} docUrl={p.doc_url} designers={design!.designers} today={today} depoisDe={prazoLegenda} onDone={() => setEnvio('')} />
              : <EnviarLegenda origem={p} writers={writers} meId={meId ?? ''} today={today} antesDe={prazoArte} onDone={() => setEnvio('')} />}
          </>
        )}
        {doing && !open && (
          <div className="row"><button className="btn" onClick={() => setOpen(true)}><Icon name="send" />Entregar</button></div>
        )}
        {doing && open && (
          <>
            <div className="field" style={{ marginBottom: 0 }}><label>Link do documento (Google Docs)</label>
              <input className="input" type="url" value={doc} onChange={(e) => setDoc(e.target.value)} placeholder="https://docs.google.com/…" />
              <span className="hint">Escreva no Google Docs e cole o link aqui. No Aprova vai só o link.</span>
            </div>
            <div className="field" style={{ marginBottom: 0 }}><label>Recado para {p.peer ? p.created_by_name || 'quem pediu' : 'a revisão'} (opcional)</label>
              <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            {pergunta && (
              <div className="field" style={{ marginBottom: 0 }}><label>Você escreveu as legendas de todos os posts no documento?</label>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <button type="button" className={`btn sm${legendas0 === 'sim' ? '' : ' line'}`} onClick={() => setLegendas0('sim')}>Sim, todas estão escritas</button>
                  <button type="button" className={`btn sm${legendas0 === 'nao' ? '' : ' line'}`} onClick={() => setLegendas0('nao')}>Não, as legendas vão para a Duda</button>
                </div>
                <span className="hint">Se faltar legenda, o Aprova cria na hora a demanda de legendas para a Duda, no dia mais leve dela.</span>
              </div>
            )}
            <div className="row">
              <button className="btn" disabled={busy || !doc.trim() || (pergunta && !legendas0)} onClick={() => save(true)}><Icon name="send" />Marcar como entregue</button>
              <button className="btn ghost" onClick={() => setOpen(false)}>Fechar</button>
            </div>
            <p className="small muted" style={{ margin: 0 }}>Ao entregar, vai para {backTo}{p.peer ? '' : ' antes de chegar ao cliente'}, com aviso por e-mail.</p>
          </>
        )}
        {/* conversa com quem pediu */}
        {p.created_by && <Conversa kind="roteiro" id={p.id} label={`Bate-papo com ${(p.created_by_name || 'quem pediu').split(' ')[0]}`} />}
      </div>
    </section>
  );
}

/** O que a pessoa pediu para outra: acompanhar o prazo e, quando chegar, receber ou pedir ajuste. */
function PedidoFeitoCard({ p, today }: { p: PedidoRoteiro; today: string }) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const [back, setBack] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const chegou = p.status === 'revisao';
  // o que foi entregue aparece também depois de concluído (aberto pelo quadro ou pelas Concluídas)
  const entregue = chegou || pronto(p);
  const itens = filledItems(p.itens);

  async function run(fn: () => Promise<{ ok: true; warning?: string } | { ok: false; error: string }>, msg: string) {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(msg);
    if (r.warning) toast(r.warning, 'err');
    setBack(null);
    router.refresh();
  }
  async function cancel() {
    const ok = await confirm({ title: 'Cancelar este pedido?', text: `Sai das demandas de ${p.assignee_name || 'quem ia fazer'}.`, okLabel: 'Cancelar pedido', danger: true });
    if (ok) run(() => cancelPedido(p.id), 'Pedido cancelado');
  }
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); toast('Copiado'); } catch { toast('Não deu para copiar.', 'err'); }
  }

  return (
    <section className={`card alt-card${chegou ? '' : ' quiet'}`}>
      <div className="alt-body">
        <div className="alt-head">
          <div style={{ minWidth: 0 }}>
            <div className="alt-title">{pedidoTitle(p)}</div>
            <div className="small muted">{TIPOS[tipoOf(p.tipo)].label} · faz: <b>{p.assignee_name}</b></div>
          </div>
          {chegou ? <span className="status aprovado">Chegou {fmtDate(p.delivered_at)}</span>
            : pronto(p) ? <span className="status aprovado">{p.status === 'enviado' ? 'Enviado' : 'Concluído'}{p.done_at || p.delivered_at ? ` ${fmtDate(p.done_at ?? p.delivered_at)}` : ''}</span>
            : <DueStatus p={p} today={today} />}
        </div>
        {/* direcionamento que foi passado (pedido da Kim: quem pediu precisa ver o que mandou) */}
        {p.back_note && !entregue && <div className="alt-back"><b>Ajuste pedido:</b> <Linkify text={p.back_note} /></div>}
        {materialEhLink(p.material) && <div className="alt-ask"><b>Material:</b> <Linkify text={p.material} /></div>}
        {p.links && <div className="alt-ask" style={{ whiteSpace: 'pre-wrap' }}><b>Material e links:</b> <Linkify text={p.links} /></div>}
        {p.briefing && (entregue
          ? <details className="alt-ask"><summary style={{ cursor: 'pointer' }}><b>Direcionamento enviado</b></summary><div style={{ whiteSpace: 'pre-wrap', marginTop: 6 }}><Linkify text={p.briefing} /></div></details>
          : <div className="alt-ask" style={{ whiteSpace: 'pre-wrap' }}><b>Direcionamento:</b> <Linkify text={p.briefing} /></div>)}
        {entregue && p.entrega_note && <div className="alt-hand"><b>{p.assignee_name}:</b> {p.entrega_note}</div>}
        {entregue && p.doc_url && <div className="small"><a href={p.doc_url} target="_blank" rel="noopener noreferrer"><Icon name="link" /> Abrir documento</a></div>}
        {entregue && itens.map((it, i) => (
          <div key={i} className="rp-item">
            <div className="rp-head"><b style={{ color: 'var(--ink)' }}>{it.title || `${TIPOS[tipoOf(p.tipo)].item} ${i + 1}`}</b>
              <button className="btn sm ghost" onClick={() => copy(it.content)}><Icon name="copy" />Copiar</button></div>
            <div className="caption" style={{ whiteSpace: 'pre-wrap', fontSize: 14 }}>{it.content}</div>
          </div>
        ))}
        {back !== null && (
          <div className="field" style={{ marginBottom: 0 }}><label>O que precisa ajustar?</label>
            <TextoGrifo value={back} onChange={setBack} autoFocus />
          </div>
        )}
        <div className="row">
          {chegou && back === null && (
            <>
              <button className="btn" disabled={busy} onClick={() => run(() => concluirPedido({ id: p.id }), 'Conferido ✓')}><Icon name="check" />Conferido</button>
              <button className="btn line" disabled={busy} onClick={() => setBack('')}>Pedir ajuste</button>
            </>
          )}
          {back !== null && (
            <>
              <button className="btn" disabled={busy} onClick={() => run(() => sendBackPedido(p.id, back), `Voltou para ${p.assignee_name}`)}>Devolver para {p.assignee_name}</button>
              <button className="btn ghost" onClick={() => setBack(null)}>Voltar</button>
            </>
          )}
          {back === null && <EditarBtn kind="roteiro" id={p.id} />}
          {back === null && !pronto(p) && <button className="btn sm ghost" onClick={cancel}><Icon name="trash" />Cancelar pedido</button>}
        </div>
        <Conversa kind="roteiro" id={p.id} label={`Bate-papo com ${(p.assignee_name || 'quem faz').split(' ')[0]}`} />
      </div>
    </section>
  );
}
