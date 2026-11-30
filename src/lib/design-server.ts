import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { pedidoTitle, tipoOf } from './pedidos-roteiro';
import type { DesignPedido, Designer } from './design';
import type { Client } from './types';

export const DESIGN_SELECT = '*, clients(id, name, logo_url), roteiro_pedidos(tipo, quantidade, ref_month, material, periodo_inicio, periodo_fim, clients(name))';

type Origem = { tipo: string; quantidade: number; ref_month: string; material: string; periodo_inicio: string | null; periodo_fim: string | null; clients: { name: string } | { name: string }[] | null };
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;

/** Linha do banco → DesignPedido com o título da demanda de texto de origem. */
export function normDesign(r: Record<string, unknown>): DesignPedido {
  const o = one(r.roteiro_pedidos as Origem | Origem[] | null);
  const { roteiro_pedidos: _, ...rest } = r;
  void _;
  return {
    ...(rest as unknown as DesignPedido),
    clients: one(r.clients as DesignPedido['clients'] | DesignPedido['clients'][]),
    origem: o ? pedidoTitle({ ...o, tipo: tipoOf(o.tipo), clients: one(o.clients) }) : '',
  };
}

/** Quem faz arte (perfil com "faz artes"). */
export async function loadDesigners(supabase: SupabaseClient): Promise<Designer[]> {
  const { data } = await supabase.from('profiles')
    .select('id, name, nickname, delivery_days, delivery_hours').eq('does_design', true).order('name');
  return ((data ?? []) as { id: string; name: string | null; nickname: string | null; delivery_days: number[] | null; delivery_hours: string | null }[])
    .map((p) => ({ id: p.id, name: p.name || 'Design', nickname: p.nickname ?? '', days: p.delivery_days ?? [1, 2, 3, 4, 5], hours: p.delivery_hours ?? '' }));
}

/**
 * Seção Design: abertas (de todo mundo, para o painel) e entregues/canceladas dos últimos 45 dias.
 * A fila da designer é filtrada na tela.
 */
export async function loadDesignBoard(supabase: SupabaseClient) {
  const since = new Date(Date.now() - 45 * 86400e3).toISOString();
  const [open, done] = await Promise.all([
    supabase.from('design_pedidos').select(DESIGN_SELECT).in('status', ['aguardando', 'fazendo', 'revisao']).order('due_date', { nullsFirst: false }),
    supabase.from('design_pedidos').select(DESIGN_SELECT).in('status', ['entregue', 'cancelado']).gte('updated_at', since).order('updated_at', { ascending: false }),
  ]);
  return {
    rows: [...(open.data ?? []), ...(done.data ?? [])].map((r) => normDesign(r as Record<string, unknown>)),
    error: open.error?.message ?? done.error?.message ?? null,
  };
}

/**
 * Minhas demandas (quem pediu a arte): em andamento, esperando conferência e entregues
 * que ainda não foram para o cliente (últimos 30 dias).
 */
export async function loadDesignAsked(supabase: SupabaseClient, profileId: string) {
  const since = new Date(Date.now() - 30 * 86400e3).toISOString();
  const { data, error } = await supabase.from('design_pedidos').select(DESIGN_SELECT).eq('created_by', profileId)
    .or(`status.in.(aguardando,fazendo,revisao),and(status.eq.entregue,post_id.is.null,updated_at.gte.${since})`)
    .order('due_date', { nullsFirst: false });
  return { rows: (data ?? []).map((r) => normDesign(r as Record<string, unknown>)), error: error?.message ?? null };
}

/** Pedidos de arte ligados a estas demandas de texto (para mostrar "Em design com…"). */
export async function loadDesignByPedido(supabase: SupabaseClient, pedidoIds: string[]) {
  if (!pedidoIds.length) return [] as DesignPedido[];
  const { data } = await supabase.from('design_pedidos').select(DESIGN_SELECT).in('pedido_id', pedidoIds).neq('status', 'cancelado');
  return (data ?? []).map((r) => normDesign(r as Record<string, unknown>));
}

/** Clientes completos (para abrir o envio ao cliente com o formulário atual de materiais). */
export async function loadClientsFull(supabase: SupabaseClient, ids: (string | null)[]) {
  const list = [...new Set(ids.filter((x): x is string => !!x))];
  if (!list.length) return [] as Client[];
  const { data } = await supabase.from('clients').select('*').in('id', list);
  return (data ?? []) as Client[];
}

export type DesignCounts = {
  /** da designer: na fila ou fazendo */
  fila: number;
  /** de quem pediu: artes esperando conferência */
  conferir: number;
  /** Kim/João: artes com prazo vencido */
  atrasadas: number;
};

/** Para o menu. Nunca derruba a página (tabela ainda não criada = zeros). */
export async function loadDesignCounts(supabase: SupabaseClient, profileId: string, reviewer: boolean, today: string): Promise<DesignCounts> {
  try {
    const [fila, conf, late] = await Promise.all([
      supabase.from('design_pedidos').select('id', { count: 'exact', head: true }).eq('profile_id', profileId).in('status', ['aguardando', 'fazendo']),
      supabase.from('design_pedidos').select('id', { count: 'exact', head: true }).eq('created_by', profileId).eq('status', 'revisao'),
      reviewer ? supabase.from('design_pedidos').select('id', { count: 'exact', head: true }).in('status', ['aguardando', 'fazendo']).lt('due_date', today) : Promise.resolve({ count: 0 }),
    ]);
    return { fila: fila.count ?? 0, conferir: conf.count ?? 0, atrasadas: (late as { count: number | null }).count ?? 0 };
  } catch {
    return { fila: 0, conferir: 0, atrasadas: 0 };
  }
}
