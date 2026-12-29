'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Icon } from '@/components/icon';
import { useUI } from '@/components/ui';
import { DayStrip } from '@/components/admin/alteracoes-ui';
import { addDays, dayLabel, doerName, dueWarnings, worksOn, type Doer, type DueWarning } from '@/lib/alteracoes';
import { forwardAlteracao, pedirAlteracaoEditora } from '@/app/dashboard/alteracoes/actions';
import { CargaAviso, nextFreeDay, useCarga } from '@/components/admin/carga';
import { cargaParaAlteracao, diaCheio } from '@/lib/carga';

/** Escolher quem faz a alteração (1ª pessoa e, se quiser, a 2ª) e o prazo de cada uma. */

export function ForwardPicker({ postId, publish, doers, editoras = [], today, onDone }: { postId: string; publish: string | null; doers: Doer[]; editoras?: { id: string; nome: string }[]; today: string; onDone?: () => void }) {
  const router = useRouter();
  const { toast } = useUI();
  const [a, setA] = useState<string | null>(null);
  // editora de vídeos (não é da equipe do Aprova): o pedido vai para o painel de edição dela
  const [ed, setEd] = useState<{ id: string; nome: string } | null>(null);
  const [dueEd, setDueEd] = useState('');
  // a editora só altera vídeo que ela editou: o sistema sabe quando o vídeo veio de um pedido dela; senão, pergunta
  const [dela, setDela] = useState(false);
  const [editouSim, setEditouSim] = useState<boolean | null>(null);
  useEffect(() => {
    if (!editoras.length) return;
    let vivo = true;
    createClient().from('editora_pedidos').select('id').eq('post_id', postId).eq('status', 'entregue').limit(1)
      .then(({ data }) => { if (vivo) setDela(!!data?.length); });
    return () => { vivo = false; };
  }, [postId, editoras.length]);
  const [b, setB] = useState<string | null>(null);
  const [dueA, setDueA] = useState('');
  const [dueB, setDueB] = useState('');
  const [obs, setObs] = useState('');
  const [busy, setBusy] = useState(false);
  const pa = doers.find((d) => d.id === a) ?? null;
  const pb = doers.find((d) => d.id === b) ?? null;
  // limite de demandas por dia: a sugestão pula o dia cheio; dia cheio só vai como "Muito urgente"
  // alterações do mesmo cliente no mesmo dia contam como 1: a carga já desconta os dias em que a pessoa tem alteração dele
  const [clientId, setClientId] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    createClient().from('posts').select('client_id').eq('id', postId).maybeSingle()
      .then(({ data }) => { if (vivo) setClientId((data as { client_id: string | null } | null)?.client_id ?? null); });
    return () => { vivo = false; };
  }, [postId]);
  const carga = cargaParaAlteracao(useCarga(doers.map((d) => d.id)), clientId);
  const [urgente, setUrgente] = useState(false);
  const cheioA = !!pa && diaCheio(carga, pa.id, dueA);
  const cheioB = !!pb && diaCheio(carga, pb.id, dueB);
  const suggest = (d: Doer, after: string) => nextFreeDay(carga, d.id, d.days, after);

  function pickEd(e: { id: string; nome: string }) {
    setEd(e); setA(null); setB(null); setDueB(''); setEditouSim(null);
    const sug = addDays(today, 2);
    setDueEd(publish && sug >= publish ? today : sug);
  }
  async function goEd() {
    if (!ed) return;
    if (!dueEd) return toast('Escolha o prazo.', 'err');
    setBusy(true);
    const r = await pedirAlteracaoEditora({ postId, editoraId: ed.id, due: dueEd, note: obs, editadoPorEla: dela || editouSim === true });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(`Pedido de alteração enviado para o painel da ${ed.nome.split(' ')[0]}`);
    router.refresh();
    onDone?.();
  }
  function pickA(id: string) {
    setEd(null);
    const d = doers.find((x) => x.id === id)!;
    const due = suggest(d, today);
    setA(id); setDueA(due); setUrgente(false);
    if (b === id) { setB(null); setDueB(''); }
    else if (pb && (!dueB || dueB <= due)) setDueB(suggest(pb, due));
  }
  function pickB(id: string | null) {
    setB(id);
    const d = doers.find((x) => x.id === id);
    setDueB(d ? suggest(d, dueA || today) : '');
  }
  function changeDueA(v: string) {
    setDueA(v); setUrgente(false);
    if (pb && v && dueB && dueB <= v) setDueB(suggest(pb, v));
  }

  const warns: { who: string; list: DueWarning[]; fix: () => void; fixLabel: string }[] = [];
  if (pa && dueA) {
    const list = dueWarnings({ who: doerName(pa), days: pa.days, due: dueA, publish, today });
    const s = worksOn(pa.days, dueA) && dueA >= today && (!publish || dueA < publish) ? dueA : suggest(pa, today);
    if (list.length) warns.push({ who: doerName(pa), list, fix: () => changeDueA(s), fixLabel: `Usar ${dayLabel(s)} para ${doerName(pa)}` });
  }
  if (pb && dueB) {
    const list = dueWarnings({ who: doerName(pb), days: pb.days, due: dueB, publish, today });
    if (dueA && dueB < dueA) list.unshift({ kind: 'off', text: `O prazo de ${doerName(pb)} precisa ser no mesmo dia ou depois do prazo de ${pa ? doerName(pa) : 'quem vem antes'} (${dayLabel(dueA)}).` });
    // mesmo dia (ex.: fim de ano): pode, mas a segunda pessoa depende de a primeira entregar cedo
    else if (dueA && dueB === dueA) list.unshift({ kind: 'tight', text: `${doerName(pb)} e ${pa ? doerName(pa) : 'quem vem antes'} no mesmo dia (${dayLabel(dueA)}): ${pa ? doerName(pa) : 'a primeira'} precisa entregar cedo.` });
    const s = suggest(pb, dueA || today);
    if (list.length) warns.push({ who: doerName(pb), list, fix: () => setDueB(s), fixLabel: `Usar ${dayLabel(s)} para ${doerName(pb)}` });
  }
  const blocking = !!(pb && dueA && dueB && dueB < dueA) || ((cheioA || cheioB) && !urgente);

  async function go() {
    if (!pa) return toast('Escolha quem altera primeiro.', 'err');
    if (!dueA || (pb && !dueB)) return toast('Escolha o prazo de cada pessoa.', 'err');
    setBusy(true);
    const r = await forwardAlteracao({ postId, note: obs, urgente, steps: [{ profileId: pa.id, due: dueA }, ...(pb ? [{ profileId: pb.id, due: dueB }] : [])] });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(`Encaminhado para ${doerName(pa)}${pb ? ` → ${doerName(pb)}` : ''}`);
    if (r.warning) toast(r.warning, 'err');
    router.refresh();
    onDone?.();
  }

  if (!doers.length) {
    return <p className="small muted alt-pick">Ninguém está marcado para fazer alterações. Marque na aba <Link prefetch={false} href="/dashboard/equipe">Equipe</Link>.</p>;
  }

  return (
    <div className="alt-pick">
      <div>
        <p className="q">1º · Quem altera primeiro?</p>
        <div className="alt-people">
          {doers.map((d) => (
            <button key={d.id} type="button" className={`person${a === d.id ? ' on' : ''}`} onClick={() => pickA(d.id)} aria-pressed={a === d.id}>
              <b>{doerName(d)}{a === d.id ? ' ✓' : ''}</b>{d.job && <span>{d.job}</span>}
            </button>
          ))}
          {editoras.map((e) => (
            <button key={e.id} type="button" className={`person${ed?.id === e.id ? ' on' : ''}`} onClick={() => pickEd(e)} aria-pressed={ed?.id === e.id}>
              <b>{e.nome.split(' ')[0]}{ed?.id === e.id ? ' ✓' : ''}</b><span>Edição de vídeo</span>
            </button>
          ))}
        </div>
        {ed && (
          <div className="alt-due">
            <label htmlFor={`due-ed-${postId}`}>Prazo da {ed.nome.split(' ')[0]}</label>
            <input id={`due-ed-${postId}`} className="input" type="date" value={dueEd} min={today} onChange={(e) => setDueEd(e.target.value)} />
            {publish && dueEd && dueEd >= publish && <span className="hint">Atenção: o prazo é no dia da publicação ou depois ({dayLabel(publish)}).</span>}
          </div>
        )}
        {pa && (
          <div className="alt-due">
            <label htmlFor={`due-a-${postId}`}>Prazo de {doerName(pa)}</label>
            <input id={`due-a-${postId}`} className="input" type="date" value={dueA} min={today} onChange={(e) => changeDueA(e.target.value)} />
            <DayStrip days={pa.days} hours={pa.hours} />
            <CargaAviso who={doerName(pa)} id={pa.id} due={dueA} carga={carga} urgente={urgente} setUrgente={setUrgente}
              livre={dueA ? suggest(pa, dueA) : undefined} onLivre={() => changeDueA(suggest(pa, dueA))} />
          </div>
        )}
      </div>

      {pa && (
        <div>
          <p className="q">2º · Depois passa para… <span>(opcional)</span></p>
          <div className="alt-people">
            {doers.filter((d) => d.id !== a).map((d) => (
              <button key={d.id} type="button" className={`person${b === d.id ? ' on' : ''}`} onClick={() => pickB(d.id)} aria-pressed={b === d.id}>
                <b>{doerName(d)}{b === d.id ? ' ✓' : ''}</b>{d.job && <span>{d.job}</span>}
              </button>
            ))}
            <button type="button" className={`person ghost${!b ? ' on' : ''}`} onClick={() => pickB(null)} aria-pressed={!b}>
              <b>Ninguém{!b ? ' ✓' : ''}</b><span>só uma pessoa</span>
            </button>
          </div>
          {pb && (
            <div className="alt-due">
              <label htmlFor={`due-b-${postId}`}>Prazo de {doerName(pb)}</label>
              <input id={`due-b-${postId}`} className="input" type="date" value={dueB} min={dueA ? addDays(dueA, 1) : today} onChange={(e) => { setDueB(e.target.value); setUrgente(false); }} />
              <DayStrip days={pb.days} hours={pb.hours} />
            <CargaAviso who={doerName(pb)} id={pb.id} due={dueB} carga={carga} urgente={urgente} setUrgente={setUrgente}
              livre={dueB ? suggest(pb, dueB) : undefined} onLivre={() => { setDueB(suggest(pb, dueB)); setUrgente(false); }} />
            </div>
          )}
        </div>
      )}

      {ed && !dela && (
        <div className="alt-warn" role="group" aria-label="Confirmar quem editou">
          <b className="t"><Icon name="alert" /> Esse vídeo foi editado pela {ed.nome.split(' ')[0]}?</b>
          <p className="small" style={{ margin: '4px 0 8px' }}>Ela só faz alteração nos vídeos que ela mesma editou (a alteração não conta como edição nova).</p>
          <div className="row">
            <button type="button" className={`btn sm${editouSim === true ? '' : ' line'}`} onClick={() => setEditouSim(true)}>Sim, foi ela</button>
            <button type="button" className={`btn sm${editouSim === false ? ' danger' : ' line'}`} onClick={() => setEditouSim(false)}>Não</button>
          </div>
          {editouSim === false && <p className="small" style={{ margin: '8px 0 0' }}>Então escolha outra pessoa da equipe acima.</p>}
          {editouSim === true && <p className="small" style={{ margin: '8px 0 0' }}>Ela também confirma no painel dela antes de começar.</p>}
        </div>
      )}
      {ed && (dela || editouSim === true) && (
        <>
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor={`obs-ed-${postId}`}>Observação para a {ed.nome.split(' ')[0]} <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
            <textarea id={`obs-ed-${postId}`} className="textarea" rows={2} value={obs} onChange={(e) => setObs(e.target.value)}
              placeholder="Ex.: cortar o começo até ela falar “oi, gente” e trocar a música." />
            <span className="hint">{dela ? `✓ Este vídeo foi editado pela ${ed.nome.split(' ')[0]}. ` : ''}O pedido do cliente já vai junto. Aparece no painel de edição dela.</span>
          </div>
          <div className="row">
            <button type="button" className="btn" disabled={busy} onClick={goEd}><Icon name="play" />Pedir alteração para a {ed.nome.split(' ')[0]}</button>
            <span className="small muted">Entra no painel de edição dela. Quando ela entregar, você recebe a demanda “Subir alteração” com o link.</span>
          </div>
        </>
      )}

      {pa && (
        <div className="field" style={{ margin: 0 }}>
          <label htmlFor={`obs-${postId}`}>Observação para a equipe <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
          <textarea id={`obs-${postId}`} className="textarea" rows={2} value={obs} onChange={(e) => setObs(e.target.value)}
            placeholder="Ex.: Quando ela fala “a foto da entrada”, é a fachada nova que está na pasta do Drive." />
          <span className="hint">Use para explicar melhor o pedido. Aparece no e-mail e na demanda de cada pessoa.</span>
        </div>
      )}

      {warns.length > 0 && (
        <div className="alt-warn" role="alert">
          <b className="t"><Icon name="alert" /> Atenção</b>
          <ul>{warns.flatMap((w) => w.list.map((x, i) => <li key={`${w.who}-${i}`}>{x.text}</li>))}</ul>
          <div className="row">
            {warns.map((w) => <button key={w.who} type="button" className="btn sm" onClick={w.fix}>{w.fixLabel}</button>)}
          </div>
        </div>
      )}

      {pa && (
        <div className="row">
          <button type="button" className="btn" disabled={busy || blocking} onClick={go}>
            <Icon name="send" />{warns.length && !blocking ? 'Tudo bem, seguir assim' : `Encaminhar: ${doerName(pa)}${pb ? ` → ${doerName(pb)}` : ''}`}
          </button>
          <span className="small muted">{doerName(pa)} recebe o e-mail agora.{pb ? ` ${doerName(pb)} recebe quando ${doerName(pa)} terminar.` : ''}</span>
        </div>
      )}
    </div>
  );
}
