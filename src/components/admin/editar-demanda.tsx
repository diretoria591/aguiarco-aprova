'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, type TextareaHTMLAttributes } from 'react';
import { Icon } from '@/components/icon';
import { Modal, useUI } from '@/components/ui';
import { CargaAviso, nextFreeDay, useCarga } from '@/components/admin/carga';
import { addMonths, currentMonth, monthLabel, todayYMD } from '@/lib/format';
import { ConteudoEditor, conteudoVazio, fromItem, toItem } from '@/components/admin/agendamento-ui';
import { diaCheio } from '@/lib/carga';
import { FORMATOS, FORMATO_KEYS, formatosDe } from '@/lib/design';
import { REDES, TIPOS_PERFIL, isAgendamento } from '@/lib/perfil';
import type { DemandaKind } from '@/lib/demandas';
import { editDemanda, getEditDados, type EditDados } from '@/app/dashboard/subi/actions';

/** Caixa de texto que cresce com o texto (nada de rolar dentro dela para ler tudo). */
function AutoTextarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [props.value]);
  return <textarea {...props} ref={ref} style={{ minHeight: 52, resize: 'none', overflow: 'hidden', ...props.style }} />;
}

/** Botão "Editar" que abre o formulário da demanda. */
export function EditarBtn({ kind, id }: { kind: DemandaKind; id: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn sm line" onClick={() => setOpen(true)}><Icon name="edit" />Editar</button>
      {open && <EditarDemanda kind={kind} id={id} onClose={() => setOpen(false)} />}
    </>
  );
}

