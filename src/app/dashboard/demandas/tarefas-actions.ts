'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';

type Result = { ok: true } | { ok: false; error: string };

/** Quem faz (ou Kim e João) marca a tarefa como feita. `nota` registra como terminou (ex.: "Sem vídeos novos"). */
export async function concluirTarefa(id: string, feita = true, nota = ''): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  const supabase = await createClient();
  const { data: t } = await supabase.from('tarefas').select('profile_id, status').eq('id', id).maybeSingle();
  if (!t) return { ok: false, error: 'Tarefa não encontrada.' };
  const reviewer = v.real.owner || v.real.sections.includes('alteracoes');
  if (t.profile_id !== v.real.id && !reviewer) return { ok: false, error: 'Só quem faz a tarefa marca como feita.' };
  const { error } = await supabase.from('tarefas').update(feita
    ? { status: 'concluido', delivered_at: new Date().toISOString(), updated_at: new Date().toISOString(), nota: nota.slice(0, 200) }
    : { status: 'fazendo', delivered_at: null, updated_at: new Date().toISOString(), nota: '' }).eq('id', id);
  if (error) return { ok: false, error: error.message };
  revalidatePath('/dashboard', 'layout');
  return { ok: true };
}
