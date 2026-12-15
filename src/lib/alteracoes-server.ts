import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Client, Comment, Post } from './types';
import { publishDateOf, type Alteracao, type Doer } from './alteracoes';

export type AltPost = Post & { publish_at?: string | null };
export type AltRow = Alteracao & { posts: AltPost; clients: Client };
/** Pedido que ainda não foi encaminhado: do cliente ou da equipe (antes de enviar, `internal`). */
export type Pedido = { post: AltPost; client: Client; ask: Comment | null; publish: string | null; internal: boolean; editora?: EditoraAlt | null; editoraNao?: string | null };
/** Alteração pedida para a editora de vídeos (ainda não entregue). */
export type EditoraAlt = { nome: string; prazo: string | null; status: string; autoria: string };
export type Editora = { id: string; nome: string };

export async function loadEditoras(supabase: SupabaseClient): Promise<Editora[]> {
  const { data } = await supabase.from('editoras').select('id, nome').order('nome');
  return (data ?? []) as Editora[];
}

/** Posts com alteração aberta na editora de vídeos: post_id → quem e o prazo. */
async function editoraAbertas(supabase: SupabaseClient) {
  const { data } = await supabase.from('editora_pedidos').select('alteracao_post_id, prazo, status, autoria, editoras(nome)')
    .not('alteracao_post_id', 'is', null).neq('status', 'entregue');
  const m = new Map<string, EditoraAlt>();
  for (const r of (data ?? []) as { alteracao_post_id: string; prazo: string | null; status: string; autoria: string; editoras: { nome: string } | { nome: string }[] | null }[]) {
    const e = Array.isArray(r.editoras) ? r.editoras[0] : r.editoras;
    m.set(r.alteracao_post_id, { nome: e?.nome ?? 'Editora', prazo: r.prazo, status: r.status, autoria: r.autoria });
  }
  return m;
}

/** Pedido feito pela equipe ao cadastrar o material, no formato de um comentário. */
const internalAsk = (p: Post): Comment | null => (p.internal_request ? {
  id: `interno-${p.id}`, post_id: p.id, author_name: p.internal_request_by || 'Equipe', author_role: 'agency', kind: 'adjustment',
  content: p.internal_request, version: p.version, created_at: p.created_at,
} : null);

const lastAsk = (p: Post) => [...(p.comments ?? [])]
  .sort((a, b) => a.created_at.localeCompare(b.created_at))
  .reverse().find((c) => c.author_role === 'client' && c.kind === 'adjustment') ?? null;

export async function loadDoers(supabase: SupabaseClient): Promise<Doer[]> {
  // '*': funciona com ou sem a coluna de quem agenda (does_scheduling)
  const { data } = await supabase.from('profiles').select('*').eq('does_changes', true).order('name');
  return ((data ?? []) as { id: string; name: string; nickname: string | null; email: string; job: string | null; delivery_days: number[] | null; delivery_hours: string | null; does_scheduling?: boolean; agenda_clientes?: string[] | null; agenda_resto?: boolean }[])
    .map((p) => ({ id: p.id, name: p.name || 'Equipe', nickname: p.nickname ?? '', email: p.email, job: p.job ?? '', days: p.delivery_days ?? [1, 2, 3, 4, 5], hours: p.delivery_hours ?? '', agenda: !!p.does_scheduling, agendaClientes: p.agenda_clientes ?? [], agendaResto: !!p.agenda_resto }));
}

const ALT_SELECT = '*, alteracao_etapas(*), alteracao_media(*), posts(*, post_media(*), comments(*)), clients(*)';

