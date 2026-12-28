import { aindaNaoLibera } from './agendar-janela';
import 'server-only';
import { RECESSO } from './recesso';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addMonths, currentMonth, todayYMD, ymdOf } from './format';
import { addDays } from './alteracoes';
import { clientsWithContent } from './month-tasks';
import { quemAgenda, toAgendadores } from './agenda-divisao';

/*
 * Demandas da rotina (não são pedidos de ninguém, saem sozinhas):
 * - Relatório do mês: para a estrategista de cada cliente, prazo dia 5 do mês seguinte.
 * - Agendar: para quem agenda (does_scheduling), cada post aprovado que ainda não foi agendado,
 *   com prazo 1 dia antes da publicação (ou o dia da aprovação, se aprovou em cima).
 */

/** Dia do mês até quando o relatório precisa estar pronto. */
export const RELATORIO_DIA = 5;

export type RelatorioDemanda = {
  client_id: string; cliente: string; month: string; due: string;
  /** a social media já preencheu os números */
  numeros: boolean;
};
export type AgendarDemanda = {
  id: string; client_id: string; cliente: string; title: string; format: string;
  /** dia da publicação */
  publish: string | null; publish_at: string | null; due: string | null; note: string;
  /** story que a equipe publica na mão, no próprio dia (não dá para agendar antes) */
  manual?: boolean;
};
export type Rotina = { relatorios: RelatorioDemanda[]; agendar: AgendarDemanda[] };

export async function loadRotina(supabase: SupabaseClient, meId: string): Promise<Rotina> {
  const [relatorios, agendar] = await Promise.all([
    loadRelatorios(supabase, meId).catch(() => []),
    loadAgendar(supabase, meId).catch(() => []),
  ]);
  return { relatorios, agendar };
}

async function loadRelatorios(supabase: SupabaseClient, meId: string): Promise<RelatorioDemanda[]> {
  const { data: cls } = await supabase.from('clients').select('id, name').eq('strategist_id', meId);
  if (!cls?.length) return [];
  const month = addMonths(currentMonth(), -1);
  const [content, repRes] = await Promise.all([
    clientsWithContent(supabase, month),
    supabase.from('relatorios').select('client_id, status, metrics_at').eq('ref_month', month).in('client_id', cls.map((c) => c.id)),
  ]);
  if (!content || repRes.error) return [];
  const reps = new Map(((repRes.data ?? []) as { client_id: string; status: string; metrics_at: string | null }[]).map((r) => [r.client_id, r]));
  const due = `${currentMonth()}-0${RELATORIO_DIA}`;
  return (cls as { id: string; name: string }[])
    .filter((c) => content.has(c.id) && reps.get(c.id)?.status !== 'pronto')
    .map((c) => ({ client_id: c.id, cliente: c.name, month, due, numeros: !!reps.get(c.id)?.metrics_at }))
    .sort((a, b) => a.cliente.localeCompare(b.cliente, 'pt-BR'));
}

async function loadAgendar(supabase: SupabaseClient, meId: string): Promise<AgendarDemanda[]> {
  // '*': funciona com ou sem as colunas da divisão do agendamento
  const { data: team } = await supabase.from('profiles').select('*').eq('does_scheduling', true);
  const ags = toAgendadores((team ?? []) as Parameters<typeof toAgendadores>[0]);
  if (!ags.some((a) => a.id === meId)) return [];
  const { data, error } = await supabase.from('posts')
    .select('id, client_id, title, format, scheduled_date, publish_at, approved_at, schedule_note, agendar_ate, clients(name, stories_manual)')
    .eq('status', 'approved').eq('is_roteiro', false).is('scheduled_at', null)
    .order('scheduled_date', { ascending: true, nullsFirst: false });
  if (error) return [];
  type Row = { id: string; client_id: string; title: string; format: string; scheduled_date: string | null; publish_at: string | null; approved_at: string | null; schedule_note: string | null; agendar_ate?: string | null; clients: { name: string; stories_manual?: boolean } | { name: string; stories_manual?: boolean }[] | null };
  const hoje = todayYMD();
  return ((data ?? []) as Row[]).filter((p) => quemAgenda(p, ags).includes(meId)).flatMap((p) => {
    const cli = Array.isArray(p.clients) ? p.clients[0] : p.clients;
    const publish = p.publish_at ? ymdOf(p.publish_at) : p.scheduled_date;
    const aprovado = p.approved_at ? ymdOf(p.approved_at) : null;
    // agendar até a véspera; se aprovou depois disso, no dia da aprovação
    // stories publicados na mão (ex.: JAH): um por dia, no próprio dia; os dos próximos dias só aparecem no dia deles; fim de semana é com a Kim
    const manual = !!cli?.stories_manual && p.format === 'stories';
    if (manual && publish && publish > hoje) return [];
    // story manual sem data: não dá para saber o dia, não entra no agendar (a data aparece quando alguém colocar)
    if (manual && !publish) return [];
    // sábado e domingo quem publica é a Kim
    if (manual && publish && [0, 6].includes(new Date(`${publish}T12:00:00Z`).getUTCDay())) return [];
    // o Instagram ainda não libera a data (agenda só até 29 dias antes): volta no dia em que liberar
    if (!manual && aindaNaoLibera(publish, hoje)) return [];
    let due = publish ? (manual ? publish : addDays(publish, -1)) : null;
    if (due && aprovado && due < aprovado) due = aprovado;
    // recesso da equipe: o que o Instagram já libera precisa ficar agendado até o último dia antes do recesso (31/12)
    if (!manual && due && hoje < RECESSO.inicio && due >= RECESSO.inicio && due < RECESSO.volta) due = addDays(RECESSO.inicio, -1);
    // a Kim pode jogar o prazo de agendar para outro dia
    if (p.agendar_ate) due = p.agendar_ate;
    return [{
      id: p.id, client_id: p.client_id, cliente: cli?.name ?? 'Cliente', title: p.title || 'Post', format: p.format,
      publish, publish_at: p.publish_at, due, note: p.schedule_note ?? '', manual,
    }];
  }).sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || (a.publish_at ?? '').localeCompare(b.publish_at ?? ''));
}

/** Agendar agrupado por cliente: uma demanda por cliente, com o prazo mais perto. */
export type AgendarGrupo = { client_id: string; cliente: string; due: string | null; posts: AgendarDemanda[] };
export function agruparAgendar(list: AgendarDemanda[]): AgendarGrupo[] {
  const m = new Map<string, AgendarGrupo>();
  for (const p of list) {
    const g = m.get(p.client_id) ?? { client_id: p.client_id, cliente: p.cliente, due: null, posts: [] };
    g.posts.push(p);
    if (p.due && (!g.due || p.due < g.due)) g.due = p.due;
    m.set(p.client_id, g);
  }
  return [...m.values()].sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.cliente.localeCompare(b.cliente, 'pt-BR'));
}
