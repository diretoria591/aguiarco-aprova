'use server';

import { revalidatePath } from 'next/cache';
import { createAdminClient, createClient } from '@/lib/supabase/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Passa conteúdos cadastrados no cliente errado para o cliente certo (com o histórico e as demandas ligadas). */
export async function moverConteudos(ids: string[], de: string, para: string): Promise<{ ok: true; n: number } | { ok: false; error: string }> {
  const list = Array.from(new Set(ids)).filter((x) => UUID.test(x));
  if (!list.length) return { ok: false, error: 'Nenhum conteúdo selecionado.' };
  if (!UUID.test(de) || !UUID.test(para) || de === para) return { ok: false, error: 'Escolha outro cliente.' };
  const supabase = await createClient();
  const { data: alvo } = await supabase.from('clients').select('id').eq('id', para).maybeSingle();
  if (!alvo) return { ok: false, error: 'Cliente de destino não encontrado.' };

  // a troca do post passa pela permissão de quem está logado (só quem edita consegue)
  const { data: moved, error } = await supabase.from('posts').update({ client_id: para }).in('id', list).eq('client_id', de).select('id');
  if (error) return { ok: false, error: error.message };
  const done = (moved ?? []).map((r) => r.id as string);
  if (!done.length) return { ok: false, error: 'Você não tem permissão para mover esses conteúdos.' };

  // o que está ligado ao post vai junto
  const db = createAdminClient() ?? supabase;
  await Promise.all(['alteracoes', 'design_pedidos', 'activity_logs', 'notification_outbox'].map((t) =>
    db.from(t).update({ client_id: para }).in('post_id', done).eq('client_id', de),
  ));
  revalidatePath(`/dashboard/clientes/${de}`);
  revalidatePath(`/dashboard/clientes/${para}`);
  return { ok: true, n: done.length };
}
