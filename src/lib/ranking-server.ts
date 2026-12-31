import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addMonths, currentMonth, todayYMD, ymdOf } from './format';
import { writerName } from './pedidos-roteiro';
import { nextWorkday } from './alteracoes';
import { teamMail } from './team-mail';
import { AGENDAR_FORA_DESDE, AVISO_DIAS, MIN_ENTREGAS, PESOS_DESDE, calcular, paraPassar, pesoArte, pesoTarefa, pesoTexto, pts, type Peso, type RankItem, type RankLinha, type RankPessoa } from './ranking';

type Cli = { name: string } | { name: string }[] | null;
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;
const fimDoMes = (mes: string) => `${mes}-${String(new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0')}`;
const dia = (iso: string | null) => (iso ? ymdOf(iso) : null);
const temNota = (s: string | null | undefined) => !!(s ?? '').trim();

/** Quem participa e todas as demandas delas com prazo no mês (textos, artes, alterações, perfil, planejamento, relatórios e tarefas). */
export async function loadRanking(supabase: SupabaseClient, mes = currentMonth()) {
  const { data: ps } = await supabase.from('profiles').select('id, name, nickname, delivery_days, max_por_dia, avatar_url').eq('ranking', true);
  const pessoas: RankPessoa[] = ((ps ?? []) as { id: string; name: string; nickname: string | null; delivery_days: number[] | null; max_por_dia: number | null; avatar_url: string | null }[])
    .map((p) => ({ id: p.id, nome: writerName(p), dias: p.delivery_days?.length ? p.delivery_days : [1, 2, 3, 4, 5], max: p.max_por_dia, foto: p.avatar_url }));
  if (!pessoas.length) return { pessoas, itens: [] as RankItem[], mes };
  const ids = pessoas.map((p) => p.id);
  const ini = `${mes}-01`, fim = fimDoMes(mes);
  const noMes = <Q extends { gte: (c: string, v: string) => Q; lte: (c: string, v: string) => Q }>(q: Q) => q.gte('due_date', ini).lte('due_date', fim);

  const [txt, arte, alt, perfil, plan, tar, rel, man, rad] = await Promise.all([
    noMes(supabase.from('roteiro_pedidos').select('id, profile_id, due_date, delivered_at, recebida_em, status, back_note, tipo, nome, quantidade, peso, aguardando_desde, clients(name)').in('profile_id', ids).neq('status', 'cancelado')),
    noMes(supabase.from('design_pedidos').select('id, profile_id, due_date, delivered_at, recebida_em, status, back_note, nome, formato, formatos, peso, aguardando_desde, clients(name)').in('profile_id', ids).neq('status', 'cancelado')),
    noMes(supabase.from('alteracao_etapas').select('id, profile_id, due_date, done_at, recebida_em, status, back_note, aguardando_desde, alteracoes!inner(status, clients(name))').in('profile_id', ids).in('status', ['feita', 'fazendo']).neq('alteracoes.status', 'cancelada')),
    noMes(supabase.from('perfil_pedidos').select('id, profile_id, due_date, delivered_at, recebida_em, status, back_note, client_name').in('profile_id', ids).neq('status', 'cancelado')),
    noMes(supabase.from('planejamentos').select('id, profile_id, due_date, delivered_at, recebida_em, status, clients(name)').in('profile_id', ids).neq('status', 'cancelado')),
    noMes(supabase.from('tarefas').select('id, profile_id, due_date, delivered_at, recebida_em, status, titulo, origem, peso, aguardando_desde').in('profile_id', ids).neq('status', 'cancelado').neq('origem', 'rotina')),
    // relatórios do mês anterior: prazo dia 5, da estrategista do cliente
    supabase.from('relatorios').select('id, client_id, status, reviewed_at, clients!inner(name, strategist_id, client_type)').eq('ref_month', addMonths(mes, -1)).in('clients.strategist_id', ids),
    // lançadas à mão (feitas no Bitrix)
    supabase.from('ranking_manuais').select('id, profile_id, titulo, cliente, prazo, entregue').in('profile_id', ids).gte('prazo', ini).lte('prazo', fim),
    // radar parado: −5 por dia (ver radar-penalidade.ts)
    supabase.from('radar_penalidades').select('id, profile_id, dia, titulo').in('profile_id', ids).gte('dia', ini).lte('dia', fim),
  ]);
  const itens: RankItem[] = [];
  /** concluida: a Kim/João já conferiram. Entregue sem concluir fica "esperando conferir" e não conta. */
  const diasDe = new Map(pessoas.map((p) => [p.id, p.dias]));
  const push = (id: string, profile_id: string | null, due: string | null, entregue: string | null, retrabalho: boolean, titulo: string, concluida = true, recebidaEm: string | null = null, esperou: string | null = null, peso: Peso = 'media', qtd = 1) => {
    if (!profile_id || !due) return;
    const conferir = !!entregue && !concluida;
    // chegou para ela no dia do prazo ou depois (alguém passou já atrasada): vale o próximo dia de entrega dela
    const recebida = dia(recebidaEm);
    // "aguardando retorno" (cliente/colega não respondeu): entregue enquanto esperava conta como no dia
    const prazo = esperou && entregue ? entregue : recebida && recebida >= due ? nextWorkday(diasDe.get(profile_id) ?? [], recebida) : null;
    itens.push({ id, profile_id, due, entregue: conferir ? null : entregue, retrabalho, titulo, peso, qtd, ...(prazo ? { prazo } : {}), ...(conferir ? { conferir } : {}) });
  };
  /** Postar (stories, TikTok, repost…) é rotina do dia: não entra no ranking. */
  const POSTAGEM = /\b(re)?postar\b|\bstories\b/i;
  const AGENDAR = /\bagendar|\bagendamento|\brepublica/i;
  for (const r of (txt.data ?? []) as { id: string; profile_id: string; due_date: string; delivered_at: string | null; recebida_em: string | null; aguardando_desde: string | null; status: string; back_note: string | null; tipo: string; nome: string | null; quantidade: number | null; peso: string | null; clients: Cli }[]) {
    const peso = pesoTexto(r.tipo, r.nome, r.peso);
    // pedido com várias unidades conta por unidade (4 roteiros = 4); o que é grande (calendário) conta uma vez
    const qtd = peso === 'grande' ? 1 : r.quantidade ?? 1;
    push(`t:${r.id}`, r.profile_id, r.due_date, dia(r.delivered_at), temNota(r.back_note), `${r.tipo === 'roteiro' ? 'roteiros' : r.tipo === 'texto' ? 'calendário' : 'copy'} de ${one(r.clients)?.name ?? 'cliente'}`, ['enviado', 'concluido'].includes(r.status), r.recebida_em, r.aguardando_desde, peso, qtd);
  }
  for (const r of (arte.data ?? []) as { id: string; profile_id: string; due_date: string; delivered_at: string | null; recebida_em: string | null; aguardando_desde: string | null; status: string; back_note: string | null; nome: string | null; formato: string | null; formatos: string[] | null; peso: string | null; clients: Cli }[])
    push(`a:${r.id}`, r.profile_id, r.due_date, dia(r.delivered_at), temNota(r.back_note), `arte de ${one(r.clients)?.name ?? 'cliente'}`, r.status === 'entregue', r.recebida_em, r.aguardando_desde, pesoArte(r.nome, r.formatos, r.formato, r.peso));
  for (const r of (alt.data ?? []) as { id: string; profile_id: string; due_date: string; done_at: string | null; recebida_em: string | null; aguardando_desde: string | null; status: string; back_note: string | null; alteracoes: { status: string; clients: Cli } | { status: string; clients: Cli }[] | null }[])
    push(`l:${r.id}`, r.profile_id, r.due_date, r.status === 'feita' ? dia(r.done_at) : null, temNota(r.back_note), `alteração de ${one(one(r.alteracoes)?.clients)?.name ?? 'cliente'}`, one(r.alteracoes)?.status === 'enviada', r.recebida_em, r.aguardando_desde, 'pequena');
  for (const r of (perfil.data ?? []) as { id: string; profile_id: string; due_date: string; delivered_at: string | null; recebida_em: string | null; status: string; back_note: string | null; client_name: string | null }[])
    push(`f:${r.id}`, r.profile_id, r.due_date, dia(r.delivered_at), temNota(r.back_note), `perfil de ${r.client_name || 'cliente'}`, r.status === 'concluido', r.recebida_em, null, 'pequena');
  for (const r of (plan.data ?? []) as { id: string; profile_id: string; due_date: string; delivered_at: string | null; recebida_em: string | null; status: string; clients: Cli }[])
    push(`p:${r.id}`, r.profile_id, r.due_date, dia(r.delivered_at), false, `planejamento de ${one(r.clients)?.name ?? 'cliente'}`, r.status === 'concluido', r.recebida_em, null, 'grande');
  for (const r of (tar.data ?? []) as { id: string; profile_id: string; due_date: string; delivered_at: string | null; recebida_em: string | null; aguardando_desde: string | null; titulo: string; peso: string | null }[]) {
    if (POSTAGEM.test(r.titulo ?? '')) continue;
    // a partir de jan/2027, agendar e republicar também são do dia a dia (dezembro fica como estava)
    if (mes >= AGENDAR_FORA_DESDE && AGENDAR.test(r.titulo ?? '')) continue;
    push(`k:${r.id}`, r.profile_id, r.due_date, dia(r.delivered_at), false, r.titulo || 'tarefa', true, r.recebida_em, r.aguardando_desde, pesoTarefa(r.titulo, r.peso));
  }
  const dueRel = `${mes}-05`;
  for (const r of (rel.data ?? []) as { id: string; status: string; reviewed_at: string | null; clients: { name: string; strategist_id: string | null; client_type: string | null } | { name: string; strategist_id: string | null; client_type: string | null }[] | null }[]) {
    const c = one(r.clients);
    if (!c || c.client_type === 'pontual') continue;
    push(`r:${r.id}`, c.strategist_id, dueRel, r.status === 'pronto' ? dia(r.reviewed_at) : null, false, `relatório de ${c.name}`);
  }
  for (const r of (man.data ?? []) as { id: string; profile_id: string; titulo: string; cliente: string; prazo: string; entregue: string }[])
    push(`m:${r.id}`, r.profile_id, r.prazo, r.entregue, false, `${r.titulo}${r.cliente ? ` · ${r.cliente}` : ''} (Bitrix)`);
  for (const r of (rad.data ?? []) as { id: string; profile_id: string; dia: string; titulo: string }[])
    itens.push({ id: `z:${r.id}`, profile_id: r.profile_id, due: r.dia, entregue: r.dia, retrabalho: false, titulo: `radar parado: ${r.titulo}`, radar: true });
  return { pessoas, itens, mes };
}

