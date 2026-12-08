'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { MIN_ENTREGAS, pts, type Detalhe, type DetalheSit, type RankLinha } from '@/lib/ranking';
import { dayLabel } from '@/lib/alteracoes';
import { RankingLive } from './ranking-live';
import { Avatar } from '@/components/admin/foto';
import { useUI } from '@/components/ui';

export type Ganhadora = { ref_month: string; profile_id: string | null; nome: string; pontos: number; premio: string; mesNome?: string };

const MEDALHA = ['🥇', '🥈', '🥉'];

export function RankingView({ linhas, detalhes, mes, mesNome, atual, proxNome, anterior, proximo, meId, dona, ganhadoras }: {
  linhas: RankLinha[]; detalhes: Record<string, Detalhe[]>; mes: string; mesNome: string; atual: boolean; proxNome: string; anterior: string; proximo: string | null;
  meId: string; dona: boolean; ganhadoras: Ganhadora[];
}) {
  const g = ganhadoras.find((x) => x.ref_month === mes);
  const [aberto, setAberto] = useState<string | null>(null);
  return (
    <>
      {atual && <RankingLive />}
      <div className="hello">
        <div><p className="eyebrow">Ranking da equipe</p><h1>Ranking de <b>{mesNome}</b></h1></div>
        <div className="row" style={{ gap: 6 }}>
          <Link className="btn line sm" href={`/dashboard/ranking?mes=${anterior}`}>← Mês anterior</Link>
          {proximo && <Link className="btn line sm" href={`/dashboard/ranking?mes=${proximo}`}>Próximo mês →</Link>}
        </div>
      </div>
      <div className="card rk" style={{ maxWidth: 940 }}>
        <p className="muted" style={{ marginTop: 0 }}>
          {atual ? <>Atualiza sozinho. No dia 5 de {proxNome} sai a ganhadora, que leva o presente do mês. 🎁</> : g ? <>🏆 Ganhadora: <b>{g.nome}</b>, com {g.pontos} pontos.</> : <>O mês fechou no dia 5 de {proxNome}.</>}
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
                <thead><tr><th>Pessoa</th><th>Entregues no prazo</th><th>Entregues atrasadas</th><th>Total</th></tr></thead>
                <tbody>
                  {linhas.map((l) => (
                    <tr key={l.id} className={l.id === meId ? 'eu' : undefined}>
                      <td data-l="Pessoa"><button type="button" className="linklike" onClick={() => setAberto(l.id)}><b>{l.nome}</b></button><div className="small muted">{l.entregas} concluída{l.entregas === 1 ? '' : 's'}</div></td>
                      <td data-l="No prazo"><b className="rk-mais">+{l.noPrazoN}</b></td>
                      <td data-l="Atrasadas"><b className={l.atrasadas ? 'rk-menos' : 'muted'}>{l.atrasadas ? `−${l.atrasadas}` : '0'}</b></td>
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
          <div><b>✅ Entregou no prazo: +1</b>Cada demanda entregue até o prazo e <i>marcada como concluída</i> pela Kim ou pelo João vale 1 ponto.</div>
          <div><b>⏰ Entregou atrasada: −1</b>Cada demanda concluída que foi entregue depois do prazo tira 1 ponto. O total nunca fica abaixo de zero.</div>
          <div><b>🚫 Não conta</b>O que ainda não foi entregue, e o que foi entregue mas ainda não foi conferido e concluído.</div>
        </div>
        <p className="small muted" style={{ margin: '10px 0 0' }}>Contam textos, artes, alterações, perfil, planejamento, relatórios e tarefas, pelo mês do prazo. Agendamento e rotinas não contam. Para concorrer ao prêmio, são pelo menos {MIN_ENTREGAS} entregas concluídas no mês.</p>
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
  prazo: { label: 'No prazo · +1', cls: 'aprovado' },
  atrasada: { label: 'Atrasada · −1', cls: 'atraso' },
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
        <div><span className="small muted">Entregues no prazo</span><b>{l.noPrazoN} × (+1) = +{l.noPrazoN}</b></div>
        <div><span className="small muted">Entregues atrasadas</span><b>{l.atrasadas} × (−1) = {l.atrasadas ? `−${l.atrasadas}` : '0'}</b></div>
        <div><span className="small muted">Total</span><b>{pts(l.total)} ponto{l.total === 1 ? '' : 's'}</b>{l.noPrazoN < l.atrasadas && <span className="small muted">o total não fica abaixo de zero</span>}</div>
      </div>
      {!itens.length ? <p className="small muted" style={{ margin: 0 }}>Nenhuma demanda entregue e concluída ainda neste mês.</p> : (
        <ul className="rk-itens">
          {itens.map((i) => (
            <li key={i.id}>
              <span className="rk-it-t">{i.titulo}</span>
              <span className="small muted" suppressHydrationWarning>prazo {dayLabel(i.due)}{i.entregue ? ` · entregue ${dayLabel(i.entregue)}` : ''}</span>
              <span className={`status ${SIT[i.sit].cls}`}>{SIT[i.sit].label}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

