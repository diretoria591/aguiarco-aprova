import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { dayLabel } from './alteracoes';
import { todayYMD } from './format';
import { cargaParaAlteracao, type Carga } from './carga';

/**
 * Demandas de cada pessoa por dia (a partir de hoje): etapas de alteração, pedidos de texto, artes, planejamentos,
 * alterações no perfil e tarefas (menos as rotinas). Conta também o que já foi entregue adiantado: se a pessoa
 * adiantou tudo de terça, terça continua cheia (o dia era dela). Só não contam as canceladas e as artes passadas
 * para outra pessoa (a nova conta para quem recebeu). A mesma conta está no banco (public.carga_dia), para quem grava direto lá.
 * Nunca derruba a tela: tabela que ainda não existe conta zero.
 */
export async function loadCarga(supabase: SupabaseClient, ids: string[]): Promise<Carga> {
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return { max: {}, dias: {} };
  const today = todayYMD();
  type R = { profile_id: string; due_date: string | null };
  const [profs, alts, peds, arts, plans, perfis, esteira, tars, legAuto] = await Promise.all([
    supabase.from('profiles').select('id, max_por_dia, delivery_days, backup_id').in('id', list),
    supabase.from('alteracao_etapas').select('profile_id, due_date, alteracoes!inner(status, client_id)')
      .in('profile_id', list).neq('status', 'cancelado').gte('due_date', today),
    supabase.from('roteiro_pedidos').select('profile_id, due_date').in('profile_id', list).neq('status', 'cancelado').gte('due_date', today),
    supabase.from('design_pedidos').select('profile_id, due_date').in('profile_id', list).neq('status', 'cancelado').is('passado_para', null).gte('due_date', today),
    supabase.from('planejamentos').select('profile_id, due_date').in('profile_id', list).neq('status', 'cancelado').gte('due_date', today),
    supabase.from('perfil_pedidos').select('profile_id, due_date').in('profile_id', list).neq('status', 'cancelado').gte('due_date', today),
    // artes a caminho: o texto ainda não foi entregue, mas a arte já tem pessoa e prazo (esteira)
    supabase.from('roteiro_pedidos').select('depois').in('status', ['fazendo', 'revisao']).not('depois', 'is', null),
    // tarefas (reuniões, sazonais, enviar ao cliente…); as rotinas fixas do dia (repost, revisão) não contam
    supabase.from('tarefas').select('profile_id, due_date').in('profile_id', list).neq('status', 'cancelado').neq('origem', 'rotina').gte('due_date', today),
    // legendas a caminho: a edição do vídeo ainda não foi entregue, mas a legenda já tem pessoa e prazo (automático)
    supabase.from('design_pedidos').select('depois').in('status', ['aguardando', 'fazendo']).not('depois', 'is', null),
  ]);
  const max: Carga['max'] = {};
  const trab: NonNullable<Carga['trab']> = {};
  const backupId: Record<string, string | null> = {};
  for (const p of (profs.data ?? []) as { id: string; max_por_dia: number | null; delivery_days: number[] | null; backup_id: string | null }[]) {
    max[p.id] = p.max_por_dia ?? null;
    trab[p.id] = p.delivery_days ?? [1, 2, 3, 4, 5];
    backupId[p.id] = p.backup_id ?? null;
  }
  // nome de quem pode receber quando a semana está cheia
  const bIds = [...new Set(Object.values(backupId).filter((x): x is string => !!x))];
  const { data: bs } = bIds.length ? await supabase.from('profiles').select('id, name, nickname').in('id', bIds) : { data: [] };
  const bNome = new Map(((bs ?? []) as { id: string; name: string; nickname: string | null }[]).map((b) => [b.id, b.nickname?.trim() || b.name.split(' ')[0]]));
  const backup: NonNullable<Carga['backup']> = Object.fromEntries(Object.entries(backupId).map(([k, v]) => [k, v ? bNome.get(v) ?? null : null]));
  const dias: Carga['dias'] = {};
  const aCaminho = ((esteira.data ?? []) as { depois: { profile_id?: string; due_date?: string; design_id?: string | null } | null }[])
    .map((x) => x.depois).filter((d) => !!d && !d.design_id && !!d.profile_id && list.includes(d.profile_id) && !!d.due_date && d.due_date >= today)
    .map((d) => ({ profile_id: d!.profile_id!, due_date: d!.due_date! }));
  for (const x of (legAuto.data ?? []) as { depois: { profile_id?: string; due_date?: string; legenda_id?: string | null } | null }[]) {
    const d = x.depois;
    if (d && !d.legenda_id && d.profile_id && list.includes(d.profile_id) && d.due_date && d.due_date >= today) aCaminho.push({ profile_id: d.profile_id, due_date: d.due_date });
  }
  // alterações: as do mesmo cliente no mesmo dia contam como 1
  const alt: NonNullable<Carga['alt']> = {};
  for (const r of (alts.data ?? []) as unknown as (R & { alteracoes: { client_id: string | null } | { client_id: string | null }[] | null })[]) {
    if (!r.due_date) continue;
    const a = Array.isArray(r.alteracoes) ? r.alteracoes[0] : r.alteracoes;
    const cli = a?.client_id ?? `sem-${Math.random()}`;
    const lista = ((alt[r.profile_id] ??= {})[r.due_date] ??= []);
    if (lista.includes(cli)) continue;
    lista.push(cli);
    const d = (dias[r.profile_id] ??= {});
    d[r.due_date] = (d[r.due_date] ?? 0) + 1;
  }
  for (const r of [...(peds.data ?? []), ...(arts.data ?? []), ...(plans.data ?? []), ...(perfis.data ?? []), ...(tars.data ?? []), ...aCaminho] as R[]) {
    if (!r.due_date) continue;
    const d = (dias[r.profile_id] ??= {});
    d[r.due_date] = (d[r.due_date] ?? 0) + 1;
  }
  return { max, dias, trab, backup, alt };
}

/**
 * Confere o limite antes de passar uma demanda. Volta a mensagem de bloqueio (ou null se pode).
 * `urgente` libera o dia cheio.
 */
export async function checkCarga(supabase: SupabaseClient, steps: { profileId: string; due: string; name: string }[], urgente: boolean, alteracaoDe?: string | null) {
  if (urgente || !steps.length) return null;
  // alteração: se a pessoa já tem alteração deste cliente no dia, esta não soma
  const c = cargaParaAlteracao(await loadCarga(supabase, steps.map((s) => s.profileId)), alteracaoDe);
  for (const s of steps) {
    const max = c.max[s.profileId];
    const n = c.dias[s.profileId]?.[s.due] ?? 0;
    if (max && n >= max) {
      return `${s.name} já tem ${n} demanda${n > 1 ? 's' : ''} para ${dayLabel(s.due, true)} (limite ${max} por dia). Escolha outro dia ou marque “Muito urgente”.`;
    }
  }
  return null;
}
