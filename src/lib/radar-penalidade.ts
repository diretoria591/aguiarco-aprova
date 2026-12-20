import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays } from './alteracoes';
import { todayYMD, ymdOf } from './format';
import { diaSemana } from './rotinas';
import { RADAR_DESDE } from './ranking';

/** Dia útil n dias antes de `ymd`. */
export function uteisAntes(ymd: string, n: number) {
  let d = ymd;
  for (let i = 0; i < n; i++) { d = addDays(d, -1); while (diaSemana(d) > 5) d = addDays(d, -1); }
  return d;
}

/** A pessoa trabalha nesse dia? (dias de entrega cadastrados em Equipe; sem cadastro, de segunda a sexta) */
export const trabalhaNoDia = (dias: number[] | null | undefined, ymd: string) => (dias?.length ? dias : [1, 2, 3, 4, 5]).includes(diaSemana(ymd));

/**
 * Ranking: radar parado. Roda na rotina de 10 em 10 min e olha o dia útil anterior: aviso do radar que estava
 * à mostra naquele dia e continua aberto, sem "Tô ciente" nem "Resolvido" (os dois tiram o aviso da tela),
 * vira −5 pontos para a pessoa. Um registro por aviso por dia; só nos dias em que a pessoa trabalha; a partir de jan/2027.
 */
export async function penalizarRadar(admin: SupabaseClient) {
  const dia = uteisAntes(todayYMD(), 1);
  if (dia.slice(0, 7) < RADAR_DESDE) return [];
  const [{ data: rs }, { data: ps }] = await Promise.all([
    admin.from('radar').select('id, profile_id, titulo, mostrar_em, created_at').eq('status', 'aberto').lte('mostrar_em', dia),
    admin.from('profiles').select('id, delivery_days'),
  ]);
  const dias = new Map(((ps ?? []) as { id: string; delivery_days: number[] | null }[]).map((p) => [p.id, p.delivery_days]));
  const rows = ((rs ?? []) as { id: string; profile_id: string; titulo: string; created_at: string }[])
    .filter((r) => dias.has(r.profile_id) && ymdOf(r.created_at) <= dia && trabalhaNoDia(dias.get(r.profile_id), dia))
    .map((r) => ({ radar_id: r.id, profile_id: r.profile_id, dia, titulo: r.titulo.slice(0, 300) }));
  if (!rows.length) return [];
  const { data, error } = await admin.from('radar_penalidades').upsert(rows, { onConflict: 'radar_id,dia', ignoreDuplicates: true }).select('id');
  if (error) throw error;
  return [`radar ${dia}: ${data?.length ?? 0} desconto(s) novo(s)`];
}
