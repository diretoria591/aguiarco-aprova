import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentViewer } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { currentMonth, todayYMD } from '@/lib/format';
import { loadDoers, loadMine } from '@/lib/alteracoes-server';
import { ensureFixos, loadMyEntregues, loadMyPedidos, loadPedidosBoard, loadWriters } from '@/lib/pedidos-roteiro-server';
import type { PerfilPedido } from '@/lib/perfil';
import type { PedidoRoteiro } from '@/lib/pedidos-roteiro';
import type { Planejamento } from '@/lib/planejamento';
import { DESIGN_SELECT, loadClientsFull, loadDesignAsked, loadDesignByPedido, loadDesigners, normDesign } from '@/lib/design-server';
import { PLAN_SELECT, loadEstrategistas } from '@/lib/planejamento-server';
import { loadConcluidas, loadEquipeAbertas, loadSubi } from '@/lib/demandas-server';
import { DemandasView } from './demandas-view';
import { loadCores } from '@/lib/cliente-cor-server';
import { loadDrives } from '@/lib/cliente-drive-server';
import { loadQuadro } from '@/lib/quadro-server';
import { addDays, etapasOf } from '@/lib/alteracoes';
import { perfilCliente } from '@/lib/perfil';
import type { ClienteOpcao } from '@/components/admin/filtros-demanda';
import { DemandasHub, type HubAba, type Prazo } from './hub';
import { agruparAgendar, loadRotina } from '@/lib/rotina-server';
import type { EdicaoPedido } from '@/lib/edicoes';
import type { Editora } from '@/components/admin/edicoes-ui';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Tarefa } from '@/components/admin/tarefa-ui';

/** Editora de vídeos (Letícia) e os pedidos de edição: abertos e entregues nos últimos 60 dias. Só Kim e João. */
async function loadEdicoes(supabase: SupabaseClient, comPedidos: boolean): Promise<{ editora: Editora; pedidos: EdicaoPedido[] } | null> {
  const { data: ed, error } = await supabase.from('editoras').select('id, nome, token').order('created_at').limit(1).maybeSingle();
  if (error || !ed) return null;
  if (!comPedidos) return { editora: ed as Editora, pedidos: [] };
  const desde = new Date(Date.now() - 60 * 86400e3).toISOString();
  const { data } = await supabase.from('editora_pedidos')
    .select('id, cliente, titulo, briefing, material_link, prazo, status, entrega_link, criado_por_nome, created_at, entregue_em')
    .eq('editora_id', ed.id).or(`status.neq.entregue,entregue_em.gt.${desde}`)
    .order('prazo', { nullsFirst: false }).order('created_at');
  return { editora: ed as Editora, pedidos: (data ?? []) as EdicaoPedido[] };
}

export const metadata: Metadata = { title: 'Demandas' };
export const dynamic = 'force-dynamic';

/**
 * Demandas: tudo num lugar só. Para eu fazer · Que eu pedi · Nova demanda
 * e, para Kim e João, Conferir e Equipe.
 */
