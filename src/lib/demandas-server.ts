import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { pedidoTitle, tipoOf, TIPOS } from './pedidos-roteiro';
import { designTitle, formatosLabel } from './design';
import { planTitle } from './planejamento';
import { isAgendamento, perfilCliente, perfilTitle, type PerfilItem } from './perfil';
import type { DemandaKind, DemandaRow, DemandaEstado } from './demandas';

const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;
type Cli = { name: string } | { name: string }[] | null;

/** Onde quem faz vê a demanda (link dos e-mails). */
export const ASSIGNEE_PATH: Record<DemandaKind, string> = {
  roteiro: '/dashboard/demandas', alteracao: '/dashboard/demandas', design: '/dashboard/demandas',
  planejamento: '/dashboard/demandas', perfil: '/dashboard/demandas', tarefa: '/dashboard/demandas',
};

/** Quem pediu, quem faz e o título de uma demanda (para a conversa, a edição e os e-mails). */
export async function demandaInfo(supabase: SupabaseClient, kind: DemandaKind, id: string) {
  type Info = { title: string; creatorId: string | null; creatorName: string; assigneeIds: string[]; open: boolean };
  let r: Info | null = null;
  if (kind === 'roteiro') {
    const { data } = await supabase.from('roteiro_pedidos').select('*, clients(name)').eq('id', id).maybeSingle();
    if (data) r = { title: pedidoTitle({ ...data, tipo: tipoOf(data.tipo), clients: one(data.clients as Cli) }), creatorId: data.created_by, creatorName: data.created_by_name, assigneeIds: data.profile_id ? [data.profile_id] : [], open: ['fazendo', 'revisao'].includes(data.status) };
  } else if (kind === 'alteracao') {
    const { data } = await supabase.from('alteracoes').select('*, posts(title), clients(name), alteracao_etapas(profile_id)').eq('id', id).maybeSingle();
    if (data) r = {
      title: [one(data.clients as Cli)?.name, (data.nome as string | null)?.trim() || one(data.posts as unknown as { title: string } | null)?.title].filter(Boolean).join(' · ') || 'Alteração',
      creatorId: data.created_by, creatorName: data.created_by_name,
      assigneeIds: [...new Set(((data.alteracao_etapas ?? []) as { profile_id: string | null }[]).map((e) => e.profile_id).filter((x): x is string => !!x))],
      open: ['fazendo', 'revisao'].includes(data.status),
    };
  } else if (kind === 'design') {
    const { data } = await supabase.from('design_pedidos').select('*, clients(name)').eq('id', id).maybeSingle();
    if (data) r = { title: designTitle({ ...data, clients: one(data.clients as Cli) }), creatorId: data.created_by, creatorName: data.created_by_name, assigneeIds: data.profile_id ? [data.profile_id] : [], open: ['aguardando', 'fazendo', 'revisao'].includes(data.status) };
  } else if (kind === 'planejamento') {
    const { data } = await supabase.from('planejamentos').select('*, clients(name)').eq('id', id).maybeSingle();
    if (data) r = { title: `${one(data.clients as Cli)?.name ?? 'Cliente'} · ${planTitle(data)}`, creatorId: data.created_by, creatorName: data.created_by_name, assigneeIds: data.profile_id ? [data.profile_id] : [], open: ['fazendo', 'entregue'].includes(data.status) };
  } else if (kind === 'tarefa') {
    const { data } = await supabase.from('tarefas').select('*, clients(name)').eq('id', id).maybeSingle();
    if (data) r = { title: [one(data.clients as Cli)?.name, data.titulo].filter(Boolean).join(' · '), creatorId: data.created_by, creatorName: data.created_by_name, assigneeIds: data.profile_id ? [data.profile_id] : [], open: data.status === 'fazendo' };
  } else if (kind === 'perfil') {
    const { data } = await supabase.from('perfil_pedidos').select('*, clients(name)').eq('id', id).maybeSingle();
    if (data) r = { title: perfilTitle({ ...data, clients: one(data.clients as Cli) }), creatorId: data.created_by, creatorName: data.created_by_name, assigneeIds: data.profile_id ? [data.profile_id] : [], open: ['fazendo', 'revisao'].includes(data.status) };
  }
  return r;
}

