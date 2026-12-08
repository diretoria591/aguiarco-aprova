import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { dayLabel } from './alteracoes';
import { todayYMD } from './format';
import type { Carga } from './carga';

/**
 * Entregas abertas de cada pessoa por dia (a partir de hoje): etapas de alteração aguardando ou fazendo
 * (de alterações em andamento), pedidos de texto fazendo, artes aguardando ou fazendo, planejamentos e alterações no perfil fazendo.
 * Nunca derruba a tela: tabela que ainda não existe conta zero.
 */
export async function loadCarga(supabase: SupabaseClient, ids: string[]): Promise<Carga> {
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return { max: {}, dias: {} };
  const today = todayYMD();
  type R = { profile_id: string; due_date: string | null };
  const [profs, alts, peds, arts, plans, perfis, esteira] = await Promise.all([
    supabase.from('profiles').select('id, max_por_dia').in('id', list),
    supabase.from('alteracao_etapas').select('profile_id, due_date, alteracoes!inner(status)')
      .in('profile_id', list).in('status', ['aguardando', 'fazendo']).eq('alteracoes.status', 'fazendo').gte('due_date', today),
    supabase.from('roteiro_pedidos').select('profile_id, due_date').in('profile_id', list).eq('status', 'fazendo').gte('due_date', today),
    supabase.from('design_pedidos').select('profile_id, due_date').in('profile_id', list).in('status', ['aguardando', 'fazendo']).gte('due_date', today),
    supabase.from('planejamentos').select('profile_id, due_date').in('profile_id', list).eq('status', 'fazendo').gte('due_date', today),
    supabase.from('perfil_pedidos').select('profile_id, due_date').in('profile_id', list).eq('status', 'fazendo').gte('due_date', today),
    // artes a caminho: o texto ainda não foi entregue, mas a arte já tem pessoa e prazo (esteira)
    supabase.from('roteiro_pedidos').select('depois').in('status', ['fazendo', 'revisao']).not('depois', 'is', null),
  ]);
  const max: Carga['max'] = {};
  for (const p of (profs.data ?? []) as { id: string; max_por_dia: number | null }[]) max[p.id] = p.max_por_dia ?? null;
  const dias: Carga['dias'] = {};
  const aCaminho = ((esteira.data ?? []) as { depois: { profile_id?: string; due_date?: string; design_id?: string | null } | null }[])
    .map((x) => x.depois).filter((d) => !!d && !d.design_id && !!d.profile_id && list.includes(d.profile_id) && !!d.due_date && d.due_date >= today)
    .map((d) => ({ profile_id: d!.profile_id!, due_date: d!.due_date! }));
  for (const r of [...(alts.data ?? []), ...(peds.data ?? []), ...(arts.data ?? []), ...(plans.data ?? []), ...(perfis.data ?? []), ...aCaminho] as R[]) {
    if (!r.due_date) continue;
    const d = (dias[r.profile_id] ??= {});
    d[r.due_date] = (d[r.due_date] ?? 0) + 1;
  }
  return { max, dias };
}

/**
 * Confere o limite antes de passar uma demanda. Volta a mensagem de bloqueio (ou null se pode).
 * `urgente` libera o dia cheio.
 */
export async function checkCarga(supabase: SupabaseClient, steps: { profileId: string; due: string; name: string }[], urgente: boolean) {
  if (urgente || !steps.length) return null;
  const c = await loadCarga(supabase, steps.map((s) => s.profileId));
  for (const s of steps) {
    const max = c.max[s.profileId];
    const n = c.dias[s.profileId]?.[s.due] ?? 0;
    if (max && n >= max) {
      return `${s.name} já tem ${n} demanda${n > 1 ? 's' : ''} para ${dayLabel(s.due, true)} (limite ${max} por dia). Escolha outro dia ou marque “Muito urgente”.`;
    }
  }
  return null;
}
