'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useUI } from '@/components/ui';
import { addMonths, monthLabel } from '@/lib/format';
import { dayLabel, nextWorkday, worksOn } from '@/lib/alteracoes';
import { TIPOS, TIPO_KEYS, qtdTipo, writerName, type PedidoTipo, type Writer } from '@/lib/pedidos-roteiro';
import { createPedido } from '@/app/dashboard/roteiros/pedidos/actions';
import { CargaAviso, nextFreeDay, useCarga } from '@/components/admin/carga';
import { diaCheio } from '@/lib/carga';

export type PedirClient = { id: string; name: string };

/**
 * Pedir roteiro, copy, legenda ou texto para alguém da equipe, com prazo para receber.
 * Kim/João: passa pela revisão deles. As meninas: volta para quem pediu.
 */
export function PedirTexto({ writers, clients, today, month, meId, peer, onDone, tipos = TIPO_KEYS }: {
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
    setBusy(true);
    const r = await createPedido({
      tipo, clientId: clientId || null, profileId: who, quantidade: stories ? 1 : q, refMonth: doMes ? ref : null, due, briefing, material,
      ...(stories ? { objetivo, periodoInicio: ini, periodoFim: fim, links } : {}),
      urgente,
    });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(`Pedido enviado para ${w ? writerName(w) : 'a pessoa'} · prazo ${dayLabel(due)}`);
    if (r.warning) toast(r.warning, 'err');
    setClientId(''); setWho(null); setQ(1); setDue(''); setBriefing(''); setMaterial('');
    setObjetivo(''); setIni(''); setFim(''); setLinks(''); setUrgente(false);
    router.refresh();
    onDone?.();
  }

  if (!people.length) {
    return <div className="card empty"><p style={{ margin: 0 }}>Ninguém está marcado como “escreve roteiros e textos”. Marque a pessoa na aba Equipe.</p></div>;
  }
  return (
    <div className="card rt-pad">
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
          <input className="input" type="date" value={due} min={today} onChange={(e) => { setDue(e.target.value); setUrgente(false); }} />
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
      <button className="btn" disabled={busy || (cheio && !urgente)} onClick={submit}>{busy ? 'Enviando…' : `Pedir ${stories ? 'direcionamento de stories' : qtdTipo(q, tipo)}`}</button>
      <p className="small muted" style={{ margin: '8px 0 0' }}>
        {peer ? 'Quando ficar pronto, volta para você em Minhas demandas e chega no seu e-mail.' : 'Quando ficar pronto, aparece em “Para revisar” e você recebe um e-mail.'}
      </p>
    </div>
  );
}