/** Pedidos para encaminhar + alterações abertas (com a equipe e para revisar). */
export async function loadBoard(supabase: SupabaseClient) {
  const [{ data: posts, error: e1 }, { data: alts, error: e2 }, comEditora, { data: naoLogs }] = await Promise.all([
    supabase.from('posts').select('*, post_media(*), comments(*), clients(*)').in('status', ['adjustment_requested', 'interno']).order('decided_at', { ascending: false }),
    supabase.from('alteracoes').select(ALT_SELECT).in('status', ['fazendo', 'revisao']).order('created_at'),
    editoraAbertas(supabase),
    // a editora disse que não editou o vídeo: aviso no card e ela some da lista de quem altera
    supabase.from('activity_logs').select('post_id, actor').eq('type', 'editora_nao_editou').gte('created_at', new Date(Date.now() - 60 * 86400e3).toISOString()),
  ]);
  const naoEditou = new Map(((naoLogs ?? []) as { post_id: string; actor: string }[]).map((l) => [l.post_id, l.actor]));
  const open = (alts ?? []) as AltRow[];
  const busy = new Set(open.map((a) => a.post_id));
  const pedidos: Pedido[] = ((posts ?? []) as (AltPost & { clients: Client })[])
    .filter((p) => !busy.has(p.id))
    .map(({ clients, ...p }) => {
      const internal = p.status === 'interno';
      return { post: p as AltPost, client: clients, ask: internal ? internalAsk(p) : lastAsk(p), publish: publishDateOf(p), internal, editora: comEditora.get(p.id) ?? null, editoraNao: naoEditou.get(p.id) ?? null };
    });
  return {
    pedidos,
    fazendo: open.filter((a) => a.status === 'fazendo'),
    revisao: open.filter((a) => a.status === 'revisao'),
    error: e1?.message ?? e2?.message ?? null,
  };
}

/** Demandas de uma pessoa: a vez dela, as que vêm depois de outra pessoa e as entregues em revisão. */
export async function loadMine(supabase: SupabaseClient, profileId: string) {
  // só o que já foi passado para a pessoa (a vez dela ou o que ela já entregou); a 2ª pessoa não vê antes da sua vez
  const { data: mine } = await supabase.from('alteracao_etapas').select('alteracao_id').eq('profile_id', profileId).in('status', ['fazendo', 'feita']);
  const ids = [...new Set((mine ?? []).map((e) => e.alteracao_id as string))];
  if (!ids.length) return { rows: [] as AltRow[], error: null as string | null };
  const { data, error } = await supabase.from('alteracoes').select(ALT_SELECT).in('id', ids).in('status', ['fazendo', 'revisao']).order('created_at');
  return { rows: (data ?? []) as AltRow[], error: error?.message ?? null };
}

/** Uma demanda da pessoa, para o aviso do topo ("Bom dia, Brenda! ..."). */
export type MinhaDemanda = { client: string; clientId: string; title: string; due: string | null };

/** Números para o menu e o aviso do topo: pedidos para encaminhar, para revisar e a vez da pessoa. */
export async function loadAltCounts(supabase: SupabaseClient, profileId: string, reviewer: boolean) {
  const mineQ = supabase.from('alteracao_etapas').select('due_date, alteracoes!inner(status, client_id, posts(title), clients(name))')
    .eq('profile_id', profileId).eq('status', 'fazendo').eq('alteracoes.status', 'fazendo').order('due_date');
  const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;
  const toList = (data: unknown[] | null): MinhaDemanda[] => (data ?? []).map((r) => {
    const row = r as { due_date: string | null; alteracoes: unknown };
    const a = one(row.alteracoes as { client_id: string; posts: { title: string } | { title: string }[] | null; clients: { name: string } | { name: string }[] | null } | null);
    return { client: one(a?.clients)?.name ?? 'Cliente', clientId: a?.client_id ?? '', title: one(a?.posts)?.title ?? '', due: row.due_date };
  });
  if (!reviewer) {
    const { data } = await mineQ;
    const lista = toList(data);
    return { encaminhar: 0, revisar: 0, minhas: lista.length, lista };
  }
  const [m, posts, open, rev, comEditora] = await Promise.all([
    mineQ,
    supabase.from('posts').select('id').in('status', ['adjustment_requested', 'interno']),
    supabase.from('alteracoes').select('post_id').in('status', ['fazendo', 'revisao']),
    supabase.from('alteracoes').select('id', { count: 'exact', head: true }).eq('status', 'revisao'),
    editoraAbertas(supabase),
  ]);
  const busy = new Set((open.data ?? []).map((a) => a.post_id as string));
  const lista = toList(m.data);
  return {
    // os que estão com a editora de vídeos já foram encaminhados
    encaminhar: (posts.data ?? []).filter((p) => !busy.has(p.id as string) && !comEditora.has(p.id as string)).length,
    revisar: rev.count ?? 0,
    minhas: lista.length,
    lista,
  };
}
