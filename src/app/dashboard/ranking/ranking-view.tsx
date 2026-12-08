'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { BONUS_MAX, MIN_ENTREGAS, PESOS, pts, type Detalhe, type DetalheSit, type RankLinha } from '@/lib/ranking';
import { dayLabel } from '@/lib/alteracoes';
import { RankingLive } from './ranking-live';
import { Avatar } from '@/components/admin/foto';
import { useUI } from '@/components/ui';

export type Ganhadora = { ref_month: string; profile_id: string | null; nome: string; pontos: number; premio: string; mesNome?: string };

const MEDALHA = ['🥇', '🥈', '🥉'];
const pct = (n: number) => `${Math.round(n * 100)}%`;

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
                <thead><tr><th>Pessoa</th><th>No prazo ({pct(PESOS.noPrazo)})</th><th>Quantidade ({pct(PESOS.quantidade)})</th><th>Sem retrabalho ({pct(PESOS.semRetrabalho)})</th><th>Bônus</th><th>Total</th></tr></thead>
                <tbody>
                  {linhas.map((l) => (
                    <tr key={l.id} className={l.id === meId ? 'eu' : undefined}>
                      <td data-l="Pessoa"><button type="button" className="linklike" onClick={() => setAberto(l.id)}><b>{l.nome}</b></button><div className="small muted">{l.entregas} entrega{l.entregas === 1 ? '' : 's'}</div></td>
                      <td data-l={`No prazo (${pct(PESOS.noPrazo)})`}><Barra v={l.noPrazo} /><div className="small muted">{l.noPrazoN} no prazo · {l.atrasadas} atrasada{l.atrasadas === 1 ? '' : 's'}{l.atrasosCheios ? ` (${l.atrasosCheios} em dia cheio)` : ''}</div></td>
                      <td data-l={`Quantidade (${pct(PESOS.quantidade)})`}><Barra v={l.quantidade} /></td>
                      <td data-l={`Sem retrabalho (${pct(PESOS.semRetrabalho)})`}><Barra v={l.semRetrabalho} /><div className="small muted">{l.retrabalhos ? `${l.retrabalhos} voltou${l.retrabalhos > 1 ? 'aram' : ''} para ajuste` : 'nenhuma voltou'}</div></td>
                      <td data-l="Bônus">+{l.bonus.toFixed(1).replace('.', ',')}<div className="small muted">{l.antes} antes do prazo</div></td>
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
          <div><b>⏰ No prazo</b>Das demandas com prazo no mês, quantas foram entregues até o prazo. <i>Só conta quando a Kim ou o João conferem e marcam como concluída.</i> Atrasada e ainda aberta pesa contra. <i>Atraso num dia cheio (mais demandas no dia do que o seu limite) conta só pela metade.</i></div>
          <div><b>📦 Quantidade</b>Só contam as entregues no prazo, por dia de trabalho de cada uma. A que mais entregou vale 100, e a conta diminui a distância para quem tem menos demanda.</div>
          <div><b>✨ Sem retrabalho</b>Das entregues, quantas não voltaram para ajuste. <i>Bônus: até +{BONUS_MAX} pontos por entregar antes do prazo.</i></div>
        </div>
        <p className="small muted" style={{ margin: '10px 0 0' }}>Contam textos, artes, alterações, perfil, planejamento, relatórios e tarefas. Agendamento e rotinas não contam. Para concorrer ao prêmio, são pelo menos {MIN_ENTREGAS} entregas no mês.</p>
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

function Barra({ v }: { v: number }) {
  return <div className="rk-bar-w"><span>{pts(v)}</span><div className="rk-bar"><i style={{ width: `${Math.max(0, Math.min(100, v))}%` }} /></div></div>;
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
  conferir: { label: 'Entregue · conta quando for concluída', cls: '' },
  antes: { label: 'Antes do prazo ⚡', cls: 'aprovado' },
  prazo: { label: 'No prazo', cls: 'aprovado' },
  atrasada: { label: 'Atrasada', cls: 'atraso' },
  atrasada_cheio: { label: 'Atrasada (dia cheio, vale metade)', cls: 'pendente' },
  aberta_atrasada: { label: 'Atrasada, ainda aberta', cls: 'atraso' },
  aberta_atrasada_cheio: { label: 'Atrasada, aberta (dia cheio)', cls: 'pendente' },
  aberta: { label: 'Ainda no prazo', cls: '' },
};

/** Como a pessoa fez os pontos: as notas e cada demanda do mês. */
function ComoFez({ l, itens, meId, onClose }: { l: RankLinha; itens: Detalhe[]; meId: string; onClose: () => void }) {
  const eu = l.id === meId;
  // só o que já conta (ou foi entregue e espera conferir); o que está no prazo e sem entregar fica de fora
  const contam = itens.filter((i) => i.sit !== 'aberta');
  const fora = itens.length - contam.length;
  const contas = [
    { k: 'No prazo', v: l.noPrazo, peso: PESOS.noPrazo, txt: `${l.noPrazoN} no prazo de ${l.noPrazoN + l.atrasadas} já vencidas${l.atrasosCheios ? ` (${l.atrasosCheios} atraso${l.atrasosCheios > 1 ? 's' : ''} em dia cheio, valendo metade)` : ''}` },
    { k: 'Quantidade', v: l.quantidade, peso: PESOS.quantidade, txt: `${l.noPrazoN} entregue${l.noPrazoN === 1 ? '' : 's'} no prazo, pelos dias de trabalho` },
    { k: 'Sem retrabalho', v: l.semRetrabalho, peso: PESOS.semRetrabalho, txt: l.retrabalhos ? `${l.retrabalhos} de ${l.entregas} voltou${l.retrabalhos > 1 ? 'aram' : ''} para ajuste` : `nenhuma das ${l.entregas} voltou para ajuste` },
  ];
  return (
    <div className="rk-como">
      <div className="rk-como-h">
        <b>{eu ? 'Como você fez os seus' : `Como a ${l.nome} fez os`} {pts(l.total)} pontos</b>
        <button type="button" className="btn line sm" onClick={onClose}>Fechar</button>
      </div>
      <div className="rk-contas">
        {contas.map((c) => (
          <div key={c.k}><span className="small muted">{c.k}</span><b>{pts(c.v)} × {Math.round(c.peso * 100)}% = {(c.v * c.peso).toFixed(1).replace('.', ',')}</b><span className="small muted">{c.txt}</span></div>
        ))}
        <div><span className="small muted">Bônus</span><b>+{l.bonus.toFixed(1).replace('.', ',')}</b><span className="small muted">{l.antes} entregue{l.antes === 1 ? '' : 's'} antes do prazo</span></div>
      </div>
      {!contam.length ? <p className="small muted" style={{ margin: 0 }}>Nenhuma demanda contou ainda neste mês.</p> : (
        <ul className="rk-itens">
          {contam.map((i) => (
            <li key={i.id}>
              <span className="rk-it-t">{i.titulo}{i.retrabalho ? <span className="small muted"> · voltou para ajuste</span> : null}</span>
              <span className="small muted" suppressHydrationWarning>prazo {dayLabel(i.due)}{i.entregue ? ` · entregue ${dayLabel(i.entregue)}` : ''}</span>
              <span className={`status ${SIT[i.sit].cls}`}>{SIT[i.sit].label}</span>
            </li>
          ))}
        </ul>
      )}
      {fora > 0 && <p className="small muted" style={{ margin: 0 }}>Mais {fora} demanda{fora === 1 ? '' : 's'} ainda no prazo, sem entregar: não conta{fora === 1 ? '' : 'm'} até ser entregue{fora === 1 ? '' : 's'} e concluída{fora === 1 ? '' : 's'}.</p>}
    </div>
  );
}

