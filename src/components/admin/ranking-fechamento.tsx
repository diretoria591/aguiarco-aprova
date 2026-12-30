'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

/** No lugar da contagem do recesso (pedido da Kim): como o ranking fecha e quando sai a ganhadora de dezembro. */
const FECHA = '2026-12-31';
const COMECA = '2027-01-01';
const RESULTADO = '2027-01-05';

const hojeSP = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

/** Renata é a única que trabalha no recesso */
const RENATA = '2d347bd6-9ae2-44c3-ba02-d1126c7750d1';

export function RankingFechamento({ name, id }: { name: string; id: string }) {
  const [hoje, setHoje] = useState<string | null>(null);
  const [fechado, setFechado] = useState(false);
  useEffect(() => {
    const h = hojeSP();
    setHoje(h);
    try { setFechado(localStorage.getItem('rk-fechamento-visto') === h); } catch { /* sem localStorage */ }
  }, []);
  if (!hoje || fechado || hoje > RESULTADO) return null;
  const fechar = () => { try { localStorage.setItem('rk-fechamento-visto', hoje); } catch { /* ok */ } setFechado(true); };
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
      <ul className="recesso-lista">
        <li>📅 <b>Fecha no último dia do mês:</b> a pontuação de dezembro vale até <b>31/12</b>. Só conta o que foi entregue e marcado como concluído pela Kim ou pelo João.</li>
        <li>🎉 <b>Resultado dia 05/01:</b> sai a ganhadora de dezembro.</li>
        <li>🔄 <b>Janeiro começa do zero:</b> a partir de <b>{COMECA.slice(8, 10)}/01</b> já conta a pontuação do novo mês.</li>
        {id === RENATA && <li>🌴 <b>Renata, você vai ser a única trabalhando no recesso.</b> Pode entregar normalmente as demandas (da Suzane e as outras) de 01/01 a 10/01. Os pontos dessas entregas vão aparecer na sua pontuação de janeiro quando a equipe voltar, no dia 11/01, porque só contam depois que a Kim ou o João marcam como concluído.</li>}
      </ul>
      <Link prefetch={false} href="/dashboard/ranking" className="btn sm rk-fecha-btn">Ver o ranking e como funciona a pontuação</Link>
    </section>
  );
}
