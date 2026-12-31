'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Modal, useUI } from '@/components/ui';
import { pedirAlteracaoVideo } from '@/app/dashboard/demandas/edicoes-actions';
import { Icon } from '@/components/icon';
import { DemandaRowCard } from '@/app/dashboard/subi/subi-view';
import type { DemandaRow } from '@/lib/demandas';
import { ClientePill } from '@/components/admin/filtros-demanda';
import { addDays, dayLabel } from '@/lib/alteracoes';
import { fmtDate } from '@/lib/format';
import Link from 'next/link';
import { PESOS_DESDE, PONTOS, PONTOS_PESO } from '@/lib/ranking';
import { FEITO_DIAS, type QuadroCard } from '@/lib/quadro';
import { ehEuropa, type CoresClientes } from '@/lib/cliente-cor';
import { Avatar } from '@/components/admin/foto';
import type { VideosEditora } from '@/lib/edicoes';

const EDITORA = '__editora';
const diaMes = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;

const primeiro = (n: string) => n.trim().split(/\s+/)[0] || n;
/** chave do cartão ("d:id") → chave da demanda ("design:id") */
const KIND: Record<string, DemandaRow['kind']> = { r: 'roteiro', a: 'alteracao', d: 'design', p: 'planejamento', f: 'perfil', t: 'tarefa' };
const rowKey = (cardKey: string) => { const [k, id] = cardKey.split(':'); return `${KIND[k]}:${id}`; };

/** Alterações do mesmo cliente e da mesma pessoa viram um cartão só (o resto fica igual). */
function juntar(list: QuadroCard[]): QuadroCard[][] {
  const out: QuadroCard[][] = [];
  const m = new Map<string, QuadroCard[]>();
  for (const c of list) {
    if (c.tipo !== 'Alteração') { out.push([c]); continue; }
    const k = `${c.cliente}|${c.quemId ?? ''}`;
    const g = m.get(k);
    if (g) g.push(c); else { const n = [c]; m.set(k, n); out.push(n); }
  }
  return out;
}

/** Prazo em palavras: "hoje", "amanhã", "atrasado 2 dias", "sex, 04/12". */
function prazo(c: QuadroCard, today: string) {
  if (c.col === 'feito') return c.feitoEm ? `feito ${fmtDate(c.feitoEm)}` : 'feito';
  if (!c.due) return 'sem prazo';
  if (c.late) {
    const dias = Math.round((Date.parse(today) - Date.parse(c.due)) / 86400e3);
    return `atrasado ${dias} dia${dias > 1 ? 's' : ''}`;
  }
  if (c.due === today) return 'hoje';
  if (c.due === addDays(today, 1)) return 'amanhã';
  return dayLabel(c.due);
}

