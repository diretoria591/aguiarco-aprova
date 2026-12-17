'use client';

import { useEffect, useState } from 'react';

/** Recesso de fim de ano: a equipe não trabalha no Natal (25/12) e fica de recesso de 01/01 a 10/01 (volta segunda, 11/01). */
const NATAL = '2026-12-25';
const RECESSO_INI = '2027-01-01';
const RECESSO_FIM = '2027-01-10';
const VOLTA = '2027-01-11';
/** aparece a partir daqui até a véspera do recesso */
const MOSTRAR_DE = '2026-12-17';

const hojeSP = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const dias = (de: string, ate: string) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400e3);
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Aviso grande da contagem para o recesso. Fechar esconde só até o dia seguinte. */
export function RecessoAviso({ name }: { name: string }) {
  const [hoje, setHoje] = useState<string | null>(null);
  const [fechado, setFechado] = useState(false);
  useEffect(() => {
    const h = hojeSP();
    setHoje(h);
    try { setFechado(localStorage.getItem('recesso-visto') === h); } catch { /* sem localStorage */ }
  }, []);
  if (!hoje || fechado || hoje < MOSTRAR_DE || hoje >= RECESSO_INI) return null;
  const n = dias(hoje, RECESSO_INI);
  const fechar = () => { try { localStorage.setItem('recesso-visto', hoje); } catch { /* ok */ } setFechado(true); };
  return (
    <section className="recesso" role="status" aria-label="Contagem para o recesso">
      <div className="recesso-top">
        <span className="recesso-eyebrow">🎉 {name}, os dias de glória estão chegando!</span>
        <button type="button" className="recesso-x" onClick={fechar} aria-label="Fechar até amanhã" title="Fechar até amanhã">✕</button>
      </div>
      <div className="recesso-conta">
        <span className="recesso-n">{n}</span>
        <span className="recesso-txt">{n === 1 ? 'dia para o nosso recesso' : 'dias para o nosso recesso'}</span>
      </div>
      <ul className="recesso-lista">
        {hoje <= NATAL && <li>🎄 <b>Natal:</b> não trabalhamos no dia <b>{dm(NATAL)}</b>. Na véspera ({dm('2026-12-24')}) trabalhamos normalmente.</li>}
        <li>🏖️ <b>Recesso:</b> de <b>{dm(RECESSO_INI)} a {dm(RECESSO_FIM)}</b>. Voltamos na segunda, <b>{dm(VOLTA)}</b>.</li>
        <li>🌿 A partir da semana que vem, os nossos clientes também começam a entrar em recesso, então as coisas vão ficando mais tranquilas.</li>
        <li>💪 Se todo mundo se ajudar, a gente termina tudo antes do Natal!</li>
      </ul>
    </section>
  );
}