/** Mensagens não lidas da pessoa, por demanda ("kind:id" → n), separadas pelo lado. */
export async function loadNaoLidas(supabase: SupabaseClient, me: string) {
  const { data } = await supabase.from('demanda_comentarios').select('kind, ref_id, creator_id, assignee_ids, to_creator, author_id, read_by, body')
    .or(`creator_id.eq.${me},assignee_ids.cs.{${me}}`).not('read_by', 'cs', `{${me}}`).neq('author_id', me)
    .gte('created_at', new Date(Date.now() - 120 * 86400e3).toISOString());
  const map: Record<string, number> = {};
  let pediu = 0, faz = 0;
  for (const c of (data ?? []) as { kind: string; ref_id: string; creator_id: string | null; assignee_ids: string[]; to_creator: boolean; body: string | null }[]) {
    // quem pediu lê o que vem de quem faz; quem faz lê o que vem de quem pediu (ou de Kim/João)
    const souCriador = c.creator_id === me && c.to_creator;
    const souQuemFaz = (c.assignee_ids ?? []).includes(me) && !c.to_creator;
    if (!souCriador && !souQuemFaz) continue;
    // "✅ Concluído por aqui, não precisa de resposta." fecha a conversa: não conta como mensagem esperando resposta
    if (/não precisa de resposta/i.test(c.body ?? '')) continue;
    const k = `${c.kind}:${c.ref_id}`;
    map[k] = (map[k] ?? 0) + 1;
    if (souCriador) pediu++; else faz++;
  }
  return { map, pediu, faz };
}

/** Uma conversa no "Bate-papo" do sininho: a última mensagem de uma demanda (tarefa, roteiro, arte…) e quantas estão sem ler. */
export type BatePapo = { key: string; titulo: string; autor: string; texto: string; quando: string; novas: number; href: string };

/**
 * Bate-papo do sininho: as conversas das demandas em que a pessoa está (quem pediu ou quem faz),
 * com mensagens dos outros. As não lidas vêm primeiro; as já lidas ficam por alguns dias.
 * O link abre a própria demanda com a conversa aberta.
 */
export async function loadBatePapo(supabase: SupabaseClient, me: string): Promise<BatePapo[]> {
  const { data } = await supabase.from('demanda_comentarios').select('kind, ref_id, creator_id, assignee_ids, to_creator, author_id, author_name, body, created_at, read_by')
    .or(`creator_id.eq.${me},assignee_ids.cs.{${me}}`).neq('author_id', me)
    .gte('created_at', new Date(Date.now() - 30 * 86400e3).toISOString())
    .order('created_at', { ascending: false }).limit(200);
  type Msg = { kind: DemandaKind; ref_id: string; creator_id: string | null; assignee_ids: string[] | null; to_creator: boolean; author_name: string; body: string; created_at: string; read_by: string[] | null };
  const grupos = new Map<string, { m: Msg; novas: number; criador: boolean }>();
  for (const c of (data ?? []) as Msg[]) {
    // mesma regra das não lidas: quem pediu lê o que vem de quem faz; quem faz lê o que vem de quem pediu (ou de Kim/João)
    const souCriador = c.creator_id === me && c.to_creator;
    const souQuemFaz = (c.assignee_ids ?? []).includes(me) && !c.to_creator;
    if (!souCriador && !souQuemFaz) continue;
    if (/não precisa de resposta/i.test(c.body ?? '')) continue;
    const k = `${c.kind}:${c.ref_id}`;
    const g = grupos.get(k) ?? { m: c, novas: 0, criador: souCriador };
    if (!(c.read_by ?? []).includes(me)) g.novas++;
    grupos.set(k, g);
  }
  const recente = new Date(Date.now() - 5 * 86400e3).toISOString();
  const lista = [...grupos.entries()]
    .filter(([, g]) => g.novas > 0 || g.m.created_at >= recente)
    .sort(([, a], [, b]) => Number(b.novas > 0) - Number(a.novas > 0) || b.m.created_at.localeCompare(a.m.created_at))
    .slice(0, 12);
  const infos = await Promise.all(lista.map(([, g]) => demandaInfo(supabase, g.m.kind, g.m.ref_id).catch(() => null)));
  return lista.map(([k, g], i) => ({
    key: k,
    titulo: infos[i]?.title || 'Demanda',
    autor: g.m.author_name || 'Equipe',
    texto: g.m.body.length > 140 ? `${g.m.body.slice(0, 140).trimEnd()}…` : g.m.body,
    quando: g.m.created_at,
    novas: g.novas,
    // quem faz: abre a demanda no "Para eu fazer"; quem pediu: em "Que eu pedi". Nos dois, a conversa já vem aberta.
    href: g.criador ? `/dashboard/demandas?aba=pedi&conversa=${k}` : `/dashboard/demandas?aba=fazer&abrir=${k}&conversa=${k}`,
  }));
}

