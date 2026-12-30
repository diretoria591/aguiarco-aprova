'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { RankingDica } from '@/lib/ranking-server';

/** No lugar da contagem do recesso (pedido da Kim): como o ranking fecha e quando sai a ganhadora de dezembro. */
const FECHA = '2026-12-31';
const COMECA = '2027-01-01';
const RESULTADO = '2027-01-05';

const hojeSP = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

/** Renata é a única que trabalha no recesso */
const RENATA = '2d347bd6-9ae2-44c3-ba02-d1126c7750d1';

export function RankingFechamento({ name, id, dica = null }: { name: string; id: string; dica?: RankingDica | null }) {
  const [hoje, setHoje] = useState<string | null>(null);
  const [fechado, setFechado] = useState(false);
  useEffect(() => {
    const h = hojeSP();
    setHoje(h);
    try { setFechado(localStorage.getItem(`rk-fecha-visto:${id}`) === h); } catch { /* sem localStorage */ }
  }, [id]);
  if (!hoje || fechado || hoje > RESULTADO) return null;
  const fechar = () => { try { localStorage.setItem(`rk-fecha-visto:${id}`, hoje); } catch { /* ok */ } setFechado(true); };
  const titulo = hoje < FECHA ? 'o ranking de dezembro fecha amanhã!'
    : hoje === FECHA ? 'o ranking de dezembro fecha hoje!'
    : hoje < RESULTADO ? 'o ranking de dezembro fechou!'
    : 'hoje sai a ganhadora de dezembro!';
  return (
    <section className="recesso rk-fecha" role="status" aria-label="Como funciona o ranking">
      <div className="recesso-top">
        <span className="recesso-eyebrow">🏆 {name}, {titulo}</span>
        <button type="button" className="recesso-x" onClick={fechar} aria-label="Fechar até amanhã" title="Fechar até amanhã">✕</button>
      </div>
      {dica && hoje <= FECHA && <DicaDoDia d={dica} ultimo={hoje === FECHA} />}
      <ul className="recesso-lista">
        <li>📅 <b>Fecha no último dia do mês:</b> a pontuação de dezembro vale até <b>31/12</b>.</li>
        <li>🎉 <b>Resultado dia 05/01:</b> sai a ganhadora de dezembro.</li>
        <li>🔄 <b>Janeiro começa do zero:</b> a partir de <b>{COMECA.slice(8, 10)}/01</b> já conta a pontuação do novo mês.</li>
        {id === RENATA && <li>🌴 <b>Renata, você vai ser a única trabalhando no recesso.</b> No recesso (01/01 a 10/01) você trabalha só com a <b>Suzane</b>: pode entregar normalmente as demandas dela. Os pontos dessas entregas vão aparecer na sua pontuação de janeiro quando a equipe voltar, no dia 11/01.</li>}
      </ul>
      <Link prefetch={false} href="/dashboard/ranking" className="btn sm rk-fecha-btn">Ver o ranking e como funciona a pontuação</Link>
    </section>
  );
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Para cada uma: o que fazer hoje para ganhar. */
function DicaDoDia({ d, ultimo }: { d: RankingDica; ultimo: boolean }) {
  const quando = ultimo ? 'hoje, último dia' : 'até amanhã (31/12)';
  let txt: React.ReactNode;
  if (d.faltaMin > 0) {
    txt = <>Você tem <b>{plural(d.entregas, 'entrega concluída', 'entregas concluídas')}</b> e precisa de pelo menos 5 para concorrer. Entregue <b>{plural(d.faltaMin, 'demanda', 'demandas')}</b> {quando} para entrar na disputa.</>;
  } else if (d.posicao === 1) {
    txt = <>Você está em <b>1º lugar</b> com <b>{d.pontos} pts</b>! Para segurar, entregue {d.abertas ? <>as suas <b>{plural(d.abertas, 'demanda aberta', 'demandas abertas')}</b></> : 'o que chegar'} {quando}, no prazo e sem retrabalho.</>;
  } else if (d.passar && d.passar.k > 0) {
    txt = <>Você está em <b>{d.posicao}º</b> com <b>{d.pontos} pts</b>, {d.frente?.diff} atrás de {d.passar.nome}. Entregando <b>{plural(d.passar.k, 'demanda', 'demandas')}</b> {quando}, você passa {d.passar.nome}{d.passar.titulos.length ? <>: {d.passar.titulos.join(' · ')}</> : null}.</>;
  } else {
    txt = <>Você está em <b>{d.posicao}º</b> com <b>{d.pontos} pts</b>{d.frente ? `, ${d.frente.diff} atrás de ${d.frente.nome}` : ''}. Cada entrega no prazo vale até +20: entregue {d.abertas ? <>as suas <b>{plural(d.abertas, 'demanda aberta', 'demandas abertas')}</b></> : 'tudo o que chegar'} {quando}.</>;
  }
  return <p className="rk-dica">💡 <b>Para ganhar:</b> {txt}</p>;
}
