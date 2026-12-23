'use client';

import { useEffect, useState } from 'react';
import { todayYMD } from '@/lib/format';
import { createClient } from '@/lib/supabase/client';

/*
 * Revelação do prêmio do ranking: aparece assim que a pessoa abre o Aprova, uma vez por mês,
 * faltando 10 dias para o fim do mês. Cartões que viram para o lado ao tocar.
 * Para o próximo mês: acrescente um item em PREMIOS (a Kim vê antes, a partir de `donaDesde`).
 */
export type Premio = { mes: string; equipeDesde: string; donaDesde: string; itens: string[]; obs: string };
export const PREMIOS: Premio[] = [
  {
    mes: '2026-12', equipeDesde: '2026-12-23', donaDesde: '2026-12-23',
    itens: ['Massagem relaxante: voucher de 60 minutos', '2 dias em Copacabana: Airbnb pago pela Aguiar&Co, para ir em casal (datas a combinar)'],
    obs: 'Transporte e alimentação ficam por conta da ganhadora. Não dá para ir? Troca a viagem por um Pix, e a massagem continua.',
  },
];

/** registra quem viu (e quem foi até o último cartão) */
async function registrar(profileId: string, mes: string, terminou: boolean) {
  const db = createClient().from('premio_vistos');
  if (terminou) await db.upsert({ profile_id: profileId, mes, terminou: true });
  else await db.upsert({ profile_id: profileId, mes }, { onConflict: 'profile_id,mes', ignoreDuplicates: true });
}

const CONFETE = ['#ff5c8a', '#ffc94d', '#4dd4c6', '#9b7bff', '#e9dfb9', '#ffffff'];
const TOTAL = 4;

export function PremioRevelacao({ profileId, owner, pausado }: { profileId: string; owner: boolean; pausado?: boolean }) {
  const [premio, setPremio] = useState<Premio | null>(null);
  const [c, setC] = useState(0);

  useEffect(() => {
    const hoje = todayYMD();
    const p = PREMIOS.find((x) => x.mes === hoje.slice(0, 7) && hoje >= (owner ? x.donaDesde : x.equipeDesde));
    if (!p) return;
    // ?premio no link mostra de novo, mesmo para quem já viu
    const deNovo = new URLSearchParams(window.location.search).has('premio');
    if (!deNovo) {
      try {
        if (localStorage.getItem(`premio:${p.mes}:${profileId}`)) {
          // já tinha visto antes do registro existir: conta como visto
          registrar(profileId, p.mes, false).catch(() => {});
          return;
        }
      } catch { /* sem storage: mostra */ }
    }
    registrar(profileId, p.mes, false).catch(() => {});
    setPremio(p);
  }, [profileId, owner]);

  if (!premio || pausado) return null;
  const fechar = () => {
    try { localStorage.setItem(`premio:${premio.mes}:${profileId}`, '1'); } catch { /* ok */ }
    setPremio(null);
  };
  const prox = () => {
    if (c >= TOTAL - 1) return fechar();
    if (c + 1 === TOTAL - 1) registrar(profileId, premio.mes, true).catch(() => {});
    setC(c + 1);
  };
  const st = (i: number): React.CSSProperties => {
    if (i < c) return { transform: 'translateX(-140%) rotate(-14deg)', opacity: 0, zIndex: 10 - i };
    const k = i - c;
    return { transform: `translateY(${k * 30}px) scale(${1 - k * 0.05})`, opacity: k > 2 ? 0 : 1, zIndex: 10 - i };
  };
  const tipo = (i: number) => (i === c ? 'premio-type' : 'premio-done');

  return (
    <div className="premio-fundo" role="dialog" aria-modal="true" aria-label="Prêmio do ranking de dezembro">
      <div className="premio-box">
        <div className="premio-topo">
          <span>Ranking Aguiar&amp;Co</span>
          <span>{c + 1} / {TOTAL}</span>
          <button type="button" className="premio-x" onClick={fechar} aria-label="Fechar">×</button>
        </div>
        <div className="premio-pilha">
          <button type="button" onClick={prox} className="premio-card premio-escuro" style={st(0)}>
            <div className="premio-corpo">
              <span className="premio-eyebrow">Faltam 10 dias</span>
              <h2 className="premio-h"><span className={tipo(0)}>Chegou a hora</span><br />de revelar o prêmio.</h2>
              <p>O mês está acabando e o ranking está pegando fogo. Quer saber o que a ganhadora de dezembro vai levar?</p>
            </div>
            <span className="premio-dica">Toque para virar →</span>
          </button>
          <button type="button" onClick={prox} className="premio-card premio-creme" style={st(1)}>
            <div className="premio-corpo">
              <span className="premio-eyebrow">Antes, um recado</span>
              <h2 className="premio-h"><span className={tipo(1)}>Dezembro foi</span><br />um mês cansativo.</h2>
              <p>Muita entrega, muito prazo, cliente pedindo tudo para ontem. E vocês deram conta.</p>
              <p>Por isso, o prêmio deste mês é especial: é para descansar.</p>
            </div>
            <span className="premio-dica">Toque para virar →</span>
          </button>
          <button type="button" onClick={prox} className="premio-card premio-branco" style={st(2)}>
            <div className="premio-corpo">
              <span className="premio-eyebrow">O prêmio de dezembro</span>
              <div className={`premio-icone${c === 2 ? ' premio-pop' : ''}`}>
                <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#380f15" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 21c-4-2-7-5-7-9 2 0 4 1 5 3 0-4 1-7 2-9 1 2 2 5 2 9 1-2 3-3 5-3 0 4-3 7-7 9z" /></svg>
              </div>
              <h2 className="premio-serif">Uma massagem relaxante</h2>
              <p>Voucher de <b>60 minutos</b> para a ganhadora começar janeiro renovada, leve e descansada.</p>
            </div>
            <span className="premio-dica">Toque para virar →</span>
          </button>
          <button type="button" onClick={prox} className="premio-card premio-escuro" style={st(3)}>
            <div className="premio-corpo">
              <span className="premio-eyebrow">E tem mais</span>
              <h2 className="premio-h"><span className={tipo(3)}>2 dias em</span><br />Copacabana</h2>
              <p>Um Airbnb em Copacabana pago pela Aguiar&amp;Co, <b className="premio-forte">para ir em casal</b>: leve mais uma pessoa. As datas a gente combina.</p>
              <p className="premio-mini">Transporte e alimentação ficam por conta da ganhadora. Não dá para ir? Sem problema: troca a viagem por um Pix, e a massagem continua.</p>
            </div>
            <span className="premio-dica">Boa sorte! Toque para fechar</span>
          </button>
        </div>
        <div className="premio-pontos" aria-hidden="true">
          {Array.from({ length: TOTAL }, (_, i) => <span key={i} className={i === c ? 'on' : ''} />)}
        </div>
        {c === 3 && (
          <div className="premio-confete" aria-hidden="true">
            {Array.from({ length: 24 }, (_, i) => (
              <span key={i} style={{ left: `${(i * 41) % 100}%`, background: CONFETE[i % CONFETE.length], animationDelay: `${((i * 0.37) % 2.4).toFixed(2)}s` }} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
