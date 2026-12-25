'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Modal, useUI } from '@/components/ui';
import { useMe } from '@/components/admin/me';
import { PontoTutorial } from '@/components/admin/ponto-tutorial';
import { addMonths, firstName, fmtDay, monthLabel } from '@/lib/format';
import {
  PONTO_TIPOS, fmtHora, fmtMin, minutosAlmoco, resumoMes, minutosTrabalhados, pontoLabel, porDia, proximas, situacao,
  type PontoDia, type PontoRegistro, type PontoTipo,
} from '@/lib/ponto';

const TZ = process.env.NEXT_PUBLIC_TIMEZONE || 'America/Sao_Paulo';
const hora = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
const WEEK = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const weekday = (ymd: string) => WEEK[new Date(`${ymd}T12:00:00Z`).getUTCDay()];

const TONE: Record<string, { bg: string; fg: string }> = {
  off: { bg: 'var(--line-2)', fg: 'var(--muted)' },
  on: { bg: 'var(--ok-bg)', fg: 'var(--ok)' },
  lunch: { bg: 'var(--wait-bg)', fg: 'var(--wait)' },
  done: { bg: 'var(--sand-2)', fg: 'var(--brown)' },
};

export function PontoView({ rows, error, month, today, owner, people, canPunch }: {
  rows: PontoRegistro[]; error: string | null; month: string; today: string; owner: boolean;
  people: { id: string; name: string }[]; canPunch: boolean;
}) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const [busy, setBusy] = useState<PontoTipo | null>(null);
  const [now, setNow] = useState<number | null>(null);
  const me = useMe();
  const [tut, setTut] = useState(false);
  const [edit, setEdit] = useState<{ r: PontoRegistro; name: string; value: string } | null>(null);

  // relógio da tela (só no navegador, para não dar diferença com o servidor)
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  const byPerson = useMemo(() => {
    const m = new Map<string, PontoRegistro[]>();
    rows.forEach((r) => m.set(r.profile_id, [...(m.get(r.profile_id) ?? []), r]));
    return m;
  }, [rows]);

  async function bater(tipo: PontoTipo) {
    if (tipo === 'saida' && !hojeMeu.almoco_saida) {
      const ok = await confirm({ title: 'Finalizar sem almoço?', text: 'Você ainda não registrou a saída para o almoço hoje. Quer finalizar o expediente mesmo assim?', okLabel: 'Finalizar' });
      if (!ok) return;
    }
    setBusy(tipo);
    const { error: e } = await createClient().from('ponto_registros').insert({ tipo });
    setBusy(null);
    if (e) return toast(/duplicate|unique/i.test(e.message) ? `${pontoLabel(tipo)} já estava registrado hoje.` : `Não foi possível registrar: ${e.message}`, 'err');
    toast(`${pontoLabel(tipo)} registrado`);
    router.refresh();
  }

  async function salvarAjuste() {
    if (!edit) return;
    if (!/^\d{2}:\d{2}$/.test(edit.value)) return toast('Informe o horário (HH:MM).', 'err');
    // Brasil sem horário de verão: -03:00
    const at = new Date(`${edit.r.dia}T${edit.value}:00-03:00`).toISOString();
    const { error: e } = await createClient().from('ponto_registros').update({ at }).eq('id', edit.r.id);
    if (e) return toast(`Não foi possível ajustar: ${e.message}`, 'err');
    setEdit(null);
    toast('Horário ajustado');
    router.refresh();
  }
  async function apagar(r: PontoRegistro, name: string) {
    const ok = await confirm({ title: 'Apagar batida?', text: `${pontoLabel(r.tipo)} de ${firstName(name)} em ${fmtDay(r.dia)} (${hora(r.at)}). A pessoa poderá bater de novo.`, okLabel: 'Apagar', danger: true });
    if (!ok) return;
    const { error: e } = await createClient().from('ponto_registros').delete().eq('id', r.id);
    if (e) return toast(`Não foi possível apagar: ${e.message}`, 'err');
    setEdit(null);
    toast('Batida apagada');
    router.refresh();
  }

  const meuId = people[0]?.id;
  const hojeMeu: PontoDia = (!owner && porDia(byPerson.get(meuId) ?? []).get(today)) || {};
  const isCurrent = month === today.slice(0, 7);

  return (
    <>
      <div className="hello">
        <div><p className="eyebrow">{owner ? 'Ponto da equipe' : 'Registre seu dia'}</p><h1>Pon<b>to</b></h1></div>
        {!owner && <button className="btn line sm" onClick={() => setTut(true)}>Como funciona</button>}
      </div>

      {error ? (
        <div className="card empty"><p style={{ margin: 0 }}>{error}</p></div>
      ) : (
        <div style={{ display: 'grid', gap: 16, maxWidth: 900, gridTemplateColumns: 'minmax(0, 1fr)' }}>
          {canPunch && isCurrent && (
            <BaterCard dia={hojeMeu} now={now} busy={busy} onBater={bater} />
          )}

          {owner && isCurrent && (
            <section className="card" style={{ padding: '16px 18px' }}>
              <p className="eyebrow" style={{ margin: 0 }}>Hoje · {fmtDay(today)}</p>
              {people.length === 0 && <p className="muted" style={{ margin: '8px 0 0' }}>Ninguém com a aba Ponto. Libere em Equipe → Ponto.</p>}
              <div style={{ display: 'grid', gap: 10, marginTop: 10, gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
                {people.map((p) => {
                  const d = porDia(byPerson.get(p.id) ?? []).get(today) ?? {};
                  const s = situacao(d);
                  return (
                    <div key={p.id} style={{ border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', padding: '12px 14px', display: 'grid', gap: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                        <b>{p.name}</b>
                        <span style={{ fontSize: 11.5, fontWeight: 500, padding: '2px 9px', borderRadius: 999, background: TONE[s.tone].bg, color: TONE[s.tone].fg }}>{s.label}</span>
                      </div>
                      <div className="small muted" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        {PONTO_TIPOS.map((t) => <span key={t.tipo}>{t.label.split(' ')[0]} {d[t.tipo] ? <b style={{ color: 'var(--ink)' }}>{hora(d[t.tipo]!.at)}</b> : '—'}</span>)}
                      </div>
                      {d.entrada && now != null && <span className="small">Trabalhado: <b>{fmtMin(minutosTrabalhados(d, now))}</b></span>}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <div className="month-nav" style={{ margin: 0 }}>
            <Link prefetch={false} className="btn sm line" href={`/dashboard/ponto?mes=${addMonths(month, -1)}`} aria-label="Mês anterior">‹</Link>
            <b suppressHydrationWarning>{monthLabel(month)}</b>
            {!isCurrent && <Link prefetch={false} className="btn sm line" href={`/dashboard/ponto?mes=${addMonths(month, 1)}`} aria-label="Próximo mês">›</Link>}
            {!isCurrent && <Link prefetch={false} className="btn sm ghost" href="/dashboard/ponto">Voltar para hoje</Link>}
          </div>

          {owner && people.length > 0 && <Resumo month={month} today={today} people={people} byPerson={byPerson} />}

          {people.map((p) => (
            <Mes key={p.id} name={p.name} rows={byPerson.get(p.id) ?? []} today={today} now={now} showName={owner}
              onEdit={owner ? (r) => setEdit({ r, name: p.name, value: hora(r.at) }) : undefined} />
          ))}
        </div>
      )}

      {tut && <PontoTutorial name={firstName(me.viewingAs?.name ?? me.name)} profileId={me.id} save={false} onClose={() => setTut(false)} />}

      {edit && (
        <Modal title={`Ajustar · ${pontoLabel(edit.r.tipo)}`} onClose={() => setEdit(null)}
          foot={<>
            <button className="btn danger sm" onClick={() => apagar(edit.r, edit.name)}>Apagar batida</button>
            <span style={{ flex: 1 }} />
            <button className="btn line sm" onClick={() => setEdit(null)}>Cancelar</button>
            <button className="btn sm" onClick={salvarAjuste}>Salvar</button>
          </>}>
          <p className="muted" style={{ marginTop: 0 }}>{edit.name} · {weekday(edit.r.dia)}, {fmtDay(edit.r.dia)}</p>
          <label style={{ display: 'grid', gap: 6, maxWidth: 160 }}>
            <span className="small muted">Horário</span>
            <input className="input" type="time" value={edit.value} onChange={(e) => setEdit({ ...edit, value: e.target.value })} />
          </label>
        </Modal>
      )}
    </>
  );
}

/** Cartão de quem bate o ponto: relógio, próxima batida e o que já foi registrado hoje. */
function BaterCard({ dia, now, busy, onBater }: { dia: PontoDia; now: number | null; busy: PontoTipo | null; onBater: (t: PontoTipo) => void }) {
  const next = proximas(dia);
  const s = situacao(dia);
  return (
    <section className="card" style={{ padding: '20px 22px', display: 'grid', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <p className="eyebrow" style={{ margin: 0 }}>Agora</p>
          <div style={{ fontSize: 40, fontWeight: 600, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>{now != null ? hora(new Date(now).toISOString()) : '--:--'}</div>
        </div>
        <span style={{ fontSize: 13, fontWeight: 500, padding: '4px 12px', borderRadius: 999, background: TONE[s.tone].bg, color: TONE[s.tone].fg }}>{s.label}</span>
      </div>

      {next.length > 0 ? (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {next.map((t, i) => (
            <button key={t} className={`btn${i === 0 ? '' : ' line'}`} style={{ height: 50, padding: '0 24px', fontSize: 15 }}
              disabled={busy != null} onClick={() => onBater(t)}>
              {busy === t ? 'Registrando…' : PONTO_TIPOS.find((x) => x.tipo === t)!.botao}
            </button>
          ))}
        </div>
      ) : (
        <p style={{ margin: 0 }}>Expediente de hoje encerrado. Bom descanso!</p>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
        {PONTO_TIPOS.map((t) => (
          <div key={t.tipo} style={{ background: dia[t.tipo] ? 'var(--sand-3)' : 'transparent', border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', padding: '8px 12px' }}>
            <div className="small muted">{t.label}</div>
            <b style={{ fontVariantNumeric: 'tabular-nums' }}>{dia[t.tipo] ? hora(dia[t.tipo]!.at) : '—'}</b>
          </div>
        ))}
      </div>
      {dia.entrada && now != null && (
        <p className="small muted" style={{ margin: 0 }}>
          Trabalhado hoje: <b style={{ color: 'var(--ink)' }}>{fmtMin(minutosTrabalhados(dia, now))}</b>
          {dia.almoco_saida && <> · Almoço: {fmtMin(minutosAlmoco(dia, now))}</>}
        </p>
      )}
      <p className="small muted" style={{ margin: 0 }}>O horário é o do momento do clique. Bateu errado ou esqueceu? Avise a Kim para ajustar.</p>
    </section>
  );
}

/** Tabela do mês de uma pessoa: um dia por linha, com as horas trabalhadas e o total. */
function Mes({ name, rows, today, now, showName, onEdit }: {
  name: string; rows: PontoRegistro[]; today: string; now: number | null; showName: boolean; onEdit?: (r: PontoRegistro) => void;
}) {
  const dias = [...porDia(rows).entries()].sort((a, b) => b[0].localeCompare(a[0]));
  const total = dias.reduce((s, [d, x]) => s + minutosTrabalhados(x, d === today && now != null ? now : undefined), 0);
  const cell: CSSProperties = { padding: '8px 10px', borderTop: '1px solid var(--line)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' };
  return (
    <section className="card" style={{ padding: '16px 18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <h3 style={{ margin: 0 }}>{showName ? name : 'Meu ponto no mês'}</h3>
        <span className="small muted">{dias.length} dia{dias.length === 1 ? '' : 's'} · total <b style={{ color: 'var(--ink)' }}>{fmtMin(total)}</b></span>
      </div>
      {dias.length === 0 ? (
        <p className="muted" style={{ margin: '8px 0 0' }}>Nenhuma batida neste mês.</p>
      ) : (
        <div style={{ overflowX: 'auto', marginTop: 8 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr className="small muted" style={{ textAlign: 'left' }}>
                <th style={{ padding: '6px 10px', fontWeight: 500 }}>Dia</th>
                <th style={{ padding: '6px 10px', fontWeight: 500 }}>Início</th>
                <th style={{ padding: '6px 10px', fontWeight: 500 }}>Almoço</th>
                <th style={{ padding: '6px 10px', fontWeight: 500 }}>Volta</th>
                <th style={{ padding: '6px 10px', fontWeight: 500 }}>Fim</th>
                <th style={{ padding: '6px 10px', fontWeight: 500 }}>Horas</th>
              </tr>
            </thead>
            <tbody>
              {dias.map(([d, x]) => {
                const aberto = d === today && !x.saida;
                return (
                  <tr key={d}>
                    <td style={cell}><b>{fmtDay(d)}</b> <span className="muted small">{weekday(d)}</span></td>
                    {PONTO_TIPOS.map((t) => {
                      const r = x[t.tipo];
                      return (
                        <td key={t.tipo} style={cell}>
                          {r ? (onEdit
                            ? <button className="btn ghost sm" style={{ height: 26, padding: '0 8px' }} onClick={() => onEdit(r)} title="Ajustar ou apagar">{hora(r.at)}{r.ajustado ? '*' : ''}</button>
                            : <>{hora(r.at)}{r.ajustado ? <span className="muted" title="Ajustado pela Kim">*</span> : ''}</>)
                            : <span className="muted">{d < today && t.tipo === 'saida' ? 'faltou' : '—'}</span>}
                        </td>
                      );
                    })}
                    <td style={cell}>{fmtMin(minutosTrabalhados(x, aberto && now != null ? now : undefined))}{aberto ? <span className="muted small"> até agora</span> : ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.some((r) => r.ajustado) && <p className="small muted" style={{ margin: '8px 0 0' }}>* horário ajustado</p>}
        </div>
      )}
    </section>
  );
}

/** Resumo do mês (dona): horas, média por dia, horários médios e dias com batida faltando. */
function Resumo({ month, today, people, byPerson }: {
  month: string; today: string; people: { id: string; name: string }[]; byPerson: Map<string, PontoRegistro[]>;
}) {
  const fechado = month < today.slice(0, 7);
  return (
    <section className="card" style={{ padding: '16px 18px' }}>
      <p className="eyebrow" style={{ margin: 0 }}>{fechado ? 'Fechamento do mês' : 'Resumo do mês até agora'}</p>
      <h3 style={{ margin: '4px 0 12px' }} suppressHydrationWarning>Resumo de {monthLabel(month)}</h3>
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
        {people.map((p) => {
          const r = resumoMes(byPerson.get(p.id) ?? [], today);
          const linha = (l: string, v: string) => (
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '5px 0', borderTop: '1px solid var(--line-2)' }}>
              <span className="muted">{l}</span><b style={{ fontVariantNumeric: 'tabular-nums' }}>{v}</b>
            </div>
          );
          return (
            <div key={p.id} style={{ border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', padding: '12px 14px', fontSize: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
                <b style={{ fontSize: 15 }}>{p.name}</b>
                <span style={{ fontSize: 22, fontWeight: 600 }}>{fmtMin(r.total)}</span>
              </div>
              {linha('Dias trabalhados', String(r.dias))}
              {linha('Média por dia', r.dias ? fmtMin(r.media) : '—')}
              {linha('Chegada média', r.inicioMedio != null ? fmtHora(r.inicioMedio) : '—')}
              {linha('Saída média', r.fimMedio != null ? fmtHora(r.fimMedio) : '—')}
              {linha('Almoço médio', r.almocoMedio != null ? fmtMin(r.almocoMedio) : '—')}
              {r.incompletos.length > 0 && (
                <div style={{ marginTop: 8, background: 'var(--fix-bg)', color: 'var(--fix)', borderRadius: 8, padding: '8px 10px', fontSize: 12.5 }}>
                  <b>{r.incompletos.length} dia{r.incompletos.length > 1 ? 's' : ''} com batida faltando:</b>{' '}
                  {r.incompletos.map((x) => `${fmtDay(x.dia)} (${x.falta.join(', ')})`).join(' · ')}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
