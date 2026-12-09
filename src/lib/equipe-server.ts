import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { writerName } from './pedidos-roteiro';

/** Fica de fora de "Passar para outra pessoa" (pedido da Kim). */
const FORA = /^let[ií]cia\b/i;

/** Toda a equipe com login no Aprova, para "Passar para outra pessoa" (texto e arte). */
export async function equipeToda(supabase: SupabaseClient): Promise<{ id: string; nome: string }[]> {
  const { data } = await supabase.from('profiles').select('id, name, nickname').order('name');
  return ((data ?? []) as { id: string; name: string | null; nickname: string | null }[])
    .filter((p) => !FORA.test((p.name ?? '').trim()) && !FORA.test((p.nickname ?? '').trim()))
    .map((p) => ({ id: p.id, nome: writerName({ name: p.name || 'Equipe', nickname: p.nickname }) }));
}
