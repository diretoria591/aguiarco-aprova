'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/icon';
import { Mono } from '@/components/ui';
import { fmtAgo } from '@/lib/format';
import { metaText } from '@/lib/entregas';
import { SAUDE_INFO } from '@/lib/saude-cliente';
import { IniciarConversa } from './cliente-conversa';
import type { ClientCard } from '@/app/dashboard/dashboard-home';

type Filtro = 'ativo' | 'pausado' | 'todos';
export const SERVICO_LABEL: Record<string, string> = { consultoria: 'Consultoria', gestao: 'Gestão e execução' };

/**
 * Clientes em lista (outra forma de ver os mesmos clientes dos cartões): filtro Ativos/Pausados/Todos,
 * saúde com o motivo e entregas do mês. Clicar na linha abre a ficha ao lado.
 */
export function ClientesLista({ clients, mes }: { clients: ClientCard[]; mes: string }) {
  const [filtro, setFiltro] = useState<Filtro>('ativo');
  const n = (f: Filtro) => clients.filter((c) => f === 'todos' || (c.situacao ?? 'ativo') === f).length;
  const rows = useMemo(() => clients
    .filter((c) => filtro === 'todos' || (c.situacao ?? 'ativo') === filtro)
    // quem precisa de atenção primeiro
    .sort((a, b) => ['vermelho', 'ambar', 'verde'].indexOf(a.lista?.saude.nivel ?? 'verde') - ['vermelho', 'ambar', 'verde'].indexOf(b.lista?.saude.nivel ?? 'verde') || a.name.localeCompare(b.name, 'pt-BR')),
  [clients, filtro]);
  const [selId, setSelId] = useState<string | null>(null);
  // veio do aviso de mensagens (?conversa=<cliente>): já seleciona o cliente (a conversa abre sozinha)
  useEffect(() => { const c = new URLSearchParams(window.location.search).get('conversa'); if (c) setSelId(c); }, []);
  const sel = rows.find((c) => c.id === selId) ?? rows[0] ?? null;

  return (
    <>
      <div className="chips" style={{ marginBottom: 14, alignItems: 'center' }} role="group" aria-label="Mostrar">
        <span className="small muted">Mostrar:</span>
        {([['ativo', 'Ativos'], ['pausado', 'Pausados'], ['todos', 'Todos']] as [Filtro, string][]).map(([k, l]) => (
          <button key={k} type="button" className={`chip-opt${filtro === k ? ' on' : ''}`} onClick={() => setFiltro(k)}>{l} · {n(k)}</button>
        ))}
      </div>
      {!rows.length ? (
        <div className="card empty"><p style={{ margin: 0 }}>{filtro === 'pausado' ? 'Nenhum cliente pausado. Para pausar, abra o cadastro do cliente e mude a situação.' : 'Nenhum cliente aqui.'}</p></div>
      ) : (
        <div className="clista">
          <div className="clista-tbl" role="table" aria-label="Clientes">
            <div className="clista-r h" role="row"><span /><span>Cliente</span><span>Serviço</span><span>Saúde</span><span>Entregas de {mes}</span></div>
            {rows.map((c) => {
              const meta = c.meta_posts_min || c.meta_posts_max || 0;
              const feito = c.lista?.totalMes ?? 0;
              const saude = c.lista?.saude;
              return (
                <button key={c.id} type="button" role="row" className={`clista-r${sel?.id === c.id ? ' on' : ''}`} onClick={() => setSelId(c.id)} aria-pressed={sel?.id === c.id}>
                  <Mono name={c.name} logo={c.logo_url} className="clista-mono" />
                  <span className="clista-nome"><b>{c.name}</b>{(c.situacao ?? 'ativo') === 'pausado' && <span className="role-tag">Pausado</span>}<span className="small muted">{c.lista?.responsavel || 'sem responsável'}</span></span>
                  <span className="small muted">{c.servico ? SERVICO_LABEL[c.servico] : '—'}</span>
                  <span className="clista-saude">
                    {saude && <span className="hs"><i style={{ background: SAUDE_INFO[saude.nivel].cor }} />{SAUDE_INFO[saude.nivel].label}</span>}
                    {saude && <span className="small muted">{saude.motivo}</span>}
                  </span>
                  <span>
                    <span className="small muted">{meta ? `${feito} de ${metaText(c.meta_posts_min ?? null, c.meta_posts_max ?? null)}` : c.client_type === 'pontual' ? `${feito} · pontual` : `${feito} · sem meta`}</span>
                    {meta > 0 && <span className="clista-bar"><span style={{ width: `${Math.min(100, Math.round((100 * feito) / meta))}%` }} /></span>}
                  </span>
                </button>
              );
            })}
          </div>
          {sel && (
            <aside className="clista-ficha" aria-label={`Ficha de ${sel.name}`}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <Mono name={sel.name} logo={sel.logo_url} className="clista-mono lg" />
                <div style={{ minWidth: 0 }}><h3 style={{ margin: 0, fontSize: 19, fontWeight: 500 }}>{sel.name}</h3><span className="small muted">{sel.servico ? SERVICO_LABEL[sel.servico] : 'Serviço não informado'}</span></div>
              </div>
              <div style={{ marginTop: 14 }}>
                <div className="kv"><span>Responsável</span><span>{sel.lista?.responsavel || '—'}</span></div>
                <div className="kv"><span>Último acesso</span><span suppressHydrationWarning>{sel.last_accessed_at ? fmtAgo(sel.last_accessed_at) : 'nunca acessou'}</span></div>
                <div className="kv"><span>Aguardando aprovação</span><span>{sel.lista?.aguardando ?? 0} post{(sel.lista?.aguardando ?? 0) === 1 ? '' : 's'}</span></div>
                <div className="kv"><span>Contrato</span><span>{sel.meta_posts_min || sel.meta_posts_max ? `${metaText(sel.meta_posts_min ?? null, sel.meta_posts_max ?? null)} posts/mês` : '—'}</span></div>
                <div className="kv"><span>Saúde</span><span style={{ textAlign: 'right', maxWidth: 200 }}>
                  {sel.lista && <span className="hs" style={{ justifyContent: 'flex-end' }}><i style={{ background: SAUDE_INFO[sel.lista.saude.nivel].cor }} />{SAUDE_INFO[sel.lista.saude.nivel].label}</span>}
                  <span className="small muted" style={{ display: 'block' }}>{sel.lista?.saude.motivo}</span>
                </span></div>
              </div>
              <div className="row" style={{ marginTop: 16, flexWrap: 'wrap', gap: 8 }}>
                <IniciarConversa clientId={sel.id} clientName={sel.name} novas={sel.novasConversa ?? 0} />
                <Link prefetch={false} className="btn sm line" href={`/dashboard/relatorios/${sel.id}`}><Icon name="doc" />Relatórios</Link>
                <Link prefetch={false} className="btn sm" href={`/dashboard/clientes/${sel.id}`}><Icon name="eye" />Abrir cliente</Link>
              </div>
            </aside>
          )}
        </div>
      )}
    </>
  );
}
