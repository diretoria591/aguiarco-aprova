'use client';

import { useEffect, useState } from 'react';

/** Recado de Ano Novo da Kim para cada pessoa (pedido da Kim, 31/12/2026), no lugar do aviso do ranking/recesso. */
const ATE = '2027-01-15';

const RECADOS: Record<string, { nome: string; texto: string }> = {
  '2df7901e-7a02-4647-a661-f4f264f35e42': { nome: 'Duda', texto: 'Obrigada por fazer parte da Aguiar&Co! 🤍 Que o seu 2027 seja cheio da presença de Deus, de saúde e de muita prosperidade. Obrigada pelo cuidado com cada cliente e por toda a dedicação deste ano. Que venham novas conquistas juntas!' },
  '2d347bd6-9ae2-44c3-ba02-d1126c7750d1': { nome: 'Renata', texto: 'Obrigada por fazer parte da Aguiar&Co! 🤍 Que o seu 2027 seja cheio da presença de Deus, de paz e de muita prosperidade. Obrigada pela entrega, pela criatividade e pelo carinho com cada cliente. Que este novo ano seja ainda mais especial para você!' },
  '9fe0aaa5-63c0-43d9-b378-180008f62c91': { nome: 'Brenda', texto: 'Obrigada por fazer parte da Aguiar&Co! 🤍 Que o seu 2027 seja cheio da presença de Deus, de saúde e de muitas bênçãos. Obrigada pelo esforço e por tudo o que você fez este ano. Que 2027 seja ainda mais próspero e cheio de crescimento!' },
  '729653d1-5e2a-472e-acf2-49bcda53c4b4': { nome: 'Carol', texto: 'Obrigada por fazer parte da Aguiar&Co! 🤍 Que o seu 2027 seja cheio da presença de Deus, de alegria e de muita prosperidade. Obrigada pelo talento e pelo cuidado em cada arte. Que este novo ano traga ainda mais conquistas para você!' },
  '6fdb5888-f1ee-4511-8995-f9604d9f60f8': { nome: 'Cintia', texto: 'Obrigada por fazer parte da Aguiar&Co! 🤍 Que o seu 2027 seja cheio da presença de Deus, de saúde e de muita prosperidade, aí do outro lado do oceano. 🌍 Obrigada pela parceria e pela dedicação. Que venha um ano ainda mais lindo!' },
  'b2c17413-3138-476b-a718-2633f423f5ec': { nome: 'João', texto: 'Obrigada por fazer parte da Aguiar&Co! 🤍 Que o seu 2027 seja cheio da presença de Deus, de paz e de muita prosperidade. Obrigada por estar ao meu lado, pela parceria e por cuidar de tudo com tanto carinho. Que este novo ano seja ainda mais próspero para nós!' },
};

const hojeSP = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

/** Fechar esconde de vez (fica salvo no navegador). */
export function AnoNovoAviso({ id }: { id: string }) {
  const [hoje, setHoje] = useState<string | null>(null);
  const [fechado, setFechado] = useState(false);
  useEffect(() => {
    setHoje(hojeSP());
    try { setFechado(localStorage.getItem(`ano-novo-2027:${id}`) === '1'); } catch { /* sem localStorage */ }
  }, [id]);
  const r = RECADOS[id];
  if (!r || !hoje || fechado || hoje > ATE) return null;
  const fechar = () => { try { localStorage.setItem(`ano-novo-2027:${id}`, '1'); } catch { /* ok */ } setFechado(true); };
  return (
    <section className="recesso" role="status" aria-label="Recado de Ano Novo">
      <div className="recesso-top">
        <span className="recesso-eyebrow">✨ {r.nome}, feliz Ano Novo!</span>
        <button type="button" className="recesso-x" onClick={fechar} aria-label="Fechar" title="Fechar">✕</button>
      </div>
      <p style={{ fontSize: 16, lineHeight: 1.55, margin: '10px 0 6px' }}>{r.texto}</p>
      <p style={{ fontSize: 15, margin: 0, fontWeight: 600 }}>Feliz Ano Novo! ✨ Kim</p>
    </section>
  );
}
