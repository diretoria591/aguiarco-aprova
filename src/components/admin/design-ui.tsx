'use client';

import { avisoEnviarCliente } from '@/components/admin/enviar-cliente-aviso';
import { Linkify } from '@/components/linkify';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/icon';
import { useUI } from '@/components/ui';
import { UploadForm } from '@/components/admin/upload-form';
import { fmtDate } from '@/lib/format';
import { dayLabel, worksOn } from '@/lib/alteracoes';
import {
  DESIGN_STATUS, FOLGA_PUBLICACAO, FORMATOS, FORMATO_KEYS, defaultDesigner, designTitle, designerName, formatoOf, formatosLabel, isTight, suggestDesignDue,
  type DesignFormato, type DesignPedido, type Designer,
} from '@/lib/design';
import type { Client } from '@/lib/types';
import { CargaAviso, nextFreeDay, useCarga } from '@/components/admin/carga';
import { diaCheio } from '@/lib/carga';
import { Conversa } from '@/components/admin/conversa';
import { EditarBtn } from '@/components/admin/editar-demanda';
import { clienteCompleto, clientesParaEnvio, legendaDaArte } from '@/app/dashboard/design/actions';
import { Modal } from '@/components/ui';
import { approveDesign, enviarArteDireto, cancelDesign, createDesign, deliverDesign, designersParaPassar, linkDesignPost, passarDesign, sendBackDesign, startDesign } from '@/app/dashboard/design/actions';
import { TextoGrifo } from '@/components/texto-grifo';
import { writerName, type Writer } from '@/lib/pedidos-roteiro';

type Res = { ok: true; warning?: string } | { ok: false; error: string };

/**
 * Enviar para design: a partir de uma demanda de texto entregue (com o link do Google Doc).
 * O cliente e o link do Doc vão junto, sozinhos.
 */
