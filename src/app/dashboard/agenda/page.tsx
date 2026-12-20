import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentViewer } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { todayYMD } from '@/lib/format';

export const metadata: Metadata = { title: 'Agenda dos clientes' };
export const dynamic = 'force-dynamic';

type Ev = {
  id: string; tipo: 'reuniao' | 'captacao'; titulo: string; inicio: string; local: string; link: string;
  status: 'agendado' | 'cancelado'; confirmacao: 'pendente' | 'confirmado' | 'remarcar'; pedido_em: string | null;
  client_id: string | null; clients: { name: string } | { name: string }[] | null;
};
const one = <T,>(x: T | T[] | null) => (Array.isArray(x) ? x[0] : x) ?? null;
const fmt = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

function Situacao({ e }: { e: Ev }) {
  if (e.status === 'cancelado') return <span className="muted">Cancelado</span>;
  if (e.confirmacao === 'confirmado') return <span style={{ color: 'var(--ok, #1f7a4d)' }}>✅ Cliente confirmou</span>;
  if (e.confirmacao === 'remarcar') return <span style={{ color: 'var(--danger, #b42318)' }}>↺ Pediu para remarcar</span>;
  if (e.pedido_em) return <span style={{ color: 'var(--warn, #9a6700)' }}>Aguardando o cliente</span>;
  if (!e.client_id) return <span style={{ color: 'var(--danger, #b42318)' }}>Cliente não reconhecido no título</span>;
  return <span className="muted">Confirmação sai 3 dias antes</span>;
}

/** Reuniões mensais e captações, lidas da agenda compartilhada "Clientes · Aguiar&Co" (Kim e João). */
export default async function AgendaPage() {
  const v = await currentViewer();
  if (!v) redirect('/login');
  if (!(v.view.owner || v.view.sections.includes('alteracoes'))) redirect('/dashboard');
  const supabase = await createClient();
  const hoje = todayYMD();
  const mes = hoje.slice(0, 7);
  const desde = new Date(`${mes}-01T00:00:00-03:00`).toISOString();
  const [{ data: evs }, { data: cs }] = await Promise.all([
    supabase.from('agenda_eventos').select('id, tipo, titulo, inicio, local, link, status, confirmacao, pedido_em, client_id, clients(name)').gte('inicio', desde).order('inicio').limit(300),
    supabase.from('clients').select('id, name').eq('situacao', 'ativo').eq('client_type', 'recorrente').order('name'),
  ]);
  const eventos = (evs ?? []) as unknown as Ev[];
  const agora = new Date().toISOString();
  const proximos = eventos.filter((e) => e.inicio >= agora);
  const comReuniao = new Set(eventos.filter((e) => e.status === 'agendado' && e.tipo === 'reuniao' && fmtMes(e.inicio) === mes).map((e) => e.client_id));
  const semReuniao = ((cs ?? []) as { id: string; name: string }[]).filter((c) => !comReuniao.has(c.id));

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="hello">
        <div><p className="eyebrow">Reuniões mensais e captações</p><h1><b>Agenda</b> dos clientes</h1></div>
      </div>
      <p className="muted small" style={{ margin: '-6px 0 0' }}>
        Vem da agenda compartilhada do Google &quot;Clientes · Aguiar&amp;Co&quot;. Título: &quot;Reunião mensal · Cliente&quot; ou &quot;Captação · Cliente&quot;.
        3 dias antes o cliente confirma pelo WhatsApp; 1 dia antes a equipe é lembrada.
      </p>

      <section className="card" style={{ padding: 18, display: 'grid', gap: 10 }}>
        <b>Próximos</b>
        {!proximos.length && <p className="muted small" style={{ margin: 0 }}>Nada marcado ainda.</p>}
        {proximos.map((e) => (
          <div key={e.id} style={{ display: 'grid', gap: 2, padding: '8px 0', borderTop: '1px solid var(--line, #eee)', opacity: e.status === 'cancelado' ? 0.55 : 1 }}>
            <div><b>{one(e.clients)?.name ?? e.titulo}</b> <span className="muted small">· {e.tipo === 'reuniao' ? 'Reunião mensal' : 'Captação'}</span></div>
            <div className="small">{fmt(e.inicio)} · {e.link ? <a href={e.link} target="_blank" rel="noreferrer">online</a> : e.local || 'local no convite'}</div>
            <div className="small"><Situacao e={e} /></div>
          </div>
        ))}
      </section>

      <section className="card" style={{ padding: 18, display: 'grid', gap: 8 }}>
        <b>Clientes sem reunião mensal marcada neste mês ({semReuniao.length})</b>
        {semReuniao.length ? <p className="small" style={{ margin: 0 }}>{semReuniao.map((c) => c.name).join(' · ')}</p>
          : <p className="muted small" style={{ margin: 0 }}>Todos os clientes recorrentes têm reunião no mês. 🎉</p>}
      </section>
    </div>
  );
}

function fmtMes(iso: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(iso)).slice(0, 7);
}
