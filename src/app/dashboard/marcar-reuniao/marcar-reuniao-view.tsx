'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useUI } from '@/components/ui';
import { Icon } from '@/components/icon';
import { dayLabel } from '@/lib/alteracoes';
import { monthLabel } from '@/lib/format';
import {
  DURACAO_MIN, assuntoLabel, conviteGoogle, diasComuns, proximosDiasUteis,
  type Pendente, type Pessoa, type ReuniaoMarcada,
} from '@/lib/reunioes-equipe';
import { cancelarReuniao, marcarReuniao, setDiaLivre } from './actions';

type Cliente = { id: string; name: string; whatsapp: string | null };

export function MarcarReuniaoView({ meId, hoje, equipe, livres, reunioes, clientes, pendentes, agendaId, revisor }: {
  meId: string; hoje: string; equipe: Pessoa[]; livres: Record<string, string[]>; reunioes: ReuniaoMarcada[];
  clientes: Cliente[]; pendentes: Pendente[]; agendaId: string | null; revisor: boolean;
}) {
  const router = useRouter();
  const { toast } = useUI();
  const [pending, start] = useTransition();
  const dias = useMemo(() => proximosDiasUteis(hoje, 60), [hoje]);
  const nome = (id: string) => equipe.find((p) => p.id === id)?.nome ?? 'Equipe';
  const cliNome = (id: string | null) => clientes.find((c) => c.id === id)?.name ?? 'Cliente';

  // formulário
  const [cliente, setCliente] = useState('');
  const [ref, setRef] = useState('');
  const [quem, setQuem] = useState<string[]>([]);
  const [dia, setDia] = useState('');
  const [hora, setHora] = useState('10:00');
  // outro dia (fora dos dias livres): precisa confirmar com a equipe e com o cliente antes
  const [outroDia, setOutroDia] = useState(false);
  const [combinado, setCombinado] = useState('');
  const [okEquipe, setOkEquipe] = useState(false);
  const [okCliente, setOkCliente] = useState(false);
  const [feita, setFeita] = useState<{ cliente: string; dia: string; hora: string; assunto: string; participantes: string[]; whatsapp: string | null } | null>(null);

  const participantes = Array.from(new Set([meId, ...quem]));
  const comuns = diasComuns(dias, participantes, livres, reunioes);
  const pendCli = pendentes.filter((p) => p.client_id === cliente);
  const minhasPend = pendentes.filter((p) => revisor || p.dono === meId);
  const meusLivres = new Set(livres[meId] ?? []);
  const minhasReunioes = new Set(reunioes.filter((r) => r.participantes.includes(meId)).map((r) => r.dia));

  function escolher(p: Pendente) {
    setCliente(p.client_id); setRef(p.ref); setDia(''); setFeita(null);
    document.getElementById('marcar')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function toggleLivre(d: string) {
    const livre = !meusLivres.has(d);
    start(async () => {
      const r = await setDiaLivre(d, livre);
      if (!r.ok) toast(r.error, 'err');
      router.refresh();
    });
  }

  function salvar() {
    if (!cliente) return toast('Escolha o cliente.', 'err');
    if (!dia) return toast('Escolha um dia da lista.', 'err');
    const fora = !comuns.includes(dia);
    if (fora && (!okEquipe || !okCliente)) return toast('Confirme com a equipe e com o cliente antes de marcar.', 'err');
    if (fora && combinado.trim().length < 10) return toast('Escreva com quem você já confirmou.', 'err');
    const p = pendentes.find((x) => x.ref === ref);
    const assunto = p?.assunto ?? 'outro';
    start(async () => {
      const r = await marcarReuniao({ clientId: cliente, assunto, ref: p ? p.ref : null, participantes, dia, hora, combinado: comuns.includes(dia) ? '' : combinado });
      if (!r.ok) { toast(r.error, 'err'); return; }
      const c = clientes.find((x) => x.id === cliente);
      setFeita({ cliente: c?.name ?? 'Cliente', dia, hora, assunto: assuntoLabel(assunto), participantes, whatsapp: c?.whatsapp ?? null });
      setDia(''); setRef(''); setOutroDia(false); setCombinado(''); setOkEquipe(false); setOkCliente(false);
      toast('Reunião marcada no Aprova.');
      router.refresh();
    });
  }

  function cancelar(id: string) {
    if (!confirm('Cancelar esta reunião no Aprova? (o convite no Google Agenda você cancela por lá)')) return;
    start(async () => {
      const r = await cancelarReuniao(id);
      if (!r.ok) toast(r.error, 'err'); else toast('Reunião cancelada.');
      router.refresh();
    });
  }

  const emails = (ids: string[]) => ids.map((id) => equipe.find((p) => p.id === id)?.email).filter((e): e is string => !!e);
  const waMsg = (f: NonNullable<typeof feita>) => {
    const first = f.cliente.trim().split(/\s+/)[0];
    return `Oi, ${first}! Tudo bem? 🤍\n\nMarcamos a nossa reunião (${f.assunto.toLowerCase()}) para ${dayLabel(f.dia, true)}, às ${f.hora} (horário de Brasília).\n\nA reunião tem duração de ${DURACAO_MIN} minutos. Pode ser nesse horário?\n\nAguiar&Co`;
  };
  const waLink = (f: NonNullable<typeof feita>) => {
    const n = String(f.whatsapp ?? '').replace(/\D/g, '');
    return `https://wa.me/${n}?text=${encodeURIComponent(waMsg(f))}`;
  };

  // dias livres agrupados por mês
  const porMes = dias.reduce<Record<string, string[]>>((acc, d) => { (acc[d.slice(0, 7)] ??= []).push(d); return acc; }, {});

  return (
    <div style={{ display: 'grid', gap: 18, maxWidth: 860 }}>
      <div className="hello">
        <div><p className="eyebrow">Reuniões com clientes · {DURACAO_MIN} minutos · no máximo 1 por dia</p><h1>Marcar <b>reunião</b></h1></div>
      </div>

      {minhasPend.length > 0 && (
        <section className="card" style={{ padding: 18, display: 'grid', gap: 8 }}>
          <b>Reuniões para marcar ({minhasPend.length})</b>
          {minhasPend.map((p) => (
            <div key={p.ref} className="row" style={{ gap: 10, justifyContent: 'space-between', borderTop: '1px solid var(--line)', paddingTop: 8, flexWrap: 'wrap' }}>
              <span><b>{cliNome(p.client_id)}</b> · {p.titulo}{revisor && p.dono ? <span className="muted small"> · {nome(p.dono)}</span> : null}</span>
              <button className="btn sm" onClick={() => escolher(p)}><Icon name="calendar" />Marcar</button>
            </div>
          ))}
        </section>
      )}

      <section className="card" id="marcar" style={{ padding: 18, display: 'grid', gap: 12 }}>
        <b>Marcar uma reunião</b>
        <label className="small"><b>Cliente</b>
          <select className="input" value={cliente} onChange={(e) => { setCliente(e.target.value); setRef(''); setDia(''); setFeita(null); }}>
            <option value="">Escolha o cliente</option>
            {clientes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        {cliente && (
          <label className="small"><b>Assunto</b>
            <select className="input" value={ref} onChange={(e) => setRef(e.target.value)}>
              {pendCli.map((p) => <option key={p.ref} value={p.ref}>{p.titulo}</option>)}
              <option value="">Outro assunto</option>
            </select>
          </label>
        )}
        <div className="small" style={{ display: 'grid', gap: 6 }}>
          <b>Quem vai participar?</b>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {equipe.map((p) => {
              const on = p.id === meId || quem.includes(p.id);
              return (
                <button key={p.id} type="button" className={`chip-opt${on ? ' on' : ''}`} disabled={p.id === meId}
                  onClick={() => { setQuem(on ? quem.filter((x) => x !== p.id) : [...quem, p.id]); setDia(''); }}>
                  {p.id === meId ? `${p.nome} (você)` : p.nome}
                </button>
              );
            })}
          </div>
          <span className="muted">Dica: a Duda e a Renata participam das reuniões de planejamento e relatório; se der, chame também a designer do cliente.</span>
        </div>
        <div className="small" style={{ display: 'grid', gap: 6 }}>
          <b>Dias em que {participantes.length > 1 ? `todos (${participantes.map(nome).join(', ')}) estão livres` : 'você está livre'}</b>
          {comuns.length ? (
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              {comuns.map((d) => <button key={d} type="button" className={`chip-opt${dia === d ? ' on' : ''}`} onClick={() => setDia(d)}>{dayLabel(d)}</button>)}
            </div>
          ) : (
            <span className="muted">Nenhum dia em comum nos próximos 60 dias. Peça para cada pessoa marcar os dias livres dela aqui embaixo.</span>
          )}
          {!outroDia ? (
            <div><button type="button" className="btn sm line" onClick={() => { setOutroDia(true); setDia(''); }}><Icon name="calendar" />Marcar em outro dia (já combinei com todos)</button></div>
          ) : (
            <div className="alt-unclear" style={{ display: 'grid', gap: 8 }}>
              <span><b>Outro dia, fora dos dias livres.</b> Só marque depois de falar com {participantes.filter((p) => p !== meId).map(nome).join(', ') || 'a equipe'} e com a cliente.</span>
              <label className="small"><b>Dia</b>
                <input className="input" type="date" min={hoje} value={dia} onChange={(e) => setDia(e.target.value)} style={{ maxWidth: 200 }} />
              </label>
              <label className="small" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input type="checkbox" checked={okEquipe} onChange={(e) => setOkEquipe(e.target.checked)} />
                Já confirmei com {participantes.filter((p) => p !== meId).map(nome).join(', ') || 'a equipe'} que podem nesse dia e horário
              </label>
              <label className="small" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input type="checkbox" checked={okCliente} onChange={(e) => setOkCliente(e.target.checked)} />
                Já confirmei com a cliente
              </label>
              <label className="small"><b>Recado</b> <span className="muted">(com quem você falou e o que ficou combinado)</span>
                <textarea className="input" rows={2} value={combinado} onChange={(e) => setCombinado(e.target.value)} placeholder="Ex.: falei com a Kim e a Renata pelo WhatsApp e a cliente confirmou para quarta às 10h." />
              </label>
              <div><button type="button" className="btn sm ghost" onClick={() => { setOutroDia(false); setDia(''); }}>Voltar para os dias livres</button></div>
            </div>
          )}
        </div>
        {dia && (
          <label className="small" style={{ maxWidth: 200 }}><b>Horário</b> <span className="muted">(Brasília)</span>
            <input className="input" type="time" value={hora} step={600} onChange={(e) => setHora(e.target.value)} />
          </label>
        )}
        <div><button className="btn" disabled={pending || !cliente || !dia} onClick={salvar}><Icon name="check" />{pending ? 'Salvando…' : 'Marcar a reunião'}</button></div>

        {feita && (
          <div className="ultima-aviso">
            <b>Reunião marcada: {feita.cliente}, {dayLabel(feita.dia, true)} às {feita.hora}</b>
            <span>Agora crie o convite na agenda e avise o cliente que a reunião dura {DURACAO_MIN} minutos.</span>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
              <a className="btn sm" href={conviteGoogle({ cliente: feita.cliente, dia: feita.dia, hora: feita.hora, assunto: feita.assunto, emails: emails(feita.participantes), agendaId })} target="_blank" rel="noopener noreferrer"><Icon name="calendar" />Criar o convite no Google Agenda</a>
              {feita.whatsapp && <a className="btn sm line" href={waLink(feita)} target="_blank" rel="noopener noreferrer">Avisar o cliente no WhatsApp</a>}
            </div>
          </div>
        )}
      </section>

      <section className="card" style={{ padding: 18, display: 'grid', gap: 10 }}>
        <b>Meus dias livres para reunião</b>
        <span className="small muted">Toque nos dias em que você pode ter reunião. Quem for marcar uma reunião com você só vai ver esses dias.</span>
        {Object.entries(porMes).map(([m, ds]) => (
          <div key={m} style={{ display: 'grid', gap: 6 }}>
            <span className="small"><b>{monthLabel(m)}</b></span>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              {ds.map((d) => (
                <button key={d} type="button" disabled={pending} className={`chip-opt${meusLivres.has(d) ? ' on' : ''}`} onClick={() => toggleLivre(d)}
                  title={minhasReunioes.has(d) ? 'Você tem reunião neste dia' : undefined}>
                  {dayLabel(d)}{minhasReunioes.has(d) ? ' · reunião' : ''}
                </button>
              ))}
            </div>
          </div>
        ))}
      </section>

      <section className="card" style={{ padding: 18, display: 'grid', gap: 8 }}>
        <b>Próximas reuniões marcadas</b>
        {!reunioes.length && <span className="small muted">Nenhuma reunião marcada pelo Aprova ainda.</span>}
        {reunioes.map((r) => (
          <div key={r.id} style={{ display: 'grid', gap: 2, borderTop: '1px solid var(--line)', paddingTop: 8 }}>
            <div><b>{dayLabel(r.dia, true)} às {r.hora}</b> · {r.clients?.name ?? cliNome(r.client_id)} <span className="muted small">· {assuntoLabel(r.assunto)}</span></div>
            <div className="small muted">Participam: {r.participantes.map(nome).join(', ')} · marcada por {r.criado_por_nome.split(' ')[0]}</div>
            <div className="row small" style={{ gap: 12 }}>
              <a href={conviteGoogle({ cliente: r.clients?.name ?? cliNome(r.client_id), dia: r.dia, hora: r.hora, assunto: assuntoLabel(r.assunto), emails: emails(r.participantes), agendaId })} target="_blank" rel="noopener noreferrer">Convite no Google Agenda</a>
              {(revisor || r.criado_por === meId || r.participantes.includes(meId)) && <button type="button" className="linklike" disabled={pending} onClick={() => cancelar(r.id)}>Cancelar</button>}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
