import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Esperas } from './espera';

type Cli = { name: string } | { name: string }[] | null;
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;
const CAMPOS = 'aguardando_de, aguardando_desde, aguardando_cobrado';
type Row = { id: string; aguardando_de: string | null; aguardando_desde: string | null; aguardando_cobrado: string | null };

/** Demandas abertas da pessoa (para o botão "Aguardando retorno" e a pergunta diária). */
export async function loadEsperas(supabase: SupabaseClient, profileId: string): Promise<Esperas> {
  const [tar, des, rot, alt] = await Promise.all([
    supabase.from('tarefas').select(`id, titulo, ${CAMPOS}, clients(name)`).eq('profile_id', profileId).eq('status', 'fazendo').neq('origem', 'rotina'),
    supabase.from('design_pedidos').select(`id, nome, ${CAMPOS}, clients(name)`).eq('profile_id', profileId).in('status', ['aguardando', 'fazendo']).is('passado_para', null),
    supabase.from('roteiro_pedidos').select(`id, tipo, nome, ${CAMPOS}, clients(name)`).eq('profile_id', profileId).eq('status', 'fazendo'),
    supabase.from('alteracao_etapas').select(`id, alteracao_id, ${CAMPOS}, alteracoes!inner(status, nome, clients(name), posts(title))`).eq('profile_id', profileId).eq('status', 'fazendo').eq('alteracoes.status', 'fazendo'),
  ]);
  const out: Esperas = {};
  const put = (key: string, r: Row, titulo: string, cliente: string) => {
    out[key] = { de: r.aguardando_de?.trim() || null, desde: r.aguardando_desde, cobrado: r.aguardando_cobrado, titulo, cliente };
  };
  for (const r of (tar.data ?? []) as (Row & { titulo: string; clients: Cli })[]) put(`tarefa:${r.id}`, r, r.titulo, one(r.clients)?.name ?? 'Interno');
  for (const r of (des.data ?? []) as (Row & { nome: string | null; clients: Cli })[]) put(`design:${r.id}`, r, r.nome?.trim() || 'Arte', one(r.clients)?.name ?? 'Cliente');
  for (const r of (rot.data ?? []) as (Row & { tipo: string; nome: string | null; clients: Cli })[]) put(`roteiro:${r.id}`, r, r.nome?.trim() || r.tipo, one(r.clients)?.name ?? 'Interno');
  type A = { nome: string | null; clients: Cli; posts: { title: string } | { title: string }[] | null };
  for (const r of (alt.data ?? []) as unknown as (Row & { alteracao_id: string; alteracoes: A | A[] | null })[]) {
    const a = one(r.alteracoes);
    put(`alteracao:${r.alteracao_id}`, r, `Alteração${a?.nome?.trim() || one(a?.posts)?.title ? ` · ${a?.nome?.trim() || one(a?.posts)?.title}` : ''}`, one(a?.clients)?.name ?? 'Cliente');
  }
  return out;
}
