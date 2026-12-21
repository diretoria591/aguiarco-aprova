import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addMonths, currentMonth, firstName, monthName, todayYMD } from './format';

/** Uma novidade do sininho: o que a equipe entregou (vídeo da editora, números, relatório, reunião). */
export type Novidade = { id: string; quando: string; texto: string; href: string; externo?: boolean; /** entrega esperando a Kim ou o João conferirem */ revisar?: boolean; /** para a própria estrategista: números chegaram / apresentação pronta */ minha?: boolean; /** nome do cliente (entregas para revisar) */ cliente?: string };
export type Novidades = { items: Novidade[]; visto: string | null; /** aba Bate-papo: mensagens nas demandas */ conversas?: import('./demandas-server').BatePapo[] };

const DIAS = 10;
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;

const TXT: Record<string, string> = { roteiro: 'os roteiros', texto: 'o calendário', copy: 'a copy', legenda: 'a legenda', stories: 'o direcionamento de stories' };
const CONFERIR = '/dashboard/demandas?aba=conferir';

/** Entregas da equipe esperando conferir (todas, até alguém conferir). */
export async function loadParaRevisar(supabase: SupabaseClient): Promise<Novidade[]> {
  type Cli = { name: string } | { name: string }[] | null;
  const [rot, des, per, alt, pla, leg] = await Promise.all([
    supabase.from('roteiro_pedidos').select('id, tipo, nome, assignee_name, delivered_at, created_at, clients(name)').eq('status', 'revisao').limit(100),
    supabase.from('design_pedidos').select('id, nome, designer_name, delivered_at, created_at, clients(name)').eq('status', 'revisao').limit(100),
    supabase.from('perfil_pedidos').select('id, client_name, assignee_name, delivered_at, created_at, clients(name)').eq('status', 'revisao').limit(100),
    supabase.from('alteracoes').select('id, created_at, clients(name), alteracao_etapas(name, done_at)').eq('status', 'revisao').limit(100),
    supabase.from('planejamentos').select('id, assignee_name, delivered_at, created_at, clients(name)').eq('status', 'entregue').limit(100),
    // legenda e capa entregues pela social, com o vídeo ainda não enviado ao cliente
    supabase.from('tarefas').select('id, parent_id, assignee_name, delivered_at, created_at, clients(name), pai:parent_id(id, titulo, status)')
      .eq('acao', 'legenda_capa').eq('status', 'concluido').order('delivered_at', { ascending: false }).limit(100),
  ]);
  const out: Novidade[] = [];
  const cli = (c: Cli, alt?: string | null) => one(c)?.name ?? (alt || 'cliente');
  // cada item abre a própria demanda (alteração de post: em Alterações)
  const KIND: Record<string, string> = { t: 'roteiro', a: 'design', f: 'perfil' };
  const add = (id: string, quando: string, quem: string | null | undefined, oque: string, cliente: string, fim = 'revise') =>
    out.push({ id: `rev-${id}`, quando, cliente, texto: `${firstName(quem || 'A equipe')} entregou ${oque} · ${fim}`, revisar: true,
      href: KIND[id[0]] ? `/dashboard/demandas?aba=fazer&abrir=${KIND[id[0]]}:${id.slice(1)}` : id[0] === 'l' ? '/dashboard/alteracoes' : CONFERIR });
  for (const r of (rot.data ?? []) as { id: string; tipo: string; assignee_name: string | null; delivered_at: string | null; created_at: string; clients: Cli }[])
    add(`t${r.id}`, r.delivered_at ?? r.created_at, r.assignee_name, `${TXT[r.tipo] ?? 'o texto'} de ${cli(r.clients)}`, cli(r.clients));
  for (const r of (des.data ?? []) as { id: string; designer_name: string | null; delivered_at: string | null; created_at: string; clients: Cli }[])
    add(`a${r.id}`, r.delivered_at ?? r.created_at, r.designer_name, `a arte de ${cli(r.clients)}`, cli(r.clients));
  for (const r of (per.data ?? []) as { id: string; client_name: string | null; assignee_name: string | null; delivered_at: string | null; created_at: string; clients: Cli }[])
    add(`f${r.id}`, r.delivered_at ?? r.created_at, r.assignee_name, `a alteração no perfil de ${cli(r.clients, r.client_name)}`, cli(r.clients, r.client_name));
  for (const r of (alt.data ?? []) as { id: string; created_at: string; clients: Cli; alteracao_etapas: { name: string; done_at: string | null }[] | null }[]) {
    const feitas = (r.alteracao_etapas ?? []).filter((e) => e.done_at).sort((x, y) => x.done_at!.localeCompare(y.done_at!));
    const ult = feitas[feitas.length - 1];
    add(`l${r.id}`, ult?.done_at ?? r.created_at, ult?.name, `a alteração de ${cli(r.clients)}`, cli(r.clients));
  }
  for (const r of (pla.data ?? []) as { id: string; assignee_name: string | null; delivered_at: string | null; created_at: string; clients: Cli }[])
    out.push({ id: `rev-p${r.id}`, quando: r.delivered_at ?? r.created_at, cliente: cli(r.clients), texto: `${firstName(r.assignee_name || 'A estrategista')} entregou o planejamento de ${cli(r.clients)} · falta apresentar`, href: `/dashboard/demandas?aba=fazer&abrir=planejamento:${r.id}`, revisar: true });
  const vistos = new Set<string>();
  for (const r of (leg.data ?? []) as unknown as { id: string; parent_id: string; assignee_name: string | null; delivered_at: string | null; created_at: string; clients: Cli; pai: { id: string; titulo: string; status: string } | { id: string; titulo: string; status: string }[] | null }[]) {
    const pai = one(r.pai);
    // só a última entrega de cada vídeo, e só enquanto ele não foi para o cliente
    if (!pai || pai.status !== 'fazendo' || vistos.has(pai.id)) continue;
    vistos.add(pai.id);
    const video = pai.titulo.replace(/^Enviar para o cliente aprovar · /, '');
    out.push({ id: `rev-lc${pai.id}`, quando: r.delivered_at ?? r.created_at, revisar: true, cliente: cli(r.clients),
      texto: `${firstName(r.assignee_name || 'A social')} entregou a legenda e a capa de ${cli(r.clients)} (${video}) · confira e envie para o cliente aprovar`,
      href: `/dashboard/demandas?aba=fazer&abrir=tarefa:${pai.id}` });
  }
  return out.sort((a, b) => b.quando.localeCompare(a.quando));
}

