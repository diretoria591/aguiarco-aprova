'use client';

import type { EntregaCliente } from '@/lib/entregas-cliente-server';
import { dayLabel } from '@/lib/alteracoes';
import { monthLabel } from '@/lib/format';
import { Linkify } from '@/components/linkify';

const ORDEM = ['Planejamento', 'Relatório', 'Texto', 'Roteiro', 'Copy', 'Legenda', 'Stories', 'Arte', 'Vídeo', 'Perfil', 'Tarefa'];

/** Página do cliente: o que a equipe entregou no mês, além dos posts (para conferir e montar o relatório). */
export function EntregasCliente({ itens, month }: { itens: EntregaCliente[]; month: string }) {
  const doMes = itens.filter((e) => e.dia.slice(0, 7) === month);
  const rank = (t: string) => { const i = ORDEM.indexOf(t); return i < 0 ? 99 : i; };
  const tipos = Array.from(new Set(doMes.map((e) => e.tipo))).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  return (
    <div className="card ent-cli">
      <h3>Outras entregas de {monthLabel(month).toLowerCase()} <span className="muted small">· além dos posts</span></h3>
      {!doMes.length && <p className="small muted" style={{ margin: 0 }}>Nenhuma outra entrega registrada neste mês.</p>}
      {tipos.map((t) => {
        const lista = doMes.filter((e) => e.tipo === t);
        return (
          <section key={t} className="ent-grupo">
            <h4>{t} <span className="n">{lista.length}</span></h4>
            <ul>
              {lista.map((e) => (
                <li key={e.key}>
                  <div className="ent-linha">
                    <span className="ent-t">{e.titulo}</span>
                    <span className="small muted" suppressHydrationWarning>{dayLabel(e.dia)}{e.quem ? ` · ${e.quem.split(' ')[0]}` : ''}</span>
                    {e.link && /^https?:\/\//.test(e.link) && <a className="small" href={e.link} target="_blank" rel="noopener noreferrer">Abrir</a>}
                  </div>
                  {e.detalhe && (
                    <details className="ent-det">
                      <summary className="small">{t === 'Planejamento' ? 'Ver briefing, perguntas e respostas' : 'Ver o que foi registrado'}</summary>
                      <div className="small"><Linkify text={e.detalhe} /></div>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
