'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';
import { teamMail } from '@/lib/team-mail';
import { firstName, todayYMD } from '@/lib/format';
import { loadEquipeAbertas } from '@/lib/demandas-server';
import type { Comentario, DemandaKind } from '@/lib/demandas';

type Result = { ok: true; warning?: string } | { ok: false; error: string };
const UUID = /^[0-9a-f-]{36}$/i;
const fail = (e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e) });

async function me() {
  const v = await currentViewer();
  if (!v) return null;
  return { ...v.real, reviewer: v.real.owner || v.real.sections.includes('alteracoes') };
}

export type DemandaDoCliente = { kind: DemandaKind; id: string; tipo: string; title: string; status: string; late: boolean };

/** Demandas abertas do cliente que a pessoa pode acessar (pediu, faz, ou Kim/João). */
export async function demandasDoCliente(clientId: string): Promise<{ ok: true; rows: DemandaDoCliente[] } | { ok: false; error: string }> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  if (!UUID.test(clientId)) return { ok: false, error: 'Cliente inválido.' };
  try {
    const supabase = await createClient();
    const { rows } = await loadEquipeAbertas(supabase, todayYMD());
    return {
      ok: true,
      rows: rows
        .filter((r) => r.clientId === clientId && (u.reviewer || r.pedidoPorId === u.id || (r.paraIds ?? []).includes(u.id)))
        .map((r) => ({ kind: r.kind, id: r.id, tipo: r.tipo, title: r.title, status: r.status, late: r.late })),
    };
  } catch (e) { return fail(e); }
}

/** Bate-papo geral do cliente (marca como lidas para quem abriu). */
export async function listClienteMensagens(clientId: string): Promise<{ ok: true; rows: Comentario[] } | { ok: false; error: string }> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  if (!UUID.test(clientId)) return { ok: false, error: 'Cliente inválido.' };
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from('cliente_mensagens').select('id, author_id, author_name, body, created_at, read_by')
      .eq('client_id', clientId).order('created_at', { ascending: false }).limit(100);
    if (error) throw error;
    const rows = ((data ?? []) as (Comentario & { read_by: string[] })[]).reverse();
    const unread = rows.filter((c) => c.author_id !== u.id && !(c.read_by ?? []).includes(u.id));
    if (unread.length) {
      await Promise.all(unread.map((c) => supabase.from('cliente_mensagens').update({ read_by: [...(c.read_by ?? []), u.id] }).eq('id', c.id)));
      revalidatePath('/dashboard', 'layout');
    }
    return { ok: true, rows: rows.map(({ read_by: _r, ...c }) => { void _r; return c; }) };
  } catch (e) { return fail(e); }
}

/** Mensagem geral sobre o cliente: fica no bate-papo dele e avisa por e-mail a responsável e a direção. */
export async function sendClienteMensagem(clientId: string, body: string): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  if (!UUID.test(clientId)) return { ok: false, error: 'Cliente inválido.' };
  const text = (body ?? '').trim().slice(0, 4000);
  if (!text) return { ok: false, error: 'Escreva a mensagem.' };
  try {
    const supabase = await createClient();
    const { data: c } = await supabase.from('clients').select('name, strategist_id').eq('id', clientId).maybeSingle();
    if (!c) return { ok: false, error: 'Cliente não encontrado.' };
    // para quem: a responsável pelo cliente, a direção e quem já conversou ali (para a resposta chegar)
    const [{ data: donos }, { data: antes }] = await Promise.all([
      supabase.from('profiles').select('id').eq('owner', true),
      supabase.from('cliente_mensagens').select('author_id').eq('client_id', clientId).gte('created_at', new Date(Date.now() - 90 * 86400e3).toISOString()),
    ]);
    const para = [...new Set([c.strategist_id as string | null, ...((donos ?? []) as { id: string }[]).map((d) => d.id), ...((antes ?? []) as { author_id: string | null }[]).map((m) => m.author_id)])]
      .filter((x): x is string => !!x && x !== u.id);
    const { error } = await supabase.from('cliente_mensagens').insert({ client_id: clientId, author_id: u.id, author_name: u.name, body: text, read_by: [u.id], para_ids: para });
    if (error) throw error;
    const warns = await Promise.all(para.map((pid) => teamMail(supabase, pid, {
      tag: 'MENSAGEM SOBRE O CLIENTE',
      subject: `${firstName(u.name)} escreveu sobre ${c.name}`,
      lead: `${firstName(u.name)} deixou uma mensagem no bate-papo de ${c.name}:`,
      extra: text,
      button: 'Responder no Aprova', path: `/dashboard?conversa=${clientId}`,
      foot: 'Responda pelo botão "Iniciar conversa" no cartão do cliente.',
      key: `cliente-msg-${clientId}`,
    }).catch(() => null)));
    revalidatePath('/dashboard', 'layout');
    return { ok: true, warning: warns.find(Boolean) ?? undefined };
  } catch (e) { return fail(e); }
}
