'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ClientTabs } from '@/components/admin/alteracoes-ui';
import { DesignCard } from '@/components/admin/design-ui';
import { DesignLive } from '@/components/admin/design-live';
import { DESIGN_STATUS, designerName, type DesignPedido, type DesignStatus, type Designer } from '@/lib/design';
import type { Client } from '@/lib/types';

export type DesignAba = 'fila' | 'todas';

const ORDER: Record<DesignStatus, number> = { fazendo: 0, aguardando: 1, revisao: 2, entregue: 3, cancelado: 4 };
const byDue = (a: DesignPedido, b: DesignPedido) => ORDER[a.status] - ORDER[b.status] || (a.due_date ?? '9').localeCompare(b.due_date ?? '9');

export function DesignView({ aba, reviewer, rows, mine, designers, clients, cliente, today, meId, error }: {
  aba: DesignAba; reviewer: boolean; rows: DesignPedido[]; mine: DesignPedido[]; designers: Designer[]; clients: Client[];
  cliente: string | null; today: string; meId: string; error: string | null;
}) {
  const clientById = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);
  const filaN = mine.filter((d) => d.status === 'aguardando' || d.status === 'fazendo').length;
  const abertas = rows.filter((d) => ['aguardando', 'fazendo', 'revisao'].includes(d.status)).length;
  const late = (d: DesignPedido) => (d.status === 'aguardando' || d.status === 'fazendo') && !!d.due_date && d.due_date < today;
  return (
    <>
      <DesignLive />
      <div className="hello">
        <div><p className="eyebrow">Artes</p><h1><b>Design</b></h1></div>
      </div>
      {error && <div className="card empty" style={{ marginBottom: 16 }}><p style={{ margin: 0 }}>Não foi possível carregar: {error}. Rode a migration <code>2026-11-30_design_pedidos.sql</code> no Supabase.</p></div>}
      {reviewer && (
        <div className="tabs" role="tablist">
          <Link prefetch={false} href="/dashboard/design?aba=fila" className={`tab${aba === 'fila' ? ' on' : ''}`} role="tab" aria-selected={aba === 'fila'}>
            Minha fila<span className="n">{filaN}</span>
          </Link>
          <Link prefetch={false} href="/dashboard/design?aba=todas" className={`tab${aba === 'todas' ? ' on' : ''}`} role="tab" aria-selected={aba === 'todas'}>
            Todas<span className={`n${rows.some(late) ? ' hot' : ''}`}>{abertas}</span>
          </Link>
        </div>
      )}
      {aba === 'fila'
        ? <Fila rows={mine} today={today} meId={meId} reviewer={reviewer} cliente={cliente} clientById={clientById} late={late} />
        : <Todas rows={rows} designers={designers} today={today} meId={meId} clientById={clientById} late={late} />}
    </>
  );
}

/** Fila da designer, separada por cliente. */
function Fila({ rows, today, meId, reviewer, cliente, clientById, late }: {
  rows: DesignPedido[]; today: string; meId: string; reviewer: boolean; cliente: string | null; clientById: Map<string, Client>; late: (d: DesignPedido) => boolean;
}) {
  const clients = useMemo(() => {
    const m = new Map<string, { id: string; name: string; logo_url: string | null; n: number; late: number }>();
    for (const d of rows) {
      if (!d.client_id) continue;
      const c = m.get(d.client_id) ?? { id: d.client_id, name: d.clients?.name ?? 'Cliente', logo_url: d.clients?.logo_url ?? null, n: 0, late: 0 };
      if (d.status === 'aguardando' || d.status === 'fazendo') { c.n++; if (late(d)) c.late++; }
      m.set(d.client_id, c);
    }
    return [...m.values()].sort((x, y) => (y.n - x.n) || x.name.localeCompare(y.name, 'pt-BR'));
  }, [rows, late]);
  const current = clients.find((c) => c.id === cliente)?.id ?? clients[0]?.id ?? null;
  const total = rows.filter((d) => d.status === 'aguardando' || d.status === 'fazendo').length;
  const shown = rows.filter((d) => d.client_id === current).sort(byDue);
  return (
    <>
      <p className="muted small" style={{ margin: '-8px 0 14px' }}>
        {total ? `Você tem arte${total > 1 ? "s" : ""} na fila. Escolha o cliente.` : 'Nada na fila agora.'}
        {' '}Abra o texto pelo link do Google Doc, cole o link da arte (Canva ou Drive) e entregue para conferência.
      </p>
      <ClientTabs clients={clients} current={current} hrefFor={(id) => `/dashboard/design?aba=fila&cliente=${id}`} />
      {!current && <div className="card empty"><p style={{ margin: 0 }}>Quando a Renata enviar um texto para design, ele aparece aqui e chega no seu e-mail.</p></div>}
      <div className="alt-list">
        {shown.map((d) => <DesignCard key={d.id} d={d} today={today} meId={meId} reviewer={reviewer} client={d.client_id ? clientById.get(d.client_id) : null} />)}
      </div>
    </>
  );
}

/** Painel da Kim e do João: todas as artes, com filtros. */
function Todas({ rows, designers, today, meId, clientById, late }: {
  rows: DesignPedido[]; designers: Designer[]; today: string; meId: string; clientById: Map<string, Client>; late: (d: DesignPedido) => boolean;
}) {
  const [who, setWho] = useState('');
  const [status, setStatus] = useState<'' | 'abertas' | DesignStatus>('abertas');
  const [cli, setCli] = useState('');
  const clients = useMemo(() => [...new Map(rows.filter((d) => d.client_id).map((d) => [d.client_id!, d.clients?.name ?? 'Cliente'])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], 'pt-BR')), [rows]);
  const shown = rows
    .filter((d) => !who || d.profile_id === who)
    .filter((d) => !cli || d.client_id === cli)
    .filter((d) => (status === 'abertas' ? ['aguardando', 'fazendo', 'revisao'].includes(d.status) : !status || d.status === status))
    // atrasadas no topo
    .sort((a, b) => Number(late(b)) - Number(late(a)) || byDue(a, b));
  const atrasadas = rows.filter(late).length;
  return (
    <>
      <p className="muted small" style={{ margin: '-8px 0 14px' }}>Todas as artes da equipe. Entregues e canceladas aparecem por 45 dias.</p>
      {atrasadas > 0 && <div className="alt-back" style={{ marginBottom: 14 }}><b>{atrasadas} arte{atrasadas > 1 ? 's' : ''} com prazo vencido.</b></div>}
      <div className="row2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
        <div className="field"><label>Designer</label>
          <select className="input" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Todas</option>
            {designers.map((d) => <option key={d.id} value={d.id}>{designerName(d)}</option>)}
          </select>
        </div>
        <div className="field"><label>Status</label>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="abertas">Em andamento</option>
            <option value="">Todos</option>
            {(Object.keys(DESIGN_STATUS) as DesignStatus[]).map((k) => <option key={k} value={k}>{DESIGN_STATUS[k]}</option>)}
          </select>
        </div>
        <div className="field"><label>Cliente</label>
          <select className="input" value={cli} onChange={(e) => setCli(e.target.value)}>
            <option value="">Todos</option>
            {clients.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </div>
      </div>
      {!shown.length && <div className="card empty"><p style={{ margin: 0 }}>Nenhuma arte com esses filtros.</p></div>}
      <div className="alt-list">
        {shown.map((d) => <DesignCard key={d.id} d={d} today={today} meId={meId} reviewer showDesigner client={d.client_id ? clientById.get(d.client_id) : null} />)}
      </div>
    </>
  );
}
