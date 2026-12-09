'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';

type Result = { ok: true } | { ok: false; error: string };
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e) });

/** Pedir edição de vídeo para a editora: Kim e João, ou quem tem uma demanda aberta de direcionar a edição (Renata, nos sazonais). */
export async function pedirEdicao(input: { editoraId: string; cliente: string; clientId?: string | null; titulo: string; briefing: string; material: string; prazo: string }): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  if (!(v.real.owner || v.real.sections.includes('alteracoes'))) {
    const sb = await createClient();
    const { count } = await sb.from('tarefas').select('id', { count: 'exact', head: true }).eq('profile_id', v.real.id).eq('acao', 'direcionar_edicao').eq('status', 'fazendo');
    if (!count) return { ok: false, error: 'Só a Kim e o João pedem edição.' };
  }
  const cliente = (input.cliente ?? '').trim().slice(0, 120);
  const material = (input.material ?? '').trim().slice(0, 1000);
  if (!cliente) return { ok: false, error: 'Escolha o cliente.' };
  if (!(input.titulo ?? '').trim()) return { ok: false, error: 'Dê um nome para o vídeo.' };
  if (material && !/^https?:\/\//i.test(material)) return { ok: false, error: 'O link do material começa com https://.' };
  if (!YMD.test(input.prazo ?? '')) return { ok: false, error: 'Escolha o prazo de entrega.' };
  try {
    const supabase = await createClient();
    const { error } = await supabase.from('editora_pedidos').insert({
      editora_id: input.editoraId, cliente, client_id: input.clientId || null, titulo: input.titulo.trim().slice(0, 200), briefing: (input.briefing ?? '').trim().slice(0, 4000),
      material_link: material, prazo: input.prazo, criado_por: v.real.id, criado_por_nome: v.real.name,
    });
    if (error) throw error;
    revalidatePath('/dashboard/demandas');
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Apagar um pedido que ainda não foi entregue. */
export async function apagarPedidoEdicao(id: string): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  if (!(v.real.owner || v.real.sections.includes('alteracoes'))) return { ok: false, error: 'Só a Kim e o João mexem nos pedidos de edição.' };
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from('editora_pedidos').delete().eq('id', id).neq('status', 'entregue').select('id');
    if (error) throw error;
    if (!data?.length) return { ok: false, error: 'Este pedido já foi entregue e não pode ser apagado.' };
    revalidatePath('/dashboard/demandas');
    return { ok: true };
  } catch (e) { return fail(e); }
}
