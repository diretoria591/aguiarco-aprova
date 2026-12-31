'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { MIN_ENTREGAS, PESOS_DESDE, PESO_LABEL, PONTOS, PONTOS_PESO, pts, unidades, valor, type Detalhe, type DetalheSit, type RankLinha } from '@/lib/ranking';
import { dayLabel } from '@/lib/alteracoes';
import { RankingLive } from './ranking-live';
import { Avatar } from '@/components/admin/foto';
import { useUI } from '@/components/ui';

import type { Premio } from '@/lib/premios';

export type Ganhadora = { ref_month: string; profile_id: string | null; nome: string; pontos: number; premio: string; mesNome?: string };

const MEDALHA = ['🥇', '🥈', '🥉'];

export function RankingView({ linhas, detalhes, mes, mesNome, atual, proxNome, anterior, proximo, meId, dona, ganhadoras, premio = null, vistos = null }: {
  linhas: RankLinha[]; detalhes: Record<string, Detalhe[]>; mes: string; mesNome: string; atual: boolean; proxNome: string; anterior: string; proximo: string | null;
  meId: string; dona: boolean; ganhadoras: Ganhadora[];
  premio?: Premio | null; vistos?: { nome: string; terminou: boolean; em: string }[] | null;
}) {
  const g = ganhadoras.find((x) => x.ref_month === mes);
  const [aberto, setAberto] = useState<string | null>(null);
  return (
    <>
      {atual && <RankingLive />}
      <div className="hello">
        <div><p className="eyebrow">Ranking da equipe</p><h1>Ranking de <b>{mesNome}</b></h1></div>
        <div className="row" style={{ gap: 6 }}>
          <Link prefetch={false} className="btn line sm" href={`/dashboard/ranking?mes=${anterior}`}>← Mês anterior</Link>
          {proximo && <Link prefetch={false} className="btn line sm" href={`/dashboard/ranking?mes=${proximo}`}>Próximo mês →</Link>}
        </div>
      </div>
      {premio && (
        <div className="card premio-rk" style={{ maxWidth: 940 }}>
          <div className="premio-rk-topo">
            <div><p className="eyebrow">🎁 Prêmio de {mesNome}</p><h2>O que a ganhadora leva</h2></div>
            <a className="btn sm" href={`/dashboard/ranking?mes=${mes}&premio`}>Ver a revelação de novo</a>
          </div>
          <ul>{premio.itens.map((t) => <li key={t}>{t}</li>)}</ul>
          <p className="small muted" style={{ margin: 0 }}>{premio.obs}</p>
          {vistos && (
            <p className="small" style={{ margin: '10px 0 0' }}>
              <b>Quem já viu:</b> {vistos.length ? vistos.map((x) => `${x.nome}${x.terminou ? ' ✓' : ''}`).join(' · ') : 'ninguém ainda'}
              <span className="muted"> (✓ foi até o último cartão)</span>
            </p>
          )}
        </div>
      )}
      <div className="card rk" style={{ maxWidth: 940 }}>
        <p className="muted" style={{ marginTop: 0 }}>
          {atual ? <>Atualiza sozinho. O mês fecha no último dia: o que for entregue a partir de 1º de {proxNome} não conta mais para {mesNome}. No dia 5 de {proxNome} sai a ganhadora, que leva o presente do mês. 🎁</> : g ? <>🏆 Ganhadora: <b>{g.nome}</b>, com {g.pontos} pontos.</> : <>O mês fechou no dia 1º de {proxNome}. A ganhadora sai no dia 5.</>}
        </p>
        <div className="rk-zap">📵 <b>Só conta o que está no sistema.</b> Demanda pedida ou entregue pelo WhatsApp (ou fora do Aprova) não entra no ranking. Se alguém te pedir algo por WhatsApp, responda: <b>“sobe no Aprova pra mim, por favor”</b>.</div>
        {!linhas.length ? <p className="muted">Ninguém participando ainda.</p> : (
          <>
            <div className="rk-podio">
              {linhas.map((l) => (
                <button type="button" key={l.id} onClick={() => setAberto(aberto === l.id ? null : l.id)} title="Ver como fez os pontos" className={`rk-p${l.posicao === 1 && l.elegivel ? ' um' : ''}${l.id === meId ? ' eu' : ''}`}>
                  <Avatar id={l.id} name={l.nome} className="rk-av" />
                  <div className="rk-pos">{l.elegivel ? `${MEDALHA[l.posicao - 1] ?? ''} ${l.posicao}º lugar` : 'Ainda sem o mínimo'}</div>
                  <b>{l.nome}{l.id === meId ? ' (você)' : ''}</b>
                  <div className="rk-pts">{pts(l.total)}<small> pts</small></div>
                  <span className="small rk-ver">{aberto === l.id ? 'Fechar' : 'Ver como fez os pontos'}</span>
                </button>
              ))}
            </div>
            {aberto && <ComoFez l={linhas.find((x) => x.id === aberto)!} itens={detalhes[aberto] ?? []} meId={meId} onClose={() => setAberto(null)} />}
            <div style={{ overflowX: 'auto' }}>
              <table className="rk-tab">
                <thead><tr><th>Pessoa</th><th>Antes do prazo</th><th>No dia</th><th>Atrasadas</th><th>Sem retrabalho</th><th>Radar parado</th><th>Total</th></tr></thead>
                <tbody>
                  {linhas.map((l) => (
                    <tr key={l.id} className={l.id === meId ? 'eu' : undefined}>
                      <td data-l="Pessoa"><button type="button" className="linklike" onClick={() => setAberto(l.id)}><b>{l.nome}</b></button><div className="small muted">{l.entregas} concluída{l.entregas === 1 ? '' : 's'}</div></td>
                      <td data-l="Antes do prazo"><b className={l.antes ? 'rk-mais' : 'muted'}>{l.antes}</b><div className="small muted">+{l.pAntes}</div></td>
                      <td data-l="No dia"><b className={l.noDia ? 'rk-mais' : 'muted'}>{l.noDia}</b><div className="small muted">+{l.pNoDia}</div></td>
                      <td data-l="Atrasadas"><b className={l.atrasadas ? 'rk-menos' : 'muted'}>{l.atrasadas}</b><div className="small muted">{l.pAtrasadas ? `−${-l.pAtrasadas}` : '0'}</div></td>
                      <td data-l="Sem retrabalho"><b className={l.semRetrabalho ? 'rk-mais' : 'muted'}>{l.semRetrabalho}</b><div className="small muted">+{l.pSemRetrabalho}</div></td>
                      <td data-l="Radar parado"><b className={l.radar ? 'rk-menos' : 'muted'}>{l.radar}</b><div className="small muted">{l.pRadar ? `−${-l.pRadar}` : '0'}</div></td>
                      <td data-l="Total"><b style={{ fontSize: 16 }}>{pts(l.total)}</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <details className="rk-como-funciona">
          <summary>Como funciona a pontuação?</summary>
        <div className="rk-regras">
          {mes >= PESOS_DESDE ? (<>
            <div><b>📏 Cada demanda vale pelo tamanho</b>{(['pequena', 'media', 'grande'] as const).map((k) => (
              <span key={k} style={{ display: 'block' }}><b style={{ display: 'inline' }}>{PESO_LABEL[k]}:</b> antes do prazo +{PONTOS_PESO[k].antes} · no dia +{PONTOS_PESO[k].noDia} · atrasada {PONTOS_PESO[k].atrasada} · sem retrabalho +{PONTOS_PESO[k].semRetrabalho} a mais</span>))}</div>
            <div><b>🧩 O que é cada tamanho</b><b style={{ display: 'inline' }}>Pequena:</b> legenda, copy, texto, arte de story, capa de reels, alteração, ajuste de perfil. <b style={{ display: 'inline' }}>Média:</b> roteiro, arte de feed, carrossel, direcionamento de stories, edição de vídeo, relatório. <b style={{ display: 'inline' }}>Grande:</b> calendário de conteúdo (design e copy), identidade visual, site ou landing page, planejamento. Pedido com várias unidades conta por unidade (4 roteiros = 4). Tarefa vale o tamanho escolhido por quem criou (sem escolha, média). O total do mês nunca fica abaixo de zero.</div>
          </>) : (<>
          <div><b>⚡ Antes do prazo: +{PONTOS.antes}</b>Entregou antes do dia do prazo. <b>✅ No dia do prazo: +{PONTOS.noDia}</b>Entregou no dia.</div>
          <div><b>⏰ Atrasada: {PONTOS.atrasada}</b>Entregou depois do prazo. <b>✨ Sem retrabalho: +{PONTOS.semRetrabalho} a mais</b>Não voltou para ajuste. O total do mês nunca fica abaixo de zero.</div>
          </>)}
          <div><b>📡 Radar parado: {PONTOS.radar}</b>A partir de janeiro, cada dia útil em que um aviso do radar fica à mostra sem você marcar &quot;Tô ciente&quot; ou &quot;Resolvido&quot;.</div>
          <div><b>🚫 Não conta</b>Só pontua o que foi entregue e <i>marcado como concluído</i> pela Kim ou pelo João. O que ainda não foi entregue, ou ainda não foi conferido, não conta.</div>
        </div>
        <p className="small muted" style={{ margin: '10px 0 0' }}>Contam textos, artes, alterações, perfil, planejamento, relatórios e tarefas, pelo mês do prazo. Rotinas e tarefas de postar (stories, TikTok…) não contam; a partir de janeiro de 2027, tarefas de agendar e de republicar também não. Demanda que chegou para você já no dia do prazo ou atrasada (alguém passou) tem prazo até o seu próximo dia de entrega. Para concorrer ao prêmio, são pelo menos {MIN_ENTREGAS} entregas concluídas no mês.</p>
        </details>
        {ganhadoras.length > 0 && (
          <div className="rk-gan">
            <b>🏆 Ganhadoras</b>
            {ganhadoras.map((x) => <GanhadoraLinha key={x.ref_month} g={x} dona={dona} />)}
          </div>
        )}
      </div>
    </>
  );
}

/** Ganhadora do mês; a Kim anota o presente (Pix, produtinho…). */
function GanhadoraLinha({ g, dona }: { g: Ganhadora; dona: boolean }) {
  const router = useRouter();
  const { toast } = useUI();
  const [premio, setPremio] = useState(g.premio ?? '');
  const [busy, setBusy] = useState(false);
  async function salvar() {
    setBusy(true);
    const { error } = await createClient().from('ranking_ganhadoras').update({ premio: premio.trim() }).eq('ref_month', g.ref_month);
    setBusy(false);
    if (error) return toast(`Não foi possível salvar: ${error.message}`, 'err');
    toast('Presente anotado');
    router.refresh();
  }
  return (
    <div className="rk-gan-l">
      <span><b style={{ textTransform: 'capitalize' }}>{g.mesNome}</b>: {g.nome || 'sem ganhadora'}{g.nome ? ` (${g.pontos} pts)` : ''}{!dona && g.premio ? ` · 🎁 ${g.premio}` : ''}</span>
      {dona && g.nome && (
        <span className="row" style={{ gap: 6 }}>
          <input className="input sm" placeholder="Presente (ex.: Pix de R$ 100, kit de skincare)" value={premio} onChange={(e) => setPremio(e.target.value)} style={{ minWidth: 260 }} />
          <button className="btn line sm" disabled={busy || premio.trim() === (g.premio ?? '')} onClick={salvar}>Salvar</button>
        </span>
      )}
    </div>
  );
}

const SIT: Record<DetalheSit, { label: string; cls: string }> = {
  antes: { label: 'Antes do prazo ⚡', cls: 'aprovado' },
  prazo: { label: 'No dia', cls: 'aprovado' },
  atrasada: { label: 'Atrasada', cls: 'atraso' },
};

/** Como a pessoa fez os pontos: as notas e cada demanda do mês. */
function ComoFez({ l, itens, meId, onClose }: { l: RankLinha; itens: Detalhe[]; meId: string; onClose: () => void }) {
  const eu = l.id === meId;
  return (
    <div className="rk-como">
      <div className="rk-como-h">
        <b>{eu ? 'Como você fez os seus' : `Como a ${l.nome} fez os`} {pts(l.total)} pontos</b>
        <button type="button" className="btn line sm" onClick={onClose}>Fechar</button>
      </div>
      <div className="rk-contas">
        <div><span className="small muted">Antes do prazo</span><b>{l.antes} demanda{l.antes === 1 ? '' : 's'} = +{l.pAntes}</b></div>
        <div><span className="small muted">No dia do prazo</span><b>{l.noDia} demanda{l.noDia === 1 ? '' : 's'} = +{l.pNoDia}</b></div>
        <div><span className="small muted">Atrasadas</span><b>{l.atrasadas} demanda{l.atrasadas === 1 ? '' : 's'} = {l.pAtrasadas ? `−${-l.pAtrasadas}` : '0'}</b></div>
        <div><span className="small muted">Sem retrabalho</span><b>{l.semRetrabalho} demanda{l.semRetrabalho === 1 ? '' : 's'} = +{l.pSemRetrabalho}</b></div>
        {l.radar > 0 && <div><span className="small muted">Radar parado</span><b>{l.radar} × ({PONTOS.radar}) = −{-l.pRadar}</b></div>}
        <div><span className="small muted">Total</span><b>{pts(l.total)} ponto{l.total === 1 ? '' : 's'}</b>{l.pAntes + l.pNoDia + l.pSemRetrabalho + l.pAtrasadas + l.pRadar < 0 && <span className="small muted">o total não fica abaixo de zero</span>}</div>
      </div>
      {!itens.length ? <p className="small muted" style={{ margin: 0 }}>Nenhuma demanda entregue e concluída ainda neste mês.</p> : (
        <ul className="rk-itens">
          {itens.map((i) => (
            <li key={i.id}>
              <span className="rk-it-t">{i.titulo}{i.due.slice(0, 7) >= PESOS_DESDE && i.peso ? <span className="small muted"> · {PESO_LABEL[i.peso].toLowerCase()}{unidades(i.due.slice(0, 7), i) > 1 ? ` · ${unidades(i.due.slice(0, 7), i)} unidades` : ''}</span> : null}{i.retrabalho ? <span className="small muted"> · voltou para ajuste</span> : <span className="small muted"> · sem retrabalho</span>}</span>
              <span className="small muted" suppressHydrationWarning>prazo {dayLabel(i.due)}{i.prazo ? ` · recebeu atrasada, valeu até ${dayLabel(i.prazo)}` : ''}{i.entregue ? ` · entregue ${dayLabel(i.entregue)}` : ''}</span>
              <span className={`status ${SIT[i.sit].cls}`}>{SIT[i.sit].label} · {valor(i) > 0 ? '+' : ''}{valor(i)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

