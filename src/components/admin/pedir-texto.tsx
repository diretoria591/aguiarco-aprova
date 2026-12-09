'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useUI } from '@/components/ui';
import { addMonths, monthLabel } from '@/lib/format';
import { addDays, dayLabel, nextWorkday, worksOn } from '@/lib/alteracoes';
import { TIPOS, TIPO_KEYS, qtdTipo, writerName, type PedidoRoteiro, type PedidoTipo, type Writer } from '@/lib/pedidos-roteiro';
import { createPedido } from '@/app/dashboard/roteiros/pedidos/actions';
import { CargaAviso, nextFreeDay, useCarga } from '@/components/admin/carga';
import { diaCheio, type Carga } from '@/lib/carga';
import { Icon } from '@/components/icon';
import { FORMATOS, FORMATO_KEYS, defaultDesigner, designerName, suggestDesignDue, type DesignFormato, type Designer } from '@/lib/design';

export type PedirClient = { id: string; name: string };

/**
 * Pedir roteiro, copy, legenda ou texto para alguém da equipe, com prazo para receber.
 * Kim/João: passa pela revisão deles. As meninas: volta para quem pediu.
 */
export function PedirTexto({ writers, clients, today, month, meId, peer, onDone, tipos = TIPO_KEYS, designers = [] }: {
  /** esteira: com designers, aparece "Alguém mais entrega depois?" (copy e texto vão para a arte) */
  designers?: Designer[];
  writers: Writer[]; clients: PedirClient[]; today: string; month: string; meId: string; peer: boolean; onDone?: () => void;
  /** tipos que aparecem para escolher (o primeiro vem marcado); um só = sem a escolha */
  tipos?: PedidoTipo[];
}) {
  const router = useRouter();
  const { toast } = useUI();
  const people = writers.filter((w) => w.id !== meId);
  const months = [0, 1, 2].map((k) => addMonths(month, k));
  const [tipo, setTipo] = useState<PedidoTipo>(tipos[0] ?? 'roteiro');
  const [clientId, setClientId] = useState('');
  const [nomeDemanda, setNomeDemanda] = useState('');
  const [who, setWho] = useState<string | null>(null);
  const [q, setQ] = useState(1);
  const [ref, setRef] = useState(addMonths(month, 1));
  const [due, setDue] = useState('');
  const [material, setMaterial] = useState('');
  const [briefing, setBriefing] = useState('');
  // direcionamento de stories
  const [objetivo, setObjetivo] = useState('');
  const [ini, setIni] = useState('');
  const [fim, setFim] = useState('');
  const [links, setLinks] = useState('');
  const [busy, setBusy] = useState(false);
  const stories = tipo === 'stories';
  // roteiro e stories são sempre de um cliente e de um mês
  const doMes = tipo === 'roteiro' || stories;
  const w = people.find((x) => x.id === who) ?? null;
  // limite de demandas por dia de cada pessoa
  const carga = useCarga(people.map((x) => x.id));
  const [urgente, setUrgente] = useState(false);
  const cheio = !!w && diaCheio(carga, w.id, due);
  // esteira: depois do texto, a arte (vai sozinha para a designer quando o texto for entregue)
  const esteiraOk = designers.length > 0 && (tipo === 'copy' || tipo === 'texto');
  const [depois, setDepois] = useState(false);
  const [desId, setDesId] = useState<string | null>(defaultDesigner(designers)?.id ?? null);
  const [formatos, setFormatos] = useState<DesignFormato[]>(['feed']);
  const [publish, setPublish] = useState('');
  const [desDue, setDesDue] = useState('');
  const [desObs, setDesObs] = useState('');
  const [desUrg, setDesUrg] = useState(false);
  const des = designers.find((d) => d.id === desId) ?? null;
  const cargaDes = useCarga(designers.map((d) => d.id));
  const desCheio = !!des && diaCheio(cargaDes, des.id, desDue);
  const comEsteira = esteiraOk && depois;
  /** prazo sugerido da arte: depois do prazo do texto, com folga antes da publicação */
  function sugerirArte(d: Designer | null, pub: string, textoDue: string) {
    setDesUrg(false);
    if (!d || !textoDue) return;
    setDesDue(suggestDesignDue(d.days, textoDue, pub || null, (x) => diaCheio(cargaDes, d.id, x)).due);
  }

  function pick(id: string) {
    setWho(id);
    const x = people.find((y) => y.id === id);
    // sugestão de prazo: roteiro em 3 dias de entrega da pessoa; copy/legenda/texto no próximo dia de entrega
    if (x && !due) {
      let d = today; for (let i = 0; i < (tipo === 'roteiro' ? 3 : 1); i++) d = nextWorkday(x.days, d);
      // pula os dias em que a pessoa já está no limite
      if (diaCheio(carga, x.id, d)) d = nextFreeDay(carga, x.id, x.days, d);
      setDue(d);
    }
    setUrgente(false);
  }
  async function submit() {
    if (doMes && !clientId) return toast('Escolha o cliente.', 'err');
    if (stories && !objetivo.trim()) return toast('Escreva o objetivo da sequência.', 'err');
    if (stories && (!ini || !fim)) return toast('Escolha o período da sequência (data inicial e final).', 'err');
    if (stories && fim < ini) return toast('A data final do período vem antes da inicial.', 'err');
    if (!who) return toast('Escolha quem faz.', 'err');
    if (!due) return toast('Escolha o prazo para receber.', 'err');
    if (stories && w && !worksOn(w.days, due)) return toast(`${writerName(w)} não entrega nesse dia. Escolha outro prazo.`, 'err');
    if (cheio && !urgente) return toast(`${w ? writerName(w) : 'A pessoa'} já está com o dia cheio. Escolha outro dia ou marque “Muito urgente”.`, 'err');
    if (comEsteira) {
      if (!clientId) return toast('Para seguir para design, escolha o cliente.', 'err');
      if (!des) return toast('Escolha a designer que entrega depois.', 'err');
      if (!publish) return toast('Escolha a data de publicação da arte.', 'err');
      if (!desDue) return toast('Escolha o prazo da arte.', 'err');
      if (desDue <= due) return toast(`O prazo da arte precisa ser depois do prazo do texto (${dayLabel(due)}).`, 'err');
      if (desDue > publish) return toast('O prazo da arte fica depois da publicação.', 'err');
      if (desCheio && !desUrg) return toast(`${designerName(des)} já está com o dia cheio. Escolha outro dia ou marque “Muito urgente”.`, 'err');
    }
    setBusy(true);
    const r = await createPedido({ nome: nomeDemanda,
      tipo, clientId: clientId || null, profileId: who, quantidade: stories ? 1 : q, refMonth: doMes ? ref : null, due, briefing, material,
      ...(stories ? { objetivo, periodoInicio: ini, periodoFim: fim, links } : {}),
      urgente,
      depois: comEsteira && des ? { profileId: des.id, formatos, publishDate: publish, due: desDue, observacoes: desObs, urgente: desUrg } : null,
    });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(`Pedido enviado para ${w ? writerName(w) : 'a pessoa'} · prazo ${dayLabel(due)}${comEsteira && des ? ` · depois vai para ${designerName(des)}` : ''}`);
    if (r.warning) toast(r.warning, 'err');
    setClientId(''); setWho(null); setQ(1); setDue(''); setBriefing(''); setMaterial('');
    setObjetivo(''); setIni(''); setFim(''); setLinks(''); setUrgente(false);
    setDepois(false); setPublish(''); setDesDue(''); setDesObs(''); setDesUrg(false);
    router.refresh();
    onDone?.();
  }

  if (!people.length) {
    return <div className="card empty"><p style={{ margin: 0 }}>Ninguém está marcado como “escreve roteiros e textos”. Marque a pessoa na aba Equipe.</p></div>;
  }
  return (
    <div className="card rt-pad">
      <div className="field"><label>Nome da demanda <span className="muted small">(opcional, para achar fácil)</span></label>
        <input className="input" value={nomeDemanda} maxLength={120} onChange={(e) => setNomeDemanda(e.target.value)} placeholder="Ex.: Recesso de fim de ano" />
      </div>
      {tipos.length > 1 && (
        <div className="field"><label>O que você precisa</label>
          <div className="chips">
            {tipos.map((k) => (
              <button key={k} type="button" className={`chip-opt${tipo === k ? ' on' : ''}`} onClick={() => setTipo(k)}>{TIPOS[k].label}</button>
            ))}
          </div>
        </div>
      )}
      <div className="row2">
        <div className="field"><label>Cliente{doMes ? '' : ' (opcional)'}</label>
          <select className="input" value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">{doMes ? 'Escolha…' : 'Sem cliente / interno'}</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        {doMes ? (
          <div className="field"><label>{stories ? 'Mês de referência' : 'Roteiros de (mês em que vão ao ar)'}</label>
            <select className="input" value={ref} onChange={(e) => setRef(e.target.value)}>
              {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </select>
          </div>
        ) : (
          <div className="field"><label>Para qual material (opcional)</label>
            <input className="input" value={material} maxLength={200} onChange={(e) => setMaterial(e.target.value)} placeholder="Ex.: carrossel de Natal, anúncio de dezembro" />
          </div>
        )}
      </div>
      {stories && (
        <>
          <div className="field"><label>Objetivo</label>
            <input className="input" value={objetivo} maxLength={1000} onChange={(e) => setObjetivo(e.target.value)} placeholder="Ex.: gerar vendas da parceria com a loja X" />
          </div>
          <div className="row2">
            <div className="field"><label>Sequência começa em</label>
              <input className="input" type="date" value={ini} onChange={(e) => { setIni(e.target.value); if (fim && e.target.value > fim) setFim(e.target.value); }} />
            </div>
            <div className="field"><label>Sequência termina em</label>
              <input className="input" type="date" value={fim} min={ini || undefined} onChange={(e) => setFim(e.target.value)} />
            </div>
          </div>
          <div className="field"><label>Material e links</label>
            <textarea className="textarea" rows={3} value={links} onChange={(e) => setLinks(e.target.value)} placeholder="Cole os links (Drive, site da parceria, referências) e o que já existe de material." />
          </div>
        </>
      )}
      <div className="field"><label>Quem faz</label>
        <div className="alt-people">
          {people.map((x) => (
            <button key={x.id} type="button" className={`person${who === x.id ? ' on' : ''}`} onClick={() => pick(x.id)}>
              <b>{writerName(x)}</b><span>{x.hours || 'entrega nos dias marcados'}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="row2">
        {!stories && (
          <div className="field"><label>Quantos</label>
            <input className="input" type="number" min={1} max={60} value={q} onChange={(e) => setQ(Math.max(1, Math.min(60, Number(e.target.value) || 1)))} />
          </div>
        )}
        <div className="field"><label>Prazo para você receber</label>
          <input className="input" type="date" value={due} min={today} onChange={(e) => { setDue(e.target.value); setUrgente(false); if (comEsteira) sugerirArte(des, publish, e.target.value); }} />
          {w && due && !worksOn(w.days, due) && <span className="hint" style={{ color: 'var(--late)' }}>{writerName(w)} não entrega nesse dia.</span>}
          {w && <CargaAviso who={writerName(w)} id={w.id} due={due} carga={carga} urgente={urgente} setUrgente={setUrgente}
            livre={due ? nextFreeDay(carga, w.id, w.days, due) : undefined} onLivre={() => setDue(nextFreeDay(carga, w.id, w.days, due))} />}
          {due && <span className="hint">Se passar de {dayLabel(due, true)} sem entrega, {peer ? 'aparece como atrasado para você' : 'você e o João recebem o aviso de atraso'}.</span>}
        </div>
      </div>
      <div className="field"><label>Briefing (tema, objetivo, referências, tom)</label>
        <textarea className="textarea" value={briefing} onChange={(e) => setBriefing(e.target.value)} placeholder={tipo === 'roteiro'
          ? 'Ex.: 2 vídeos sobre cuidados pós-procedimento e 1 de bastidores. Tom leve, até 40 segundos.'
          : stories ? 'Ex.: 5 dias de sequência, abrir com bastidores, cupom no último dia. Tom leve.'
          : 'Ex.: legenda do carrossel de Natal, tom acolhedor, CTA para agendar pelo WhatsApp.'} />
      </div>
      {esteiraOk && (
        <div className="field"><label>Alguém mais entrega depois?</label>
          <div className="chips" role="group" aria-label="Alguém mais entrega depois">
            <button type="button" className={`chip-opt${!depois ? ' on' : ''}`} onClick={() => setDepois(false)}>Não, só o texto</button>
            <button type="button" className={`chip-opt${depois ? ' on' : ''}`} onClick={() => { setDepois(true); sugerirArte(des, publish, due); }}><Icon name="image" />Sim, depois vai para design</button>
          </div>
          {depois && (
            <div className="alt-ask" style={{ marginTop: 10, display: 'grid', gap: 10 }}>
              <span className="small">Quando {w ? writerName(w) : 'a pessoa'} entregar o texto com o link do Google Doc, a arte vai <b>sozinha</b> para a designer, com o link. Quando ela entregar, volta para {peer ? 'você' : 'vocês'} conferir e mandar ao cliente.</span>
              <div className="alt-people">
                {designers.map((x) => (
                  <button key={x.id} type="button" className={`person${desId === x.id ? ' on' : ''}`} onClick={() => { setDesId(x.id); sugerirArte(x, publish, due); }}>
                    <b>{designerName(x)}</b><span>{x.hours || 'entrega nos dias marcados'}</span>
                  </button>
                ))}
              </div>
              <div className="chips" role="group" aria-label="Formato da arte">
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
              <div className="row2">
                <div className="field" style={{ margin: 0 }}><label>Data de publicação</label>
                  <input className="input" type="date" value={publish} min={due || today} onChange={(e) => { setPublish(e.target.value); sugerirArte(des, e.target.value, due); }} />
                </div>
                <div className="field" style={{ margin: 0 }}><label>Prazo da arte</label>
                  <input className="input" type="date" value={desDue} min={due || today} max={publish || undefined} onChange={(e) => { setDesDue(e.target.value); setDesUrg(false); }} />
                  {!due && <span className="hint">Escolha antes o prazo do texto.</span>}
                  {due && desDue && desDue <= due && <span className="hint" style={{ color: 'var(--late)' }}>Precisa ser depois do prazo do texto ({dayLabel(due)}).</span>}
                  {des && desDue && !worksOn(des.days, desDue) && <span className="hint" style={{ color: 'var(--late)' }}>{designerName(des)} não entrega nesse dia.</span>}
                  {des && <CargaAviso who={designerName(des)} id={des.id} due={desDue} carga={cargaDes} urgente={desUrg} setUrgente={setDesUrg}
                    livre={desDue ? nextFreeDay(cargaDes, des.id, des.days, desDue) : undefined} onLivre={() => setDesDue(nextFreeDay(cargaDes, des.id, des.days, desDue))} />}
                </div>
              </div>
              <textarea className="textarea" rows={2} value={desObs} maxLength={4000} onChange={(e) => setDesObs(e.target.value)} placeholder="Recado para a designer (opcional): referências, cores, o que destacar." aria-label="Recado para a designer" />
            </div>
          )}
        </div>
      )}
      <button className="btn" disabled={busy || (cheio && !urgente) || (comEsteira && desCheio && !desUrg)} onClick={submit}>{busy ? 'Enviando…' : `Pedir ${stories ? 'direcionamento de stories' : qtdTipo(q, tipo)}`}</button>
      <p className="small muted" style={{ margin: '8px 0 0' }}>
        {peer ? 'Quando ficar pronto, volta para você em Minhas demandas e chega no seu e-mail.' : 'Quando ficar pronto, aparece em “Para revisar” e você recebe um e-mail.'}
      </p>
    </div>
  );
}

/** Último dia de entrega da pessoa antes de `antes` (e depois de hoje) que não está cheio. */
function diaAntes(carga: Carga, w: Writer, today: string, antes: string) {
  let d = addDays(antes, -1);
  for (let i = 0; i < 40 && d > today; i++, d = addDays(d, -1)) if (worksOn(w.days, d) && !diaCheio(carga, w.id, d)) return d;
  return null;
}

/**
 * Enviar para legenda: a partir de um texto entregue (link do Google Doc), pedir a legenda para
 * outra pessoa (Carol, Eduarda…). Vai junto com o design, não antes: só o prazo da legenda
 * precisa ficar antes do prazo da arte.
 */
export function EnviarLegenda({ origem, writers, meId, today, antesDe, onDone }: {
  origem: PedidoRoteiro; writers: Writer[]; meId: string; today: string;
  /** prazo mais cedo das artes desse texto (a legenda precisa ficar pronta antes) */
  antesDe: string | null;
  onDone?: () => void;
}) {
  const router = useRouter();
  const { toast } = useUI();
  const people = writers.filter((x) => x.id !== meId);
  const carga = useCarga(people.map((x) => x.id));
  const [who, setWho] = useState<string | null>(null);
  const [due, setDue] = useState('');
  const [q, setQ] = useState(1);
  const [obs, setObs] = useState('');
  const [urgente, setUrgente] = useState(false);
  const [busy, setBusy] = useState(false);
  const w = people.find((x) => x.id === who) ?? null;
  const cheio = !!w && diaCheio(carga, w.id, due);
  const depoisDaArte = !!antesDe && !!due && due >= antesDe;

  function pick(id: string) {
    setWho(id); setUrgente(false);
    const x = people.find((y) => y.id === id);
    if (!x) return;
    // antes da arte (se já tem arte pedida); senão, o próximo dia livre da pessoa
    setDue((antesDe && diaAntes(carga, x, today, antesDe)) || nextFreeDay(carga, x.id, x.days, today));
  }
  async function submit() {
    if (!who) return toast('Escolha quem escreve a legenda.', 'err');
    if (!due) return toast('Escolha o prazo.', 'err');
    if (depoisDaArte) return toast(`A legenda precisa ficar pronta antes da arte (${dayLabel(antesDe)}).`, 'err');
    if (cheio && !urgente) return toast('O dia está cheio. Escolha outro dia ou marque “Muito urgente”.', 'err');
    setBusy(true);
    const r = await createPedido({
      tipo: 'legenda', clientId: origem.client_id, profileId: who, quantidade: q, refMonth: origem.ref_month, due,
      briefing: obs, material: origem.doc_url.slice(0, 200), origemId: origem.id, urgente,
    });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(`Legenda pedida para ${w ? writerName(w) : 'a pessoa'} · prazo ${dayLabel(due)}`);
    if (r.warning) toast(r.warning, 'err');
    router.refresh();
    onDone?.();
  }

  if (!people.length) return <div className="card empty"><p style={{ margin: 0 }}>Ninguém mais está marcado como “escreve roteiros e textos”.</p></div>;
  return (
    <div className="card rt-pad">
      <div className="alt-ask" style={{ marginBottom: 14 }}>
        <b>Vai junto:</b> {origem.clients?.name ?? 'Cliente'} · <a href={origem.doc_url} target="_blank" rel="noopener noreferrer">Google Doc</a>
        {antesDe ? <> · a arte é para <b>{dayLabel(antesDe)}</b>, então a legenda fica pronta antes</> : null}
      </div>
      <div className="field"><label>Quem escreve a legenda</label>
        <div className="alt-people">
          {people.map((x) => (
            <button key={x.id} type="button" className={`person${who === x.id ? ' on' : ''}`} onClick={() => pick(x.id)}>
              <b>{writerName(x)}{who === x.id ? ' ✓' : ''}</b><span>{x.hours || 'entrega nos dias marcados'}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="row2">
        <div className="field"><label>Quantas legendas</label>
          <input className="input" type="number" min={1} max={60} value={q} onChange={(e) => setQ(Math.max(1, Math.min(60, Number(e.target.value) || 1)))} />
        </div>
        <div className="field"><label>Prazo da legenda</label>
          <input className="input" type="date" value={due} min={today} max={antesDe ? addDays(antesDe, -1) : undefined} onChange={(e) => { setDue(e.target.value); setUrgente(false); }} />
          {depoisDaArte && <span className="hint" style={{ color: 'var(--late)' }}>Precisa ser antes do prazo da arte ({dayLabel(antesDe)}).</span>}
          {w && due && !worksOn(w.days, due) && <span className="hint" style={{ color: 'var(--late)' }}>{writerName(w)} não entrega nesse dia.</span>}
          {w && <CargaAviso who={writerName(w)} id={w.id} due={due} carga={carga} urgente={urgente} setUrgente={setUrgente}
            livre={due ? nextFreeDay(carga, w.id, w.days, due) : undefined} onLivre={() => setDue(nextFreeDay(carga, w.id, w.days, due))} />}
        </div>
      </div>
      <div className="field"><label>Como deve ser a copy (opcional)</label>
        <textarea className="textarea" rows={3} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: tom leve, CTA para agendar pelo WhatsApp, usar as hashtags da marca." />
      </div>
      <button className="btn" disabled={busy || depoisDaArte || (cheio && !urgente)} onClick={submit}><Icon name="send" />{busy ? 'Enviando…' : `Pedir legenda${w ? ` para ${writerName(w)}` : ''}`}</button>
      <p className="small muted" style={{ margin: '8px 0 0' }}>Quando ficar pronta, volta para você. Ao enviar a arte para o cliente, a legenda já entra junto.</p>
    </div>
  );
}