export type RankingAviso = {
  mes: string; posicao: number; total: number; pontos: number; total_pessoas: number;
  frente: { nome: string; diff: number } | null;
  atras: { nome: string; diff: number } | null;
  passaram: string[];
  passar: { nome: string; k: number; ultimo: string | null; titulos: string[] } | null;
  ordem: string[];
  elegivel: boolean;
};

/** O aviso do ranking para a pessoa (no "Bom dia"): aparece se nunca viu, a cada 3 dias, ou na hora em que alguém passa ela. */
export async function loadRankingAviso(supabase: SupabaseClient, meId: string): Promise<RankingAviso | null> {
  const { pessoas, itens, mes } = await loadRanking(supabase);
  if (!pessoas.some((p) => p.id === meId)) return null;
  const hoje = todayYMD();
  // pedido da Kim: no último dia do mês não dá mais para virar o ranking, então o aviso de posição/pontos não aparece
  if (hoje === fimDoMes(mes)) return null;
  const linhas = calcular(pessoas, itens, mes, hoje);
  const eu = linhas.find((l) => l.id === meId)!;
  const ordem = linhas.map((l) => l.id);
  const { data: v } = await supabase.from('ranking_vistos').select('visto_em, ordem, mes').eq('profile_id', meId).maybeSingle();
  const visto = v as { visto_em: string; ordem: string[]; mes: string } | null;
  // quem estava atrás quando ela viu e agora está na frente
  const antes = visto && visto.mes === mes ? visto.ordem : null;
  const passaram = antes
    ? linhas.filter((l) => l.posicao < eu.posicao && antes.indexOf(l.id) > antes.indexOf(meId) && antes.includes(l.id)).map((l) => l.nome)
    : [];
  const velho = !visto || visto.mes !== mes || Date.now() - Date.parse(visto.visto_em) >= AVISO_DIAS * 86400e3;
  if (!velho && !passaram.length) return null;
  const frente = eu.posicao > 1 ? linhas[eu.posicao - 2] : null;
  const atras = linhas[eu.posicao] ?? null;
  const pp = paraPassar(pessoas, itens, mes, hoje, meId);
  return {
    mes, posicao: eu.posicao, total: linhas.length, pontos: pts(eu.total), total_pessoas: linhas.length,
    frente: frente ? { nome: frente.nome, diff: Math.max(1, pts(frente.total) - pts(eu.total)) } : null,
    atras: atras ? { nome: atras.nome, diff: pts(eu.total) - pts(atras.total) } : null,
    passaram,
    passar: pp ? { nome: pp.alvo.nome, k: pp.k, ultimo: pp.itens.length ? pp.itens[pp.itens.length - 1].due : null, titulos: pp.itens.slice(0, 3).map((i) => i.titulo) } : null,
    ordem, elegivel: eu.elegivel,
  };
}