const isLate = (due: string | null | undefined, today: string) => !!due && due < today;

/**
 * Demandas que a pessoa subiu (de todos os tipos): abertas e as fechadas dos últimos 60 dias.
 */
export async function loadSubi(supabase: SupabaseClient, me: string, today: string): Promise<{ rows: DemandaRow[]; error: string | null }> {
  return loadDemandaRows(supabase, today, { createdBy: me });
}

/** Tudo o que está aberto na equipe (de qualquer pessoa que pediu), para o painel da Kim e do João. */
export async function loadEquipeAbertas(supabase: SupabaseClient, today: string) {
  return loadDemandaRows(supabase, today, { open: true });
}

/** O que a equipe entregou desde `since` (ISO), de todos os tipos. Mais recente primeiro. */
export async function loadConcluidas(supabase: SupabaseClient, today: string, since: string) {
  const r = await loadDemandaRows(supabase, today, { done: since });
  const rows = r.rows.filter((x) => x.estado !== 'cancelada' && x.estado !== 'aberta' && !!x.entregue && x.entregue >= since)
    .sort((a, b) => (b.entregue ?? '').localeCompare(a.entregue ?? ''));
  return { rows, error: r.error };
}

/**
 * Demandas de todos os tipos numa lista só. `createdBy`: só as que a pessoa pediu (abertas e fechadas
 * dos últimos 6 meses) · `open`: só as abertas, de todo mundo.
 */
