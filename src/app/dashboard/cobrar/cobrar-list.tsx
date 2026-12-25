'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { fmtAgo, monthName } from '@/lib/format';
import type { CobrarReuniao } from '@/lib/cobrar-server';
import { cobrarReuniao, reuniaoMarcada } from './actions';
import {
  COOLDOWN_HOURS, URGENT_DAYS, WAIT_HOURS, publishLabel, reminderMessage, type CobrarItem,
} from '@/lib/cobrar';
import { Icon } from '@/components/icon';
import { Mono, copyText, useUI } from '@/components/ui';
import { LiveRefresh } from '@/components/admin/live-refresh';
import { useMe } from '@/components/admin/me';

const days = (n: number) => (n <= 0 ? 'hoje' : n === 1 ? 'há 1 dia' : `há ${n} dias`);

export function CobrarList({ items, error, equipe = [] }: { items: CobrarItem[]; error: string | null; equipe?: CobrarReuniao[] }) {
  return (
    <>
      <LiveRefresh />
      <div className="hello">
        <div><p className="eyebrow">Aprovações paradas</p><h1>Cobrar <b>hoje</b></h1></div>
      </div>
      <div style={{ display: 'grid', gap: 14, maxWidth: 820 }}>
        {equipe.length > 0 && (
          <>
            <h2 style={{ margin: '4px 0 0', fontSize: 16, color: 'var(--ink)' }}>Cobrar a equipe</h2>
            <p className="muted small" style={{ margin: 0 }}>Relatório pronto, mas a reunião com o cliente ainda não foi marcada.</p>
            {equipe.map((g) => <Reuniao key={g.profileId} g={g} />)}
            <h2 style={{ margin: '10px 0 0', fontSize: 16, color: 'var(--ink)' }}>Cobrar os clientes</h2>
          </>
        )}
        <p className="muted small" style={{ margin: 0 }}>
          Entram aqui os clientes com conteúdo aguardando aprovação há mais de {WAIT_HOURS / 24} dias, ou com publicação
          em até {URGENT_DAYS} dias. Depois de cobrar, o cliente sai da lista e volta em {COOLDOWN_HOURS / 24} dias
          (1 dia se for urgente) se ainda não tiver respondido.
        </p>
        {error ? (
          <div className="card empty"><p style={{ margin: 0 }}>Não foi possível carregar: {error}</p></div>
        ) : !items.length ? (
          <div className="card empty">
            <h3>Ninguém para <b>cobrar</b> hoje</h3>
            <p style={{ margin: 0 }}>Todos os clientes estão em dia ou já foram lembrados recentemente.</p>
          </div>
        ) : (
          <>
            <p className="muted" style={{ margin: 0 }}>
              <b>{items.length}</b> cliente{items.length > 1 ? 's' : ''} para cobrar
              {items.some((i) => i.urgent) ? `, ${items.filter((i) => i.urgent).length} com publicação chegando` : ''}.
            </p>
            {items.map((it) => <Row key={it.client.id} item={it} />)}
          </>
        )}
      </div>
    </>
  );
}