function EditarDemanda({ kind, id, onClose }: { kind: DemandaKind; id: string; onClose: () => void }) {
  const router = useRouter();
  const { toast } = useUI();
  const [d, setD] = useState<EditDados | null>(null);
  const [orig, setOrig] = useState<EditDados | null>(null);
  const [urgente, setUrgente] = useState(false);
  const [busy, setBusy] = useState(false);
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

  useEffect(() => {
    getEditDados(kind, id).then((r) => {
      if (!r.ok) { toast(r.error, 'err'); onClose(); return; }
      setD(r.dados); setOrig(r.dados);
    });
  }, [kind, id]); // eslint-disable-line react-hooks/exhaustive-deps

  const pessoas = [...new Set([d?.assignee?.id, ...(d?.etapas ?? []).map((e) => e.profile_id), ...(d?.opcoes ?? []).map((p) => p.id)].filter((x): x is string => !!x))];
  const carga = useCarga(pessoas);
  const set = (patch: Partial<EditDados>) => setD((cur) => (cur ? { ...cur, ...patch } : cur));
  // dia cheio só importa se o prazo mudou
  const trocou = !!d?.assignee && d.assignee.id !== orig?.assignee?.id;
  const cheioDue = !!d?.assignee && (d.due !== orig?.due || trocou) && diaCheio(carga, d.assignee.id, d.due);
  const mudouEtapa = (e: NonNullable<EditDados['etapas']>[number]) => { const o = orig?.etapas?.find((x) => x.id === e.id); return e.due !== o?.due || e.profile_id !== o?.profile_id; };
  const cheioEtapa = (d?.etapas ?? []).some((e) => !e.feita && e.profile_id && mudouEtapa(e) && diaCheio(carga, e.profile_id, e.due));
  const bloqueado = (cheioDue || cheioEtapa) && !urgente;

  async function save() {
    if (!d) return;
    setBusy(true);
    const r = await editDemanda(kind, id, d, urgente);
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast('Demanda atualizada. Quem faz recebe o aviso do que mudou.');
    if (r.warning) toast(r.warning, 'err');
    router.refresh();
    onClose();
  }

  return (
    <Modal title={<>Editar <b>demanda</b></>} onClose={onClose}
      foot={<>
        <button className="btn line" onClick={onClose} disabled={busy}>Cancelar</button>
        <button className="btn" onClick={save} disabled={busy || !d || bloqueado}><Icon name="check" />{busy ? 'Salvando…' : 'Salvar'}</button>
      </>}>
      {!d ? <p className="muted">Carregando…</p> : (
        <>
          <p className="small muted" style={{ margin: '0 0 14px' }}>{d.title}</p>

          {/* o que quem faz já anexou */}
          {(!!d.anexos?.length || !!d.entrega) && (
            <div className="alt-ask" style={{ marginBottom: 14, display: 'grid', gap: 6 }}>
              <b>Já anexado</b>
              {d.anexos?.map((a) => (
                <a key={a.url} href={a.url} target="_blank" rel="noopener noreferrer" style={{ overflowWrap: 'anywhere' }}><Icon name="link" /> {a.label}</a>
              ))}
              {d.entrega && <span className="small" style={{ whiteSpace: 'pre-wrap' }}>Recado da entrega: {d.entrega}</span>}
            </div>
          )}

          <div className="field"><label>Nome da demanda <span className="muted small">(opcional)</span></label>
            <input className="input" value={d.nome ?? ''} maxLength={120} onChange={(e) => set({ nome: e.target.value })} placeholder="Ex.: Recesso de fim de ano" />
          </div>

          {/* passar para outra pessoa */}
          {d.kind !== 'alteracao' && !!d.opcoes?.length && (
            <div className="field" style={{ maxWidth: 360 }}><label>Quem faz</label>
              <select className="input" value={d.assignee?.id ?? ''} onChange={(e) => { const p = d.opcoes!.find((x) => x.id === e.target.value); if (p) { set({ assignee: p }); setUrgente(false); } }}>
                {!d.assignee && <option value="">Escolha…</option>}
                {d.opcoes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              {trocou && <p className="small muted" style={{ margin: '6px 0 0' }}><Icon name="right" /> Passa de <b>{orig?.assignee?.name || 'ninguém'}</b> para <b>{d.assignee!.name}</b>. As duas recebem o aviso.</p>}
            </div>
          )}

          {/* prazo (todos menos alteração, que tem prazo por pessoa) */}
          {d.kind !== 'alteracao' && (
            <div className="field" style={{ maxWidth: 360 }}><label>Prazo{d.assignee?.name ? ` de ${d.assignee.name}` : ''}</label>
              <input className="input" type="date" value={d.due ?? ''} onChange={(e) => { set({ due: e.target.value }); setUrgente(false); }} />
              {d.assignee && (d.due !== orig?.due || trocou) && (
                <CargaAviso who={d.assignee.name || 'A pessoa'} id={d.assignee.id} due={d.due} carga={carga} urgente={urgente} setUrgente={setUrgente}
                  livre={d.due ? nextFreeDay(carga, d.assignee.id, d.assignee.days, d.due) : undefined} onLivre={() => set({ due: nextFreeDay(carga, d.assignee!.id, d.assignee!.days, d.due!) })} />
              )}
            </div>
          )}

          {d.kind === 'roteiro' && (
            <>
              {d.tipo === 'stories' ? (
                <>
                  <div className="field"><label>Objetivo</label>
                    <input className="input" value={d.objetivo ?? ''} maxLength={1000} onChange={(e) => set({ objetivo: e.target.value })} />
                  </div>
                  <div className="row2">
                    <div className="field"><label>Sequência começa em</label><input className="input" type="date" value={d.periodo_inicio ?? ''} onChange={(e) => set({ periodo_inicio: e.target.value })} /></div>
                    <div className="field"><label>Sequência termina em</label><input className="input" type="date" value={d.periodo_fim ?? ''} min={d.periodo_inicio ?? undefined} onChange={(e) => set({ periodo_fim: e.target.value })} /></div>
                  </div>
                  <div className="field"><label>Material e links</label>
                    <AutoTextarea className="textarea" rows={3} value={d.links ?? ''} onChange={(e) => set({ links: e.target.value })} />
                  </div>
                </>
              ) : (
                <div className="row2">
                  <div className="field"><label>Quantos</label>
                    <input className="input" type="number" min={1} max={60} value={d.quantidade ?? 1} onChange={(e) => set({ quantidade: Number(e.target.value) || 1 })} />
                  </div>
                  <div className="field"><label>Para qual material (opcional)</label>
                    <input className="input" value={d.material ?? ''} maxLength={200} onChange={(e) => set({ material: e.target.value })} />
                  </div>
                </div>
              )}
              <div className="field"><label>Briefing</label>
                <AutoTextarea className="textarea" rows={5} value={d.briefing ?? ''} onChange={(e) => set({ briefing: e.target.value })} />
              </div>
            </>
          )}

          {d.kind === 'alteracao' && (
            <>
              {(d.etapas ?? []).map((e, i) => (
                <div key={e.id} className="field" style={{ maxWidth: 360 }}>
                  {!e.feita && !!d.opcoes?.length && (
                    <>
                      <label>{i === 0 ? '1ª pessoa' : '2ª pessoa'}</label>
                      <select className="input" style={{ marginBottom: 8 }} value={e.profile_id ?? ''}
                        onChange={(ev) => { const p = d.opcoes!.find((x) => x.id === ev.target.value); if (p) { set({ etapas: d.etapas!.map((x, k) => (k === i ? { ...x, profile_id: p.id, name: p.name } : x)) }); setUrgente(false); } }}>
                        {!e.profile_id && <option value="">Escolha…</option>}
                        {d.opcoes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </>
                  )}
                  <label>Prazo de {e.name}{e.feita ? ' (já fez)' : ''}</label>
                  <input className="input" type="date" value={e.due ?? ''} disabled={e.feita}
                    onChange={(ev) => { set({ etapas: d.etapas!.map((x, k) => (k === i ? { ...x, due: ev.target.value } : x)) }); setUrgente(false); }} />
                  {!e.feita && e.profile_id && mudouEtapa(e) && (
                    <CargaAviso who={e.name} id={e.profile_id} due={e.due} carga={carga} urgente={urgente} setUrgente={setUrgente} />
                  )}
                </div>
              ))}
              <div className="field"><label>Observação para a equipe</label>
                <AutoTextarea className="textarea" rows={4} value={d.forward_note ?? ''} onChange={(e) => set({ forward_note: e.target.value })} />
              </div>
            </>
          )}

          {d.kind === 'design' && (
            <>
              <div className="field"><label>Formato da arte <span className="muted small">(pode marcar mais de um)</span></label>
                <div className="chips">
                  {FORMATO_KEYS.map((k) => {
                    const cur = formatosDe(d);
                    const on = cur.includes(k);
                    const next = on ? (cur.length > 1 ? cur.filter((x) => x !== k) : cur) : FORMATO_KEYS.filter((x) => x === k || cur.includes(x));
                    return <button key={k} type="button" aria-pressed={on} className={`chip-opt${on ? ' on' : ''}`} onClick={() => set({ formatos: next, formato: next[0] })}>{FORMATOS[k].label}</button>;
                  })}
                </div>
              </div>
              <div className="field" style={{ maxWidth: 360 }}><label>Data de publicação</label>
                <input className="input" type="date" value={d.publish_date ?? ''} onChange={(e) => set({ publish_date: e.target.value })} />
              </div>
              <div className="field"><label>Referências</label>
                <AutoTextarea className="textarea" rows={2} value={d.referencias ?? ''} onChange={(e) => set({ referencias: e.target.value })} />
              </div>
              <div className="field"><label>Observações</label>
                <AutoTextarea className="textarea" rows={3} value={d.observacoes ?? ''} onChange={(e) => set({ observacoes: e.target.value })} />
              </div>
            </>
          )}

          {d.kind === 'planejamento' && (
            <>
              <div className="field" style={{ maxWidth: 360 }}><label>Planejamento de</label>
                <select className="input" value={d.ref_month ?? ''} onChange={(e) => set({ ref_month: e.target.value })}>
                  {[...new Set([d.ref_month ?? '', ...[0, 1, 2].map((k) => addMonths(currentMonth(), k))])].filter(Boolean).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
                </select>
              </div>
              <div className="field"><label>Briefing</label>
                <AutoTextarea className="textarea" rows={5} value={d.briefing ?? ''} onChange={(e) => set({ briefing: e.target.value })} />
              </div>
            </>
          )}

          {d.kind === 'perfil' && (
            <>
              {d.sem_cadastro && (
                <div className="field"><label>Cliente</label>
                  <input className="input" value={d.client_name ?? ''} maxLength={200} onChange={(e) => set({ client_name: e.target.value })} />
                </div>
              )}
              <div className="field"><label>Rede</label>
                <div className="chips">
                  {REDES.map((r) => {
                    const on = (d.redes ?? []).includes(r);
                    return <button key={r} type="button" className={`chip-opt${on ? ' on' : ''}`} onClick={() => set({ redes: on ? d.redes!.filter((x) => x !== r) : [...(d.redes ?? []), r] })}>{r}</button>;
                  })}
                </div>
              </div>
              {isAgendamento({ itens: d.itens }) ? (
              <div className="field"><label>Conteúdos para agendar</label>
                <div className="ag-list">
                  {(d.itens ?? []).map((it, i) => (
                    <ConteudoEditor key={i} n={i + 1} c={fromItem(it)} today={todayYMD()}
                      onChange={(c) => set({ itens: d.itens!.map((x, k) => (k === i ? { ...toItem(c), feito: x.feito } : x)) })}
                      onRemove={d.itens!.length > 1 ? () => set({ itens: d.itens!.filter((_, k) => k !== i) }) : undefined} />
                  ))}
                </div>
                <div><button type="button" className="btn sm line" style={{ marginTop: 8 }} onClick={() => set({ itens: [...(d.itens ?? []), { ...toItem(conteudoVazio()), feito: false }] })}>Mais um conteúdo</button></div>
              </div>
              ) : (
              <div className="field"><label>O que mudar</label>
                <div className="chips" style={{ marginBottom: 8 }}>
                  {TIPOS_PERFIL.map((t) => {
                    const on = (d.itens ?? []).some((i) => i.tipo === t.key);
                    return <button key={t.key} type="button" className={`chip-opt${on ? ' on' : ''}`}
                      onClick={() => set({ itens: on ? d.itens!.filter((i) => i.tipo !== t.key) : [...(d.itens ?? []), { tipo: t.key, detalhe: '', feito: false }] })}>{t.label}</button>;
                  })}
                </div>
                <div className="pf-check" style={{ gap: 8 }}>
                  {(d.itens ?? []).map((it, i) => (
                    <div key={it.tipo} className="pf-item">
                      <b>{TIPOS_PERFIL.find((t) => t.key === it.tipo)?.label}</b>
                      <input className="input" value={it.detalhe} placeholder={TIPOS_PERFIL.find((t) => t.key === it.tipo)?.hint}
                        onChange={(e) => set({ itens: d.itens!.map((x, k) => (k === i ? { ...x, detalhe: e.target.value } : x)) })} />
                    </div>
                  ))}
                </div>
              </div>
              )}
              <div className="field"><label>Observação</label>
                <AutoTextarea className="textarea" rows={3} value={d.observacao ?? ''} onChange={(e) => set({ observacao: e.target.value })} />
              </div>
            </>
          )}
          {!urgente && (cheioDue || cheioEtapa) && <p className="small" style={{ color: 'var(--late)', margin: 0 }}>Escolha outro dia ou marque “Muito urgente” para salvar.</p>}
        </>
      )}
    </Modal>
  );
}