async function loadDemandaRows(supabase: SupabaseClient, today: string, o: { createdBy?: string; open?: boolean; done?: string }): Promise<{ rows: DemandaRow[]; error: string | null }> {
  const since = new Date(Date.now() - 183 * 86400e3).toISOString();
  const ALT = 'id, client_id, created_by, nome, status, created_at, created_by_name, sent_at, forward_note, publish_date, clients(name), posts(title), alteracao_etapas(id, ordem, name, profile_id, due_date, status, done_at)';
  // filtro comum: quem pediu + recentes, ou só os abertos
  const q = (table: string, sel: string, open: string[], dateCol = 'updated_at') => {
    let x = supabase.from(table).select(sel);
    if (o.createdBy) x = x.eq('created_by', o.createdBy).gte(dateCol, since);
    if (o.open) x = x.in('status', open);
    if (o.done) {
      // alteração não tem "entregue": pega as que passaram da equipe e filtra pela etapa feita depois
      if (table === 'alteracoes') x = x.in('status', ['revisao', 'enviada']).gte('created_at', new Date(Date.parse(o.done) - 120 * 86400e3).toISOString());
      else x = x.gte('delivered_at', o.done);
    }
    return x.order('created_at', { ascending: false });
  };
  const [rot, alt, des, pla, per, tar] = await Promise.all([
    q('roteiro_pedidos', '*, clients(name)', ['fazendo', 'revisao']),
    q('alteracoes', ALT, ['fazendo', 'revisao'], 'created_at'),
    q('design_pedidos', '*, clients(name)', ['aguardando', 'fazendo', 'revisao']),
    q('planejamentos', '*, clients(name)', ['fazendo', 'entregue']),
    q('perfil_pedidos', '*, clients(name)', ['fazendo', 'revisao']),
    q('tarefas', '*, clients(name)', ['fazendo']),
  ]) as unknown as { data: any[] | null; error: { message: string } | null }[]; // eslint-disable-line @typescript-eslint/no-explicit-any
  const rows: DemandaRow[] = [];
  const estado = (open: boolean, conferir: boolean, done: boolean): DemandaEstado => (conferir ? 'conferir' : open ? 'aberta' : done ? 'concluida' : 'cancelada');

  for (const p of rot.data ?? []) {
    const t = tipoOf(p.tipo);
    rows.push({
      kind: 'roteiro', id: p.id, paraIds: p.profile_id ? [p.profile_id] : [], pedidoPor: p.created_by_name, pedidoPorId: p.created_by ?? null, clientId: p.client_id ?? null, tipo: TIPOS[t].label, title: pedidoTitle({ ...p, tipo: t, clients: one(p.clients as Cli) }),
      cliente: one(p.clients as Cli)?.name ?? 'Interno', para: (p.assignee_name || 'Equipe') + (p.depois?.designer_name ? ` → ${p.depois.designer_name}` : ''), due: p.due_date,
      entregue: p.delivered_at, criado: p.created_at,
      estado: estado(p.status === 'fazendo', p.status === 'revisao', ['enviado', 'concluido'].includes(p.status)),
      status: p.status === 'fazendo' ? `Com ${p.assignee_name || 'a equipe'}${p.depois?.designer_name ? ` · depois arte com ${p.depois.designer_name}` : ''}` : p.status === 'revisao' ? 'Entregue · falta conferir' : p.status === 'enviado' ? 'Enviado ao cliente' : p.status === 'concluido' ? 'Concluído' : 'Cancelado',
      late: p.status === 'fazendo' && isLate(p.due_date, today),
      ...(p.status !== 'fazendo' && p.depois?.design_id && p.depois?.designer_name ? { auto: `a arte já foi para ${p.depois.designer_name}` } : {}),
    });
  }
  for (const a of alt.data ?? []) {
    const etapas = ((a.alteracao_etapas ?? []) as { ordem: number; name: string; profile_id: string | null; due_date: string | null; status: string; done_at: string | null }[]).sort((x, y) => x.ordem - y.ordem);
    const vez = etapas.find((e) => e.status === 'fazendo') ?? etapas.find((e) => e.status === 'aguardando');
    const last = etapas[etapas.length - 1];
    const doneAt = etapas.filter((e) => e.done_at).map((e) => e.done_at!).sort().pop() ?? null;
    rows.push({
      kind: 'alteracao', id: a.id,
      // concluídas: quem fez (todas as etapas feitas) · abertas: de quem é a vez
      paraIds: o.done ? [...new Set(etapas.filter((e) => e.done_at && e.profile_id).map((e) => e.profile_id!))] : vez?.profile_id ? [vez.profile_id] : [], pedidoPor: a.created_by_name, pedidoPorId: a.created_by ?? null, clientId: a.client_id ?? null, tipo: 'Alteração', title: [one(a.clients as Cli)?.name, (a.nome as string | null)?.trim() || one(a.posts as unknown as { title: string } | null)?.title].filter(Boolean).join(' · '),
      cliente: one(a.clients as Cli)?.name ?? 'Cliente', para: etapas.map((e) => e.name).join(' → ') || 'Equipe',
      due: (a.status === 'fazendo' ? vez?.due_date : last?.due_date) ?? null, entregue: a.status === 'fazendo' ? null : doneAt, criado: a.created_at,
      estado: estado(a.status === 'fazendo', a.status === 'revisao', a.status === 'enviada'),
      status: a.status === 'fazendo' ? `Com ${vez?.name ?? 'a equipe'}` : a.status === 'revisao' ? 'Feita · falta conferir' : a.status === 'enviada' ? 'Enviada ao cliente' : 'Cancelada',
      late: a.status === 'fazendo' && isLate(vez?.due_date, today),
    });
  }
  for (const d of des.data ?? []) {
    rows.push({
      kind: 'design', id: d.id, paraIds: d.profile_id ? [d.profile_id] : [], pedidoPor: d.created_by_name, pedidoPorId: d.created_by ?? null, clientId: d.client_id ?? null, tipo: `Arte · ${formatosLabel(d)}`, title: designTitle({ ...d, clients: one(d.clients as Cli) }),
      cliente: one(d.clients as Cli)?.name ?? 'Cliente', para: d.designer_name || 'Design', due: d.due_date, entregue: d.delivered_at, criado: d.created_at,
      estado: estado(['aguardando', 'fazendo'].includes(d.status), d.status === 'revisao', d.status === 'entregue'),
      status: d.status === 'aguardando' ? `Na fila de ${d.designer_name}` : d.status === 'fazendo' ? `${d.designer_name} está fazendo` : d.status === 'revisao' ? 'Arte pronta · falta conferir' : d.status === 'entregue' ? (d.post_id ? 'Com o cliente' : d.passado_para ? 'Passada adiante' : 'Entregue · falta mandar ao cliente') : 'Cancelada',
      late: ['aguardando', 'fazendo'].includes(d.status) && isLate(d.due_date, today),
      ...(d.depois?.legenda_id && d.depois?.assignee_name ? { auto: `a legenda já foi para ${d.depois.assignee_name}` } : {}),
    });
  }
  for (const p of pla.data ?? []) {
    rows.push({
      kind: 'planejamento', id: p.id, paraIds: p.profile_id ? [p.profile_id] : [], pedidoPor: p.created_by_name, pedidoPorId: p.created_by ?? null, clientId: p.client_id ?? null, tipo: 'Planejamento', title: `${one(p.clients as Cli)?.name ?? 'Cliente'} · ${planTitle(p)}`,
      cliente: one(p.clients as Cli)?.name ?? 'Cliente', para: p.assignee_name || 'Estrategista', due: p.due_date, entregue: p.delivered_at, criado: p.created_at,
      estado: estado(['fazendo', 'entregue'].includes(p.status), false, p.status === 'concluido'),
      status: p.status === 'fazendo' ? `Com ${p.assignee_name}` : p.status === 'entregue' ? 'Entregue · falta apresentar' : p.status === 'concluido' ? 'Concluído' : 'Cancelado',
      late: p.status === 'fazendo' && isLate(p.due_date, today),
    });
  }
  for (const p of per.data ?? []) {
    const itens = (p.itens ?? []) as PerfilItem[];
    rows.push({
      kind: 'perfil', id: p.id, paraIds: p.profile_id ? [p.profile_id] : [], pedidoPor: p.created_by_name, pedidoPorId: p.created_by ?? null, clientId: p.client_id ?? null, tipo: isAgendamento({ itens }) ? 'Agendamento' : 'Perfil', title: perfilTitle({ ...p, clients: one(p.clients as Cli) }),
      cliente: perfilCliente({ ...p, clients: one(p.clients as Cli) }), para: p.assignee_name || 'Equipe', due: p.due_date, entregue: p.delivered_at, criado: p.created_at,
      estado: estado(p.status === 'fazendo', p.status === 'revisao', p.status === 'concluido'),
      status: p.status === 'fazendo' ? `Com ${p.assignee_name} · ${itens.filter((i) => i.feito).length} de ${itens.length} feitos` : p.status === 'revisao' ? 'Feito · falta conferir' : p.status === 'concluido' ? 'Concluído' : 'Cancelado',
      late: p.status === 'fazendo' && isLate(p.due_date, today),
    });
  }
  for (const t of tar.data ?? []) {
    rows.push({
      kind: 'tarefa', id: t.id, paraIds: t.profile_id ? [t.profile_id] : [], pedidoPor: t.created_by_name, pedidoPorId: t.created_by ?? null, clientId: t.client_id ?? null, tipo: t.origem === 'reuniao' ? 'Tarefa · reunião' : t.origem === 'evento' ? 'Tarefa · evento' : 'Tarefa',
      title: [one(t.clients as Cli)?.name, t.titulo].filter(Boolean).join(' · '),
      cliente: one(t.clients as Cli)?.name ?? 'Interno', para: t.assignee_name || 'Equipe', due: t.due_date, entregue: t.delivered_at, criado: t.created_at,
      estado: estado(t.status === 'fazendo', false, t.status === 'concluido'),
      status: t.status === 'fazendo' ? `Com ${t.assignee_name || 'a equipe'}` : t.status === 'concluido' ? 'Concluída' : 'Cancelada',
      late: t.status === 'fazendo' && isLate(t.due_date, today),
    });
  }
  rows.sort((x, y) => y.criado.localeCompare(x.criado));
  return { rows, error: rot.error?.message ?? alt.error?.message ?? des.error?.message ?? pla.error?.message ?? per.error?.message ?? null };  // tarefas: tabela nova, um erro nela não esconde o resto
}

