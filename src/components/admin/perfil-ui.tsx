'use client';

import { Linkify } from '@/components/linkify';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Icon } from '@/components/icon';
import { useUI } from '@/components/ui';
import { CargaAviso, nextFreeDay, useCarga } from '@/components/admin/carga';
import { Conversa } from '@/components/admin/conversa';
import { EditarBtn } from '@/components/admin/editar-demanda';
import { fmtDate } from '@/lib/format';
import { dayLabel, doerName, type Doer } from '@/lib/alteracoes';
import { diaCheio } from '@/lib/carga';
import { safePath, uploadFile } from '@/lib/upload';
import { REDES, TIPOS_PERFIL, TIPO_AGENDAR, perfilCliente, perfilKind, tipoLabel, type PerfilPedido } from '@/lib/perfil';
import { ConteudoEditor, ConteudoView, direcionamentoVazio, temConteudo, toItem, useConteudos } from '@/components/admin/agendamento-ui';
import { approvePerfil, cancelPerfil, createPerfil, deliverPerfil, sendBackPerfil, togglePerfilItem } from '@/app/dashboard/perfil/actions';
import { TextoGrifo } from '@/components/texto-grifo';

type Res = { ok: true; warning?: string } | { ok: false; error: string };
const SEM_CADASTRO = '__sem__';

/** Pedir alteração no perfil: cliente (ou só o nome) → rede → o que mudar → quem faz → prazo. */
/** Pedido de agendamento: os conteúdos (link ou descrição) e quando agendar cada um. */
export function PedirAgendamento(props: { doers: Doer[]; clients: { id: string; name: string }[]; today: string; onDone?: () => void }) {
  return <PedirPerfil {...props} agendamento />;
}

