import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { filledItems, pedidoTitle, tipoOf, TIPOS, type RoteiroItem } from './pedidos-roteiro';
import { designTitle, formatosLabel } from './design';
import { antesDoRecesso } from './recesso';
import { planTitle } from './planejamento';
import { isAgendamento, perfilCliente, tipoLabel, type PerfilItem } from './perfil';
import { agruparAgendar, loadRotina } from './rotina-server';

/*
 * Quadro da equipe: as demandas que já existem em 4 colunas (só leitura).
 * Mapeamento dos status de cada tipo:
 *  · pedido de texto: fazendo sem rascunho → A fazer · fazendo com rascunho/link → Fazendo · revisao → Em revisão · enviado/concluido → Feito
 *  · alteração de post: etapa fazendo → Fazendo · alteração em revisão → Em revisão · enviada → Feito
 *    (a 2ª pessoa só aparece quando chega a vez dela, como na lista dela)
 *  · arte: aguardando → A fazer · fazendo → Fazendo · revisao → Em revisão · entregue → Feito
 *  · planejamento: fazendo → A fazer · entregue (falta apresentar) → Fazendo · concluido → Feito
 *  · perfil: fazendo sem item marcado → A fazer · com item marcado → Fazendo · revisao → Em revisão · concluido → Feito
 * "Feito" mostra só os últimos 7 dias.
 */

import { FEITO_DIAS, type QuadroCard, type QuadroCol } from './quadro';
import { textoEspera } from './espera';
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;
type Cli = { name: string } | { name: string }[] | null;
const semCliente = (t: string) => t.split(' · ').slice(1).join(' · ') || t;