export type RankingDica = {
  posicao: number; pontos: number; entregas: number; faltaMin: number; abertas: number;
  frente: { nome: string; diff: number } | null;
  passar: { nome: string; k: number; titulos: string[] } | null;
};

/** Dica do dia para quem disputa (aviso do fechamento do ranking): posição e quantas entregas faltam para passar quem está na frente. */
export async function loadRankingDica(supabase: SupabaseClient, meId: string): Promise<RankingDica | null> {
  const { pessoas, itens, mes } = await loadRanking(supabase);
  if (!pessoas.some((p) => p.id === meId)) return null;
  const hoje = todayYMD();
  // pedido da Kim: no último dia do mês não dá mais para virar o ranking, então o aviso de posição/pontos não aparece
  if (hoje === fimDoMes(mes)) return null;
  const linhas = calcular(pessoas, itens, mes, hoje);
  const eu = linhas.find((l) => l.id === meId)!;
  const frente = eu.posicao > 1 ? linhas[eu.posicao - 2] : null;
  const pp = paraPassar(pessoas, itens, mes, hoje, meId);
  const abertas = itens.filter((i) => i.profile_id === meId && !i.entregue && !i.conferir && i.due.slice(0, 7) === mes).length;
  return {
    posicao: eu.posicao, pontos: pts(eu.total), entregas: eu.entregas, faltaMin: Math.max(0, MIN_ENTREGAS - eu.entregas), abertas,
    frente: frente ? { nome: frente.nome, diff: Math.max(1, pts(frente.total) - pts(eu.total)) } : null,
    passar: pp ? { nome: pp.alvo.nome, k: pp.k, titulos: pp.itens.slice(0, 3).map((i) => i.titulo) } : null,
  };
}

