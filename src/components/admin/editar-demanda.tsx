'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/icon';
import { Modal, useUI } from '@/components/ui';
import { CargaAviso, nextFreeDay, useCarga } from '@/components/admin/carga';
import { addMonths, currentMonth, monthLabel } from '@/lib/format';
import { diaCheio } from '@/lib/carga';
import { FORMATOS, FORMATO_KEYS } from '@/lib/design';
import { REDES, TIPOS_PERFIL, TIPO_AGENDAR, isAgendamento } from '@/lib/perfil';
import type { DemandaKind } from '@/lib/demandas';
import { editDemanda, getEditDados, type EditDados } from '@/app/dashboard/subi/actions';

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

  const pessoas = [d?.assignee?.id, ...(d?.etapas ?? []).map((e) => e.profile_id)].filter((x): x is string => !!x);
  const carga = useCarga(pessoas);
  const set = (patch: Partial<EditDados>) => setD((cur) => (cur ? { ...cur, ...patch } : cur));
  // dia cheio só importa se o prazo mudou
  const cheioDue = !!d?.assignee && d.due !== orig?.due && diaCheio(carga, d.assignee.id, d.due);
  const cheioEtapa = (d?.etapas ?? []).some((e) => !e.feita && e.profile_id && e.due !== orig?.etapas?.find((o) => o.id === e.id)?.due && diaCheio(carga, e.profile_id, e.due));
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

          {/* prazo (todos menos alteração, que tem prazo por pessoa) */}
          {d.kind !== 'alteracao' && (
            <div className="field" style={{ maxWidth: 360 }}><label>Prazo{d.assignee?.name ? ` de ${d.assignee.name}` : ''}</label>
              <input className="input" type="date" value={d.due ?? ''} onChange={(e) => { set({ due: e.target.value }); setUrgente(false); }} />
              {d.assignee && d.due !== orig?.due && (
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
                    <textarea className="textarea" rows={3} value={d.links ?? ''} onChange={(e) => set({ links: e.target.value })} />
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
                <textarea className="textarea" rows={5} value={d.briefing ?? ''} onChange={(e) => set({ briefing: e.target.value })} />
              </div>
            </>
          )}

          {d.kind === 'alteracao' && (
            <>
              {(d.etapas ?? []).map((e, i) => (
                <div key={e.id} className="field" style={{ maxWidth: 360 }}>
                  <label>Prazo de {e.name}{e.feita ? ' (já fez)' : ''}</label>
                  <input className="input" type="date" value={e.due ?? ''} disabled={e.feita}
                    onChange={(ev) => { set({ etapas: d.etapas!.map((x, k) => (k === i ? { ...x, due: ev.target.value } : x)) }); setUrgente(false); }} />
                  {!e.feita && e.profile_id && e.due !== orig?.etapas?.find((o) => o.id === e.id)?.due && (
                    <CargaAviso who={e.name} id={e.profile_id} due={e.due} carga={carga} urgente={urgente} setUrgente={setUrgente} />
                  )}
                </div>
              ))}
              <div className="field"><label>Observação para a equipe</label>
                <textarea className="textarea" rows={4} value={d.forward_note ?? ''} onChange={(e) => set({ forward_note: e.target.value })} />
              </div>
            </>
          )}

          {d.kind === 'design' && (
            <>
              <div className="field"><label>Formato da arte</label>
                <div className="chips">
                  {FORMATO_KEYS.map((k) => <button key={k} type="button" className={`chip-opt${d.formato === k ? ' on' : ''}`} onClick={() => set({ formato: k })}>{FORMATOS[k].label}</button>)}
                </div>
              </div>
              <div className="field" style={{ maxWidth: 360 }}><label>Data de publicação</label>
                <input className="input" type="date" value={d.publish_date ?? ''} onChange={(e) => set({ publish_date: e.target.value })} />
              </div>
              <div className="field"><label>Referências</label>
                <textarea className="textarea" rows={2} value={d.referencias ?? ''} onChange={(e) => set({ referencias: e.target.value })} />
              </div>
              <div className="field"><label>Observações</label>
                <textarea className="textarea" rows={3} value={d.observacoes ?? ''} onChange={(e) => set({ observacoes: e.target.value })} />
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
                <textarea className="textarea" rows={5} value={d.briefing ?? ''} onChange={(e) => set({ briefing: e.target.value })} />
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
                <div className="pf-check" style={{ gap: 8 }}>
                  {(d.itens ?? []).map((it, i) => (
                    <div key={i} className="ag-row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}>
                      <input className="input" value={it.detalhe} placeholder="Link ou descrição · quando"
                        onChange={(e) => set({ itens: d.itens!.map((x, k) => (k === i ? { ...x, detalhe: e.target.value } : x)) })} />
                      {d.itens!.length > 1 && <button type="button" className="btn sm ghost" aria-label="Tirar" onClick={() => set({ itens: d.itens!.filter((_, k) => k !== i) })}>Tirar</button>}
                    </div>
                  ))}
                </div>
                <div><button type="button" className="btn sm line" style={{ marginTop: 8 }} onClick={() => set({ itens: [...(d.itens ?? []), { tipo: TIPO_AGENDAR, detalhe: '', feito: false }] })}>Mais um conteúdo</button></div>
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
                <textarea className="textarea" rows={3} value={d.observacao ?? ''} onChange={(e) => set({ observacao: e.target.value })} />
              </div>
            </>
          )}
          {!urgente && (cheioDue || cheioEtapa) && <p className="small" style={{ color: 'var(--late)', margin: 0 }}>Escolha outro dia ou marque “Muito urgente” para salvar.</p>}
        </>
      )}
    </Modal>
  );
}