export function PedirPerfil({ doers, clients, today, onDone, agendamento }: { doers: Doer[]; clients: { id: string; name: string }[]; today: string; onDone?: () => void; agendamento?: boolean }) {
  const router = useRouter();
  const { toast } = useUI();
  const [clientId, setClientId] = useState('');
  const [nomeDemanda, setNomeDemanda] = useState('');
  const [nome, setNome] = useState('');
  const [redes, setRedes] = useState<string[]>([]);
  const [itens, setItens] = useState<{ tipo: string; detalhe: string }[]>([]);
  const [conteudos, cApi] = useConteudos();
  const soDir = !!agendamento && conteudos.some((c) => c.direcionamento);
  const [who, setWho] = useState<string | null>(null);
  const [due, setDue] = useState('');
  const [obs, setObs] = useState('');
  const [anexo, setAnexo] = useState<{ url: string; path: string; name: string } | null>(null);
  const [subindo, setSubindo] = useState(false);
  const [urgente, setUrgente] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const carga = useCarga(doers.map((d) => d.id));
  const w = doers.find((d) => d.id === who) ?? null;
  const cheio = !!w && diaCheio(carga, w.id, due);
  const sem = clientId === SEM_CADASTRO;

  function pick(id: string) {
    setWho(id); setUrgente(false);
    const d = doers.find((x) => x.id === id);
    if (d) setDue(nextFreeDay(carga, d.id, d.days, today));
  }
  const toggleRede = (r: string) => setRedes((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r]));
  const toggleItem = (k: string) => setItens((cur) => (cur.some((i) => i.tipo === k) ? cur.filter((i) => i.tipo !== k) : [...cur, { tipo: k, detalhe: '' }]));
  async function anexar(f: File | undefined) {
    if (!f) return;
    setSubindo(true);
    try {
      const path = safePath(`perfil/${Date.now()}`, f);
      setAnexo({ url: await uploadFile(path, f), path, name: f.name });
    } catch (e) { toast(e instanceof Error ? e.message : 'Não foi possível anexar.', 'err'); }
    setSubindo(false);
  }
  async function submit() {
    if (!clientId || (sem && !nome.trim())) return toast(sem ? 'Escreva o nome do cliente.' : 'Escolha o cliente.', 'err');
    if (!redes.length) return toast('Escolha a rede.', 'err');
    const lista = agendamento
      ? conteudos.filter(temConteudo).map(toItem)
      : itens;
    if (soDir && !conteudos[0]?.detalhe.trim()) return toast('Escreva o direcionamento: o que é para fazer.', 'err');
    if (!lista.length) return toast(agendamento ? 'Coloque pelo menos um conteúdo para agendar (arquivo, link ou observação).' : 'Escolha o que precisa mudar.', 'err');
    if (agendamento && conteudos.some((c) => !temConteudo(c) && (c.legenda.trim() || c.quando))) return toast('Tem conteúdo com legenda ou data mas sem arquivo nem link. Anexe o arquivo ou tire esse conteúdo.', 'err');
    if (!who) return toast('Escolha quem faz.', 'err');
    if (!due) return toast('Escolha o prazo.', 'err');
    if (cheio && !urgente) return toast('O dia está cheio. Escolha outro dia ou marque “Muito urgente”.', 'err');
    setBusy(true);
    const r = await createPerfil({ nome: nomeDemanda,
      clientId: sem ? null : clientId, clientName: sem ? nome : '', redes, itens: lista, observacao: obs,
      anexoUrl: anexo?.url ?? '', anexoPath: anexo?.path ?? '', profileId: who, due, urgente,
    });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(`Pedido enviado para ${w ? doerName(w) : 'a pessoa'} · prazo ${dayLabel(due)}`);
    if (r.warning) toast(r.warning, 'err');
    setClientId(''); setNome(''); setRedes([]); setItens([]); cApi.reset(); setWho(null); setDue(''); setObs(''); setAnexo(null); setUrgente(false);
    router.refresh();
    onDone?.();
  }

  return (
    <div className="card rt-pad">
      <div className="field"><label>Nome da demanda <span className="muted small">(opcional, para achar fácil)</span></label>
        <input className="input" value={nomeDemanda} maxLength={120} onChange={(e) => setNomeDemanda(e.target.value)} placeholder="Ex.: Recesso de fim de ano" />
      </div>
      <div className="row2">
        <div className="field"><label>Cliente</label>
          <select className="input" value={clientId} onChange={(e) => {
              const id = e.target.value;
              setClientId(id);
              // agendamento: já marca quem agenda esse cliente (pela divisão da aba Equipe)
              if (agendamento) {
                const dono = doers.find((d) => d.agendaClientes?.includes(id)) ?? doers.find((d) => d.agendaResto);
                if (dono && (!who || doers.some((d) => d.id === who && (d.agendaClientes?.length || d.agendaResto)))) pick(dono.id);
              }
            }}>
            <option value="">Escolha…</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value={SEM_CADASTRO}>Não está cadastrado (escrever o nome)</option>
          </select>
        </div>
        {sem && (
          <div className="field"><label>Nome do cliente</label>
            <input className="input" value={nome} maxLength={200} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Manuela Hugo" autoFocus />
          </div>
        )}
      </div>
      <div className="field"><label>Rede</label>
        <div className="chips">{REDES.map((r) => <button key={r} type="button" className={`chip-opt${redes.includes(r) ? ' on' : ''}`} onClick={() => toggleRede(r)}>{r}</button>)}</div>
      </div>
      {agendamento && (
        <div className="field"><label>Como você vai mandar?</label>
          <div className="chips">
            <button type="button" className={`chip-opt${!soDir ? ' on' : ''}`} onClick={() => { if (soDir) cApi.reset(); }}>Conteúdos prontos (arquivo, legenda, data)</button>
            <button type="button" className={`chip-opt${soDir ? ' on' : ''}`} onClick={() => { if (!soDir) cApi.replace([direcionamentoVazio()]); }}>Só o direcionamento (quem agenda procura e faz)</button>
          </div>
        </div>
      )}
      {agendamento ? (
        <div className="field"><label>{soDir ? 'Direcionamento' : 'Conteúdos para agendar'}</label>
          <div className="ag-list">
            {conteudos.map((c, i) => (
              <ConteudoEditor key={i} n={i + 1} c={c} today={today} onChange={(x) => cApi.set(i, x)} onRemove={conteudos.length > 1 ? () => cApi.remove(i) : undefined} />
            ))}
          </div>
          {!soDir && <div><button type="button" className="btn line" style={{ marginTop: 10 }} onClick={cApi.add}><Icon name="plus" />Mais um conteúdo</button></div>}
        </div>
      ) : <>
      <div className="field"><label>O que mudar <span className="muted" style={{ fontWeight: 400 }}>(pode marcar mais de um)</span></label>
        <div className="chips">{TIPOS_PERFIL.map((t) => <button key={t.key} type="button" className={`chip-opt${itens.some((i) => i.tipo === t.key) ? ' on' : ''}`} onClick={() => toggleItem(t.key)}>{t.label}</button>)}</div>
      </div>
      {itens.length > 0 && (
        <div className="pf-check" style={{ gap: 8, marginBottom: 14 }}>
          {itens.map((it, i) => (
            <div key={it.tipo} className="pf-item">
              <b>{tipoLabel(it.tipo)}</b>
              <input className="input" value={it.detalhe} placeholder={TIPOS_PERFIL.find((t) => t.key === it.tipo)?.hint}
                onChange={(e) => setItens((cur) => cur.map((x, k) => (k === i ? { ...x, detalhe: e.target.value } : x)))} />
            </div>
          ))}
        </div>
      )}
      </>}
      <div className="field"><label>Quem faz</label>
        {!doers.length ? <p className="small muted" style={{ margin: 0 }}>Ninguém está marcado para fazer alterações. Marque na aba Equipe.</p> : (
          <div className="alt-people">
            {doers.map((d) => (
              <button key={d.id} type="button" className={`person${who === d.id ? ' on' : ''}`} onClick={() => pick(d.id)}>
                <b>{doerName(d)}{who === d.id ? ' ✓' : ''}</b>{d.job && <span>{d.job}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="field" style={{ maxWidth: 360 }}><label>Prazo</label>
        <input className="input" type="date" value={due} min={today} onChange={(e) => { setDue(e.target.value); setUrgente(false); }} />
        {w && <CargaAviso who={doerName(w)} id={w.id} due={due} carga={carga} urgente={urgente} setUrgente={setUrgente}
          livre={due ? nextFreeDay(carga, w.id, w.days, due) : undefined} onLivre={() => setDue(nextFreeDay(carga, w.id, w.days, due))} />}
      </div>
      <div className="field"><label>Observação (opcional)</label>
        <textarea className="textarea" rows={2} value={obs} onChange={(e) => setObs(e.target.value)} placeholder={agendamento ? 'Ex.: usar a mesma legenda do Instagram; o login do TikTok está no grupo da cliente.' : 'Ex.: o login do TikTok está no grupo da cliente.'} />
      </div>
      <div className="row" style={{ marginBottom: 14 }}>
        <button type="button" className="btn line sm" disabled={subindo} onClick={() => fileRef.current?.click()}><Icon name="upload" />{subindo ? 'Anexando…' : anexo ? 'Trocar anexo' : 'Anexar arquivo (opcional)'}</button>
        {anexo && <a className="small" href={anexo.url} target="_blank" rel="noopener noreferrer"><Icon name="image" /> {anexo.name}</a>}
        <input ref={fileRef} type="file" accept="image/*,application/pdf" hidden onChange={(e) => { anexar(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      <button className="btn" disabled={busy || (cheio && !urgente)} onClick={submit}><Icon name="send" />{busy ? 'Enviando…' : `Pedir para ${w ? doerName(w) : 'a pessoa'}`}</button>
      <p className="small muted" style={{ margin: '8px 0 0' }}>A pessoa recebe por e-mail e em Demandas. Quando terminar, a Kim ou o João conferem antes de fechar.</p>
    </div>
  );
}

/** Card da alteração no perfil: checklist para quem faz; conferir para Kim/João. */
export function PerfilCard({ p, today, meId, reviewer }: { p: PerfilPedido; today: string; meId: string; reviewer: boolean }) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const mine = p.profile_id === meId;
  const confer = reviewer || p.created_by === meId;
  const [itens, setItens] = useState(p.itens ?? []);
  const [note, setNote] = useState(p.entrega_note ?? '');
  const [back, setBack] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fazendo = p.status === 'fazendo';
  const feitos = itens.filter((i) => i.feito).length;
  const late = fazendo && !!p.due_date && p.due_date < today;

  async function run(fn: () => Promise<Res>, msg: string) {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    if (!r.ok) { toast(r.error, 'err'); return false; }
    if (msg) toast(msg);
    if (r.warning) toast(r.warning, 'err');
    setBack(null);
    router.refresh();
    return true;
  }
  async function toggle(i: number) {
    const v = !itens[i].feito;
    setItens((cur) => cur.map((x, k) => (k === i ? { ...x, feito: v } : x)));
    const r = await togglePerfilItem(p.id, i, v);
    if (!r.ok) { toast(r.error, 'err'); setItens((cur) => cur.map((x, k) => (k === i ? { ...x, feito: !v } : x))); }
  }
  async function cancel() {
    const ok = await confirm({ title: 'Cancelar esta demanda?', text: `Sai das demandas de ${p.assignee_name || 'quem ia fazer'}.`, okLabel: 'Cancelar demanda', danger: true });
    if (ok) run(() => cancelPerfil(p.id), 'Demanda cancelada');
  }

  return (
    <section className={`card alt-card${p.status === 'concluido' || p.status === 'cancelado' ? ' quiet' : ''}`}>
      <div className="alt-body">
        <div className="alt-head">
          <div style={{ minWidth: 0 }}>
            <div className="alt-title">{perfilCliente(p)} · {(p.redes ?? []).join(', ')}</div>
            <div className="small muted">{perfilKind(p)}{!mine ? ` · faz: ${p.assignee_name || 'equipe'}` : ''}{p.created_by_name ? ` · pedido por ${p.created_by_name}` : ''}</div>
          </div>
          {fazendo ? <span className={`status ${late ? 'atraso' : 'ajustes'}`}>{late ? `Atrasado · era ${dayLabel(p.due_date)}` : p.due_date === today ? 'Prazo hoje' : `Prazo ${dayLabel(p.due_date)}`} · {feitos} de {itens.length}</span>
            : p.status === 'revisao' ? <span className="status alt-rev">Feito {fmtDate(p.delivered_at)} · falta conferir</span>
            : p.status === 'concluido' ? <span className="status aprovado"><Icon name="check" />Concluído</span>
            : <span className="status">Cancelado</span>}
        </div>
        {fazendo && p.back_note && <div className="alt-back"><b>Ajuste pedido:</b> <Linkify text={p.back_note} /></div>}

        <div className="pf-check">
          {itens.map((it, i) => {
            const box = (
              <label key={i} className={it.feito ? 'done' : ''}>
                <input type="checkbox" checked={it.feito} disabled={!(mine || reviewer) || !fazendo} onChange={() => toggle(i)} />
                <span className="t"><b>{it.tipo === TIPO_AGENDAR ? `${it.direcionamento ? 'Direcionamento' : `Conteúdo ${i + 1}`}${it.feito ? ' · agendado' : ''}` : tipoLabel(it.tipo)}</b>{it.tipo !== TIPO_AGENDAR && it.detalhe ? `: ${it.detalhe}` : ''}</span>
              </label>
            );
            if (it.tipo !== TIPO_AGENDAR) return box;
            return (
              <div key={i} className={`ag-item${it.feito ? ' done' : ''}`}>
                {box}
                <ConteudoView it={it} />
              </div>
            );
          })}
        </div>
        {p.observacao && <div className="alt-ask"><b>Observação:</b> <Linkify text={p.observacao} /></div>}
        {p.anexo_url && <a className="small" href={p.anexo_url} target="_blank" rel="noopener noreferrer"><Icon name="image" /> Abrir o anexo</a>}
        {!fazendo && p.entrega_note && <div className="alt-hand"><b>{p.assignee_name}:</b> {p.entrega_note}</div>}

        {/* quem faz: terminou tudo → Feito */}
        {fazendo && (mine || reviewer) && (
          <>
            <div className="field" style={{ marginBottom: 0 }}><label>Recado (opcional)</label>
              <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: troquei a foto e a bio; o link já estava certo." />
            </div>
            <div className="row">
              <button className="btn" disabled={busy || feitos < itens.length} onClick={() => run(() => deliverPerfil(p.id, note), 'Feito ✓ Vai para a Kim ou o João conferirem')}><Icon name="check" />Feito</button>
              {feitos < itens.length && <span className="small muted">Marque todos os itens para entregar.</span>}
            </div>
          </>
        )}

        {/* Kim/João conferem */}
        {p.status === 'revisao' && confer && back === null && (
          <div className="row">
            <button className="btn" disabled={busy} onClick={() => run(() => approvePerfil(p.id), 'Concluído ✓')}><Icon name="check" />Ok, concluído</button>
            <button className="btn line" disabled={busy} onClick={() => setBack('')}>Pedir ajuste</button>
          </div>
        )}
        {back !== null && (
          <>
            <div className="field" style={{ marginBottom: 0 }}><label>O que precisa ajustar?</label>
              <TextoGrifo value={back} onChange={setBack} autoFocus />
            </div>
            <div className="row">
              <button className="btn" disabled={busy} onClick={() => run(() => sendBackPerfil(p.id, back), `Voltou para ${p.assignee_name || 'a pessoa'}`)}>Devolver para {p.assignee_name || 'a pessoa'}</button>
              <button className="btn ghost" onClick={() => setBack(null)}>Voltar</button>
            </div>
          </>
        )}

        {confer && (fazendo || p.status === 'revisao') && back === null && (
          <div className="row">
            <EditarBtn kind="perfil" id={p.id} />
            <button className="btn sm ghost" onClick={cancel}><Icon name="trash" />Cancelar</button>
          </div>
        )}
        <Conversa kind="perfil" id={p.id} />
      </div>
    </section>
  );
}
