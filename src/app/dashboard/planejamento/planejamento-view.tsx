'use client';

import { Linkify } from '@/components/linkify';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/icon';
import { useUI } from '@/components/ui';
import { CargaAviso, nextFreeDay, useCarga } from '@/components/admin/carga';
import { createClient } from '@/lib/supabase/client';
import { addMonths, fmtDate, monthLabel } from '@/lib/format';
import { dayLabel } from '@/lib/alteracoes';
import { diaCheio } from '@/lib/carga';
import { safePath, uploadFile } from '@/lib/upload';
import { writerName } from '@/lib/pedidos-roteiro';
import {
  agendaLink, colunaOf, dataApresentacao, planTitle, whatsappLink,
  type Estrategista, type PlanColuna, type Planejamento,
} from '@/lib/planejamento';
import { Conversa } from '@/components/admin/conversa';
import { EditarBtn } from '@/components/admin/editar-demanda';
import { cancelPlan, concludePlan, createPlan, deliverPlan, devolverPlan, resetApresentacao, setMeeting, setWhatsapp } from './actions';

type Res = { ok: true; warning?: string } | { ok: false; error: string };
type C = { id: string; name: string; strategist_id: string | null };

const COLS: { key: PlanColuna; label: string; color: string; empty: string }[] = [
  { key: 'fazer', label: 'A fazer', color: 'var(--fix)', empty: 'Nenhum planejamento para fazer.' },
  { key: 'apresentar', label: 'Apresentar ao cliente', color: 'var(--brown)', empty: 'Nada esperando apresentação.' },
  { key: 'concluido', label: 'Concluídos', color: 'var(--ok)', empty: 'Os concluídos aparecem aqui por 60 dias.' },
];

/** Atualiza a tela quando alguém mexe num planejamento. */
function PlanLive() {
  const router = useRouter();
  useEffect(() => {
    const supabase = createClient();
    let t: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => { if (t) clearTimeout(t); t = setTimeout(() => router.refresh(), 500); };
    const ch = supabase.channel('live-planejamento').on('postgres_changes', { event: '*', schema: 'public', table: 'planejamentos' }, refresh).subscribe();
    window.addEventListener('focus', refresh);
    return () => { window.removeEventListener('focus', refresh); if (t) clearTimeout(t); supabase.removeChannel(ch); };
  }, [router]);
  return null;
}

