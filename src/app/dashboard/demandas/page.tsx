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
import { perfilCliente } from '@/lib/perfil';
import { DemandasHub, type HubAba } from './hub';
import { agruparAgendar, loadRotina } from '@/lib/rotina-server';
import type { EdicaoPedido, VideosEditora } from '@/lib/edicoes';
import type { Editora } from '@/components/admin/edicoes-ui';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Tarefa } from '@/components/admin/tarefa-ui';

/** Editora de vídeos (Letícia) e os pedidos de edição: abertos e entregues nos últimos 60 dias. Só Kim e João. */
/** Vídeos que a editora (Letícia) entregou nos últimos 90 dias: aba dela no quadro (Kim e João). */
async function loadVideosEditora(supabase: SupabaseClient): Promise<VideosEditora | null> {
  const { data: ed } = await supabase.from('editoras').select('id, nome').order('created_at').limit(1).maybeSingle();
  if (!ed) return null;
  const desde = new Date(Date.now() - 90 * 86400e3).toISOString().slice(0, 10);
  const { data } = await supabase.from('editora_entregas').select('id, cliente, video, link, tipo, entregue_em, created_at')
    .eq('editora_id', ed.id).gte('entregue_em', desde).order('entregue_em', { ascending: false }).order('created_at', { ascending: false }).limit(300);
  return { nome: (ed as { nome: string }).nome, itens: (data ?? []) as VideosEditora['itens'] };
}

async function loadEdicoes(supabase: SupabaseClient, comPedidos: boolean, soDe?: string): Promise<{ editora: Editora; pedidos: EdicaoPedido[] } | null> {
  const { data: ed, error } = await supabase.from('editoras').select('id, nome, token').order('created_at').limit(1).maybeSingle();
  if (error || !ed) return null;
  if (!comPedidos) return { editora: ed as Editora, pedidos: [] };
  const desde = new Date(Date.now() - 60 * 86400e3).toISOString();
  let q = supabase.from('editora_pedidos')
    .select('id, cliente, titulo, briefing, material_link, prazo, status, entrega_link, criado_por_nome, created_at, entregue_em, alteracao_pedido, alteracao_em, alteracao_n, alteracao_por, pergunta, pergunta_mes, resposta, respondido_em')
    .eq('editora_id', ed.id).or(`status.neq.entregue,entregue_em.gt.${desde}`);
  // quem não é Kim/João (ex.: Renata, nos sazonais) vê só o que ela pediu
  if (soDe) q = q.eq('criado_por', soDe);
  const { data } = await q.order('prazo', { nullsFirst: false }).order('created_at');
  return { editora: ed as Editora, pedidos: (data ?? []) as EdicaoPedido[] };
}

export const metadata: Metadata = { title: 'Demandas' };
export const dynamic = 'force-dynamic';

/**
 * Demandas: tudo num lugar só. Meu quadro · Que eu pedi · Nova demanda
 * e, para Kim e João, Conferir e Equipe.
 */
