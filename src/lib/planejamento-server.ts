import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { precisaAcao, type Estrategista, type Planejamento } from './planejamento';

export const PLAN_SELECT = '*, clients(id, name, logo_url, whatsapp)';

/** Quem pode receber um planejamento: estrategistas de algum cliente e quem tem a aba Planejamento. */
export async function loadEstrategistas(supabase: SupabaseClient): Promise<Estrategista[]> {
  const { data: cl } = await supabase.from('clients').select('strategist_id').not('strategist_id', 'is', null);
  const ids = [...new Set(((cl ?? []) as { strategist_id: string }[]).map((c) => c.strategist_id))];
  const cols = 'id, name, nickname, delivery_days, delivery_hours, owner';
  const [a, b] = await Promise.all([
    ids.length ? supabase.from('profiles').select(cols).in('id', ids) : Promise.resolve({ data: [] }),
    supabase.from('profiles').select(cols).contains('sections', ['planejamento']),
  ]);
  type P = { id: string; name: string | null; nickname: string | null; delivery_days: number[] | null; delivery_hours: string | null; owner: boolean | null };
  const all = new Map<string, P>();
  for (const p of [...((a.data ?? []) as P[]), ...((b.data ?? []) as P[])]) if (!p.owner) all.set(p.id, p);
  return [...all.values()]
    .map((p) => ({ id: p.id, name: p.name || 'Equipe', nickname: p.nickname ?? '', days: p.delivery_days ?? [1, 2, 3, 4, 5], hours: p.delivery_hours ?? '' }))
    .sort((x, y) => x.name.localeCompare(y.name, 'pt-BR'));
}

/** Abertos de todo mundo e concluídos/cancelados dos últimos 60 dias (a tela filtra a estrategista). */
export async function loadPlanBoard(supabase: SupabaseClient) {
  const since = new Date(Date.now() - 60 * 86400e3).toISOString();
  const [open, done] = await Promise.all([
    supabase.from('planejamentos').select(PLAN_SELECT).in('status', ['fazendo', 'entregue']).order('due_date', { nullsFirst: false }),
    supabase.from('planejamentos').select(PLAN_SELECT).eq('status', 'concluido').gte('updated_at', since).order('done_at', { ascending: false }),
  ]);
  return {
    rows: [...(open.data ?? []), ...(done.data ?? [])] as Planejamento[],
    error: open.error?.message ?? done.error?.message ?? null,
  };
}

/** Para o menu: o que precisa da estrategista agora e, para Kim/João, os atrasados. */
export async function loadPlanCounts(supabase: SupabaseClient, profileId: string, reviewer: boolean, today: string) {
  try {
    const [mine, late] = await Promise.all([
      supabase.from('planejamentos').select('status, apresentacao, meeting_date, whatsapp_date').eq('profile_id', profileId).in('status', ['fazendo', 'entregue']),
      reviewer ? supabase.from('planejamentos').select('id', { count: 'exact', head: true }).eq('status', 'fazendo').lt('due_date', today) : Promise.resolve({ count: 0 }),
    ]);
    const acao = ((mine.data ?? []) as Planejamento[]).filter((p) => precisaAcao(p, today)).length;
    return { acao, abertos: (mine.data ?? []).length, atrasados: (late as { count: number | null }).count ?? 0 };
  } catch {
    return { acao: 0, abertos: 0, atrasados: 0 };
  }
}
