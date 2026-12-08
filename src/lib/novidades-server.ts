import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { firstName, monthName } from './format';

/** Uma novidade do sininho: o que a equipe entregou (vídeo da editora, números, relatório, reunião). */
export type Novidade = { id: string; quando: string; texto: string; href: string; externo?: boolean };
export type Novidades = { items: Novidade[]; visto: string | null };

const DIAS = 10;
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;

/** Novidades dos últimos dias, da mais nova para a mais antiga (para a dona). */
export async function loadNovidades(supabase: SupabaseClient, profileId: string, myName: string): Promise<Novidades> {
  const since = new Date(Date.now() - DIAS * 86400e3).toISOString();
  const [me, eds, nums, rels, reus] = await Promise.all([
    supabase.from('profiles').select('novidades_visto_em').eq('id', profileId).maybeSingle(),
    supabase.from('editora_entregas').select('id, cliente, video, link, created_at, editoras(nome)').gte('created_at', since).order('created_at', { ascending: false }).limit(40),
    supabase.from('relatorios').select('id, client_id, ref_month, metrics_by, metrics_at, clients(name)').gte('metrics_at', since).limit(200),
    supabase.from('relatorios').select('id, client_id, ref_month, reviewed_by, reviewed_at, clients(name)').eq('status', 'pronto').gte('reviewed_at', since).limit(100),
    supabase.from('relatorios').select('id, client_id, ref_month, reuniao_marcada_por, reuniao_marcada_em, clients(name)').gte('reuniao_marcada_em', since).limit(100),
  ]);
  const items: Novidade[] = [];
  type Cli = { name: string };

  for (const e of (eds.data ?? []) as { id: string; cliente: string; video: string; link: string; created_at: string; editoras: { nome: string } | { nome: string }[] | null }[]) {
    const quem = firstName(one(e.editoras)?.nome ?? 'A editora');
    items.push({ id: `ed-${e.id}`, quando: e.created_at, texto: `${quem} entregou um vídeo: ${e.cliente} · ${e.video}`, href: e.link, externo: true });
  }

  // números: a social media preenche vários de uma vez, então junta por pessoa, mês e dia
  const grupos = new Map<string, { quando: string; quem: string; mes: string; clientes: string[] }>();
  for (const r of (nums.data ?? []) as { id: string; ref_month: string; metrics_by: string | null; metrics_at: string; clients: Cli | Cli[] | null }[]) {
    if ((r.metrics_by ?? '') === myName) continue;
    const k = `${r.metrics_by}|${r.ref_month}|${r.metrics_at.slice(0, 10)}`;
    const g = grupos.get(k) ?? { quando: r.metrics_at, quem: r.metrics_by || 'A equipe', mes: r.ref_month, clientes: [] };
    if (r.metrics_at > g.quando) g.quando = r.metrics_at;
    g.clientes.push(one(r.clients)?.name ?? 'Cliente');
    grupos.set(k, g);
  }
  for (const [k, g] of grupos) {
    const lista = g.clientes.sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const txt = lista.length > 3 ? `${lista.slice(0, 3).join(', ')} e mais ${lista.length - 3}` : lista.join(', ');
    items.push({ id: `num-${k}`, quando: g.quando, texto: `${firstName(g.quem)} preencheu os números de ${monthName(g.mes).toLowerCase()}: ${txt}`, href: `/dashboard/relatorios` });
  }

  for (const r of (rels.data ?? []) as { id: string; client_id: string; ref_month: string; reviewed_by: string | null; reviewed_at: string; clients: Cli | Cli[] | null }[]) {
    if ((r.reviewed_by ?? '') === myName) continue;
    items.push({ id: `rel-${r.id}`, quando: r.reviewed_at, texto: `${firstName(r.reviewed_by || 'A equipe')} entregou o relatório de ${monthName(r.ref_month).toLowerCase()} · ${one(r.clients)?.name ?? 'Cliente'}`,
      href: `/dashboard/relatorios/${r.client_id}?mes=${r.ref_month}` });
  }

  for (const r of (reus.data ?? []) as { id: string; client_id: string; ref_month: string; reuniao_marcada_por: string | null; reuniao_marcada_em: string; clients: Cli | Cli[] | null }[]) {
    if ((r.reuniao_marcada_por ?? '') === myName) continue;
    items.push({ id: `reu-${r.id}`, quando: r.reuniao_marcada_em, texto: `${firstName(r.reuniao_marcada_por || 'A equipe')} marcou a reunião do relatório · ${one(r.clients)?.name ?? 'Cliente'}`,
      href: `/dashboard/relatorios/${r.client_id}?mes=${r.ref_month}` });
  }

  items.sort((a, b) => b.quando.localeCompare(a.quando));
  return { items: items.slice(0, 40), visto: (me.data as { novidades_visto_em: string | null } | null)?.novidades_visto_em ?? null };
}
