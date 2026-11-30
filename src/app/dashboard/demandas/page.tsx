import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentViewer } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { currentMonth, todayYMD } from '@/lib/format';
import { loadDoers, loadMine } from '@/lib/alteracoes-server';
import { ensureFixos, loadMyEntregues, loadMyPedidos, loadPedidosBoard, loadWriters } from '@/lib/pedidos-roteiro-server';
import type { PerfilPedido } from '@/lib/perfil';
import type { Planejamento } from '@/lib/planejamento';
import { DESIGN_SELECT, loadClientsFull, loadDesignAsked, loadDesignByPedido, loadDesigners, normDesign } from '@/lib/design-server';
import { PLAN_SELECT, loadEstrategistas } from '@/lib/planejamento-server';
import { loadEquipeAbertas, loadSubi } from '@/lib/demandas-server';
import { DemandasView } from './demandas-view';
import { DemandasHub, type HubAba } from './hub';

export const metadata: Metadata = { title: 'Demandas' };
export const dynamic = 'force-dynamic';

/**
 * Demandas: tudo num lugar só. Para eu fazer · Que eu pedi · Nova demanda
 * e, para Kim e João, Conferir e Equipe.
 */
export default async function DemandasPage({ searchParams }: { searchParams: Promise<{ cliente?: string; aba?: string; novo?: string }> }) {
  const v = await currentViewer();
  if (!v) redirect('/login');
  const sp = await searchParams;
  const supabase = await createClient();
  const me = v.view.id;
  const today = todayYMD();
  const month = currentMonth();
  const reviewer = v.view.owner || v.view.sections.includes('alteracoes');
  const abas: HubAba[] = reviewer ? ['fazer', 'pedi', 'nova', 'conferir', 'equipe'] : ['fazer', 'pedi', 'nova'];
  const aba: HubAba = (abas as string[]).includes(sp.aba ?? '') ? (sp.aba as HubAba) : 'fazer';
  const clientsRes = await supabase.from('clients').select('id, name, strategist_id, client_type').order('name');
  const allClients = (clientsRes.data ?? []) as { id: string; name: string; strategist_id: string | null; client_type: string | null }[];
  const clients = allClients.map((c) => ({ id: c.id, name: c.name }));

  /* ---------- Para eu fazer ---------- */
  if (aba === 'fazer') {
    await ensureFixos(supabase);
    const [{ rows, error }, { data: prof }, roteiros, writers, entregues, designers, artes, minhasArtes, meusPlanos, perfilRes] = await Promise.all([
      loadMine(supabase, me),
      supabase.from('profiles').select('delivery_days, delivery_hours').eq('id', me).maybeSingle(),
      loadMyPedidos(supabase, me),
      loadWriters(supabase),
      loadMyEntregues(supabase, me),
      loadDesigners(supabase),
      loadDesignAsked(supabase, me).catch(() => ({ rows: [], error: null })),
      // artes para a pessoa fazer (designer)
      supabase.from('design_pedidos').select(DESIGN_SELECT).eq('profile_id', me).in('status', ['aguardando', 'fazendo', 'revisao']).order('due_date', { nullsFirst: false }),
      // planejamentos da estrategista
      supabase.from('planejamentos').select(PLAN_SELECT).eq('profile_id', me).in('status', ['fazendo', 'entregue']).order('due_date', { nullsFirst: false }),
      // alterações no perfil: da pessoa e as que ela pediu esperando conferência
      supabase.from('perfil_pedidos').select('*, clients(id, name, logo_url)')
        .or(`profile_id.eq.${me},and(created_by.eq.${me},status.eq.revisao)`).in('status', ['fazendo', 'revisao']).order('due_date', { nullsFirst: false }),
    ]);
    const [ligadas, artClients] = await Promise.all([
      loadDesignByPedido(supabase, [...roteiros.rows, ...entregues].map((r) => r.id)).catch(() => []),
      loadClientsFull(supabase, artes.rows.filter((d) => d.status === 'entregue' && !d.post_id).map((d) => d.client_id)),
    ]);
    const p = (prof ?? {}) as { delivery_days?: number[] | null; delivery_hours?: string | null };
    return (
      <DemandasHub aba={aba} abas={abas} reviewer={reviewer} meId={me} today={today}
        fazer={{
          artes: (minhasArtes.data ?? []).map((r) => normDesign(r as Record<string, unknown>)),
          planos: (meusPlanos.data ?? []) as Planejamento[],
        }}>
        <DemandasView bare rows={rows} error={error} meId={me} name={v.view.name} cliente={sp.cliente ?? null} today={today}
          pedidos={{ rows: roteiros.rows, asked: roteiros.asked, writers, clients, month }}
          design={{ entregues, designers, artes: artes.rows, ligadas, clients: artClients, reviewer }}
          perfil={(perfilRes.data ?? []) as PerfilPedido[]}
          days={p.delivery_days ?? [1, 2, 3, 4, 5]} hours={p.delivery_hours ?? ''} />
      </DemandasHub>
    );
  }

  /* ---------- Que eu pedi ---------- */
  if (aba === 'pedi') {
    const subi = await loadSubi(supabase, me, today);
    return <DemandasHub aba={aba} abas={abas} reviewer={reviewer} meId={me} today={today} pedi={subi} />;
  }

  /* ---------- Nova demanda ---------- */
  if (aba === 'nova') {
    const [writers, designers, doers, estrategistas] = await Promise.all([
      loadWriters(supabase), loadDesigners(supabase), loadDoers(supabase), reviewer ? loadEstrategistas(supabase) : Promise.resolve([]),
    ]);
    return (
      <DemandasHub aba={aba} abas={abas} reviewer={reviewer} meId={me} today={today} novo={sp.novo ?? null}
        nova={{
          writers, designers, doers, estrategistas, clients, month,
          planClients: allClients.filter((c) => c.client_type !== 'pontual').map((c) => ({ id: c.id, name: c.name, strategist_id: c.strategist_id })),
        }} />
    );
  }

  /* ---------- Conferir (Kim e João) ---------- */
  if (aba === 'conferir') {
    const [board, artes, perfis] = await Promise.all([
      loadPedidosBoard(supabase),
      supabase.from('design_pedidos').select(DESIGN_SELECT).eq('status', 'revisao').order('delivered_at'),
      supabase.from('perfil_pedidos').select('*, clients(id, name, logo_url)').eq('status', 'revisao').order('delivered_at'),
    ]);
    const { count: altRevisar } = await supabase.from('alteracoes').select('id', { count: 'exact', head: true }).eq('status', 'revisao');
    return (
      <DemandasHub aba={aba} abas={abas} reviewer={reviewer} meId={me} today={today}
        conferir={{
          textos: board.revisao, artes: (artes.data ?? []).map((r) => normDesign(r as Record<string, unknown>)),
          perfis: (perfis.data ?? []) as PerfilPedido[], alteracoes: altRevisar ?? 0,
        }} />
    );
  }

  /* ---------- Equipe (Kim e João) ---------- */
  const [abertas, team] = await Promise.all([
    loadEquipeAbertas(supabase, today),
    supabase.from('profiles').select('id, name, nickname, max_por_dia').order('name'),
  ]);
  return (
    <DemandasHub aba={aba} abas={abas} reviewer={reviewer} meId={me} today={today}
      equipe={{ rows: abertas.rows, team: (team.data ?? []) as { id: string; name: string; nickname: string | null; max_por_dia: number | null }[] }} />
  );
}
