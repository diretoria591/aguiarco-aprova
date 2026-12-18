'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';
import { todayYMD } from '@/lib/format';
import { nextWorkday } from '@/lib/alteracoes';
import { TABELA } from '@/lib/espera';

type R = { ok: true; novoPrazo?: string } | { ok: false; error: string };

/** Acha a linha da demanda (na alteração, a etapa que está com a pessoa) e confere se quem clicou pode mexer. */
async function alvo(key: string) {
  const v = await currentViewer();
  if (!v) return { erro: 'Faça login de novo.' } as const;
  const [kind, id] = String(key).split(':');
  const tabela = TABELA[kind];
  if (!tabela || !id) return { erro: 'Demanda não encontrada.' } as const;
  const supabase = await createClient();
  const q = supabase.from(tabela).select('id, profile_id, due_date');
  const { data } = await (kind === 'alteracao' ? q.eq('alteracao_id', id).eq('status', 'fazendo').order('ordem').limit(1) : q.eq('id', id).limit(1));
  const row = (data ?? [])[0] as { id: string; profile_id: string | null; due_date: string | null } | undefined;
  if (!row) return { erro: 'Demanda não encontrada.' } as const;
  const reviewer = v.real.owner || v.real.sections.includes('alteracoes');
  if (row.profile_id !== v.real.id && !reviewer) return { erro: 'Só quem faz a demanda pode marcar.' } as const;
  return { supabase, tabela, row } as const;
}

/** "Aguardando retorno de fulana": para de contar como atrasada e o Aprova pergunta todo dia se chegou. */
export async function marcarEspera(key: string, de: string): Promise<R> {
  const nome = String(de ?? '').trim().slice(0, 80);
  if (!nome) return { ok: false, error: 'Escreva de quem você está esperando retorno.' };
  const a = await alvo(key);
  if ('erro' in a) return { ok: false, error: a.erro! };
  const hoje = todayYMD();
  const { error } = await a.supabase.from(a.tabela).update({ aguardando_de: nome, aguardando_desde: hoje, aguardando_cobrado: hoje }).eq('id', a.row.id);
  if (error) return { ok: false, error: error.message };
  revalidatePath('/dashboard', 'layout');
  return { ok: true };
}

/** Ainda sem retorno: a pergunta some até amanhã. */
export async function aindaSemRetorno(key: string): Promise<R> {
  const a = await alvo(key);
  if ('erro' in a) return { ok: false, error: a.erro! };
  const { error } = await a.supabase.from(a.tabela).update({ aguardando_cobrado: todayYMD() }).eq('id', a.row.id);
  if (error) return { ok: false, error: error.message };
  revalidatePath('/dashboard', 'layout');
  return { ok: true };
}

/** O retorno chegou: volta a contar normal. Se o prazo já venceu (ou é hoje), ganha até o próximo dia de entrega dela. */
export async function retornoChegou(key: string): Promise<R> {
  const a = await alvo(key);
  if ('erro' in a) return { ok: false, error: a.erro! };
  const hoje = todayYMD();
  let novoPrazo: string | undefined;
  if (a.row.due_date && a.row.due_date <= hoje) {
    const { data: p } = a.row.profile_id ? await a.supabase.from('profiles').select('delivery_days').eq('id', a.row.profile_id).maybeSingle() : { data: null };
    novoPrazo = nextWorkday((p as { delivery_days: number[] | null } | null)?.delivery_days ?? [1, 2, 3, 4, 5], hoje);
  }
  const { error } = await a.supabase.from(a.tabela).update({ aguardando_de: null, aguardando_desde: null, aguardando_cobrado: null, ...(novoPrazo ? { due_date: novoPrazo } : {}) }).eq('id', a.row.id);
  if (error) return { ok: false, error: error.message };
  revalidatePath('/dashboard', 'layout');
  return { ok: true, novoPrazo };
}