/** Para o menu: quantas demandas que a pessoa subiu estão abertas (e quantas esperam conferência). */
export async function loadSubiCounts(supabase: SupabaseClient, me: string) {
  try {
    const head = { count: 'exact' as const, head: true };
    const [r1, r2, d1, d2, p1, f1, f2, a1, a2, t1] = await Promise.all([
      supabase.from('roteiro_pedidos').select('id', head).eq('created_by', me).eq('status', 'fazendo'),
      supabase.from('roteiro_pedidos').select('id', head).eq('created_by', me).eq('status', 'revisao'),
      supabase.from('design_pedidos').select('id', head).eq('created_by', me).in('status', ['aguardando', 'fazendo']),
      supabase.from('design_pedidos').select('id', head).eq('created_by', me).eq('status', 'revisao'),
      supabase.from('planejamentos').select('id', head).eq('created_by', me).in('status', ['fazendo', 'entregue']),
      supabase.from('perfil_pedidos').select('id', head).eq('created_by', me).eq('status', 'fazendo'),
      supabase.from('perfil_pedidos').select('id', head).eq('created_by', me).eq('status', 'revisao'),
      supabase.from('alteracoes').select('id', head).eq('created_by', me).eq('status', 'fazendo'),
      supabase.from('alteracoes').select('id', head).eq('created_by', me).eq('status', 'revisao'),
      supabase.from('tarefas').select('id', head).eq('created_by', me).eq('status', 'fazendo'),
    ]);
    const n = (x: { count: number | null }) => x.count ?? 0;
    return { abertas: n(r1) + n(d1) + n(p1) + n(f1) + n(a1) + n(t1), conferir: n(r2) + n(d2) + n(f2) + n(a2) };
  } catch {
    return { abertas: 0, conferir: 0 };
  }
}