/** Domingo da semana que vem (segunda = início da semana). */
function fimProximaSemana(today: string) {
  const dow = ((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7) + 1; // 1 = seg … 7 = dom
  return addDays(today, 7 - dow + 7);
}

/**
 * Quadro da equipe (só leitura), por prazo: vencido, hoje, amanhã, até a próxima semana e depois; com filtro por pessoa.
 */
export function Quadro({ cards, rows = [], today, cores, equipe = true, meId, videosEditora }: {
  cards: QuadroCard[]; today: string; cores?: CoresClientes;
  /** demandas abertas completas: abrem ao clicar no cartão */
  rows?: DemandaRow[];
  /** false: quadro só da pessoa (sem escolher quem) */ equipe?: boolean;
  /** quem está vendo: a demanda dela abre pronta para trabalhar */ meId?: string;
  /** vídeos que a editora (Letícia) entregou: ela não recebe demandas aqui, mas tem a aba dela para localizar os vídeos */
  videosEditora?: VideosEditora | null;
}) {
  const router = useRouter();
  const [who, setWho] = useState('');
  /** quadro da pessoa: o que é para mais pra frente fica desfocado até ela pedir para ver (para focar no agora) */
  const [verDepois, setVerDepois] = useState(false);
  const [sel, setSel] = useState<QuadroCard | null>(null);
  /** demanda minha: abre ela sozinha, pronta para trabalhar (no quadro da equipe, a dos outros abre aqui mesmo para ver) */
  const minha = (c: QuadroCard) => !equipe || (!!meId && c.quemId === meId);
  const irPara = (g: QuadroCard[]) => router.push(`/dashboard/demandas?aba=fazer&abrir=${g.map((c) => rowKey(c.key)).join(',')}`);
  const abrir = (c: QuadroCard) => (c.href ? router.push(c.href) : c.col !== 'feito' && minha(c) ? irPara([c]) : setSel(c));
  const abrirGrupo = (g: QuadroCard[]) => (minha(g[0]) ? irPara(g) : setGrupo(g));
  /** botão visível "Abrir" dentro do cartão (o cartão inteiro também abre) */
  const botao = (fn: () => void) => (
    <button type="button" className="btn sm quadro-abrir" onClick={(e) => { e.stopPropagation(); fn(); }}><Icon name="eye" />Abrir</button>
  );
  /** grupo de alterações aberto (mesmo cliente, mesma pessoa, mesma coluna) */
  const [grupo, setGrupo] = useState<QuadroCard[] | null>(null);
  // vídeos da editora: pedir alteração (volta para a fila dela com a tarja "Foi pedida alteração")
  const { toast } = useUI();
  const [altVideo, setAltVideo] = useState<string | null>(null);
  const [altTexto, setAltTexto] = useState('');
  const [altPrazo, setAltPrazo] = useState(addDays(today, 1));
  const [altBusy, setAltBusy] = useState(false);
  async function enviarAltVideo(id: string) {
    setAltBusy(true);
    const r = await pedirAlteracaoVideo(id, altTexto, altPrazo);
    setAltBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(`Alteração pedida. Voltou para a ${primeiro(videosEditora?.nome ?? 'editora')} editar.`);
    setAltVideo(null); setAltTexto('');
    router.refresh();
  }
  const byKey = new Map(rows.map((r) => [`${r.kind}:${r.id}`, r]));
  const selRow = sel ? byKey.get(rowKey(sel.key)) : undefined;
  const pessoas = [...new Map(cards.filter((c) => c.quemId).map((c) => [c.quemId!, c.quem])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
  const shown = cards.filter((c) => !who || c.quemId === who);
  // ordem de prioridade em cada coluna: Europa (fuso) → marcadas como prioridade → atrasadas → prazo
  const eu = (c: QuadroCard) => ehEuropa(c.cliente, cores);
  const prio = (c: QuadroCard) => /prioridade/i.test(c.titulo);
  const porPrazo = (a: QuadroCard, b: QuadroCard) => Number(eu(b)) - Number(eu(a)) || Number(prio(b)) - Number(prio(a))
    || Number(b.late) - Number(a.late) || (a.due ?? '9').localeCompare(b.due ?? '9');
  const seloEu = <span className="eu-selo">⭐ Prioridade Europa</span>;
  // por prazo: só o que ainda está para fazer (a fazer + fazendo)
  const abertos = shown.filter((c) => c.col === 'afazer' || c.col === 'fazendo').sort(porPrazo);
  const amanha = addDays(today, 1);
  const fimProx = fimProximaSemana(today);
  const fora = { revisao: shown.filter((c) => c.col === 'revisao').length, feito: shown.filter((c) => c.col === 'feito').length };
  type Col = { key: string; label: string; list: QuadroCard[]; vazio: string; hot?: boolean; foco?: boolean };
  // só por prazo (o "por andamento" confundia)
  const cols: Col[] = [
    { key: 'vencido', label: 'Vencido', list: abertos.filter((c) => !!c.due && c.due < today), vazio: 'Nada vencido. 👏', hot: true },
    { key: 'hoje', label: 'Vence hoje', list: abertos.filter((c) => c.due === today), vazio: 'Nada para hoje.' },
    { key: 'amanha', label: 'Vence amanhã', list: abertos.filter((c) => c.due === amanha), vazio: 'Nada para amanhã.' },
    { key: 'semana', label: 'Até a próxima semana', list: abertos.filter((c) => !!c.due && c.due > amanha && c.due <= fimProx), vazio: 'Nada por aqui.' },
    { key: 'depois', label: 'Mais para frente', list: abertos.filter((c) => !c.due || c.due > fimProx), vazio: 'Nada por aqui.', foco: !equipe },
  ];
  return (
    <>
      {equipe && <div className="chips" style={{ marginBottom: 14, alignItems: 'center' }} role="group" aria-label="Ver de">
        <span className="small muted">Ver de:</span>
        <button type="button" className={`chip-opt${!who ? ' on' : ''}`} onClick={() => setWho('')}>Todos</button>
        {pessoas.map(([id, nome]) => (
          <button key={id} type="button" className={`chip-opt${who === id ? ' on' : ''}`} onClick={() => setWho(who === id ? '' : id)}>{primeiro(nome)}</button>
        ))}
        {videosEditora && (
          <button type="button" className={`chip-opt${who === EDITORA ? ' on' : ''}`} onClick={() => setWho(who === EDITORA ? '' : EDITORA)}>{primeiro(videosEditora.nome)}</button>
        )}
      </div>}
      {who === EDITORA && videosEditora ? (
        <div className="card">
          <div style={{ padding: '14px 18px 0' }}>
            <b>Vídeos que a {primeiro(videosEditora.nome)} entregou</b>
            <div className="small muted">Últimos 90 dias, do mais recente para o mais antigo. Ela não recebe demandas por aqui: os pedidos de edição ficam em “Que eu pedi”.</div>
          </div>
          {!videosEditora.itens.length && <p className="small muted" style={{ padding: '10px 18px' }}>Nada entregue nos últimos 90 dias.</p>}
          <div className="ed-lista">
            {videosEditora.itens.map((v) => (
              <div key={v.id} className="ed-item">
                <div className="ed-info">
                  <b>{v.cliente}</b>{v.tipo === 'captacao' && <span className="role-tag">Captação</span>}
                  <div className="muted small">{diaMes(v.entregue_em)}{v.video ? ` · ${v.video}` : ''}</div>
                </div>
                <div className="ed-acoes">
                  <a className="btn sm line" href={v.link} target="_blank" rel="noreferrer"><Icon name={v.tipo === 'captacao' ? 'ext' : 'play'} />{v.tipo === 'captacao' ? 'Abrir pasta' : 'Ver vídeo'}</a>
                  {v.tipo !== 'captacao' && altVideo !== v.id && <button type="button" className="btn sm line" onClick={() => { setAltVideo(v.id); setAltTexto(''); setAltPrazo(addDays(today, 1)); }}><Icon name="edit" />Solicitar alteração</button>}
                </div>
                {altVideo === v.id && (
                  <div className="ed-alt-form" style={{ flexBasis: '100%', display: 'grid', gap: 8, marginTop: 8 }}>
                    <label className="small" htmlFor={`altv-${v.id}`}><b>O que a {primeiro(videosEditora.nome)} precisa alterar?</b></label>
                    <textarea id={`altv-${v.id}`} className="textarea" rows={3} autoFocus value={altTexto} onChange={(e) => setAltTexto(e.target.value)} placeholder="Ex.: tirar o trecho dos 0:12 aos 0:18, colocar legenda, trocar a música…" />
                    <div className="row" style={{ alignItems: 'center' }}>
                      <label className="small" htmlFor={`altvp-${v.id}`}>Prazo</label>
                      <input id={`altvp-${v.id}`} className="input" type="date" min={today} value={altPrazo} onChange={(e) => setAltPrazo(e.target.value)} style={{ maxWidth: 180 }} />
                      <button type="button" className="btn sm" disabled={altBusy || !altTexto.trim()} onClick={() => enviarAltVideo(v.id)}><Icon name="send" />{altBusy ? 'Enviando…' : `Mandar para a ${primeiro(videosEditora.nome)}`}</button>
                      <button type="button" className="btn sm ghost" onClick={() => setAltVideo(null)}>Cancelar</button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : <div className="quadro quadro-prazo">
        {cols.map((col) => {
          const list = col.list;
          const borrado = !!col.foco && !verDepois && list.length > 0;
          const cartoes = juntar(list).map((g) => {
                if (g.length > 1) {
                  const c = g[0];
                  const late = g.some((x) => x.late);
                  const due = g.map((x) => x.due).filter((d): d is string => !!d).sort()[0] ?? null;
                  const p = prazo({ ...c, due, late }, today);
                  return (
                    <article key={`g:${c.key}`} className={`quadro-card clicavel${late ? ' late' : ''}${eu(c) ? ' europa' : ''}`} role="button" tabIndex={0}
                      title="Abrir as alterações" onClick={() => abrirGrupo(g)} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); abrirGrupo(g); } }}>
                      {eu(c) && seloEu}
                      <b>Alterações {c.cliente} · {g.length} conteúdos</b>
                      <div className="quadro-tags"><ClientePill nome={c.cliente} cores={cores} /><span className="small muted">Alterações</span></div>
                      <div className="quadro-meta">
                        <span className={late ? 'atrasado' : ''} suppressHydrationWarning>{p}</span>
                        <Avatar id={c.quemId} name={c.quem} className="quadro-av" letras={1} />
                      </div>
                      {botao(() => abrirGrupo(g))}
                    </article>
                  );
                }
                const c = g[0];
                return (
                <article key={c.key} className={`quadro-card clicavel${c.late ? ' late' : ''}${eu(c) ? ' europa' : ''}`} role="button" tabIndex={0}
                  title="Abrir a demanda" onClick={() => abrir(c)} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); abrir(c); } }}>
                  {eu(c) && seloEu}
                  <b>{c.titulo}</b>
                  <div className="quadro-tags"><ClientePill nome={c.cliente} cores={cores} /><span className="small muted">{c.tipo}</span></div>
                  {c.espera && <span className="espera-selo" style={{ alignSelf: 'flex-start' }}>⏳ {c.espera}</span>}
                  {c.proximo && <span className="ultima-selo">{c.recesso ? (c.proximo === 'cliente' ? '🌴 Falta só você para fechar e entrar em recesso' : `🌴 Feche antes do recesso · depois vai para ${c.proximo}`) : c.proximo === 'cliente' ? '🌿 Falta só você para ir ao cliente' : `🌿 Depois vai para ${c.proximo}`}</span>}
                  <div className="quadro-meta">
                    <span className={c.late ? 'atrasado' : ''} suppressHydrationWarning>{prazo(c, today)}</span>
                    <Avatar id={c.quemId} name={c.quem} className="quadro-av" letras={1} />
                  </div>
                  {botao(() => abrir(c))}
                </article>
                );
              });
          return (
            <section key={col.key} className={`quadro-col${col.hot ? ' hot' : ''}${borrado ? ' foco' : ''}`} aria-label={col.label}>
              <h3><span>{col.label}</span><span className="cnt">{list.length}</span></h3>
              {!list.length && <p className="small muted" style={{ margin: '4px 6px' }}>{col.vazio}</p>}
              {col.key === 'hoje' && list.length > 0 && (
                <div className="quadro-hoje-msg">
                  <b>⏰ Não deixe para amanhã o que vence hoje!</b>
                  {today.slice(0, 7) >= PESOS_DESDE
                    ? <span>Entregando hoje, cada demanda vale de <b>+{PONTOS_PESO.pequena.noDia} a +{PONTOS_PESO.grande.noDia} pontos</b> no ranking, conforme o tamanho (e mais um bônus se não voltar para ajuste). Se atrasar, você <b>perde pontos</b>.</span>
                    : <span>Entregando hoje, cada demanda vale <b>+{PONTOS.noDia} pontos</b> no ranking (e mais <b>+{PONTOS.semRetrabalho}</b> se não voltar para ajuste). Se atrasar, você <b>perde {Math.abs(PONTOS.atrasada)} pontos</b>.</span>}
                  <Link prefetch={false} href="/dashboard/ranking" className="quadro-bonus-link">Confira na aba Ranking quais demandas pontuam →</Link>
                </div>
              )}
              {col.key === 'amanha' && list.length > 0 && (
                <div className="quadro-bonus-msg">
                  <b>🚀 Quer subir no ranking?</b>
                  {today.slice(0, 7) >= PESOS_DESDE
                    ? <span>Entregou as demandas de hoje? Adiante uma destas: entregue <b>antes do prazo</b>, cada demanda vale de <b>+{PONTOS_PESO.pequena.antes} a +{PONTOS_PESO.grande.antes} pontos</b> no ranking, conforme o tamanho. </span>
                    : <span>Entregou as demandas de hoje? Adiante uma destas: cada demanda entregue <b>antes do prazo</b> vale <b>+{PONTOS.antes} pontos</b> no ranking, e mais <b>+{PONTOS.semRetrabalho}</b> se não voltar para ajuste. </span>}
                  <Link prefetch={false} href="/dashboard/ranking" className="quadro-bonus-link">Confira na aba Ranking quais demandas pontuam →</Link>
                </div>
              )}
              {borrado ? (
                <>
                  <div className="quadro-foco-msg">
                    <b>🌿 Não se preocupe com isso agora.</b>
                    <span>Isso é para mais pra frente. Foque nas demandas de hoje e da semana: entregando bem o agora, o resto chega no tempo certo. 💛</span>
                    <button type="button" className="btn sm line" onClick={() => setVerDepois(true)}><Icon name="eye" />Ver mesmo assim (para adiantar)</button>
                  </div>
                  <div className="quadro-borrado" aria-hidden="true" inert>{cartoes}</div>
                </>
              ) : (
                <>
                  {cartoes}
                  {col.foco && verDepois && list.length > 0 && (
                    <button type="button" className="btn sm ghost" style={{ marginTop: 6 }} onClick={() => setVerDepois(false)}>Esconder de novo</button>
                  )}
                </>
              )}
            </section>
          );
        })}
      </div>}
      {who !== EDITORA && (fora.revisao > 0 || fora.feito > 0) && (
        <p className="small muted" style={{ margin: '12px 2px 0' }}>
          {[fora.revisao && `${fora.revisao} em revisão`, fora.feito && `${fora.feito} feita${fora.feito === 1 ? '' : 's'} nos últimos ${FEITO_DIAS} dias`].filter(Boolean).join(' · ')}
        </p>
      )}
      {grupo && (
        <Modal wide title={<>Alterações · <b>{grupo[0].cliente}</b></>} onClose={() => setGrupo(null)}>
          <div className="alt-list">
            {grupo.map((c) => {
              const r = byKey.get(rowKey(c.key));
              return r
                ? <DemandaRowCard key={c.key} r={r} today={today} reviewer={equipe} showPedidoPor cores={cores} onDone={() => setGrupo(null)} />
                : <div key={c.key} className="card rt-pad"><b>{c.titulo}</b><div className="small muted" suppressHydrationWarning>{c.quem} · {prazo(c, today)}</div></div>;
            })}
          </div>
        </Modal>
      )}
      {sel && (
        <Modal wide title={<>{sel.cliente} · <b>{sel.tipo}</b></>} onClose={() => setSel(null)}>
          {selRow
            ? <DemandaRowCard r={selRow} today={today} reviewer={equipe} showPedidoPor cores={cores} onDone={() => setSel(null)} />
            : (
              <div className="card rt-pad">
                <div className="alt-title" style={{ marginBottom: 6 }}>{sel.titulo}</div>
                <div className="subi-meta">
                  <span>Com: <b>{sel.quem}</b></span>
                  <span suppressHydrationWarning>{prazo(sel, today)}</span>
                </div>
                <p className="small muted" style={{ margin: '10px 0 0' }}><Icon name="check" /> Esta demanda já foi concluída.</p>
              </div>
            )}
        </Modal>
      )}
    </>
  );
}