export default async function DemandasPage({ searchParams }: { searchParams: Promise<{ cliente?: string; aba?: string; novo?: string; mes?: string; prazo?: string; dias?: string }> }) {
  const v = await currentViewer();
  if (!v) redirect('/login');
  const sp = await searchParams;
  const supabase = await createClient();
  const me = v.view.id;
  const today = todayYMD();
  const month = currentMonth();
  const reviewer = v.view.owner || v.view.sections.includes('alteracoes');
  // o quadro vem primeiro e é o que abre de cara (links com filtro de cliente/prazo continuam abrindo "Para eu fazer")
  const abas: HubAba[] = reviewer ? ['quadro', 'fazer', 'pedi', 'nova', 'conferir', 'equipe', 'concluidas'] : ['quadro', 'fazer', 'pedi', 'nova', 'concluidas'];
  const aba: HubAba = (abas as string[]).includes(sp.aba ?? '') ? (sp.aba as HubAba) : sp.cliente || sp.prazo || sp.mes ? 'fazer' : 'quadro';
  const clientsRes = await supabase.from('clients').select('id, name, strategist_id, client_type').order('name');
  const allClients = (clientsRes.data ?? []) as { id: string; name: string; strategist_id: string | null; client_type: string | null }[];
  const clients = allClients.map((c) => ({ id: c.id, name: c.name }));
  const [cores, drives] = await Promise.all([loadCores(supabase), loadDrives(supabase)]);

  /* ---------- Para eu fazer ---------- */
  if (aba === 'fazer') {
    await ensureFixos(supabase);
    const [{ rows, error }, { data: prof }, roteiros, writers, entregues, designers, artes, minhasArtes, meusPlanos, perfilRes, rotina, tarefasRes] = await Promise.all([
      loadMine(supabase, me),
      supabase.from('profiles').select('delivery_days, delivery_hours').eq('id', me).maybeSingle(),
      loadMyPedidos(supabase, me),
      loadWriters(supabase),
      loadMyEntregues(supabase, me),
      loadDesigners(supabase),
      loadDesignAsked(supabase, me).catch(() => ({ rows: [], error: null })),
      // artes para a pessoa fazer (designer)
      supabase.from('design_pedidos').select(DESIGN_SELECT).eq('profile_id', me).in('status', ['aguardando', 'fazendo', 'revisao']).order('due_date', { nullsFirst: false }),
      // planejamentos da estrategista
      supabase.from('planejamentos').select(PLAN_SELECT).eq('profile_id', me).in('status', ['fazendo', 'entregue']).order('due_date', { nullsFirst: false }),
      // alterações no perfil: da pessoa e as que ela pediu esperando conferência
      supabase.from('perfil_pedidos').select('*, clients(id, name, logo_url)')
        .or(`profile_id.eq.${me},and(created_by.eq.${me},status.eq.revisao)`).in('status', ['fazendo', 'revisao']).order('due_date', { nullsFirst: false }),
      // rotina: relatórios do mês (estrategista) e posts para agendar (quem agenda)
      loadRotina(supabase, me),
      // tarefas (das reuniões e dos eventos)
      supabase.from('tarefas').select('id, titulo, descricao, due_date, status, origem, created_by_name, client_id, clients(name)').eq('profile_id', me).eq('status', 'fazendo').order('due_date', { nullsFirst: false }),
    ]);
    const tarefas = ((tarefasRes.data ?? []) as unknown as (Tarefa & { client_id: string | null; clients: { name: string } | { name: string }[] | null })[])
      .map((t) => ({ ...t, clients: Array.isArray(t.clients) ? t.clients[0] ?? null : t.clients }));
    const origens = [...roteiros.rows, ...entregues].map((r) => r.id);
    const [ligadas, artClients, legendasRes] = await Promise.all([
      loadDesignByPedido(supabase, origens).catch(() => []),
      loadClientsFull(supabase, artes.rows.filter((d) => d.status === 'entregue' && !d.post_id).map((d) => d.client_id)),
      // legendas pedidas a partir desses textos
      origens.length ? supabase.from('roteiro_pedidos').select('*').in('origem_id', origens).neq('status', 'cancelado') : Promise.resolve({ data: [] }),
    ]);
    const p = (prof ?? {}) as { delivery_days?: number[] | null; delivery_hours?: string | null };

    // filtros: cliente (botões coloridos) e mês (pelo prazo; o que já foi entregue, pelo dia da entrega)
    const cli = sp.cliente ?? '';
    const mes = /^\d{4}-\d{2}$/.test(sp.mes ?? '') ? sp.mes! : '';
    // prazo: hoje (vence hoje ou atrasado) · semana (dá para adiantar) · tudo
    const pedido: Prazo = sp.prazo === 'semana' || sp.prazo === 'tudo' ? sp.prazo : 'hoje';
    // fim da semana: domingo; de sexta em diante, vai até o domingo seguinte
    const dow = ((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7) + 1; // 1 = seg … 7 = dom
    const fimSemana = addDays(today, 7 - dow + (dow >= 5 ? 7 : 0));
    type Item = { chave: string; nome: string; quando: string | null; late: boolean; due?: string | null; aberta?: boolean };
    const noPrazo = (i: Item, pz: Prazo) => pz === 'tudo' || (!!i.aberta && (!i.due ? pz === 'semana' : i.due <= (pz === 'hoje' ? today : fimSemana)));
    const chave = (id: string | null | undefined, nome: string) => id || `nome:${nome}`;
    const ym = (d: string | null | undefined) => (d ? d.slice(0, 7) : null);
    let prazo: Prazo = pedido;
    const passa = (i: Item) => (!cli || i.chave === cli) && (prazo !== 'tudo' || !mes || i.quando === mes) && noPrazo(i, prazo);
    const minhaEtapa = (a: (typeof rows)[number]) => etapasOf(a).filter((e) => e.profile_id === me).sort((x, y) => (x.due_date ?? '').localeCompare(y.due_date ?? ''))[0];
    const itRot = (r: (typeof roteiros.rows)[number]): Item => ({ chave: chave(r.client_id, r.clients?.name ?? 'Interno'), nome: r.clients?.name ?? 'Interno', quando: ym(r.status === 'fazendo' ? r.due_date : r.delivered_at ?? r.due_date), late: r.status === 'fazendo' && !!r.due_date && r.due_date < today, due: r.due_date, aberta: r.status === 'fazendo' && (r.profile_id === me || !r.profile_id) });
    const itAskedRot = (r: (typeof roteiros.rows)[number]): Item => ({ ...itRot(r), aberta: false });
    const artesF = (minhasArtes.data ?? []).map((r) => normDesign(r as Record<string, unknown>));
    const planos = (meusPlanos.data ?? []) as Planejamento[];
    const perfis = (perfilRes.data ?? []) as PerfilPedido[];
    const itArte = (d: (typeof artesF)[number]): Item => ({ chave: chave(d.client_id, d.clients?.name ?? 'Cliente'), nome: d.clients?.name ?? 'Cliente', quando: ym(d.due_date), late: ['aguardando', 'fazendo'].includes(d.status) && !!d.due_date && d.due_date < today, due: d.due_date, aberta: ['aguardando', 'fazendo'].includes(d.status) });
    const itPlano = (x: Planejamento): Item => ({ chave: chave(x.client_id, x.clients?.name ?? 'Cliente'), nome: x.clients?.name ?? 'Cliente', quando: ym(x.due_date), late: x.status === 'fazendo' && !!x.due_date && x.due_date < today, due: x.due_date, aberta: x.status === 'fazendo' });
    const itPerfil = (x: PerfilPedido): Item => ({ chave: chave(x.client_id, perfilCliente(x)), nome: perfilCliente(x), quando: ym(x.due_date), late: x.status === 'fazendo' && !!x.due_date && x.due_date < today, due: x.due_date, aberta: x.status === 'fazendo' && x.profile_id === me });
    const itAlt = (a: (typeof rows)[number]): Item => { const e = minhaEtapa(a); return { chave: chave(a.client_id, a.clients?.name ?? 'Cliente'), nome: a.clients?.name ?? 'Cliente', quando: ym(e?.due_date), late: e?.status === 'fazendo' && !!e.due_date && e.due_date < today, due: e?.due_date ?? null, aberta: e?.status === 'fazendo' && a.status === 'fazendo' }; };
    const itRel = (r: (typeof rotina.relatorios)[number]): Item => ({ chave: chave(r.client_id, r.cliente), nome: r.cliente, quando: ym(r.due), late: r.due < today, due: r.due, aberta: true });
    const agendarGrupos = agruparAgendar(rotina.agendar);
    const itAg = (r: (typeof agendarGrupos)[number]): Item => ({ chave: chave(r.client_id, r.cliente), nome: r.cliente, quando: ym(r.due), late: !!r.due && r.due < today, due: r.due, aberta: true });
    const itTarefa = (t: (typeof tarefas)[number]): Item => ({ chave: chave(t.client_id, t.clients?.name ?? 'Interno'), nome: t.clients?.name ?? 'Interno', quando: ym(t.due_date), late: !!t.due_date && t.due_date < today, due: t.due_date, aberta: true });
    const itAsked = (d: (typeof artes.rows)[number]): Item => ({ chave: chave(d.client_id, d.clients?.name ?? 'Cliente'), nome: d.clients?.name ?? 'Cliente', quando: ym(d.due_date), late: false, due: d.due_date, aberta: false });
    // botões de cliente: contam o que está no mês escolhido
    const todosItens: Item[] = [...roteiros.rows.map(itRot), ...roteiros.asked.map(itAskedRot), ...entregues.map(itRot), ...artesF.map(itArte), ...planos.map(itPlano), ...perfis.map(itPerfil), ...rows.map(itAlt), ...artes.rows.map(itAsked), ...rotina.relatorios.map(itRel), ...agendarGrupos.map(itAg), ...tarefas.map(itTarefa)];
    // quantas demandas em cada prazo (o cliente escolhido conta)
    const doCliente = todosItens.filter((x) => !cli || x.chave === cli);
    const contagem = {
      hoje: doCliente.filter((x) => noPrazo(x, 'hoje')).length,
      atrasadas: doCliente.filter((x) => x.aberta && x.late).length,
      semana: doCliente.filter((x) => noPrazo(x, 'semana')).length,
      tudo: doCliente.filter((x) => x.aberta).length,
    };
    // nada para hoje: mostra o que dá para adiantar da semana
    const vazioHoje = pedido === 'hoje' && contagem.hoje === 0;
    if (vazioHoje) prazo = 'semana';
    const porCliente = new Map<string, ClienteOpcao>();
    for (const i of todosItens.filter((x) => (prazo !== 'tudo' || !mes || x.quando === mes) && noPrazo(x, prazo))) {
      const c = porCliente.get(i.chave) ?? { chave: i.chave, nome: i.nome, n: 0, late: 0 };
      c.n++; if (i.late) c.late = (c.late ?? 0) + 1;
      porCliente.set(i.chave, c);
    }
    const opcoes = [...porCliente.values()].sort((a, b) => (b.late ?? 0) - (a.late ?? 0) || b.n - a.n || a.nome.localeCompare(b.nome, 'pt-BR'));
    const f = <T,>(list: T[], it: (x: T) => Item) => list.filter((x) => passa(it(x)));

    return (
      <DemandasHub aba={aba} abas={abas} reviewer={reviewer} meId={me} today={today} cores={cores} drives={drives}
        filtros={{ opcoes, cliente: cli, mes, atual: month, prazo: pedido, mostrando: prazo, vazioHoje, contagem, fimSemana }}
        fazer={{ artes: f(artesF, itArte), planos: f(planos, itPlano), relatorios: f(rotina.relatorios, itRel), agendar: f(agendarGrupos, itAg), tarefas: f(tarefas, itTarefa) }}>
        <DemandasView bare rows={f(rows, itAlt)} error={error} meId={me} name={v.view.name} cliente={null} today={today} cores={cores}
          pedidos={{ rows: f(roteiros.rows, itRot), asked: f(roteiros.asked, itAskedRot), writers, clients, month }}
          design={{ entregues: f(entregues, itRot), designers, artes: f(artes.rows, itAsked), ligadas, clients: artClients, reviewer, legendas: (legendasRes.data ?? []) as PedidoRoteiro[] }}
          perfil={f(perfis, itPerfil)}
          days={p.delivery_days ?? [1, 2, 3, 4, 5]} hours={p.delivery_hours ?? ''} />
      </DemandasHub>
    );
  }

  /* ---------- Que eu pedi ---------- */
  if (aba === 'pedi') {
    const [subi, edicoes] = await Promise.all([loadSubi(supabase, me, today), reviewer ? loadEdicoes(supabase, true) : Promise.resolve(null)]);
    return <DemandasHub aba={aba} abas={abas} reviewer={reviewer} meId={me} today={today} cores={cores} drives={drives} pedi={subi} edicoes={edicoes} />;
  }

  /* ---------- Nova demanda ---------- */
  if (aba === 'nova') {
    const [writers, designers, doers, estrategistas, edicoes] = await Promise.all([
      loadWriters(supabase), loadDesigners(supabase), loadDoers(supabase), reviewer ? loadEstrategistas(supabase) : Promise.resolve([]),
      reviewer ? loadEdicoes(supabase, false) : Promise.resolve(null),
    ]);
    return (
      <DemandasHub aba={aba} abas={abas} reviewer={reviewer} meId={me} today={today} cores={cores} drives={drives} novo={sp.novo ?? null} edicoes={edicoes}
        nova={{
          writers, designers, doers, estrategistas, clients, month,
          planClients: allClients.filter((c) => c.client_type !== 'pontual').map((c) => ({ id: c.id, name: c.name, strategist_id: c.strategist_id })),
        }} />
    );
  }

  /* ---------- Quadro da equipe (só leitura) ---------- */
  if (aba === 'quadro') {
    const [cards, abertas] = await Promise.all([loadQuadro(supabase, me, reviewer, today), loadEquipeAbertas(supabase, today)]);
    const ids = new Set(cards.map((c) => c.key.split(':')[1]));
    return <DemandasHub aba={aba} abas={abas} reviewer={reviewer} meId={me} today={today} cores={cores} drives={drives} quadro={cards}
      quadroRows={abertas.rows.filter((r) => ids.has(r.id))} />;
  }

  /* ---------- Concluídas ---------- */
  if (aba === 'concluidas') {
    const dias = [30, 90].includes(Number(sp.dias)) ? Number(sp.dias) : 7;
    const since = new Date(Date.now() - dias * 86400e3).toISOString();
    const [r, team] = await Promise.all([
      loadConcluidas(supabase, today, since),
      supabase.from('profiles').select('id, name').order('name'),
    ]);
    // a equipe vê o que ela mesma concluiu; Kim e João veem todo mundo
    const rows = reviewer ? r.rows : r.rows.filter((x) => x.paraIds?.includes(me));
    return <DemandasHub aba={aba} abas={abas} reviewer={reviewer} meId={me} today={today} cores={cores} drives={drives}
      concluidas={{ rows, dias, team: (team.data ?? []) as { id: string; name: string }[], error: r.error }} />;
  }

  /* ---------- Conferir (Kim e João) ---------- */
  if (aba === 'conferir') {
    const [board, artes, perfis] = await Promise.all([
      loadPedidosBoard(supabase),
      supabase.from('design_pedidos').select(DESIGN_SELECT).eq('status', 'revisao').order('delivered_at'),
      supabase.from('perfil_pedidos').select('*, clients(id, name, logo_url)').eq('status', 'revisao').order('delivered_at'),
    ]);
    const { count: altRevisar } = await supabase.from('alteracoes').select('id', { count: 'exact', head: true }).eq('status', 'revisao');
    return (
      <DemandasHub aba={aba} abas={abas} reviewer={reviewer} meId={me} today={today} cores={cores} drives={drives}
        conferir={{
          textos: board.revisao, artes: (artes.data ?? []).map((r) => normDesign(r as Record<string, unknown>)),
          perfis: (perfis.data ?? []) as PerfilPedido[], alteracoes: altRevisar ?? 0,
        }} />
    );
  }

  /* ---------- Equipe (Kim e João) ---------- */
  const [abertas, team] = await Promise.all([
    loadEquipeAbertas(supabase, today),
    supabase.from('profiles').select('id, name, nickname, max_por_dia').order('name'),
  ]);
  return (
    <DemandasHub aba={aba} abas={abas} reviewer={reviewer} meId={me} today={today} cores={cores} drives={drives}
      equipe={{ rows: abertas.rows, team: (team.data ?? []) as { id: string; name: string; nickname: string | null; max_por_dia: number | null }[] }} />
  );
}