/** Mensagens para responder (aviso no topo): demandas com mensagem nova + bate-papo geral dos clientes endereçado à pessoa. */
export type ParaResponder = { key: string; titulo: string; autor: string; texto: string; quando: string; novas: number; href: string };
export async function loadParaResponder(supabase: SupabaseClient, me: string, conversas: BatePapo[], dono = false): Promise<ParaResponder[]> {
  const out: ParaResponder[] = conversas.filter((c) => c.novas > 0);
  const { data } = await supabase.from('cliente_mensagens').select('client_id, author_name, body, created_at, read_by, clients(name)')
    .contains('para_ids', [me]).neq('author_id', me).gte('created_at', new Date(Date.now() - 60 * 86400e3).toISOString())
    .order('created_at', { ascending: false }).limit(100);
  const grupos = new Map<string, ParaResponder>();
  for (const m of (data ?? []) as { client_id: string; author_name: string; body: string; created_at: string; read_by: string[] | null; clients: Cli }[]) {
    if ((m.read_by ?? []).includes(me)) continue;
    const g = grupos.get(m.client_id);
    if (g) { g.novas++; continue; }
    grupos.set(m.client_id, {
      key: `cliente:${m.client_id}`, titulo: `${one(m.clients)?.name ?? 'Cliente'} · mensagem geral`, autor: m.author_name || 'Equipe',
      texto: m.body.length > 140 ? `${m.body.slice(0, 140).trimEnd()}…` : m.body, quando: m.created_at, novas: 1, href: `/dashboard?conversa=${m.client_id}`,
    });
  }
  // mensagens da editora (Letícia) nos pedidos de edição: para quem pediu e para a direção
  let q = supabase.from('editora_mensagens').select('pedido_id, autor_nome, body, created_at, editora_pedidos!inner(cliente, titulo, criado_por)')
    .eq('de', 'editora').eq('lida', false).order('created_at', { ascending: false }).limit(50);
  if (!dono) q = q.eq('editora_pedidos.criado_por', me);
  const { data: ed } = await q;
  for (const m of (ed ?? []) as unknown as { pedido_id: string; autor_nome: string; body: string; created_at: string; editora_pedidos: { cliente: string; titulo: string } | { cliente: string; titulo: string }[] }[]) {
    const k = `edicao:${m.pedido_id}`;
    const g = grupos.get(k);
    if (g) { g.novas++; continue; }
    const p = one(m.editora_pedidos);
    grupos.set(k, {
      key: k, titulo: `Edição · ${p?.cliente ?? ''} · ${p?.titulo ?? ''}`, autor: m.autor_nome || 'Editora',
      texto: m.body.length > 140 ? `${m.body.slice(0, 140).trimEnd()}…` : m.body, quando: m.created_at, novas: 1,
      href: `/dashboard/demandas?aba=pedi&conversa=edicao:${m.pedido_id}`,
    });
  }
  return [...out, ...grupos.values()].sort((a, b) => b.quando.localeCompare(a.quando));
}