export function PlanejamentoView({ rows, reviewer, meId, estrategistas, clients, today, month, error }: {
  rows: Planejamento[]; reviewer: boolean; meId: string; estrategistas: Estrategista[]; clients: C[]; today: string; month: string; error: string | null;
}) {
  const [novo, setNovo] = useState(false);
  const [who, setWho] = useState('');
  const shown = rows.filter((p) => !who || p.profile_id === who);
  const by = (k: PlanColuna) => shown.filter((p) => colunaOf(p) === k).sort((a, b) =>
    k === 'concluido' ? (b.done_at ?? '').localeCompare(a.done_at ?? '')
      : (k === 'apresentar' ? dataApresentacao(a) ?? '0' : a.due_date ?? '9').localeCompare(k === 'apresentar' ? dataApresentacao(b) ?? '0' : b.due_date ?? '9'));
  return (
    <>
      <PlanLive />
      <div className="hello">
        <div><p className="eyebrow">Estratégia</p><h1>Planejamento <b>estratégico</b></h1></div>
        {reviewer && !novo && <button className="btn" onClick={() => setNovo(true)}><Icon name="plus" />Pedir planejamento</button>}
      </div>
      {error && <div className="card empty" style={{ marginBottom: 16 }}><p style={{ margin: 0 }}>Não foi possível carregar: {error}. Rode a migration <code>2026-11-30_planejamentos.sql</code> no Supabase.</p></div>}
      <p className="muted small" style={{ margin: '-14px 0 16px' }}>
        {reviewer ? 'Peça o planejamento para a estrategista. Ela entrega o link e apresenta ao cliente (reunião ou PDF pelo WhatsApp).'
          : 'O planejamento é uma apresentação no Canva (não Google Docs). Entregue o link do Canva e depois apresente ao cliente: marque a reunião (40 minutos) ou mande o PDF pelo WhatsApp.'}
      </p>
      {reviewer && novo && (
        <div className="rp-section">
          <div className="rp-head" style={{ marginBottom: 8 }}><h2 style={{ margin: 0, fontSize: 16, color: 'var(--ink)' }}>Pedir planejamento</h2>
            <button className="btn sm ghost" onClick={() => setNovo(false)}><Icon name="x" />Fechar</button></div>
          <NovoPlan estrategistas={estrategistas} clients={clients} today={today} month={month} onDone={() => setNovo(false)} />
        </div>
      )}
      {reviewer && estrategistas.length > 1 && (
        <div className="chips" style={{ marginBottom: 14 }}>
          <button type="button" className={`chip-opt${!who ? ' on' : ''}`} onClick={() => setWho('')}>Todas</button>
          {estrategistas.map((e) => <button key={e.id} type="button" className={`chip-opt${who === e.id ? ' on' : ''}`} onClick={() => setWho(e.id)}>{writerName(e)}</button>)}
        </div>
      )}
      <div className="plan-cols">
        {COLS.map((c) => {
          const list = by(c.key);
          return (
            <section key={c.key} className="plan-col">
              <h2><span className="dot" style={{ background: c.color }} />{c.label}<span className="n">{list.length}</span></h2>
              {!list.length && <div className="empty-col">{c.empty}</div>}
              <div className="alt-list">{list.map((p) => <PlanCard key={p.id} p={p} today={today} meId={meId} reviewer={reviewer} />)}</div>
            </section>
          );
        })}
      </div>
    </>
  );
}