/** Cartões do quadro. Quem não é Kim/João vê só as demandas dela (o que ela faz). */
export async function loadQuadro(supabase: SupabaseClient, me: string, reviewer: boolean, today: string): Promise<QuadroCard[]> {
  const since = new Date(Date.now() - FEITO_DIAS * 86400e3).toISOString();
  const late = (d: string | null | undefined) => !!d && d < today;
  // "aguardando retorno": mostra de quem e não pinta de atrasada
  const esp = (x: { aguardando_de?: string | null; aguardando_desde?: string | null } | null | undefined) =>
    x?.aguardando_de ? { espera: textoEspera({ de: x.aguardando_de, desde: x.aguardando_desde ?? null, cobrado: null, titulo: '', cliente: '' }, today) } : {};
  const [rot, alt, des, pla, per, tar] = await Promise.all([
    supabase.from('roteiro_pedidos').select('*, clients(name)').or(`status.in.(fazendo,revisao),and(status.in.(enviado,concluido),updated_at.gte.${since})`),
    supabase.from('alteracoes').select('id, nome, status, sent_at, created_by, clients(name), posts(title), alteracao_etapas(ordem, name, profile_id, due_date, status, done_at, aguardando_de, aguardando_desde)')
      .or(`status.in.(fazendo,revisao),and(status.eq.enviada,sent_at.gte.${since})`),
    supabase.from('design_pedidos').select('*, clients(name)').or(`status.in.(aguardando,fazendo,revisao),and(status.eq.entregue,updated_at.gte.${since})`),
    supabase.from('planejamentos').select('*, clients(name)').or(`status.in.(fazendo,entregue),and(status.eq.concluido,updated_at.gte.${since})`),
    supabase.from('perfil_pedidos').select('*, clients(name)').or(`status.in.(fazendo,revisao),and(status.eq.concluido,updated_at.gte.${since})`),
    supabase.from('tarefas').select('*, clients(name)').or(`status.eq.fazendo,and(status.eq.concluido,updated_at.gte.${since})`),
  ]);
  const cards: QuadroCard[] = [];

  for (const p of rot.data ?? []) {
    const t = tipoOf(p.tipo);
    const comecou = filledItems(p.itens as RoteiroItem[]).length > 0 || !!p.doc_url;
    const col: QuadroCol = p.status === 'fazendo' ? (comecou ? 'fazendo' : 'afazer') : p.status === 'revisao' ? 'revisao' : 'feito';
    cards.push({
      key: `r:${p.id}`, col, tipo: TIPOS[t].label, titulo: semCliente(pedidoTitle({ ...p, tipo: t, clients: one(p.clients as Cli) })),
      cliente: one(p.clients as Cli)?.name ?? 'Interno', due: p.due_date, late: p.status === 'fazendo' && !p.aguardando_de && late(p.due_date), ...(p.status === 'fazendo' ? esp(p) : {}),
      feitoEm: col === 'feito' ? (p.done_at ?? p.sent_at ?? p.updated_at) : null,
      quem: p.assignee_name || 'Equipe', quemId: p.profile_id, pedidoPorId: p.created_by,
      proximo: p.status === 'fazendo' && p.depois && !p.depois.design_id ? (p.depois.designer_name || 'o design') : null, recesso: antesDoRecesso(p.due_date, today),
    });
  }
  for (const a of alt.data ?? []) {
    const etapas = ((a.alteracao_etapas ?? []) as { ordem: number; name: string; profile_id: string | null; due_date: string | null; status: string; done_at: string | null; aguardando_de: string | null; aguardando_desde: string | null }[]).sort((x, y) => x.ordem - y.ordem);
    const vez = etapas.find((e) => e.status === 'fazendo');
    const ultima = etapas[etapas.length - 1];
    const quemE = a.status === 'fazendo' ? vez : ultima;
    if (a.status === 'fazendo' && !vez) continue;
    const col: QuadroCol = a.status === 'fazendo' ? 'fazendo' : a.status === 'revisao' ? 'revisao' : 'feito';
    cards.push({
      key: `a:${a.id}`, col, tipo: 'Alteração', titulo: (a.nome as string | null)?.trim() || one(a.posts as unknown as { title: string } | null)?.title || 'Alteração',
      cliente: one(a.clients as Cli)?.name ?? 'Cliente', due: quemE?.due_date ?? null, late: a.status === 'fazendo' && !vez?.aguardando_de && late(vez?.due_date), ...(a.status === 'fazendo' ? esp(vez) : {}),
      feitoEm: col === 'feito' ? a.sent_at : null,
      quem: quemE?.name || 'Equipe', quemId: quemE?.profile_id ?? null, pedidoPorId: a.created_by,
    });
  }
  for (const d of des.data ?? []) {
    const col: QuadroCol = d.status === 'aguardando' ? 'afazer' : d.status === 'fazendo' ? 'fazendo' : d.status === 'revisao' ? 'revisao' : 'feito';
    cards.push({
      key: `d:${d.id}`, col, tipo: `Arte · ${formatosLabel(d)}`, titulo: semCliente(designTitle({ ...d, clients: one(d.clients as Cli) })),
      cliente: one(d.clients as Cli)?.name ?? 'Cliente', due: d.due_date, late: ['aguardando', 'fazendo'].includes(d.status) && !d.aguardando_de && late(d.due_date), ...(['aguardando', 'fazendo'].includes(d.status) ? esp(d) : {}),
      feitoEm: col === 'feito' ? (d.done_at ?? d.updated_at) : null,
      quem: d.designer_name || 'Design', quemId: d.profile_id, pedidoPorId: d.created_by,
      proximo: d.pedido_id && ['aguardando', 'fazendo'].includes(d.status) ? 'cliente' : null, recesso: antesDoRecesso(d.due_date, today),
    });
  }
  for (const p of pla.data ?? []) {
    const col: QuadroCol = p.status === 'fazendo' ? 'afazer' : p.status === 'entregue' ? 'fazendo' : 'feito';
    cards.push({
      key: `p:${p.id}`, col, tipo: 'Planejamento', titulo: p.status === 'entregue' ? `${planTitle(p)} · apresentar ao cliente` : planTitle(p),
      cliente: one(p.clients as Cli)?.name ?? 'Cliente', due: p.status === 'entregue' ? (p.meeting_date ?? p.whatsapp_date ?? null) : p.due_date,
      late: p.status === 'fazendo' && late(p.due_date), feitoEm: col === 'feito' ? p.done_at : null,
      quem: p.assignee_name || 'Estrategista', quemId: p.profile_id, pedidoPorId: p.created_by,
    });
  }
  for (const p of per.data ?? []) {
    const itens = (p.itens ?? []) as PerfilItem[];
    const col: QuadroCol = p.status === 'fazendo' ? (itens.some((i) => i.feito) ? 'fazendo' : 'afazer') : p.status === 'revisao' ? 'revisao' : 'feito';
    cards.push({
      key: `f:${p.id}`, col, tipo: isAgendamento({ itens }) ? 'Agendamento' : 'Perfil', titulo: p.nome?.trim() || isAgendamento({ itens }) ? [(p.redes ?? []).join(', '), itens[0]?.direcionamento ? `agendar${itens[0].qtd ? ` ${itens[0].qtd}` : ''} pelo direcionamento` : `agendar ${itens.length}`].filter(Boolean).join(' · ') : [(p.redes ?? []).join(', '), itens.map((i) => tipoLabel(i.tipo).toLowerCase()).join(', ')].filter(Boolean).join(' · ') || 'Alteração no perfil',
      cliente: perfilCliente({ ...p, clients: one(p.clients as Cli) }), due: p.due_date, late: p.status === 'fazendo' && late(p.due_date),
      feitoEm: col === 'feito' ? p.done_at : null,
      quem: p.assignee_name || 'Equipe', quemId: p.profile_id, pedidoPorId: p.created_by,
    });
  }
  for (const t of tar.data ?? []) {
    const col: QuadroCol = t.status === 'fazendo' ? 'afazer' : 'feito';
    cards.push({
      key: `t:${t.id}`, col, tipo: 'Tarefa', titulo: t.status === 'concluido' && t.nota ? `${t.titulo} · ${String(t.nota).toLowerCase()}` : t.titulo, cliente: one(t.clients as Cli)?.name ?? 'Interno',
      due: t.due_date, late: t.status === 'fazendo' && !t.aguardando_de && late(t.due_date), ...(t.status === 'fazendo' ? esp(t) : {}), feitoEm: col === 'feito' ? t.delivered_at : null,
      quem: t.assignee_name || 'Equipe', quemId: t.profile_id, pedidoPorId: t.created_by,
    });
  }
  // demandas da rotina (relatório do mês e agendar), que abrem pelo quadro
  cards.push(...await rotinaCards(supabase, reviewer ? null : me, today));
  // Kim e João veem a equipe toda; as outras pessoas, só as demandas delas (o que fazem)
  if (reviewer) return cards;
  // pedido da Kim: demanda muito para frente gera ansiedade. A equipe só vê o que vence nos próximos
  // JANELA_DIAS dias; o resto continua existindo e vai aparecendo conforme a data chega
  const limite = somaDias(today, JANELA_DIAS);
  return cards.filter((c) => c.quemId === me && !((c.col === 'afazer' || c.col === 'fazendo') && c.due && c.due > limite));
}

