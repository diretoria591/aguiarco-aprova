import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays } from './alteracoes';
import { firstName, todayYMD } from './format';
import { trabalhaNoDia } from './radar-penalidade';

/*
 * Radar que vira demanda (pedido da Kim: "o radar sozinho não é suficiente").
 * Aviso com vira_demanda_dias (ex.: 5) que continua aberto esse tanto de dias depois de aparecer
 * vira uma tarefa da pessoa, com prazo no próximo dia de trabalho dela. O aviso sai do radar.
 */
export async function radarViraDemanda(admin: SupabaseClient) {
  const hoje = todayYMD();
  const { data } = await admin.from('radar').select('id, profile_id, client_id, titulo, detalhe, mostrar_em, vira_demanda_dias, created_by_name')
    .eq('status', 'aberto').not('vira_demanda_dias', 'is', null).is('demanda_id', null).lte('mostrar_em', hoje).limit(50);
  type R = { id: string; profile_id: string; client_id: string | null; titulo: string; detalhe: string; mostrar_em: string; vira_demanda_dias: number; created_by_name: string | null };
  const out: string[] = [];
  for (const r of (data ?? []) as R[]) {
    if (addDays(r.mostrar_em, r.vira_demanda_dias) > hoje) continue;
    const { data: p } = await admin.from('profiles').select('name, nickname, delivery_days').eq('id', r.profile_id).maybeSingle();
    const pessoa = p as { name: string; nickname: string | null; delivery_days: number[] | null } | null;
    let due = addDays(hoje, 1);
    for (let i = 0; i < 7 && !trabalhaNoDia(pessoa?.delivery_days, due); i++) due = addDays(due, 1);
    const { data: t, error } = await admin.from('tarefas').insert({
      titulo: `⚠️ Do radar: ${r.titulo}`.slice(0, 200),
      descricao: `${r.detalhe}\n\nVirou demanda porque ficou ${r.vira_demanda_dias} dias no radar sem ser resolvido.`,
      client_id: r.client_id, profile_id: r.profile_id, assignee_name: pessoa ? firstName(pessoa.nickname || pessoa.name) : '',
      due_date: due, origem: 'radar', created_by_name: r.created_by_name || 'Aprova',
    }).select('id').maybeSingle();
    if (error || !t) { out.push(`${r.id}: erro ${error?.message ?? ''}`); continue; }
    await admin.from('radar').update({ demanda_id: t.id, status: 'resolvido', resolvido_em: new Date().toISOString() }).eq('id', r.id);
    out.push(`${r.titulo} → demanda`);
  }
  return out;
}
