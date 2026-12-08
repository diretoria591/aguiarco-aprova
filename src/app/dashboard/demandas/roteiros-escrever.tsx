'use client';

import { Linkify } from '@/components/linkify';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/icon';
import { useUI } from '@/components/ui';
import { EnviarLegenda, PedirTexto, type PedirClient } from '@/components/admin/pedir-texto';
import { fmtDate } from '@/lib/format';
import { dayLabel } from '@/lib/alteracoes';
import { TIPOS, filledItems, materialEhLink, pedidoTitle, periodoLabel, soDoc, tipoOf, type PedidoRoteiro, type RoteiroItem, type Writer } from '@/lib/pedidos-roteiro';
import { DesignCard, DesignStatusTag, EnviarDesign } from '@/components/admin/design-ui';
import { DemandaCompacta } from '@/components/admin/demanda-compacta';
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
            <DemandaCompacta key={p.id} alvo={`roteiro:${p.id}`} cliente={p.clients?.name ?? 'Interno'} tipo={TIPOS[tipoOf(p.tipo)].label} titulo={semCliente(pedidoTitle(p))} cores={cores}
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
              status={p.status === 'revisao' ? <span className="status aprovado">Chegou</span> : <DueStatus p={p} today={today} />}>
              <PedidoFeitoCard p={p} today={today} />
            </DemandaCompacta>
          ))}</div>
        </section>
      )}
    </>
  );
}

const fill = (p: PedidoRoteiro): RoteiroItem[] => {
  const have = [...(p.itens ?? [])];
  while (have.length < p.quantidade) have.push({ title: '', content: '' });
  return have;
};

/** Título sem o nome do cliente (o cliente já aparece na bolinha colorida). */
export const semCliente = (t: string) => t.split(' · ').slice(1).join(' · ') || t;

/** Roteiro e calendário de conteúdo: antes de escrever, ler o grupo do cliente. */
const lerGrupo = (p: PedidoRoteiro) => tipoOf(p.tipo) === 'roteiro' || /calend[aá]rio/i.test(`${p.nome ?? ''} ${p.material ?? ''}`);

function DueStatus({ p, today }: { p: PedidoRoteiro; today: string }) {
  const late = !!p.due_date && p.due_date < today;
  const hoje = p.due_date === today;
  return <span className={`status ${late ? 'atraso' : 'ajustes'}`}>{late ? `Atrasado · era ${dayLabel(p.due_date)}` : hoje ? 'Prazo hoje' : p.due_date ? `Prazo ${dayLabel(p.due_date)}` : 'Sem prazo'}</span>;
}