/** Kim/João: cliente → estrategista do cliente (pode trocar) → mês → prazo (pula dia cheio) → briefing. */
export function NovoPlan({ estrategistas, clients, today, month, onDone }: { estrategistas: Estrategista[]; clients: C[]; today: string; month: string; onDone: () => void }) {
  const router = useRouter();
  const { toast } = useUI();
  const [clientId, setClientId] = useState('');
  const [nomeDemanda, setNomeDemanda] = useState('');
  const [who, setWho] = useState<string | null>(null);
  const [ref, setRef] = useState(addMonths(month, 1));
  const [due, setDue] = useState('');
  const [briefing, setBriefing] = useState('');
  const [urgente, setUrgente] = useState(false);
  const [busy, setBusy] = useState(false);
  const carga = useCarga(estrategistas.map((e) => e.id));
  const w = estrategistas.find((e) => e.id === who) ?? null;
  const cheio = !!w && diaCheio(carga, w.id, due);

  function pick(id: string | null) {
    setWho(id); setUrgente(false);
    const e = estrategistas.find((x) => x.id === id);
    if (e) setDue(nextFreeDay(carga, e.id, e.days, today));
  }
  function pickClient(id: string) {
    setClientId(id);
    const s = clients.find((c) => c.id === id)?.strategist_id ?? null;
    if (s && estrategistas.some((e) => e.id === s)) pick(s);
  }
  async function submit() {
    if (!clientId) return toast('Escolha o cliente.', 'err');
    if (!who) return toast('Escolha a estrategista.', 'err');
    if (!due) return toast('Escolha o prazo.', 'err');
    if (cheio && !urgente) return toast('O dia está cheio. Escolha outro dia ou marque “Muito urgente”.', 'err');
    setBusy(true);
    const r = await createPlan({ nome: nomeDemanda, clientId, profileId: who, refMonth: ref, due, briefing, urgente });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(`Pedido enviado para ${w ? writerName(w) : 'a estrategista'} · prazo ${dayLabel(due)}`);
    if (r.warning) toast(r.warning, 'err');
    router.refresh();
    onDone();
  }

  return (
    <div className="card rt-pad">
      <div className="field"><label>Nome da demanda <span className="muted small">(opcional, para achar fácil)</span></label>
        <input className="input" value={nomeDemanda} maxLength={120} onChange={(e) => setNomeDemanda(e.target.value)} placeholder="Ex.: Recesso de fim de ano" />
      </div>
      <div className="row2">
        <div className="field"><label>Cliente</label>
          <select className="input" value={clientId} onChange={(e) => pickClient(e.target.value)}>
            <option value="">Escolha…</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="field"><label>Planejamento de</label>
          <select className="input" value={ref} onChange={(e) => setRef(e.target.value)}>
            {[0, 1, 2].map((k) => addMonths(month, k)).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
        </div>
      </div>
      <div className="field"><label>Estrategista</label>
        {!estrategistas.length
          ? <p className="small muted" style={{ margin: 0 }}>Ninguém é estrategista de um cliente. Escolha a estrategista no cadastro do cliente.</p>
          : (
            <div className="alt-people">
              {estrategistas.map((e) => (
                <button key={e.id} type="button" className={`person${who === e.id ? ' on' : ''}`} onClick={() => pick(e.id)}>
                  <b>{writerName(e)}{who === e.id ? ' ✓' : ''}</b><span>{e.hours || 'entrega nos dias marcados'}</span>
                </button>
              ))}
            </div>
          )}
      </div>
      <div className="field" style={{ maxWidth: 360 }}><label>Prazo para entregar</label>
        <input className="input" type="date" value={due} min={today} onChange={(e) => { setDue(e.target.value); setUrgente(false); }} />
        {w && <CargaAviso who={writerName(w)} id={w.id} due={due} carga={carga} urgente={urgente} setUrgente={setUrgente}
          livre={due ? nextFreeDay(carga, w.id, w.days, due) : undefined} onLivre={() => setDue(nextFreeDay(carga, w.id, w.days, due))} />}
      </div>
      <div className="field"><label>Briefing (opcional)</label>
        <textarea className="textarea" rows={3} value={briefing} onChange={(e) => setBriefing(e.target.value)} placeholder="Ex.: foco em vendas de Natal, nova linha de produtos, o que a cliente pediu na última reunião." />
      </div>
      <button className="btn" disabled={busy || (cheio && !urgente)} onClick={submit}><Icon name="send" />{busy ? 'Enviando…' : `Pedir para ${w ? writerName(w) : 'a estrategista'}`}</button>
    </div>
  );
}

export function PlanCard({ p, today, meId, reviewer }: { p: Planejamento; today: string; meId: string; reviewer: boolean }) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const mine = p.profile_id === meId;
  const can = mine || reviewer;
  const col = colunaOf(p);
  const client = p.clients?.name ?? 'Cliente';
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [doc, setDoc] = useState(p.doc_url ?? '');
  const [modo, setModo] = useState<'' | 'reuniao' | 'whatsapp'>('');
  const [data, setData] = useState('');
  const [pdf, setPdf] = useState<{ url: string; path: string; name: string } | null>(p.pdf_url ? { url: p.pdf_url, path: p.pdf_path, name: 'PDF anexado' } : null);
  const [subindo, setSubindo] = useState(false);
  const [volta, setVolta] = useState<{ motivo: string; due: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function run(fn: () => Promise<Res>, msg: string) {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    if (!r.ok) { toast(r.error, 'err'); return; }
    toast(msg);
    if (r.warning) toast(r.warning, 'err');
    setOpen(false); setModo(''); setData('');
    router.refresh();
  }
  async function anexar(f: File | undefined) {
    if (!f) return;
    if (f.type !== 'application/pdf' && !/\.pdf$/i.test(f.name)) return toast('Escolha um arquivo PDF.', 'err');
    setSubindo(true);
    try {
      const path = safePath(`planejamentos/${p.id}`, f);
      const url = await uploadFile(path, f);
      setPdf({ url, path, name: f.name });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Não foi possível anexar.', 'err');
    }
    setSubindo(false);
  }
  async function cancel() {
    const ok = await confirm({ title: 'Cancelar este planejamento?', text: `Sai da lista de ${p.assignee_name || 'quem ia fazer'}.`, okLabel: 'Cancelar planejamento', danger: true });
    if (ok) run(() => cancelPlan(p.id), 'Planejamento cancelado');
  }

  const late = col === 'fazer' && !!p.due_date && p.due_date < today;
  const quando = dataApresentacao(p);
  const passou = !!quando && quando < today;

  return (
    <section className={`card alt-card${col === 'concluido' ? ' quiet' : ''}`}>
      <div className="alt-body">
        <div className="alt-head">
          <div style={{ minWidth: 0 }}>
            <div className="alt-title">{client}</div>
            <div className="small muted">{planTitle(p)}{!mine ? ` · ${p.assignee_name || 'sem estrategista'}` : ''}</div>
          </div>
          {col === 'fazer' && <span className={`status ${late ? 'atraso' : 'ajustes'}`}>{late ? `Atrasado · era ${dayLabel(p.due_date)}` : p.due_date === today ? 'Prazo hoje' : p.due_date ? `Prazo ${dayLabel(p.due_date)}` : 'Sem prazo'}</span>}
          {col === 'concluido' && <span className="status aprovado"><Icon name="check" />Concluído</span>}
        </div>

        {/* 1. A fazer: entregar o link */}
        {col === 'fazer' && (
          <>
            {p.briefing && <div className="alt-ask"><b>Briefing:</b> <Linkify text={p.briefing} /></div>}
            {can && !open && <div className="row"><button className="btn" onClick={() => setOpen(true)}><Icon name="send" />Entregar</button></div>}
            {can && open && (
              <>
                <div className="field" style={{ marginBottom: 0 }}><label>Link do planejamento</label>
                  <input className="input" type="url" value={doc} onChange={(e) => setDoc(e.target.value)} placeholder="https://www.canva.com/design/…" autoFocus />
                </div>
                <div className="row">
                  <button className="btn" disabled={busy || !doc.trim()} onClick={() => run(() => deliverPlan(p.id, doc), 'Planejamento entregue ✓')}><Icon name="check" />Marcar como entregue</button>
                  <button className="btn ghost" onClick={() => setOpen(false)}>Fechar</button>
                </div>
              </>
            )}
          </>
        )}

        {/* depois de entregue: o briefing continua à mão, recolhido */}
        {col !== 'fazer' && p.briefing && (
          <details className="alt-ask">
            <summary style={{ cursor: 'pointer' }}><b>Ver o briefing</b>{p.created_by_name ? <span className="muted"> · pedido por {p.created_by_name}</span> : null}</summary>
            <div style={{ marginTop: 6, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><Linkify text={p.briefing} /></div>
          </details>
        )}

        {/* 2. Apresentar ao cliente */}
        {col === 'apresentar' && (
          <>
            {!p.apresentacao && (
              <div className="plan-ok">
                <Icon name="check" />
                <span>{mine ? 'Você entregou' : `${p.assignee_name || 'A estrategista'} entregou`} o planejamento de <b>{client}</b>! Agora {mine ? 'marque' : 'falta marcar'} a reunião com o cliente para apresentar.</span>
              </div>
            )}
            {p.doc_url && <a className="small" href={p.doc_url} target="_blank" rel="noopener noreferrer"><Icon name="link" /> Abrir o planejamento</a>}

            {/* ainda não escolheu como apresentar */}
            {!p.apresentacao && can && (
              <>
                <div className="plan-tiles">
                  <button type="button" className={`plan-tile${modo === 'reuniao' ? ' on' : ''}`} onClick={() => setModo(modo === 'reuniao' ? '' : 'reuniao')}>
                    <Icon name="calendar" /><b>Marcar reunião</b><span>apresentar ao vivo ou por chamada</span>
                  </button>
                  <button type="button" className={`plan-tile${modo === 'whatsapp' ? ' on' : ''}`} onClick={() => setModo(modo === 'whatsapp' ? '' : 'whatsapp')}>
                    <Icon name="whats" /><b>Mandar PDF pelo WhatsApp</b><span>sem reunião</span>
                  </button>
                </div>
                {modo === 'reuniao' && (
                  <>
                    <a className="btn line sm" style={{ alignSelf: 'flex-start' }} target="_blank" rel="noopener noreferrer" href={agendaLink(client, p)}><Icon name="calendar" />Abrir o Google Agenda</a>
                    <div className="field" style={{ marginBottom: 0, maxWidth: 260 }}><label>A reunião está marcada para</label>
                      <input className="input" type="date" value={data} min={today} onChange={(e) => setData(e.target.value)} />
                    </div>
                    <div className="row"><button className="btn" disabled={busy || !data} onClick={() => run(() => setMeeting(p.id, data), `Reunião marcada para ${dayLabel(data)}`)}><Icon name="check" />Salvar reunião</button></div>
                  </>
                )}
                {modo === 'whatsapp' && (
                  <>
                    <div className="row">
                      <button type="button" className="btn line sm" disabled={subindo} onClick={() => fileRef.current?.click()}>
                        <Icon name="upload" />{subindo ? 'Anexando…' : pdf ? 'Trocar o PDF' : 'Anexar o PDF'}
                      </button>
                      {pdf && <a className="small" href={pdf.url} target="_blank" rel="noopener noreferrer"><Icon name="doc" /> {pdf.name}</a>}
                      <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { anexar(e.target.files?.[0]); e.target.value = ''; }} />
                    </div>
                    {pdf && (
                      <>
                        <a className="btn line sm" style={{ alignSelf: 'flex-start' }} target="_blank" rel="noopener noreferrer" href={whatsappLink(p.clients?.whatsapp, client, { ref_month: p.ref_month, pdf_url: pdf.url })}>
                          <Icon name="whats" />Abrir o WhatsApp do cliente
                        </a>
                        <div className="row">
                          <button className="btn" disabled={busy} onClick={() => run(() => setWhatsapp({ id: p.id, pdfUrl: pdf.url, pdfPath: pdf.path, sent: true, date: null }), 'Concluído ✓')}><Icon name="check" />Já mandei</button>
                          <span className="small muted">ou</span>
                          <input className="input" type="date" value={data} min={today} onChange={(e) => setData(e.target.value)} style={{ width: 170 }} aria-label="Vou mandar no dia" />
                          <button className="btn line" disabled={busy || !data} onClick={() => run(() => setWhatsapp({ id: p.id, pdfUrl: pdf.url, pdfPath: pdf.path, sent: false, date: data }), `Combinado: mandar dia ${dayLabel(data)}`)}>Vou mandar nesse dia</button>
                        </div>
                      </>
                    )}
                  </>
                )}
              </>
            )}

            {/* já escolheu: mostra a data e o botão de concluir */}
            {p.apresentacao && (
              <div className={`plan-when${passou ? ' late' : ''}`}>
                <Icon name={p.apresentacao === 'reuniao' ? 'calendar' : 'whats'} />
                <span>
                  {p.apresentacao === 'reuniao' ? <>Reunião marcada para <b>{dayLabel(quando, true)}</b></> : <>Mandar o PDF pelo WhatsApp <b>{dayLabel(quando, true)}</b></>}
                  {passou ? ` · era para ser ${dayLabel(quando)}` : ''}
                </span>
              </div>
            )}
            {p.apresentacao === 'whatsapp' && p.pdf_url && (
              <div className="row" style={{ gap: 14 }}>
                <a className="small" href={p.pdf_url} target="_blank" rel="noopener noreferrer"><Icon name="doc" /> Ver o PDF</a>
                <a className="small" href={whatsappLink(p.clients?.whatsapp, client, p)} target="_blank" rel="noopener noreferrer"><Icon name="whats" /> Abrir o WhatsApp do cliente</a>
              </div>
            )}
            {p.apresentacao && can && (
              <div className="row">
                <button className="btn" disabled={busy} onClick={() => run(() => concludePlan(p.id), 'Concluído ✓')}>
                  <Icon name="check" />{p.apresentacao === 'reuniao' ? 'Apresentei' : 'Mandei'}
                </button>
                <button className="btn ghost sm" disabled={busy} onClick={() => run(() => resetApresentacao(p.id), 'Pode escolher de novo')}>Mudar</button>
              </div>
            )}
          </>
        )}

        {/* 3. Concluído */}
        {col === 'concluido' && (
          <>
            <div className="small muted">
              {p.apresentacao === 'reuniao' ? `Apresentado em reunião${p.meeting_date ? ` (${dayLabel(p.meeting_date)})` : ''}` : 'Enviado pelo WhatsApp'}
              {p.done_at ? ` · concluído ${fmtDate(p.done_at)}` : ''}{p.done_by ? ` por ${p.done_by}` : ''}
            </div>
            <div className="row" style={{ gap: 14 }}>
              {p.doc_url && <a className="small" href={p.doc_url} target="_blank" rel="noopener noreferrer"><Icon name="link" /> Planejamento</a>}
              {p.pdf_url && <a className="small" href={p.pdf_url} target="_blank" rel="noopener noreferrer"><Icon name="doc" /> PDF</a>}
            </div>
          </>
        )}

        {(reviewer || p.created_by === meId) && p.status === 'entregue' && volta && (
          <div className="alt-ask" style={{ display: 'grid', gap: 10 }}>
            <b>Devolver para {(p.assignee_name || 'a estrategista').split(' ')[0]} ajustar</b>
            <div className="field" style={{ margin: 0 }}><label>O que precisa ajustar?</label>
              <textarea className="textarea" rows={3} autoFocus value={volta.motivo} onChange={(e) => setVolta({ ...volta, motivo: e.target.value })}
                placeholder="Ex.: o planejamento é uma apresentação no Canva, não Google Docs. Monte no Canva e entregue de novo." />
            </div>
            <div className="field" style={{ margin: 0, maxWidth: 260 }}><label>Novo prazo</label>
              <input className="input" type="date" min={today} value={volta.due} onChange={(e) => setVolta({ ...volta, due: e.target.value })} />
            </div>
            <div className="row">
              <button className="btn" disabled={busy || !volta.motivo.trim() || !volta.due}
                onClick={async () => { await run(() => devolverPlan({ id: p.id, ...volta }), `Voltou para ${(p.assignee_name || 'a estrategista').split(' ')[0]}`); setVolta(null); }}>
                <Icon name="send" />Devolver para {(p.assignee_name || 'a estrategista').split(' ')[0]}
              </button>
              <button className="btn ghost" onClick={() => setVolta(null)}>Voltar</button>
            </div>
          </div>
        )}
        {(reviewer || p.created_by === meId) && col !== 'concluido' && (
          <div className="row">
            {p.status === 'entregue' && !volta && (
              <button className="btn sm line" onClick={() => setVolta({ motivo: '', due: '' })}><Icon name="refresh" />Devolver para {(p.assignee_name || 'a estrategista').split(' ')[0]}</button>
            )}
            <EditarBtn kind="planejamento" id={p.id} />
            {reviewer && <button className="btn sm ghost" onClick={cancel}><Icon name="trash" />Cancelar</button>}
          </div>
        )}
        {/* conversa entre quem pediu e a estrategista */}
        <Conversa kind="planejamento" id={p.id} label={mine ? `Falar com ${(p.created_by_name || 'quem pediu').split(' ')[0]}` : `Falar com ${(p.assignee_name || 'a estrategista').split(' ')[0]}`} />
      </div>
    </section>
  );
}
