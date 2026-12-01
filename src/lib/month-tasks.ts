import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addMonths, currentMonth, todayYMD } from './format';
import { monthRange, reportMonth } from './relatorio';

/** Até que dia do mês as tarefas do relatório aparecem no painel. */
export const TASKS_UNTIL_DAY = 10;

export type MonthTasks = {
  day: number;
  /** Mês do relatório (o anterior), AAAA-MM. */
  month: string;
  /** Clientes com conteúdo no mês que ainda estão sem números do Instagram. */
  numbersMissing: number;
  reportsTotal: number;
  reportsReady: number;
};

/** Tarefas do começo do mês (números da social media, relatórios da estrategista). Fora da janela: null. */
export async function loadMonthTasks(supabase: SupabaseClient, strategistId: string | null = null): Promise<MonthTasks | null> {
  const day = Number(todayYMD().slice(8, 10));
  if (day > TASKS_UNTIL_DAY) return null;
  const month = addMonths(currentMonth(), -1);
  const [withContent, repRes, stratRes] = await Promise.all([
    clientsWithContent(supabase, month),
    supabase.from('relatorios').select('client_id,status,metrics_at').eq('ref_month', month),
    supabase.from('clients').select('id,strategist_id'),
  ]);
  if (!withContent || repRes.error) return null;
  const reps = new Map(((repRes.data ?? []) as { client_id: string; status: string; metrics_at: string | null }[])
    .map((r) => [r.client_id, r]));
  const ids = [...withContent];
  // relatórios: só os clientes da estrategista (sem estrategista = todos, para a dona)
  const owners = new Map(((stratRes.data ?? []) as { id: string; strategist_id: string | null }[]).map((c) => [c.id, c.strategist_id]));
  const mine = strategistId ? ids.filter((id) => owners.get(id) === strategistId) : ids;
  return {
    day, month,
    numbersMissing: ids.filter((id) => !reps.get(id)?.metrics_at).length,
    reportsTotal: mine.length,
    reportsReady: mine.filter((id) => reps.get(id)?.status === 'pronto').length,
  };
}

/** Clientes que tiveram conteúdo no mês (e por isso têm números e relatório). Erro: null. */
export async function clientsWithContent(supabase: SupabaseClient, month: string): Promise<Set<string> | null> {
  const [from, to] = monthRange(month);
  const [postsRes, extRes, pontRes] = await Promise.all([
    supabase.from('posts').select('client_id,scheduled_date,sent_at').eq('status', 'approved').eq('is_roteiro', false),
    supabase.from('posts_externos').select('client_id').gte('publish_date', from).lt('publish_date', to),
    // clientes pontuais (avulsos) não têm números nem relatório mensal
    supabase.from('clients').select('id').eq('client_type', 'pontual'),
  ]);
  if (postsRes.error || extRes.error) return null;
  const withContent = new Set<string>();
  for (const p of (postsRes.data ?? []) as { client_id: string; scheduled_date: string | null; sent_at: string }[]) {
    if (reportMonth(p) === month) withContent.add(p.client_id);
  }
  for (const e of (extRes.data ?? []) as { client_id: string }[]) withContent.add(e.client_id);
  for (const c of (pontRes.data ?? []) as { id: string }[]) withContent.delete(c.id);
  return withContent;
}
