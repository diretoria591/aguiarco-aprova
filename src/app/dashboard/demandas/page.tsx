import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentViewer } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { currentMonth, todayYMD } from '@/lib/format';
import { loadMine } from '@/lib/alteracoes-server';
import { ensureFixos, loadMyEntregues, loadMyPedidos, loadWriters } from '@/lib/pedidos-roteiro-server';
import type { PerfilPedido } from '@/lib/perfil';
import { loadClientsFull, loadDesignAsked, loadDesignByPedido, loadDesigners } from '@/lib/design-server';
import { DemandasView } from './demandas-view';

export const metadata: Metadata = { title: 'Minhas demandas' };
export const dynamic = 'force-dynamic';

/** Roteiros para escrever e alterações encaminhadas para a pessoa, separadas por cliente. */
export default async function DemandasPage({ searchParams }: { searchParams: Promise<{ cliente?: string }> }) {
  const v = await currentViewer();
  if (!v) redirect('/login');
  const sp = await searchParams;
  const supabase = await createClient();
  await ensureFixos(supabase);
  const [{ rows, error }, { data: prof }, roteiros, writers, clientsRes] = await Promise.all([
    loadMine(supabase, v.view.id),
    supabase.from('profiles').select('delivery_days, delivery_hours').eq('id', v.view.id).maybeSingle(),
    loadMyPedidos(supabase, v.view.id),
    loadWriters(supabase),
    supabase.from('clients').select('id, name').order('name'),
  ]);
  const p = (prof ?? {}) as { delivery_days?: number[] | null; delivery_hours?: string | null };
  // design: textos entregues que podem ir para a designer e as artes que a pessoa pediu
  const [entregues, designers, artes] = await Promise.all([
    loadMyEntregues(supabase, v.view.id),
    loadDesigners(supabase),
    loadDesignAsked(supabase, v.view.id).catch(() => ({ rows: [], error: null })),
  ]);
  const [ligadas, artClients] = await Promise.all([
    loadDesignByPedido(supabase, [...roteiros.rows, ...entregues].map((r) => r.id)).catch(() => []),
    loadClientsFull(supabase, artes.rows.filter((d) => d.status === 'entregue' && !d.post_id).map((d) => d.client_id)),
  ]);
  const reviewer = v.view.owner || v.view.sections.includes('alteracoes');
  // alterações no perfil da pessoa (fazendo e esperando conferência)
  const { data: perfil } = await supabase.from('perfil_pedidos').select('*, clients(id, name, logo_url)')
    .eq('profile_id', v.view.id).in('status', ['fazendo', 'revisao']).order('due_date', { nullsFirst: false });
  return <DemandasView rows={rows} error={error} meId={v.view.id} name={v.view.name} cliente={sp.cliente ?? null} today={todayYMD()} pedidos={{ rows: roteiros.rows, asked: roteiros.asked, writers, clients: (clientsRes.data ?? []) as { id: string; name: string }[], month: currentMonth() }}
    design={{ entregues, designers, artes: artes.rows, ligadas, clients: artClients, reviewer }}
    perfil={(perfil ?? []) as PerfilPedido[]}
    days={p.delivery_days ?? [1, 2, 3, 4, 5]} hours={p.delivery_hours ?? ''} />;
}