/**
 * Para a estrategista: o mesmo que chega no e-mail dela, até ela resolver.
 * Números preenchidos (some quando o relatório fica pronto) e apresentação pronta no Google Slides (some quando a reunião é marcada).
 */
export async function loadParaEstrategista(supabase: SupabaseClient, profileId: string, myName: string): Promise<Novidade[]> {
  const { data: cls } = await supabase.from('clients').select('id, name').eq('strategist_id', profileId);
  if (!cls?.length) return [];
  const nomes = new Map((cls as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  const { data } = await supabase.from('relatorios')
    .select('id, client_id, ref_month, status, metrics_by, metrics_at, slides_url, slides_at, reuniao_marcada_em')
    .in('client_id', [...nomes.keys()]).gte('ref_month', addMonths(currentMonth(), -2));
  const out: Novidade[] = [];
  for (const r of (data ?? []) as { id: string; client_id: string; ref_month: string; status: string; metrics_by: string | null; metrics_at: string | null; slides_url: string | null; slides_at: string | null; reuniao_marcada_em: string | null }[]) {
    const cli = nomes.get(r.client_id) ?? 'Cliente';
    const mes = monthName(r.ref_month).toLowerCase();
    if (r.metrics_at && r.status !== 'pronto' && (r.metrics_by ?? '') !== myName)
      out.push({ id: `num-${r.id}`, quando: r.metrics_at, minha: true, href: `/dashboard/relatorios/${r.client_id}?mes=${r.ref_month}`,
        texto: `Os números de ${mes} de ${cli} chegaram · faça a leitura estratégica` });
    if (r.slides_url && !r.reuniao_marcada_em)
      out.push({ id: `sld-${r.id}`, quando: r.slides_at ?? r.metrics_at ?? new Date().toISOString(), minha: true, href: r.slides_url, externo: true,
        texto: `A apresentação de ${mes} de ${cli} está pronta · edite e marque a reunião` });
  }
  return out.sort((a, b) => b.quando.localeCompare(a.quando));
}

/**
 * Para quem faz: as tarefas abertas de hoje (e as atrasadas) aparecem no sininho, em "Para você".
 * A de hoje conta como novidade a partir da meia-noite do dia (ou de quando foi criada, se for depois),
 * então o ponto vermelho acende de novo a cada dia que tem tarefa.
 */
export async function loadTarefasDoDia(supabase: SupabaseClient, profileId: string): Promise<Novidade[]> {
  const hoje = todayYMD();
  const { data } = await supabase.from('tarefas').select('id, titulo, due_date, created_at')
    .eq('profile_id', profileId).eq('status', 'fazendo').lte('due_date', hoje).order('due_date').limit(30);
  const inicioHoje = new Date(`${hoje}T00:00:00-03:00`).toISOString();
  return ((data ?? []) as { id: string; titulo: string; due_date: string; created_at: string }[]).map((t) => {
    const atrasada = t.due_date < hoje;
    const desde = new Date(`${t.due_date}T00:00:00-03:00`).toISOString();
    return {
      id: `tar-${t.id}`, minha: true,
      quando: atrasada ? (t.created_at > desde ? t.created_at : desde) : (t.created_at > inicioHoje ? t.created_at : inicioHoje),
      texto: `${atrasada ? 'Atrasada' : 'Hoje'}: ${t.titulo}`,
      href: `/dashboard/demandas?aba=fazer&abrir=tarefa:${t.id}`,
    };
  });
}

/** Kim: o que espera conferir e as novidades dos últimos dias. João: o que espera conferir. Estrategista: o que chegou para ela. */
export async function loadNovidades(supabase: SupabaseClient, profileId: string, myName: string, dona = true, revisa = true, estrategista = false): Promise<Novidades> {
  if (!dona) {
    const [me, rev, minhas, tarefas] = await Promise.all([
      supabase.from('profiles').select('novidades_visto_em').eq('id', profileId).maybeSingle(),
      revisa ? loadParaRevisar(supabase) : Promise.resolve([] as Novidade[]),
      estrategista ? loadParaEstrategista(supabase, profileId, myName).catch(() => [] as Novidade[]) : Promise.resolve([] as Novidade[]),
      loadTarefasDoDia(supabase, profileId).catch(() => [] as Novidade[]),
    ]);
    return { items: [...rev, ...tarefas, ...minhas], visto: (me.data as { novidades_visto_em: string | null } | null)?.novidades_visto_em ?? null };
  }
  const since = new Date(Date.now() - DIAS * 86400e3).toISOString();
  const [me, eds, nums, rels, reus] = await Promise.all([
    supabase.from('profiles').select('novidades_visto_em').eq('id', profileId).maybeSingle(),
    supabase.from('editora_entregas').select('id, cliente, video, link, tipo, created_at, editoras(nome)').gte('created_at', since).order('created_at', { ascending: false }).limit(40),
    supabase.from('relatorios').select('id, client_id, ref_month, metrics_by, metrics_at, clients(name)').gte('metrics_at', since).limit(200),
    supabase.from('relatorios').select('id, client_id, ref_month, reviewed_by, reviewed_at, clients(name)').eq('status', 'pronto').gte('reviewed_at', since).limit(100),
    supabase.from('relatorios').select('id, client_id, ref_month, reuniao_marcada_por, reuniao_marcada_em, clients(name)').gte('reuniao_marcada_em', since).limit(100),
  ]);
  const items: Novidade[] = [];
  type Cli = { name: string };

  for (const e of (eds.data ?? []) as { id: string; cliente: string; video: string; link: string; tipo?: string; created_at: string; editoras: { nome: string } | { nome: string }[] | null }[]) {
    const quem = firstName(one(e.editoras)?.nome ?? 'A editora');
    items.push({ id: `ed-${e.id}`, quando: e.created_at, texto: e.tipo === 'captacao' ? `${quem} registrou uma captação: ${e.cliente}${e.video ? ` · ${e.video}` : ''}` : `${quem} entregou um vídeo: ${e.cliente} · ${e.video}`, href: e.link, externo: true });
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
  const [rev, tarefas] = await Promise.all([
    loadParaRevisar(supabase).catch(() => [] as Novidade[]),
    loadTarefasDoDia(supabase, profileId).catch(() => [] as Novidade[]),
  ]);
  return { items: [...rev, ...tarefas, ...items.slice(0, 40)], visto: (me.data as { novidades_visto_em: string | null } | null)?.novidades_visto_em ?? null };
}
