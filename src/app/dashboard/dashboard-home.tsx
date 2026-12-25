'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Client, Counts, ActivityLog } from '@/lib/types';
import { addMonths, fmtAgo, firstName, greet, monthLabel, monthName } from '@/lib/format';
import { Icon } from '@/components/icon';
import { Mono } from '@/components/ui';
import { Timeline } from '@/components/thread';
import { ClientForm } from '@/components/admin/client-form';
import { LiveRefresh } from '@/components/admin/live-refresh';
import { useMe } from '@/components/admin/me';
import { ClientesLista } from '@/components/admin/clientes-lista';
import { IniciarConversa } from '@/components/admin/cliente-conversa';
import type { Saude } from '@/lib/saude-cliente';

export type ClientCard = Client & {
  counts: Counts; cover: string | null; openBefore: number;
  /** lista de clientes: responsável, posts aguardando, total do mês e saúde */
  lista?: { responsavel: string; aguardando: number; totalMes: number; saude: Saude };
  /** mensagens gerais do cliente que a pessoa ainda não leu */
  novasConversa?: number;
};

/** Conteúdos que valem para o mês (reprovado não conta). */
const monthTotal = (c: Counts) => c.pendente + c.ajustes + c.aprovado;

export function DashboardHome({ clients, recent, error, month, now }: { clients: ClientCard[]; recent: ActivityLog[]; error: string | null; month: string; now: string }) {
  const me = useMe();
  // "Só vê" (função Agendamento): olha os clientes, mas não cadastra nem edita
  const ro = me.role === 'scheduler';
  const [newOpen, setNewOpen] = useState(false);
  // Cartões (padrão) ou Lista; guarda a escolha neste navegador
  const [vista, setVista] = useState<'cartoes' | 'lista'>('cartoes');
  useEffect(() => { try { if (localStorage.getItem('aprova_vista_clientes') === 'lista') setVista('lista'); } catch { /* noop */ } }, []);
  const trocarVista = (v: 'cartoes' | 'lista') => { setVista(v); try { localStorage.setItem('aprova_vista_clientes', v); } catch { /* noop */ } };
  const toggle = (
    <div className="vista-toggle" role="group" aria-label="Ver clientes em">
      <button type="button" className={vista === 'cartoes' ? 'on' : ''} aria-pressed={vista === 'cartoes'} onClick={() => trocarVista('cartoes')}>Cartões</button>
      <button type="button" className={vista === 'lista' ? 'on' : ''} aria-pressed={vista === 'lista'} onClick={() => trocarVista('lista')}>Lista</button>
    </div>
  );
  const tot = clients.reduce(
    (a, c) => ({ p: a.p + c.counts.pendente, f: a.f + c.counts.ajustes, o: a.o + c.counts.aprovado }),
    { p: 0, f: 0, o: 0 },
  );
  const mes = monthName(month);
  // clientes mensais sem nenhum conteúdo no mês: "calendário zerado"
  const zerados = clients.filter((c) => c.client_type !== 'pontual' && monthTotal(c.counts) === 0);
  const href = (m: string) => (m === now ? '/dashboard' : `/dashboard?mes=${m}`);

  return (
    <>
      <LiveRefresh />
      <div className="hello">
        <div>
          <p className="eyebrow">Painel da agência</p>
          <h1 suppressHydrationWarning>{greet()}, <b>{firstName(me.name)}</b></h1>
        </div>
        {!ro && <button className="btn" onClick={() => setNewOpen(true)}><Icon name="plus" />Novo cliente</button>}
      </div>

      {error && <div className="card empty" style={{ marginBottom: 24 }}><h3>Algo não <b>carregou</b></h3><p>{error}</p></div>}

      <div className="month-nav">
        <Link prefetch={false} href={href(addMonths(month, -1))} className="icon-btn" aria-label="Mês anterior" scroll={false}><Icon name="left" /></Link>
        <b>{monthLabel(month)}</b>
        {month === now ? <span className="pill">mês atual</span> : <Link prefetch={false} href="/dashboard" className="small">voltar para o mês atual</Link>}
        <Link prefetch={false} href={href(addMonths(month, 1))} className="icon-btn" aria-label="Próximo mês" scroll={false}><Icon name="right" /></Link>
        <span className="muted small">Os números e os cartões mostram só os conteúdos de {mes}.</span>
      </div>

      <div className="summary four">
        <div className="sum dark"><div className="n">{tot.p}</div><div className="l">Aguardando clientes</div></div>
        <div className="sum"><div className="n">{tot.f}</div><div className="l"><span className="status ajustes" style={{ padding: 0, background: 'none' }} />Pedidos de ajuste</div></div>
        <div className="sum"><div className="n">{tot.o}</div><div className="l"><span className="status aprovado" style={{ padding: 0, background: 'none' }} />Aprovados</div></div>
        <div className={`sum${zerados.length ? ' zero' : ''}`}><div className="n">{zerados.length}</div><div className="l">Sem conteúdo em {mes}</div></div>
      </div>

      {zerados.length > 0 && (
        <div className="card zero-alert" role="status">
          <div className="t"><Icon name="alert" /><b>Calendário zerado em {mes}</b></div>
          <p className="small" style={{ margin: '4px 0 10px' }}>
            {zerados.length === 1 ? 'Este cliente ainda não tem' : `Estes ${zerados.length} clientes ainda não têm`} nenhum conteúdo para {mes}:
          </p>
          <div className="zero-list">
            {zerados.map((c) => (
              <Link prefetch={false} key={c.id} href={`/dashboard/clientes/${c.id}`} className="zero-chip">
                <Mono name={c.name} logo={c.logo_url} className="alt-mono" />{c.name}
              </Link>
            ))}
          </div>
        </div>
      )}

      {vista === 'lista' && (
        <section>
          <div className="sec-head">
            <h2>Clientes</h2>
            {toggle}
          </div>
          <ClientesLista clients={clients} mes={mes} />
        </section>
      )}

      {vista === 'cartoes' && <div className="layout">
        <section>
          <div className="sec-head">
            <h2>Clientes</h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span className="muted small">{clients.length} ativo{clients.length === 1 ? '' : 's'}</span>
              {toggle}
            </div>
          </div>
          <div className="clients">
            {clients.map((c) => (
              <div key={c.id} className="card ccard ccard-wrap">
              <Link prefetch={false} className="ccard-link" href={`/dashboard/clientes/${c.id}`}>
                <div className="cover" style={c.cover ? { backgroundImage: `url("${c.cover}")` } : undefined}>
                  <Mono name={c.name} logo={c.logo_url} />
                </div>
                <div className="cbody">
                  <h3>{c.name}{c.client_type === 'pontual' && <span className="role-tag">Pontual</span>}</h3>
                  <div className="counts">
                    {c.counts.pendente > 0 && <span className="status pendente">{c.counts.pendente} aguardando</span>}
                    {c.counts.ajustes > 0 && <span className="status ajustes">{c.counts.ajustes} em ajuste</span>}
                    {c.counts.aprovado > 0 && <span className="status aprovado">{c.counts.aprovado} aprovado{c.counts.aprovado > 1 ? 's' : ''}</span>}
                    {c.counts.reprovado > 0 && <span className="status reprovado">{c.counts.reprovado} reprovado{c.counts.reprovado > 1 ? 's' : ''}</span>}
                    {monthTotal(c.counts) === 0 && (c.client_type === 'pontual'
                      ? <span className="muted small">Nada em {mes}</span>
                      : <span className="status atraso">Calendário zerado</span>)}
                  </div>
                  {c.client_type !== 'pontual' && (monthTotal(c.counts) > 0 || c.meta_posts_min) ? (
                    <div className="small muted" style={{ margin: '-4px 0 8px' }}>
                      {monthTotal(c.counts)} conteúdo{monthTotal(c.counts) === 1 ? '' : 's'} em {mes}
                      {c.meta_posts_min ? <> · {c.lista?.totalMes ?? 0} na meta de {c.meta_posts_min}{c.meta_posts_max && c.meta_posts_max !== c.meta_posts_min ? ` a ${c.meta_posts_max}` : ''}</> : null}
                    </div>
                  ) : null}
                  {c.openBefore > 0 && (
                    <div className="small" style={{ margin: '-4px 0 8px', color: 'var(--wait)' }}>
                      + {c.openBefore} de meses anteriores ainda em aberto
                    </div>
                  )}
                  <div className="foot" suppressHydrationWarning>
                    <Icon name="eye" />
                    {c.last_accessed_at ? `Acessou ${fmtAgo(c.last_accessed_at)}` : 'Ainda não acessou'}
                  </div>
                </div>
              </Link>
                <div className="ccard-acoes"><IniciarConversa clientId={c.id} clientName={c.name} novas={c.novasConversa ?? 0} /></div>
              </div>
            ))}
            {!ro && (
              <button className="card ccard add" onClick={() => setNewOpen(true)}>
                <div><div className="plus"><Icon name="plus" /></div>Cadastrar cliente</div>
              </button>
            )}
          </div>
        </section>
        <aside className="side">
          <div className="card">
            <h3>Movimento dos clientes</h3>
            {recent.length
              ? <Timeline events={recent} withClient />
              : <p className="muted small" style={{ margin: 0 }}>Quando os clientes acessarem, aprovarem ou comentarem, aparece aqui.</p>}
          </div>
        </aside>
      </div>}

      {newOpen && <ClientForm onClose={() => setNewOpen(false)} />}
    </>
  );
}