export default async function DemandasPage({ searchParams }: { searchParams: Promise<{ cliente?: string; aba?: string; novo?: string; mes?: string; prazo?: string; dias?: string; abrir?: string }> }) {
  const v = await currentViewer();
  if (!v) redirect('/login');
  const sp = await searchParams;
  const supabase = await createClient();
  const me = v.view.id;
  const today = todayYMD();
  const month = currentMonth();
  const reviewer = v.view.owner || v.view.sections.includes('alteracoes');
  // o quadro é o que abre de cara. "Para eu fazer" não é mais aba: só abre uma demanda do quadro (?aba=fazer&abrir=roteiro:id)
  const abas: HubAba[] = reviewer ? ['quadro', 'pedi', 'nova', 'conferir', 'equipe', 'concluidas'] : ['quadro', 'pedi', 'nova', 'concluidas'];
  const foco = sp.aba === 'fazer' ? (sp.abrir ?? '').split(',').map((x) => x.trim()).filter(Boolean) : [];
  const aba: HubAba = foco.length ? 'fazer' : (abas as string[]).includes(sp.aba ?? '') ? (sp.aba as HubAba) : 'quadro';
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
      supabase.from('tarefas').select('id, titulo, descricao, due_date, status, origem, created_by_name, client_id, msg_cliente, resultado, acao, link, editora_pedido_id, legenda, capa_url, parent_id, material_url, mostrar_cliente, clients(name, whatsapp), rotinas(tipo)').eq('profile_id', me).eq('status', 'fazendo').order('due_date', { nullsFirst: false }),
    ]);
    const tarefas = ((tarefasRes.data ?? []) as unknown as (Tarefa & { client_id: string | null; clients: { name: string } | { name: string }[] | null; rotinas: { tipo: string } | { tipo: string }[] | null })[])
      .map((t) => ({ ...t, clients: Array.isArray(t.clients) ? t.clients[0] ?? null : t.clients, rotinas: Array.isArray(t.rotinas) ? t.rotinas[0] ?? null : t.rotinas }));
    const origens = [...roteiros.rows, ...entregues].map((r) => r.id);
    const [ligadas, artClients, legendasRes] = await Promise.all([
      loadDesignByPedido(supabase, origens).catch(() => []),
      loadClientsFull(supabase, artes.rows.filter((d) => d.status === 'entregue' && !d.post_id).map((d) => d.client_id)),
      // legendas pedidas a partir desses textos
      origens.length ? supabase.from('roteiro_pedidos').select('*').in('origem_id', origens).neq('status', 'cancelado') : Promise.resolve({ data: [] }),
    ]);
    const p = (prof ?? {}) as { delivery_days?: number[] | null; delivery_hours?: string | null };

    // só a(s) demanda(s) aberta(s) pelo quadro (chave "tipo:id")
    const focoSet = new Set(foco);
    const artesF = (minhasArtes.data ?? []).map((r) => normDesign(r as Record<string, unknown>));
    const planos = (meusPlanos.data ?? []) as Planejamento[];
    const perfis = (perfilRes.data ?? []) as PerfilPedido[];
    // Kim e João abrem a demanda de qualquer pessoa (vinda do quadro, do Conferir, das Concluídas ou do sininho),
    // mesmo entregue: a demanda inteira, com o que foi entregue e os botões de conferir / enviar ao cliente
    if (reviewer) {
      const tem = new Set([
        ...artesF.map((d) => `design:${d.id}`), ...artes.rows.map((d) => `design:${d.id}`), ...planos.map((x) => `planejamento:${x.id}`),
        ...perfis.map((x) => `perfil:${x.id}`), ...tarefas.map((t) => `tarefa:${t.id}`),
        ...[...roteiros.rows, ...roteiros.asked, ...entregues].map((r) => `roteiro:${r.id}`),
      ]);
      const falta = (k: string) => foco.filter((x) => x.startsWith(`${k}:`) && !tem.has(x)).map((x) => x.slice(k.length + 1));
      const [d, pl, pe, ta, ro] = await Promise.all([
        falta('design').length ? supabase.from('design_pedidos').select(DESIGN_SELECT).in('id', falta('design')) : null,
        falta('planejamento').length ? supabase.from('planejamentos').select(PLAN_SELECT).in('id', falta('planejamento')) : null,
        falta('perfil').length ? supabase.from('perfil_pedidos').select('*, clients(id, name, logo_url)').in('id', falta('perfil')) : null,
        falta('tarefa').length ? supabase.from('tarefas').select('id, titulo, descricao, due_date, status, origem, created_by_name, client_id, msg_cliente, resultado, acao, link, editora_pedido_id, legenda, capa_url, parent_id, material_url, mostrar_cliente, clients(name, whatsapp), rotinas(tipo)').in('id', falta('tarefa')) : null,
        falta('roteiro').length ? supabase.from('roteiro_pedidos').select('*, clients(id, name, logo_url)').in('id', falta('roteiro')) : null,
      ]);
      artesF.push(...(d?.data ?? []).map((r) => normDesign(r as Record<string, unknown>)));
      planos.push(...((pl?.data ?? []) as Planejamento[]));
      perfis.push(...((pe?.data ?? []) as PerfilPedido[]));
      tarefas.push(...((ta?.data ?? []) as unknown as (Tarefa & { client_id: string | null; clients: { name: string } | { name: string }[] | null; rotinas: { tipo: string } | { tipo: string }[] | null })[])
        .map((t) => ({ ...t, clients: Array.isArray(t.clients) ? t.clients[0] ?? null : t.clients, rotinas: Array.isArray(t.rotinas) ? t.rotinas[0] ?? null : t.rotinas })));
      roteiros.asked.push(...((ro?.data ?? []) as PedidoRoteiro[]));
    }
    // tarefas com ação (direcionar a edição, enviar ao cliente): editora e clientes completos
    const comAcao = tarefas.filter((t) => t.acao);
    const [edTarefa, tarefaClients] = comAcao.length
      ? await Promise.all([
        comAcao.some((t) => t.acao === 'direcionar_edicao') ? loadEdicoes(supabase, false) : Promise.resolve(null),
        loadClientsFull(supabase, comAcao.filter((t) => t.acao === 'enviar_cliente').map((t) => t.client_id)),
      ])
      : [null, []];
    // enviar ao cliente: quem está fazendo a legenda e a capa (social) e quem pode receber
    const envIds = comAcao.filter((t) => t.acao === 'enviar_cliente').map((t) => t.id);
    const [filhosRes, socialsRes] = envIds.length
      ? await Promise.all([
        supabase.from('tarefas').select('parent_id, assignee_name, due_date, status').in('parent_id', envIds).neq('status', 'cancelado').order('created_at', { ascending: false }),
        supabase.from('profiles').select('id, name, nickname').eq('does_scheduling', true).order('name'),
      ])
      : [{ data: [] }, { data: [] }];
    const filhos = (filhosRes.data ?? []) as { parent_id: string; assignee_name: string; due_date: string | null; status: string }[];
    for (const t of tarefas) {
      const f = filhos.find((x) => x.parent_id === t.id);
      if (f) (t as Tarefa).social = { nome: f.assignee_name, due_date: f.due_date, feito: f.status === 'concluido' };
    }
    const socials = ((socialsRes.data ?? []) as { id: string; name: string; nickname: string | null }[]).map((x) => ({ id: x.id, name: x.nickname || x.name }));
    const tarefaCtx = comAcao.length ? { editora: edTarefa?.editora ?? null, clients, designers, clientsFull: tarefaClients, socials } : null;
    const agendarGrupos = agruparAgendar(rotina.agendar);
    const f = <T,>(list: T[], key: (x: T) => string) => list.filter((x) => focoSet.has(key(x)));
    const fRot = (list: { id: string }[]) => f(list, (r) => `roteiro:${r.id}`);
    const fazer = {
      artes: f(artesF, (d) => `design:${d.id}`), planos: f(planos, (x) => `planejamento:${x.id}`),
      relatorios: f(rotina.relatorios, (r) => `relatorio:${r.client_id}`), agendar: f(agendarGrupos, (g) => `agendar:${g.client_id}`),
      tarefas: f(tarefas, (t) => `tarefa:${t.id}`),
    };
    const alts = f(rows, (a) => `alteracao:${a.id}`);
    const rots = fRot(roteiros.rows) as typeof roteiros.rows;
    const ents = fRot(entregues) as typeof entregues;
    const perfisF = f(perfis, (x) => `perfil:${x.id}`);
    // o que eu pedi (o "Abrir" de Que eu pedi)
    const pedRot = fRot(roteiros.asked) as typeof roteiros.asked;
    const pedArte = f(artes.rows, (d) => `design:${d.id}`);
    const achou = alts.length + rots.length + pedRot.length + pedArte.length + ents.length + perfisF.length + Object.values(fazer).reduce((n, l) => n + l.length, 0) > 0;

    return (
      <DemandasHub aba={aba} abas={abas} reviewer={reviewer} meId={me} today={today} cores={cores} drives={drives} achou={achou}
        fazer={{ ...fazer, tarefaCtx }}>
        <DemandasView bare foco rows={alts} error={error} meId={me} name={v.view.name} cliente={null} today={today} cores={cores}
          pedidos={{ rows: rots, asked: pedRot, writers, clients, month }}
          design={{ entregues: ents, designers, artes: pedArte, ligadas, clients: artClients, reviewer, legendas: (legendasRes.data ?? []) as PedidoRoteiro[] }}
          perfil={perfisF}
          days={p.delivery_days ?? [1, 2, 3, 4, 5]} hours={p.delivery_hours ?? ''} />
      </DemandasHub>
    );
  }

  /* ---------- Que eu pedi ---------- */
  if (aba === 'pedi') {
    const [subi, edAll] = await Promise.all([loadSubi(supabase, me, today), loadEdicoes(supabase, true, reviewer ? undefined : me)]);
    const edicoes = reviewer || edAll?.pedidos.length ? edAll : null;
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
    const [cards, abertas, videos] = await Promise.all([loadQuadro(supabase, me, reviewer, today), loadEquipeAbertas(supabase, today),
      reviewer ? loadVideosEditora(supabase) : Promise.resolve(null)]);
    const ids = new Set(cards.map((c) => c.key.split(':')[1]));
    return <DemandasHub aba={aba} abas={abas} reviewer={reviewer} meId={me} today={today} cores={cores} drives={drives} quadro={cards}
      quadroRows={abertas.rows.filter((r) => ids.has(r.id))} videosEditora={videos} />;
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
    const artesRev = (artes.data ?? []).map((r) => normDesign(r as Record<string, unknown>));
    const [{ count: altRevisar }, artClientsRev] = await Promise.all([
      supabase.from('alteracoes').select('id', { count: 'exact', head: true }).eq('status', 'revisao'),
      // "Arte ok e enviar para o cliente": o envio precisa do cliente completo
      loadClientsFull(supabase, artesRev.map((d) => d.client_id)),
    ]);
    return (
      <DemandasHub aba={aba} abas={abas} reviewer={reviewer} meId={me} today={today} cores={cores} drives={drives}
        conferir={{
          textos: board.revisao, artes: artesRev,
          perfis: (perfis.data ?? []) as PerfilPedido[], alteracoes: altRevisar ?? 0, clients: artClientsRev,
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