/** Quantos dias à frente a equipe enxerga no quadro (Kim e João veem tudo). */
export const JANELA_DIAS = 5;
const somaDias = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Relatórios do mês e posts para agendar de cada pessoa (só = uma pessoa; null = a equipe toda). */
async function rotinaCards(supabase: SupabaseClient, so: string | null, today: string): Promise<QuadroCard[]> {
  const { data } = await supabase.from('profiles').select('*');
  const people = ((data ?? []) as { id: string; name: string; does_scheduling?: boolean }[]).filter((p) => !so || p.id === so);
  const out: QuadroCard[] = [];
  await Promise.all(people.map(async (p) => {
    const r = await loadRotina(supabase, p.id).catch(() => ({ relatorios: [], agendar: [] }));
    for (const x of r.relatorios) out.push({
      key: `rel:${x.client_id}:${p.id}`, col: x.numeros ? 'fazendo' : 'afazer', tipo: 'Relatório do mês', titulo: `Relatório de ${x.month.slice(5)}/${x.month.slice(0, 4)}`,
      cliente: x.cliente, due: x.due, late: x.due < today, feitoEm: null, quem: p.name, quemId: p.id, pedidoPorId: null,
      href: `/dashboard/relatorios/${x.client_id}?mes=${x.month}`,
    });
    for (const g of agruparAgendar(r.agendar)) out.push({
      key: `ag:${g.client_id}:${p.id}`, col: 'afazer', tipo: 'Agendar', titulo: `Agendar ${g.posts.length} conteúdo${g.posts.length > 1 ? 's' : ''}`,
      cliente: g.cliente, due: g.due, late: !!g.due && g.due < today, feitoEm: null, quem: p.name, quemId: p.id, pedidoPorId: null,
      href: `/dashboard/demandas?aba=fazer&abrir=agendar:${g.client_id}`,
    });
  }));
  return out;
}