/** Dia 5: fecha o mês anterior, guarda a ganhadora e avisa (a Kim, para o presente, e as participantes). */
export async function fecharRanking(supabase: SupabaseClient) {
  const hoje = todayYMD();
  if (Number(hoje.slice(8, 10)) < 5) return null;
  const mes = addMonths(hoje.slice(0, 7), -1);
  const { data: ja } = await supabase.from('ranking_ganhadoras').select('ref_month').eq('ref_month', mes).maybeSingle();
  if (ja) return null;
  const { pessoas, itens } = await loadRanking(supabase, mes);
  if (!pessoas.length) return null;
  const linhas = calcular(pessoas, itens, mes, hoje);
  const g = linhas.find((l) => l.elegivel) ?? null;
  const podio = linhas.map((l) => ({ id: l.id, nome: l.nome, pontos: pts(l.total), posicao: l.posicao, elegivel: l.elegivel }));
  const { error } = await supabase.from('ranking_ganhadoras').insert({ ref_month: mes, profile_id: g?.id ?? null, nome: g?.nome ?? '', pontos: g ? pts(g.total) : 0, podio });
  if (error) return error.message;
  const { data: dono } = await supabase.from('profiles').select('id').eq('owner', true).limit(1).maybeSingle();
  const lista = linhas.map((l) => `${l.posicao}º ${l.nome}: ${pts(l.total)} pts${l.elegivel ? '' : ' (menos de 5 entregas concluídas)'}`).join('\n');
  const nomeMes = mesNome(mes);
  if (dono) await teamMail(supabase, (dono as { id: string }).id, {
    tag: 'RANKING', subject: g ? `Ganhadora de ${nomeMes}: ${g.nome} 🏆` : `Ranking de ${nomeMes}: sem ganhadora`,
    lead: g ? `O ranking de ${nomeMes} fechou. A ganhadora é a ${g.nome}, com ${pts(g.total)} pontos. Hora de escolher o presente (Pix ou presente)!` : `O ranking de ${nomeMes} fechou sem ninguém com o mínimo de entregas.`,
    extra: lista, button: 'Abrir o ranking', path: `/dashboard/ranking?mes=${mes}`, foot: 'Na página do ranking dá para anotar o presente.', key: `ranking-${mes}-dona`,
  }).catch(() => null);
  if (g) await Promise.all(pessoas.map((p) => teamMail(supabase, p.id, {
    tag: 'RANKING', subject: p.id === g.id ? `Você ganhou o ranking de ${nomeMes}! 🏆` : `Ranking de ${nomeMes}: a ganhadora é a ${g.nome}`,
    lead: p.id === g.id ? `Parabéns! Você foi a que mais se destacou em ${nomeMes}: foi quem mais pontuou: entregou no prazo (e antes!) e sem retrabalho. O presente vem com todo carinho da Kim. 🎁`
      : `O ranking de ${nomeMes} fechou e a ganhadora é a ${g.nome}. O ranking de ${mesNome(hoje.slice(0, 7))} já começou: bora!`,
    extra: lista, button: 'Abrir o ranking', path: '/dashboard/ranking', foot: mes >= PESOS_DESDE ? 'No ranking, cada demanda vale pelo tamanho: pequena +5 antes do prazo, +3 no dia e −2 atrasada; média +10, +6 e −4; grande +20, +12 e −8; sem retrabalho, +1, +2 ou +4 a mais (só o que foi concluído). O mês fecha no último dia: entrega feita a partir do dia 1º não conta para o mês anterior.' : 'No ranking: antes do prazo +15, no dia +10, atrasada −5 e sem retrabalho +5 a mais (só o que foi concluído). O mês fecha no último dia: entrega feita a partir do dia 1º não conta para o mês anterior.', key: `ranking-${mes}-${p.id}`,
  }).catch(() => null)));
  return `${mes}: ${g?.nome ?? 'sem ganhadora'}`;
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const mesNome = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1] ?? mes;
export type { RankLinha };
