import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addMonths, currentMonth } from './format';

/** Números novos para a estrategista: clientes dela com números preenchidos por outra pessoa e relatório ainda não pronto. */
export type NumerosNovos = { month: string; by: string; clients: string[]; latest: string } | null;

export async function loadNumerosNovos(supabase: SupabaseClient, profileId: string, myName: string): Promise<NumerosNovos> {
  const { data: cls, error } = await supabase.from('clients').select('id, name').eq('strategist_id', profileId);
  if (error || !cls?.length) return null;
  const names = new Map((cls as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  const { data, error: e2 } = await supabase.from('relatorios').select('client_id, ref_month, metrics_by, metrics_at, status')
    .in('client_id', [...names.keys()]).gte('ref_month', addMonths(currentMonth(), -2))
    .not('metrics_at', 'is', null).neq('status', 'pronto').order('metrics_at', { ascending: false });
  if (e2) return null;
  const rows = ((data ?? []) as { client_id: string; ref_month: string; metrics_by: string | null; metrics_at: string }[])
    .filter((r) => (r.metrics_by ?? '') !== myName);
  if (!rows.length) return null;
  // o mês da atualização mais recente
  const month = rows[0].ref_month;
  const doMes = rows.filter((r) => r.ref_month === month);
  return {
    month, by: rows[0].metrics_by || 'A equipe', latest: rows[0].metrics_at,
    clients: [...new Set(doMes.map((r) => names.get(r.client_id) ?? ''))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'pt-BR')),
  };
}