function EscreverCard({ p, today, meId, design, ligadas = [], writers = [] }: { p: PedidoRoteiro; today: string; meId?: string; design?: DesignData; ligadas?: DesignPedido[]; writers?: Writer[] }) {
  const router = useRouter();
  const { toast } = useUI();
  const t = TIPOS[tipoOf(p.tipo)];
  const doing = p.status === 'fazendo';
  const [open, setOpen] = useState(false);
  const [itens, setItens] = useState<RoteiroItem[]>(() => fill(p));
  const [doc, setDoc] = useState(p.doc_url ?? '');
  const [note, setNote] = useState(p.entrega_note ?? '');
  const [busy, setBusy] = useState(false);
  const feitos = filledItems(itens).length;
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
  const set = (i: number, patch: Partial<RoteiroItem>) => setItens((all) => all.map((x, k) => (k === i ? { ...x, ...patch } : x)));

  async function save(deliver: boolean) {
    setBusy(true);
    const r = await savePedido({ id: p.id, itens, docUrl: doc, note, deliver });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(deliver ? `Entregue para ${backTo}` : 'Rascunho salvo');
    if (r.warning) toast(r.warning, 'err');
    if (deliver) setOpen(false);
    router.refresh();
  }

  return (
    <section className={`card alt-card${doing || envio ? '' : ' quiet'}`}>
      <div className="alt-body">
        <div className="alt-head">
          <div style={{ minWidth: 0 }}>
            <div className="alt-title">{pedidoTitle(p)}</div>
            <div className="small muted">{t.label} · {p.fixo_id ? 'demanda fixa do contrato' : `pedido por ${p.created_by_name || 'Kim ou João'}`}{doing && feitos && !doc0 ? ` · rascunho: ${feitos} de ${p.quantidade}` : ''}</div>
          </div>
          {doing ? <DueStatus p={p} today={today} />
            : p.status === 'revisao' ? <span className="status alt-rev">{p.peer ? `Com ${p.created_by_name || 'quem pediu'}` : 'Em revisão'} · entregue {fmtDate(p.delivered_at)}</span>
            : <span className="status aprovado">{p.status === 'enviado' ? 'Enviado ao cliente' : 'Concluído'} · entregue {fmtDate(p.delivered_at)}</span>}
        </div>
        {doing && p.back_note && <div className="alt-back"><b>Ajuste pedido:</b> {p.back_note}</div>}
        {doing && lerGrupo(p) && (
          <div className="alerta-grupo" role="alert"><b>⚠️ Atenção: leia o grupo com o cliente</b> antes de começar. Lá estão os pedidos, as datas e as novidades do cliente que precisam entrar.</div>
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
          <div className="row">
            {doc0
              ? <button className="btn" onClick={() => setOpen(true)}><Icon name="send" />Entregar</button>
              : <button className="btn" onClick={() => setOpen(true)}><Icon name="pen" />{feitos ? 'Continuar escrevendo' : 'Escrever agora'}</button>}
          </div>
        )}
        {doing && open && doc0 && (
          <>
            <div className="field" style={{ marginBottom: 0 }}><label>Link do Google Doc com o direcionamento</label>
              <input className="input" type="url" value={doc} onChange={(e) => setDoc(e.target.value)} placeholder="https://docs.google.com/…" />
            </div>
            <div className="field" style={{ marginBottom: 0 }}><label>Recado para {p.peer ? p.created_by_name || 'quem pediu' : 'a revisão'} (opcional)</label>
              <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <div className="row">
              <button className="btn" disabled={busy || !doc.trim()} onClick={() => save(true)}><Icon name="send" />Marcar como entregue</button>
              <button className="btn ghost" onClick={() => setOpen(false)}>Fechar</button>
            </div>
            <p className="small muted" style={{ margin: 0 }}>O direcionamento fica no Google Doc. Ao entregar, vai para {backTo}{p.peer ? '' : ' antes de chegar ao cliente'}, com aviso por e-mail.</p>
          </>
        )}
        {doing && open && !doc0 && (
          <>
            {itens.map((it, i) => (
              <div key={i} className="rp-item">
                <div className="rp-head">
                  <span>{t.item} {i + 1}</span>
                  {itens.length > 1 && i >= p.quantidade && <button className="btn sm ghost" onClick={() => setItens((all) => all.filter((_, k) => k !== i))}><Icon name="trash" /></button>}
                </div>
                <input className="input" value={it.title} maxLength={200} onChange={(e) => set(i, { title: e.target.value })}
                  placeholder={p.tipo === 'roteiro' ? 'Título (ex.: 3 cuidados depois do procedimento)' : 'Título ou para qual post'} />
                <textarea className="textarea" rows={7} value={it.content} onChange={(e) => set(i, { content: e.target.value })} placeholder={t.hint} />
              </div>
            ))}
            <div className="row"><button className="btn sm line" onClick={() => setItens((all) => [...all, { title: '', content: '' }])}><Icon name="plus" />Mais um</button></div>
            <div className="field" style={{ marginBottom: 0 }}><label>Ou cole o link do documento (Google Docs)</label>
              <input className="input" type="url" value={doc} onChange={(e) => setDoc(e.target.value)} placeholder="https://docs.google.com/…" />
            </div>
            <div className="field" style={{ marginBottom: 0 }}><label>Recado para {p.peer ? p.created_by_name || 'quem pediu' : 'a revisão'} (opcional)</label>
              <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <div className="row">
              <button className="btn" disabled={busy} onClick={() => save(true)}><Icon name="send" />Entregar</button>
              <button className="btn line" disabled={busy} onClick={() => save(false)}>Salvar rascunho</button>
              <button className="btn ghost" onClick={() => setOpen(false)}>Fechar</button>
            </div>
            <p className="small muted" style={{ margin: 0 }}>Ao entregar, vai para {backTo}{p.peer ? '' : ' antes de chegar ao cliente'}, com aviso por e-mail.</p>
          </>
        )}
        {/* conversa com quem pediu */}
        {p.created_by && <Conversa kind="roteiro" id={p.id} label={`Falar com ${(p.created_by_name || 'quem pediu').split(' ')[0]}`} />}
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
          {chegou ? <span className="status aprovado">Chegou {fmtDate(p.delivered_at)}</span> : <DueStatus p={p} today={today} />}
        </div>
        {chegou && p.entrega_note && <div className="alt-hand"><b>{p.assignee_name}:</b> {p.entrega_note}</div>}
        {chegou && p.doc_url && <div className="small"><a href={p.doc_url} target="_blank" rel="noopener noreferrer"><Icon name="link" /> Abrir documento</a></div>}
        {chegou && itens.map((it, i) => (
          <div key={i} className="rp-item">
            <div className="rp-head"><b style={{ color: 'var(--ink)' }}>{it.title || `${TIPOS[tipoOf(p.tipo)].item} ${i + 1}`}</b>
              <button className="btn sm ghost" onClick={() => copy(it.content)}><Icon name="copy" />Copiar</button></div>
            <div className="caption" style={{ whiteSpace: 'pre-wrap', fontSize: 14 }}>{it.content}</div>
          </div>
        ))}
        {back !== null && (
          <div className="field" style={{ marginBottom: 0 }}><label>O que precisa ajustar?</label>
            <textarea className="textarea" value={back} onChange={(e) => setBack(e.target.value)} autoFocus />
          </div>
        )}
        <div className="row">
          {chegou && back === null && (
            <>
              <button className="btn" disabled={busy} onClick={() => run(() => concluirPedido({ id: p.id }), 'Recebido ✓')}><Icon name="check" />Recebido</button>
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
          {back === null && <button className="btn sm ghost" onClick={cancel}><Icon name="trash" />Cancelar pedido</button>}
        </div>
        <Conversa kind="roteiro" id={p.id} label={`Falar com ${(p.assignee_name || 'quem faz').split(' ')[0]}`} />
      </div>
    </section>
  );
}