function Row({ item }: { item: CobrarItem }) {
  const router = useRouter();
  const me = useMe();
  const { toast } = useUI();
  const [busy, setBusy] = useState(false);
  const c = item.client;

  async function log(meta: string) {
    const { error } = await createClient().from('activity_logs').insert({
      client_id: c.id, type: 'cobranca', actor: me.name, meta,
      action_text: `${me.name} cobrou a aprovação (${meta})`,
    });
    if (error) toast('Não foi possível registrar a cobrança', 'err');
    router.refresh();
  }

  async function go(ch: 'whats' | 'copy' | 'manual') {
    if (busy) return;
    setBusy(true);
    try {
      const msg = reminderMessage(item, window.location.origin);
      if (ch === 'whats') {
        const n = String(c.whatsapp || '').replace(/\D/g, '');
        window.open(`https://wa.me/${n}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
        await log('WhatsApp');
      } else if (ch === 'copy') {
        const ok = await copyText(msg);
        toast(ok ? 'Mensagem copiada, cole no WhatsApp do cliente' : 'Não foi possível copiar', ok ? undefined : 'err');
        if (ok) await log('mensagem copiada');
      } else {
        await log('por outro meio');
        toast('Marcado como cobrado');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card numeros" style={{ padding: '16px 18px', display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <Mono name={c.name} logo={c.logo_url} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <Link prefetch={false} href={`/dashboard/clientes/${c.id}`} style={{ fontWeight: 600 }}>{c.name}</Link>
          <div className="small muted" suppressHydrationWarning>
            {item.posts.length} aguardando · o mais antigo enviado {days(item.oldestDays)}
            {' · '}
            {item.lastContact ? `última cobrança/aviso ${fmtAgo(item.lastContact.created_at)}` : 'sem cobrança recente'}
          </div>
        </div>
        {item.urgent && <span className="status atraso">Urgente</span>}
      </div>

      <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4 }}>
        {item.posts.map((p) => (
          <li key={p.id} className="small">
            <b style={{ fontWeight: 500 }}>{p.title}</b>
            <span className="muted" suppressHydrationWarning>
              {' · enviado '}<span style={p.waitingDays >= 5 ? { color: 'var(--late)', fontWeight: 500 } : undefined}>{days(p.waitingDays)}</span>
              {' · '}{p.first_viewed_at ? 'cliente já viu' : 'cliente ainda não abriu'}
              {p.daysToPublish !== null ? ' · ' : ''}
            </span>
            {p.daysToPublish !== null && (
              <span style={p.urgent ? { color: 'var(--late)', fontWeight: 500 } : undefined} className={p.urgent ? undefined : 'muted'}>
                {publishLabel(p.daysToPublish, p.scheduled_date)}
              </span>
            )}
          </li>
        ))}
      </ul>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button className="btn sm" disabled={busy} onClick={() => go('whats')}><Icon name="whats" />Cobrar no WhatsApp</button>
        <button className="btn line sm" disabled={busy} onClick={() => go('copy')}><Icon name="copy" />Copiar mensagem</button>
        <button className="btn line sm" disabled={busy} onClick={() => go('manual')}><Icon name="check" />Já cobrei</button>
        {!c.whatsapp && <span className="small muted">Sem número cadastrado: o WhatsApp abre para escolher o contato ou grupo.</span>}
      </div>
    </section>
  );
}

/** Estrategista com relatório pronto e reunião ainda não marcada: cobrar por e-mail, copiar a mensagem ou dar baixa. */
function Reuniao({ g }: { g: CobrarReuniao }) {
  const router = useRouter();
  const { toast } = useUI();
  const [busy, setBusy] = useState(false);
  const mes = g.clientes[0]?.mes ?? '';
  const ids = g.clientes.map((c) => c.client_id);
  const lista = g.clientes.map((c) => c.cliente).join(', ');
  const um = g.clientes.length === 1;
  const msg = `Oi, ${g.nome}! Tudo bem? 🤍\n\n${um ? `O relatório de ${monthName(mes).toLowerCase()} da ${lista} já está pronto` : `Os relatórios de ${monthName(mes).toLowerCase()} já estão prontos (${lista})`}, mas ${um ? 'a reunião com o cliente ainda não foi marcada' : 'as reuniões com os clientes ainda não foram marcadas'}. Consegue marcar hoje?\n\nDepois, é só abrir o relatório no Aprova e clicar em "Já marquei a reunião".`;

  async function go(email: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      if (!email) {
        const ok = await copyText(msg);
        if (!ok) return toast('Não foi possível copiar', 'err');
      }
      const r = await cobrarReuniao({ profileId: g.profileId, mes, clientIds: ids, email });
      if (!r.ok) return toast(r.error, 'err');
      toast(email ? `E-mail enviado para a ${g.nome}` : `Mensagem copiada, mande para a ${g.nome}`);
      router.refresh();
    } finally { setBusy(false); }
  }

  async function marcada(clientId: string, cliente: string) {
    setBusy(true);
    const r = await reuniaoMarcada({ clientId, mes });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(`Reunião de ${cliente} marcada`);
    router.refresh();
  }

  return (
    <section className="card numeros" style={{ padding: '16px 18px', display: 'grid', gap: 12 }}>
      <div>
        <b>Cobre a {g.nome} de marcar {um ? 'a reunião' : 'as reuniões'}</b>
        <div className="small muted">Relatório de {monthName(mes).toLowerCase()} pronto e reunião ainda não marcada.</div>
      </div>
      <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
        {g.clientes.map((c) => (
          <li key={c.client_id} className="small">
            <Link prefetch={false} href={`/dashboard/relatorios/${c.client_id}?mes=${c.mes}`} style={{ fontWeight: 500 }}>{c.cliente}</Link>
            <span className="muted" suppressHydrationWarning>{c.pronto ? ` · pronto ${fmtAgo(c.pronto)}` : ''}{c.cobrado ? ` · cobrada ${fmtAgo(c.cobrado)}` : ''}</span>
            {' '}<button className="btn line sm" style={{ marginLeft: 6 }} disabled={busy} onClick={() => marcada(c.client_id, c.cliente)}><Icon name="check" />Já foi marcada</button>
          </li>
        ))}
      </ul>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn sm" disabled={busy} onClick={() => go(true)}><Icon name="mail" />Cobrar a {g.nome} por e-mail</button>
        <button className="btn line sm" disabled={busy} onClick={() => go(false)}><Icon name="copy" />Copiar mensagem</button>
      </div>
    </section>
  );
}