export function EnviarDesign({ pedidoId = null, clientName = '', docUrl = '', clients = [], designers, today: hoje, onDone, depoisDe = null, video = null, writers = [] }: {
  /** sem pedidoId: pedido de arte direto (escolhe o cliente; link do texto opcional) */
  pedidoId?: string | null; clientName?: string; docUrl?: string; clients?: { id: string; name: string }[];
  designers: Designer[]; today: string; onDone?: () => void;
  /** prazo da legenda desse texto: a arte fica para depois */
  depoisDe?: string | null;
  /** edição de vídeo (ex.: Brenda): formato fixo "Edição de vídeo", com o cliente e o link do material já preenchidos */
  video?: { clientId: string | null; material: string; designerId?: string | null; nome?: string; obs?: string } | null;
  /** edição de vídeo: quem pode escrever a legenda automática (Carol, Duda…) */
  writers?: Writer[];
}) {
  // a sugestão de prazo começa depois da legenda (se já tem legenda pedida)
  const today = depoisDe && depoisDe > hoje ? depoisDe : hoje;
  const direto = !pedidoId;
  const [clientId, setClientId] = useState(video?.clientId ?? '');
  const [nomeDemanda, setNomeDemanda] = useState(video?.nome ?? '');
  const [doc, setDoc] = useState(video?.material ?? '');
  const router = useRouter();
  const { toast } = useUI();
  const first = (video?.designerId ? designers.find((d) => d.id === video.designerId) : null) ?? defaultDesigner(designers);
  const [who, setWho] = useState<string | null>(first?.id ?? null);
  const [formatos, setFormatos] = useState<DesignFormato[]>([video ? 'video' : 'feed']);
  const [publish, setPublish] = useState('');
  const [due, setDue] = useState(() => (first ? suggestDesignDue(first.days, today, null).due : ''));
  /** a pessoa mexeu no prazo: não sugere de novo por cima */
  const [touched, setTouched] = useState(false);
  const [refs, setRefs] = useState('');
  const [obs, setObs] = useState(video?.obs ?? '');
  const [busy, setBusy] = useState(false);
  const w = designers.find((d) => d.id === who) ?? null;
  // limite de demandas por dia de cada designer
  const carga = useCarga(designers.map((d) => d.id));
  const [urgente, setUrgente] = useState(false);
  const cheio = !!w && diaCheio(carga, w.id, due);
  // automático (edição de vídeo): quando o vídeo for entregue, a legenda vai sozinha para quem for escolhido
  const legPeople = video ? writers.filter((x) => x.id !== who) : [];
  const cargaLeg = useCarga(legPeople.map((x) => x.id));
  const [auto, setAuto] = useState(false);
  const [legWho, setLegWho] = useState<string | null>(null);
  const [legDue, setLegDue] = useState('');
  const [legUrgente, setLegUrgente] = useState(false);
  const lw = legPeople.find((x) => x.id === legWho) ?? null;
  const legCheio = auto && !!lw && diaCheio(cargaLeg, lw.id, legDue);
  function pickLeg(id: string) {
    setLegWho(id); setLegUrgente(false);
    const x = legPeople.find((y) => y.id === id);
    if (x) setLegDue(nextFreeDay(cargaLeg, x.id, x.days, due || today));
  }

  function suggest(d: Designer | null, pub: string) {
    setUrgente(false);
    if (d && !touched) setDue(suggestDesignDue(d.days, today, pub || null, (x) => diaCheio(carga, d.id, x)).due);
  }
  // a carga chega depois de abrir: refaz a sugestão (se a pessoa ainda não mexeu no prazo)
  useEffect(() => {
    if (w && !touched) setDue(suggestDesignDue(w.days, today, publish || null, (x) => diaCheio(carga, w.id, x)).due);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carga]);
  async function submit() {
    if (direto && !clientId) return toast('Escolha o cliente.', 'err');
    if (!who) return toast('Escolha a designer.', 'err');
    if (!publish) return toast('Escolha a data de publicação.', 'err');
    if (!due) return toast('Escolha o prazo.', 'err');
    if (due > publish) return toast('O prazo da arte fica depois da publicação.', 'err');
    if (depoisDe && due <= depoisDe) return toast(`O prazo da arte precisa ser depois do prazo da legenda (${dayLabel(depoisDe)}).`, 'err');
    if (cheio && !urgente) return toast(`${w ? designerName(w) : 'A designer'} já está com o dia cheio. Escolha outro dia ou marque “Muito urgente”.`, 'err');
    if (auto) {
      if (!lw) return toast('Escolha quem escreve a legenda.', 'err');
      if (!legDue) return toast('Escolha o prazo da legenda.', 'err');
      if (legDue <= due) return toast(`O prazo da legenda precisa ser depois do prazo da edição (${dayLabel(due)}).`, 'err');
      if (legDue > publish) return toast('O prazo da legenda fica depois da publicação.', 'err');
      if (legCheio && !legUrgente) return toast(`${writerName(lw)} já está com o dia cheio. Escolha outro dia ou marque “Muito urgente”.`, 'err');
    }
    setBusy(true);
    const r = await createDesign({ nome: nomeDemanda, pedidoId, clientId: direto ? clientId : null, docUrl: direto ? doc : undefined, profileId: who, formatos, publishDate: publish, due, referencias: refs, observacoes: obs, urgente,
      legenda: auto && lw ? { profileId: lw.id, due: legDue, urgente: legUrgente } : null });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(`Enviado para ${w ? designerName(w) : 'a designer'} · prazo ${dayLabel(due)}${auto && lw ? ` · legenda automática com ${writerName(lw)}` : ''}`);
    if (r.warning) toast(r.warning, 'err');
    router.refresh();
    onDone?.();
  }

  if (!designers.length) {
    return <div className="card empty"><p style={{ margin: 0 }}>Ninguém está marcado como “faz artes”. Marque a pessoa na aba Equipe.</p></div>;
  }
  return (
    <div className="card rt-pad">
      <div className="field"><label>Nome da demanda <span className="muted small">(opcional, para achar fácil)</span></label>
        <input className="input" value={nomeDemanda} maxLength={120} onChange={(e) => setNomeDemanda(e.target.value)} placeholder="Ex.: Recesso de fim de ano" />
      </div>
      {direto ? (
        <div className="row2">
          <div className="field"><label>Cliente</label>
            <select className="input" value={clientId} onChange={(e) => setClientId(e.target.value)}>
              <option value="">Escolha…</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="field"><label>{video ? 'Link do vídeo bruto ou do documento' : 'Link do texto (opcional)'}</label>
            <input className="input" type="url" value={doc} onChange={(e) => setDoc(e.target.value)} placeholder={video ? 'https://drive.google.com/…' : 'https://docs.google.com/…'} />
          </div>
        </div>
      ) : (
        <div className="alt-ask" style={{ marginBottom: 14 }}>
          <b>Vai junto:</b> {clientName} · <a href={docUrl} target="_blank" rel="noopener noreferrer"><Icon name="link" /> Google Doc</a>
          {depoisDe ? <> · a legenda fica pronta <b>{dayLabel(depoisDe)}</b>, então a arte vem depois</> : null}
        </div>
      )}
      <div className="field"><label>Designer</label>
        <div className="alt-people">
          {designers.map((x) => (
            <button key={x.id} type="button" className={`person${who === x.id ? ' on' : ''}`} onClick={() => { setWho(x.id); suggest(x, publish); }}>
              <b>{designerName(x)}</b><span>{x.hours || 'entrega nos dias marcados'}</span>
            </button>
          ))}
        </div>
      </div>
      {!video && <div className="field"><label>Formato da arte <span className="muted small">(pode marcar mais de um)</span></label>
        <div className="chips">
          {FORMATO_KEYS.filter((k) => k !== 'video').map((k) => {
            const on = formatos.includes(k);
            return (
              <button key={k} type="button" aria-pressed={on} className={`chip-opt${on ? ' on' : ''}`}
                onClick={() => setFormatos(on ? (formatos.length > 1 ? formatos.filter((x) => x !== k) : formatos) : FORMATO_KEYS.filter((x) => x === k || formatos.includes(x)))}>
                {on && <Icon name="check" />}{FORMATOS[k].label}
              </button>
            );
          })}
        </div>
      </div>}
      {video && (
        <div className="field"><label>O que entregar</label>
          <div className="chips">
            <button type="button" aria-pressed className="chip-opt on" disabled><Icon name="check" />{FORMATOS.video.label}</button>
            <button type="button" aria-pressed={formatos.includes('capa_reels')} className={`chip-opt${formatos.includes('capa_reels') ? ' on' : ''}`}
              onClick={() => setFormatos(formatos.includes('capa_reels') ? ['video'] : ['capa_reels', 'video'])}>
              {formatos.includes('capa_reels') && <Icon name="check" />}+ {FORMATOS.capa_reels.label}
            </button>
          </div>
        </div>
      )}
      <div className="row2">
        <div className="field"><label>Data de publicação</label>
          <input className="input" type="date" value={publish} min={today} onChange={(e) => { setPublish(e.target.value); suggest(w, e.target.value); }} />
        </div>
        <div className="field"><label>{video ? 'Prazo da edição' : 'Prazo da arte'}</label>
          <input className="input" type="date" value={due} min={today} max={publish || undefined} onChange={(e) => { setDue(e.target.value); setTouched(true); setUrgente(false); }} />
          {depoisDe && due && due <= depoisDe && <span className="hint" style={{ color: 'var(--late)' }}>Precisa ser depois do prazo da legenda ({dayLabel(depoisDe)}).</span>}
          {w && <CargaAviso who={designerName(w)} id={w.id} due={due} carga={carga} urgente={urgente} setUrgente={setUrgente}
            livre={due ? nextFreeDay(carga, w.id, w.days, due) : undefined} onLivre={() => { setDue(nextFreeDay(carga, w.id, w.days, due)); setTouched(true); }} />}
          {w && due && !worksOn(w.days, due) && <span className="hint" style={{ color: 'var(--late)' }}>{designerName(w)} não entrega nesse dia.</span>}
          {due && publish && isTight(due, publish) && <span className="hint" style={{ color: 'var(--late)' }}>Prazo apertado: sobram menos de {FOLGA_PUBLICACAO} dias úteis para conferir e o cliente aprovar.</span>}
          {due && <span className="hint">Sugerido pelos dias de entrega {w ? `de ${designerName(w)}` : 'da designer'}{publish ? `, ${FOLGA_PUBLICACAO} dias úteis antes da publicação` : ''}.</span>}
        </div>
      </div>
      <div className="field"><label>Referências (opcional)</label>
        <textarea className="textarea" rows={2} value={refs} onChange={(e) => setRefs(e.target.value)} placeholder="Links de referência, posts parecidos, paleta…" />
      </div>
      <div className="field"><label>Observações (opcional)</label>
        <textarea className="textarea" rows={2} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: usar as fotos novas da pasta de dezembro." />
      </div>
      {video && legPeople.length > 0 && (
        <div className="alt-ask" style={{ display: 'grid', gap: 10, marginBottom: 14 }}>
          <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer' }}>
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} style={{ marginTop: 3 }} />
            <span><b>Automático: legenda depois da edição</b><br />
              <span className="small muted">Quando {w ? designerName(w) : 'a pessoa'} entregar o vídeo, a legenda vai sozinha para quem você escolher, com o link do vídeo. A legenda volta para você e entra pronta no envio ao cliente.</span></span>
          </label>
          {auto && (
            <>
              <div className="field" style={{ margin: 0 }}><label>Quem escreve a legenda</label>
                <div className="alt-people">
                  {legPeople.map((x) => (
                    <button key={x.id} type="button" className={`person${legWho === x.id ? ' on' : ''}`} onClick={() => pickLeg(x.id)}>
                      <b>{writerName(x)}</b><span>{x.hours || 'entrega nos dias marcados'}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="field" style={{ margin: 0 }}><label>Prazo da legenda</label>
                <input className="input" type="date" value={legDue} min={due || today} max={publish || undefined} onChange={(e) => { setLegDue(e.target.value); setLegUrgente(false); }} />
                {legDue && due && legDue <= due && <span className="hint" style={{ color: 'var(--late)' }}>Precisa ser depois do prazo da edição ({dayLabel(due)}).</span>}
                {lw && <CargaAviso who={writerName(lw)} id={lw.id} due={legDue} carga={cargaLeg} urgente={legUrgente} setUrgente={setLegUrgente}
                  livre={legDue ? nextFreeDay(cargaLeg, lw.id, lw.days, legDue) : undefined} onLivre={() => setLegDue(nextFreeDay(cargaLeg, lw.id, lw.days, legDue))} />}
              </div>
            </>
          )}
        </div>
      )}
      <button className="btn" disabled={busy || (cheio && !urgente) || (!!depoisDe && !!due && due <= depoisDe)} onClick={submit}><Icon name="send" />{busy ? 'Enviando…' : `Enviar para ${w ? designerName(w) : 'design'}`}</button>
      <p className="small muted" style={{ margin: '8px 0 0' }}>{video ? `Cai como demanda de ${w ? designerName(w) : 'quem edita'}. Quando o vídeo ficar pronto, volta para você conferir e enviar para o cliente aprovar.` : 'Quando a arte ficar pronta, volta para você conferir e chega no seu e-mail.'}</p>
    </div>
  );
}

/** Selo de status/prazo da arte. */
export function DesignStatusTag({ d, today }: { d: DesignPedido; today: string }) {
  if (d.status === 'revisao') return <span className="status alt-rev">Revisão · entregue {fmtDate(d.delivered_at)}</span>;
  if (d.status === 'entregue') return <span className="status aprovado">{d.post_id ? 'Com o cliente' : d.passado_para ? 'Passada adiante' : 'Entregue'}</span>;
  if (d.status === 'cancelado') return <span className="status">Cancelado</span>;
  const late = !!d.due_date && d.due_date < today;
  const label = `${DESIGN_STATUS[d.status]} · ${late ? `atrasado, era ${dayLabel(d.due_date)}` : d.due_date === today ? 'prazo hoje' : d.due_date ? `prazo ${dayLabel(d.due_date)}` : 'sem prazo'}`;
  return <span className={`status ${late ? 'atraso' : 'ajustes'}`}>{label}</span>;
}

/**
 * Card de uma arte. A designer começa e entrega (com o link da arte); quem pediu, a Kim ou o João
 * conferem, pedem ajuste e enviam para o cliente aprovar pelo formulário atual de materiais.
 */
export function DesignCard({ d, today, meId, reviewer, client, showDesigner }: {
  d: DesignPedido; today: string; meId: string; reviewer: boolean; client?: Client | null; showDesigner?: boolean;
}) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const mine = d.profile_id === meId;
  const confer = d.created_by === meId || reviewer;
  const open = ['aguardando', 'fazendo'].includes(d.status);
  const [arte, setArte] = useState(d.arte_url ?? '');
  const [note, setNote] = useState(d.entrega_note ?? '');
  const [back, setBack] = useState<string | null>(null);
  const [passar, setPassar] = useState<{ profileId: string; due: string; note: string } | null>(null);
  const [equipe, setEquipe] = useState<{ id: string; nome: string }[] | null>(null);
  async function abrirPassar() {
    setPassar({ profileId: '', due: '', note: '' });
    if (!equipe) setEquipe((await designersParaPassar()).filter((w) => w.id !== d.profile_id));
  }
  /** envio ao cliente aberto (um post), com o cliente escolhido e a legenda que já veio pronta (se tiver) */
  const [upload, setUpload] = useState<{ caption: string; client: Client } | null>(null);
  /** antes de enviar: para qual cliente e como (scanner do calendário ou um post só) */
  const ehDoc = /docs\.google\.com\/document\//.test(d.doc_url ?? '');
  const [envio, setEnvio] = useState<{ clientId: string; modo: 'scanner' | 'post'; link: string } | null>(null);
  const [clientes, setClientes] = useState<{ id: string; name: string }[] | null>(null);
  async function abrirEscolha() {
    setEnvio({ clientId: d.client_id ?? client?.id ?? '', modo: ehDoc ? 'scanner' : 'post', link: ehDoc ? d.doc_url : '' });
    if (!clientes) setClientes(await clientesParaEnvio());
  }
  async function abrirEnvio(cli: Client) {
    setBusy(true);
    const leg = await legendaDaArte(d.id);
    setBusy(false);
    if (leg.pendente) {
      const ok = await confirm({ title: 'A legenda ainda não chegou', text: `${leg.pendente} ainda está escrevendo a legenda desta arte. Enviar para o cliente sem a legenda?`, okLabel: 'Enviar sem legenda' });
      if (!ok) return;
    }
    setUpload({ caption: leg.caption, client: cli });
  }
  /**
   * Confirma a escolha e segue para o scanner ou para o envio de um post.
   * A arte só vira "entregue" quando o material for criado de verdade (no envio ou no scanner):
   * se o envio travar ou for fechado, ela continua em revisão, com o botão de enviar.
   */
  async function seguirEnvio() {
    if (!envio?.clientId) return toast('Escolha o cliente.', 'err');
    if (envio.modo === 'scanner' && !/docs\.google\.com\/document\//.test(envio.link)) return toast('Cole o link do calendário no Google Docs (docs.google.com/document/…).', 'err');
    setBusy(true);
    if (envio.modo === 'scanner') {
      router.push(`/dashboard/clientes/${envio.clientId}/scanner?origem=arte&arte=${d.id}&doc=${encodeURIComponent(envio.link)}`);
      return;
    }
    const cli = await clienteCompleto(envio.clientId);
    setBusy(false);
    if (!cli) return toast('Cliente não encontrado.', 'err');
    setEnvio(null);
    await abrirEnvio(cli);
  }
  const [busy, setBusy] = useState(false);
  /** envio em um clique: a arte do Drive vira o post para o cliente aprovar (com recado opcional) */
  const doDrive = /drive\.google\.com\/(drive\/(u\/\d+\/)?folders\/|file\/d\/|open\?)/.test(d.arte_url ?? '');
  const [direto, setDireto] = useState<string | null>(null);
  async function enviarDireto() {
    setBusy(true);
    const r = await enviarArteDireto(d.id, direto ?? '');
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(`Enviado para ${d.clients?.name ?? 'o cliente'} aprovar ✓`);
    if (r.warning) toast(r.warning, 'err');
    setDireto(null);
    router.refresh();
  }
  /** conferiu e já envia: aprova sem recarregar (o card sairia da tela) e abre o envio para o cliente */
  const [aprovada, setAprovada] = useState(false);

  async function run(fn: () => Promise<Res>, msg: string) {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    if (!r.ok) { toast(r.error, 'err'); return false; }
    toast(msg);
    if (r.warning) toast(r.warning, 'err');
    setBack(null);
    router.refresh();
    await avisoEnviarCliente(confirm, (r as { enviarCliente?: string }).enviarCliente);
    return true;
  }
  async function cancel() {
    const ok = await confirm({ title: 'Cancelar esta arte?', text: `Sai da fila de ${d.designer_name || 'quem ia fazer'}.`, okLabel: 'Cancelar arte', danger: true });
    if (ok) run(() => cancelDesign(d.id), 'Arte cancelada');
  }

  return (
    <section className={`card alt-card${open || d.status === 'revisao' ? '' : ' quiet'}`}>
      <div className="alt-body">
        <div className="alt-head">
          <div style={{ minWidth: 0 }}>
            <div className="alt-title">{designTitle(d)}</div>
            <div className="small muted">
              {formatosLabel(d)}
              {showDesigner || !mine ? <> · faz: <b>{d.designer_name || 'sem designer'}</b></> : null}
              {d.created_by_name ? ` · pedido por ${d.created_by_name}` : ''}
              {d.origem ? ` · texto: ${d.origem}` : ''}
            </div>
          </div>
          <DesignStatusTag d={d} today={today} />
        </div>
        {open && d.back_note && <div className="alt-back"><b>Ajuste pedido:</b> <Linkify text={d.back_note} /></div>}
        {d.depois && d.status !== 'cancelado' && (
          <div className="alt-hand">{d.depois.legenda_id
            ? <>⚙️ <b>Automático:</b> a legenda já foi para <b>{d.depois.assignee_name}</b>. Não precisa pedir de novo.</>
            : <>⚙️ <b>Automático:</b> quando o vídeo for entregue, a legenda vai sozinha para <b>{d.depois.assignee_name}</b> (prazo {dayLabel(d.depois.due_date)}).</>}</div>
        )}
        <div className="row" style={{ gap: 14 }}>
          {d.doc_url && <a className="small" href={d.doc_url} target="_blank" rel="noopener noreferrer"><Icon name="link" /> Abrir o texto (Google Doc)</a>}
          {d.arte_url && <a className="small" href={d.arte_url} target="_blank" rel="noopener noreferrer"><Icon name="image" /> Abrir a arte</a>}
        </div>
        {d.referencias && <div className="alt-ask"><b>Referências:</b> <Linkify text={d.referencias} /></div>}
        {d.observacoes && <div className="alt-ask"><b>Observações:</b> <Linkify text={d.observacoes} /></div>}
        {!open && d.entrega_note && <div className="alt-hand"><b>{d.designer_name || 'Designer'}:</b> {d.entrega_note}</div>}

        {/* designer: começar e entregar com o link da arte */}
        {mine && open && (
          <>
            <div className="field" style={{ marginBottom: 0 }}><label>Link da arte (Canva ou Drive)</label>
              <input className="input" type="url" value={arte} onChange={(e) => setArte(e.target.value)} placeholder="https://www.canva.com/… ou https://drive.google.com/…" />
            </div>
            <div className="field" style={{ marginBottom: 0 }}><label>Recado para {d.created_by_name || 'quem pediu'} (opcional)</label>
              <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <div className="row">
              {d.status === 'aguardando' && <button className="btn line" disabled={busy} onClick={() => run(() => startDesign(d.id), 'Agora está em “fazendo”')}><Icon name="pen" />Começar</button>}
              <button className="btn" disabled={busy} onClick={() => run(() => deliverDesign({ id: d.id, arteUrl: arte, note, deliver: true }), `Entregue para ${d.created_by_name || 'conferência'}`)}><Icon name="send" />Entregar para conferência</button>
              <button className="btn line" disabled={busy} onClick={() => run(() => deliverDesign({ id: d.id, arteUrl: arte, note, deliver: false }), 'Link salvo')}>Salvar link</button>
            </div>
          </>
        )}

        {/* quem pediu (Renata), Kim ou João: conferir */}
        {confer && d.status === 'revisao' && !aprovada && back === null && !passar && (
          <div className="row">
            {doDrive && d.client_id && <button className="btn" disabled={busy || direto !== null} onClick={() => setDireto('')}><Icon name="send" />Enviar para o cliente</button>}
            <button className={doDrive && d.client_id ? 'btn line' : 'btn'} disabled={busy} onClick={abrirEscolha}><Icon name="upload" />{doDrive && d.client_id ? 'Enviar manualmente' : 'Arte ok e enviar para o cliente'}</button>
            <button className="btn line" disabled={busy} onClick={() => run(() => approveDesign(d.id), 'Arte entregue ✓')}><Icon name="check" />Arte ok, marcar como entregue</button>
            <button className="btn line" disabled={busy} onClick={() => setBack('')}>Pedir ajuste</button>
            <button className="btn line" disabled={busy} onClick={abrirPassar}><Icon name="users" />Passar para outra pessoa</button>
          </div>
        )}
        {passar && (
          <>
            <div className="alt-ask" style={{ display: 'grid', gap: 10 }}>
              <b>Passar para outra pessoa continuar</b>
              <span className="small muted">A entrega de {d.designer_name || 'quem fez'} fica concluída e a outra pessoa recebe a arte para continuar editando.</span>
              <div className="field" style={{ margin: 0 }}><label>Quem continua</label>
                <select className="input" value={passar.profileId} onChange={(e) => setPassar({ ...passar, profileId: e.target.value })}>
                  <option value="">{equipe ? (equipe.length ? 'Escolha' : 'Ninguém disponível') : 'Carregando…'}</option>
                  {(equipe ?? []).map((w) => <option key={w.id} value={w.id}>{w.nome}</option>)}
                </select>
              </div>
              <div className="field" style={{ margin: 0 }}><label>Prazo</label>
                <input className="input" type="date" value={passar.due} max={d.publish_date ?? undefined} onChange={(e) => setPassar({ ...passar, due: e.target.value })} />
              </div>
              <div className="field" style={{ margin: 0 }}><label>O que ela precisa fazer?</label>
                <textarea className="textarea" value={passar.note} onChange={(e) => setPassar({ ...passar, note: e.target.value })} placeholder="Ex.: trocar a foto e ajustar as cores" />
              </div>
            </div>
            <div className="row">
              <button className="btn" disabled={busy || !passar.profileId || !passar.due || !passar.note.trim()}
                onClick={async () => { if (await run(() => passarDesign({ id: d.id, ...passar }), `Foi para ${equipe?.find((w) => w.id === passar.profileId)?.nome ?? 'a pessoa'} continuar`)) setPassar(null); }}>
                <Icon name="send" />Passar para {equipe?.find((w) => w.id === passar.profileId)?.nome ?? 'a pessoa'}</button>
              <button className="btn ghost" onClick={() => setPassar(null)}>Voltar</button>
            </div>
          </>
        )}
        {back !== null && (
          <>
            <div className="field" style={{ marginBottom: 0 }}><label>O que precisa ajustar?</label>
              <TextoGrifo value={back} onChange={setBack} autoFocus />
            </div>
            <div className="row">
              <button className="btn" disabled={busy} onClick={() => run(() => sendBackDesign(d.id, back), `Voltou para ${d.designer_name || 'a designer'}`)}>Devolver para {d.designer_name || 'a designer'}</button>
              <button className="btn ghost" onClick={() => setBack(null)}>Voltar</button>
            </div>
          </>
        )}

        {/* arte entregue: segue para o cliente aprovar pelo fluxo atual de materiais */}
        {confer && (d.status === 'entregue' || aprovada) && !d.post_id && !d.passado_para && (
          <div className="row">
            {doDrive && d.client_id && <button className="btn" disabled={busy || direto !== null} onClick={() => setDireto('')}><Icon name="send" />Enviar para o cliente</button>}
            <button className={doDrive && d.client_id ? 'btn line' : 'btn'} disabled={busy} onClick={abrirEscolha}><Icon name="upload" />{doDrive && d.client_id ? 'Enviar manualmente' : 'Enviar para o cliente aprovar'}</button>
          </div>
        )}

        {direto !== null && (
          <div className="alt-ask" style={{ display: 'grid', gap: 10 }}>
            <b>Enviar para {d.clients?.name ?? 'o cliente'} aprovar</b>
            <span className="small muted">A arte do Drive vai direto para o link de aprovação{d.publish_date ? `, com publicação em ${fmtDate(d.publish_date)}` : ''}, com a legenda que já estiver pronta.</span>
            <div className="field" style={{ margin: 0 }}><label>Recado para o cliente (opcional)</label>
              <textarea className="textarea" value={direto} onChange={(e) => setDireto(e.target.value)} placeholder="Ex.: Fizemos esta segunda opção. Aprove a que preferir." />
            </div>
            <div className="row">
              <button className="btn" disabled={busy} onClick={enviarDireto}><Icon name="send" />{busy ? 'Enviando…' : 'Enviar agora'}</button>
              <button className="btn ghost" disabled={busy} onClick={() => setDireto(null)}>Voltar</button>
            </div>
          </div>
        )}

        {confer && (open || d.status === 'revisao') && back === null && !passar && (
          <div className="row">
            <EditarBtn kind="design" id={d.id} />
            <button className="btn sm ghost" onClick={cancel}><Icon name="trash" />Cancelar arte</button>
          </div>
        )}
        {/* conversa entre quem pediu e a designer */}
        <Conversa kind="design" id={d.id} label={mine ? `Falar com ${(d.created_by_name || 'quem pediu').split(' ')[0]}` : `Falar com ${(d.designer_name || 'a designer').split(' ')[0]}`} />
      </div>
      {envio && (
        <Modal title={<>Enviar para o cliente aprovar</>} onClose={() => { setEnvio(null); if (aprovada) router.refresh(); }}>
          <div className="field"><label htmlFor={`env-c-${d.id}`}>Qual cliente?</label>
            <select id={`env-c-${d.id}`} className="input" value={envio.clientId} onChange={(e) => setEnvio({ ...envio, clientId: e.target.value })}>
              <option value="">{clientes ? 'Escolha…' : 'Carregando…'}</option>
              {(clientes ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="field"><label>Como enviar?</label>
            <div className="chips">
              <button type="button" aria-pressed={envio.modo === 'scanner'} className={`chip-opt${envio.modo === 'scanner' ? ' on' : ''}`} onClick={() => setEnvio({ ...envio, modo: 'scanner', link: envio.link || (ehDoc ? d.doc_url : '') })}>
                Pelo scanner (calendário com várias artes)</button>
              <button type="button" aria-pressed={envio.modo === 'post'} className={`chip-opt${envio.modo === 'post' ? ' on' : ''}`} onClick={() => setEnvio({ ...envio, modo: 'post' })}>
                Um post só</button>
            </div>
          </div>
          {envio.modo === 'scanner' && (
            <div className="field"><label htmlFor={`env-l-${d.id}`}>Link do calendário (Google Docs)</label>
              <input id={`env-l-${d.id}`} className="input" type="url" value={envio.link} onChange={(e) => setEnvio({ ...envio, link: e.target.value })} placeholder="https://docs.google.com/document/…" />
              <span className="hint">O scanner lê o calendário, puxa as artes do Drive e cria os posts com data e legenda para o cliente aprovar.</span>
            </div>
          )}
          {envio.modo === 'post' && <p className="small muted" style={{ marginTop: 0 }}>Abre o envio de um material: você coloca os arquivos, a data de publicação e a legenda (se tiver).</p>}
          <div className="row" style={{ gap: 8 }}>
            <button className="btn" disabled={busy || !envio.clientId} onClick={seguirEnvio}><Icon name="send" />{busy ? 'Abrindo…' : 'Continuar'}</button>
            <button className="btn ghost" onClick={() => { setEnvio(null); if (aprovada) router.refresh(); }}>Cancelar</button>
          </div>
        </Modal>
      )}
      {upload && (
        <UploadForm
          client={upload.client}
          onClose={() => { setUpload(null); if (aprovada) router.refresh(); }}
          onDone={() => router.refresh()}
          preset={{
            title: `${formatosLabel(d)}${d.origem ? ` · ${d.origem.split(' · ').slice(1).join(' · ')}` : ''}`.slice(0, 200),
            format: FORMATOS[formatoOf(d.formato)].post,
            scheduled: d.publish_date,
            artUrl: d.arte_url,
            caption: upload.caption,
            onCreated: async (postId) => {
              // o material foi criado: agora sim a arte fica entregue e ligada ao post
              if (d.status === 'revisao' && !aprovada) {
                const r = await approveDesign(d.id);
                if (!r.ok) return toast(r.error, 'err');
                setAprovada(true);
              }
              const r = await linkDesignPost(d.id, postId);
              if (!r.ok) toast(r.error, 'err');
            },
          }}
        />
      )}
    </section>
  );
}