/**
 * Carga de hoje da pessoa: o que vence hoje e o que já venceu (abertos), em todos os tipos de demanda.
 * Usado no lembrete cordial de organização (topo do Aprova e resumo do dia).
 */
export async function loadCargaHoje(supabase: SupabaseClient, me: string, today: string): Promise<{ hoje: number; atrasadas: number }> {
  // "aguardando retorno" não pesa como atrasada (perfil e planejamento não têm a opção)
  const q = (table: string, status: string[]) => {
    const x = supabase.from(table).select('due_date').eq('profile_id', me).in('status', status).lte('due_date', today);
    return ['planejamentos', 'perfil_pedidos'].includes(table) ? x : x.is('aguardando_de', null);
  };
  const rs = await Promise.all([
    q('roteiro_pedidos', ['fazendo']), q('design_pedidos', ['aguardando', 'fazendo']), q('planejamentos', ['fazendo']),
    q('perfil_pedidos', ['fazendo']), q('tarefas', ['fazendo']), q('alteracao_etapas', ['fazendo']),
  ]);
  let hoje = 0, atrasadas = 0;
  for (const r of rs) for (const x of (r.data ?? []) as { due_date: string | null }[]) {
    if (x.due_date === today) hoje++; else if (x.due_date && x.due_date < today) atrasadas++;
  }
  return { hoje, atrasadas };
}

/** Frase cordial: "Hoje você teria 2 entregas, mas com 3 atrasadas são 5 para entregar hoje…" */
export function textoOrganizacao(c: { hoje: number; atrasadas: number }) {
  // só aparece quando acumulou bastante atraso (pedido da Kim: com 1 ou 2 atrasadas, não precisa)
  if (c.atrasadas < 3) return null;
  const total = c.hoje + c.atrasadas;
  const prev = c.hoje === 0 ? 'Hoje você não teria nenhuma entrega no prazo' : `Hoje você teria ${c.hoje === 1 ? '1 entrega' : `${c.hoje} entregas`}`;
  return {
    titulo: `${prev}, mas com ${c.atrasadas === 1 ? '1 atrasada' : `${c.atrasadas} atrasadas`}, ${total === 1 ? 'é 1 para entregar' : `são ${total} para entregar`} hoje.`,
    dica: 'Às vezes não é excesso de demanda, é só organização. Que tal começar pelas atrasadas mais antigas e reservar um bloco do expediente só para elas? Você consegue! 💛',
  };
}
