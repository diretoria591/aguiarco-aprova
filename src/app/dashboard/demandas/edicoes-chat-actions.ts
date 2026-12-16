'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';

export type EdMsg = { id: string; de: 'editora' | 'equipe'; autor_nome: string; body: string; created_at: string };
const UUID = /^[0-9a-f-]{36}$/i;
const err = (e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e) });

/** Conversa de um pedido de edição (a equipe abriu: as mensagens da editora ficam lidas). */
export async function listEditoraMensagens(pedidoId: string): Promise<{ ok: true; rows: EdMsg[] } | { ok: false; error: string }> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  if (!UUID.test(pedidoId)) return { ok: false, error: 'Pedido inválido.' };
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from('editora_mensagens').select('id, de, autor_nome, body, created_at, lida').eq('pedido_id', pedidoId).order('created_at');
    if (error) throw error;
    const rows = (data ?? []) as (EdMsg & { lida: boolean })[];
    if (rows.some((m) => m.de === 'editora' && !m.lida)) {
      await supabase.from('editora_mensagens').update({ lida: true }).eq('pedido_id', pedidoId).eq('de', 'editora').eq('lida', false);
      revalidatePath('/dashboard', 'layout');
    }
    return { ok: true, rows: rows.map(({ lida: _l, ...m }) => { void _l; return m; }) };
  } catch (e) { return err(e); }
}

/** A equipe escreve para a editora no pedido (ela vê na página dela, com o aviso de mensagem nova). */
export async function sendEditoraMensagem(pedidoId: string, body: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  if (!UUID.test(pedidoId)) return { ok: false, error: 'Pedido inválido.' };
  const text = (body ?? '').trim().slice(0, 2000);
  if (!text) return { ok: false, error: 'Escreva a mensagem.' };
  try {
    const supabase = await createClient();
    const { error } = await supabase.from('editora_mensagens').insert({ pedido_id: pedidoId, de: 'equipe', autor_id: v.real.id, autor_nome: v.real.name, body: text });
    if (error) throw error;
    revalidatePath('/dashboard', 'layout');
    return { ok: true };
  } catch (e) { return err(e); }
}

/** Mensagens da editora ainda não lidas, por pedido (para o número no botão). */
export async function editoraNaoLidas(): Promise<Record<string, number>> {
  const v = await currentViewer();
  if (!v) return {};
  const supabase = await createClient();
  const { data } = await supabase.from('editora_mensagens').select('pedido_id').eq('de', 'editora').eq('lida', false);
  const m: Record<string, number> = {};
  for (const r of (data ?? []) as { pedido_id: string }[]) m[r.pedido_id] = (m[r.pedido_id] ?? 0) + 1;
  return m;
}
