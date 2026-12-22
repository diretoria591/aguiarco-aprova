'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';
import { teamMail } from '@/lib/team-mail';
import { checkCarga } from '@/lib/carga-server';
import { firstName } from '@/lib/format';
import { addDays, dayLabel } from '@/lib/alteracoes';
import { tipoOf, writerName } from '@/lib/pedidos-roteiro';
import { loadWriters } from '@/lib/pedidos-roteiro-server';
import { loadDesigners } from '@/lib/design-server';
import { loadEstrategistas } from '@/lib/planejamento-server';
import { loadDoers } from '@/lib/alteracoes-server';
import { formatosDe, limparFormatos } from '@/lib/design';
import { REDES, TIPOS_PERFIL, TIPO_AGENDAR, cleanItem, itemTemConteudo, type PerfilItem } from '@/lib/perfil';
import { ASSIGNEE_PATH, demandaInfo, loadEquipeAbertas, loadNaoLidas, loadSubi } from '@/lib/demandas-server';
import { todayYMD } from '@/lib/format';
import { cancelAlteracao } from '@/app/dashboard/alteracoes/actions';
import { isKind, type Comentario, type DemandaKind, type DemandaRow } from '@/lib/demandas';

type Result = { ok: true; warning?: string } | { ok: false; error: string };
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e) });

async function me() {
  const v = await currentViewer();
  if (!v) return null;
  return { ...v.real, reviewer: v.real.owner || v.real.sections.includes('alteracoes') };
}
function refresh() {
  for (const p of ['/dashboard/subi', '/dashboard/demandas', '/dashboard/design', '/dashboard/planejamento', '/dashboard/perfil', '/dashboard/roteiros/pedidos', '/dashboard/alteracoes']) revalidatePath(p);
  revalidatePath('/dashboard', 'layout');
}

/* ------------------------------------------------------------------ */
/* Conversa                                                            */
/* ------------------------------------------------------------------ */

/** Mensagens da demanda (marca como lidas para quem abriu). */
export async function listComentarios(kind: DemandaKind, id: string): Promise<{ ok: true; rows: Comentario[] } | { ok: false; error: string }> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  if (!isKind(kind)) return { ok: false, error: 'Demanda inválida.' };
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from('demanda_comentarios').select('id, author_id, author_name, body, created_at, read_by')
      .eq('kind', kind).eq('ref_id', id).order('created_at');
    if (error) throw error;
    const rows = (data ?? []) as (Comentario & { read_by: string[] })[];
    const unread = rows.filter((c) => c.author_id !== u.id && !(c.read_by ?? []).includes(u.id));
    if (unread.length) {
      await Promise.all(unread.map((c) => supabase.from('demanda_comentarios').update({ read_by: [...(c.read_by ?? []), u.id] }).eq('id', c.id)));
      revalidatePath('/dashboard', 'layout');
    }
    return { ok: true, rows: rows.map(({ read_by: _r, ...c }) => { void _r; return c; }) };
  } catch (e) { return fail(e) as { ok: false; error: string }; }
}

/** Manda uma mensagem: de quem pediu para quem faz, ou de quem faz para quem pediu (com e-mail). */
export async function sendComentario(kind: DemandaKind, id: string, body: string): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  if (!isKind(kind)) return { ok: false, error: 'Demanda inválida.' };
  const text = (body ?? '').trim().slice(0, 4000);
  if (!text) return { ok: false, error: 'Escreva a mensagem.' };
  try {
    const supabase = await createClient();
    const info = await demandaInfo(supabase, kind, id);
    if (!info) return { ok: false, error: 'Demanda não encontrada.' };
    const souQuemFaz = info.assigneeIds.includes(u.id) && info.creatorId !== u.id;
    if (!(souQuemFaz || info.creatorId === u.id || u.reviewer)) return { ok: false, error: 'Só quem pediu e quem faz conversam nesta demanda.' };
    const { error } = await supabase.from('demanda_comentarios').insert({
      kind, ref_id: id, author_id: u.id, author_name: u.name, body: text,
      creator_id: info.creatorId, assignee_ids: info.assigneeIds, to_creator: souQuemFaz, read_by: [u.id],
    });
    if (error) throw error;
    // e-mail para o outro lado
    const para = souQuemFaz ? [info.creatorId] : info.assigneeIds.filter((x) => x !== u.id);
    const warns = await Promise.all(para.filter((x): x is string => !!x).map((pid) => teamMail(supabase, pid, {
      tag: 'MENSAGEM NA DEMANDA',
      subject: `${firstName(u.name)} comentou: ${info.title}`,
      lead: `${firstName(u.name)} escreveu na demanda ${info.title}:`,
      extra: text,
      button: 'Responder no Aprova', path: souQuemFaz ? '/dashboard/demandas?aba=pedi' : ASSIGNEE_PATH[kind],
      foot: 'Responda pelo Aprova, na própria demanda, para a conversa ficar junto com ela.',
      key: `coment-${kind}-${id}`,
    })));
    refresh();
    return { ok: true, warning: warns.find(Boolean) };
  } catch (e) { return fail(e); }
}

/**
 * "Já resolvido": a pessoa não precisa responder (a demanda já foi feita, cancelada…). Marca a conversa como lida
 * e, nas demandas, deixa para quem perguntou um "✅ Concluído" (aparece para ela como mensagem nova).
 */
export async function resolverConversa(key: string): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  const i = (key ?? '').indexOf(':');
  const tipo = key.slice(0, i), id = key.slice(i + 1);
  if (i < 1 || !id) return { ok: false, error: 'Conversa inválida.' };
  try {
    const supabase = await createClient();
    if (tipo === 'cliente') {
      const { data } = await supabase.from('cliente_mensagens').select('id, read_by').eq('client_id', id).contains('para_ids', [u.id]).neq('author_id', u.id);
      const abertas = ((data ?? []) as { id: string; read_by: string[] | null }[]).filter((m) => !(m.read_by ?? []).includes(u.id));
      await Promise.all(abertas.map((m) => supabase.from('cliente_mensagens').update({ read_by: [...(m.read_by ?? []), u.id] }).eq('id', m.id)));
    } else if (tipo === 'edicao') {
      await supabase.from('editora_mensagens').update({ lida: true }).eq('pedido_id', id).eq('de', 'editora').eq('lida', false);
    } else {
      if (!isKind(tipo)) return { ok: false, error: 'Conversa inválida.' };
      const { data } = await supabase.from('demanda_comentarios').select('id, author_id, read_by, created_at')
        .eq('kind', tipo).eq('ref_id', id).neq('author_id', u.id).order('created_at');
      const abertas = ((data ?? []) as { id: string; author_id: string | null; read_by: string[] | null }[]).filter((c) => !(c.read_by ?? []).includes(u.id));
      if (!abertas.length) { refresh(); return { ok: true }; }
      await Promise.all(abertas.map((c) => supabase.from('demanda_comentarios').update({ read_by: [...(c.read_by ?? []), u.id] }).eq('id', c.id)));
      // a resposta vai para quem perguntou (mesmo quando ela não pediu nem faz a demanda, como o João conferindo)
      const quem = abertas[abertas.length - 1].author_id;
      if (quem) {
        const { error } = await supabase.from('demanda_comentarios').insert({
          kind: tipo, ref_id: id, author_id: u.id, author_name: u.name, body: '✅ Concluído por aqui, não precisa de resposta.',
          creator_id: quem, assignee_ids: [u.id], to_creator: true, read_by: [u.id],
        });
        if (error) throw error;
      }
    }
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Não lidas da pessoa ("kind:id" → n), para os botões de mensagem. */
export async function naoLidas(): Promise<Record<string, number>> {
  const u = await me();
  if (!u) return {};
  try { return (await loadNaoLidas(await createClient(), u.id)).map; } catch { return {}; }
}

/* ------------------------------------------------------------------ */
/* Editar depois de subir                                              */
/* ------------------------------------------------------------------ */

/** O que dá para mudar em cada tipo (o formulário mostra só o que existe). */
export type EditDados = {
  kind: DemandaKind;
  title: string;
  /** quem faz (para conferir o limite por dia ao mudar o prazo) */
  assignee: { id: string; name: string; days: number[] } | null;
  /** quem pode receber a demanda (para passar para outra pessoa) */
  opcoes?: Pessoa[];
  /** o que já foi anexado/entregue (só para ver) */
  anexos?: { label: string; url: string }[];
  entrega?: string;
  /** nome da demanda (opcional) */
  nome?: string;
  due?: string | null;
  briefing?: string;
  material?: string;
  quantidade?: number;
  tipo?: string;
  objetivo?: string; periodo_inicio?: string | null; periodo_fim?: string | null; links?: string;
  formato?: string; formatos?: string[]; publish_date?: string | null; referencias?: string; observacoes?: string;
  ref_month?: string;
  forward_note?: string;
  etapas?: { id: string; name: string; profile_id: string | null; due: string | null; feita: boolean }[];
  client_name?: string; sem_cadastro?: boolean; redes?: string[]; itens?: PerfilItem[]; observacao?: string;
};

type Pessoa = { id: string; name: string; days: number[] };

/** Próximo dia de trabalho da pessoa, a partir de amanhã. Quem recebe uma demanda já atrasada
 *  não pode recebê-la atrasada: o prazo vai para esse dia. */
function proximoDiaDela(days: number[] | undefined): string {
  const dias = days?.length ? days : [1, 2, 3, 4, 5];
  let d = addDays(todayYMD(), 1);
  for (let i = 0; i < 14; i++, d = addDays(d, 1)) {
    if (dias.includes(new Date(`${d}T12:00:00Z`).getUTCDay())) return d;
  }
  return addDays(todayYMD(), 1);
}

/** Quem pode fazer cada tipo de demanda (as mesmas listas de quando a demanda é criada). */
async function pessoasPara(supabase: Awaited<ReturnType<typeof createClient>>, kind: DemandaKind): Promise<Pessoa[]> {
  const list = kind === 'roteiro' ? await loadWriters(supabase)
    : kind === 'design' ? await loadDesigners(supabase)
    : kind === 'planejamento' ? await loadEstrategistas(supabase)
    : await loadDoers(supabase);
  return list.map((p) => ({ id: p.id, name: writerName(p), days: p.days }));
}
/** A lista + quem está com a demanda agora (mesmo que não esteja mais na lista). */
const comAtual = (l: Pessoa[], cur: Pessoa | null) => (cur && !l.some((p) => p.id === cur.id) ? [cur, ...l] : l);

const ABERTO: Record<DemandaKind, string[]> = {
  roteiro: ['fazendo', 'revisao'], alteracao: ['fazendo', 'revisao'], design: ['aguardando', 'fazendo', 'revisao'],
  planejamento: ['fazendo', 'entregue'], perfil: ['fazendo', 'revisao'], tarefa: ['fazendo'],
};
const TABLE: Record<Exclude<DemandaKind, 'alteracao'>, string> = {
  roteiro: 'roteiro_pedidos', design: 'design_pedidos', planejamento: 'planejamentos', perfil: 'perfil_pedidos', tarefa: 'tarefas',
};

/** Dados atuais para o formulário de edição. */
export async function getEditDados(kind: DemandaKind, id: string): Promise<{ ok: true; dados: EditDados } | { ok: false; error: string }> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  if (!isKind(kind)) return { ok: false, error: 'Demanda inválida.' };
  if (kind === 'tarefa') return { ok: false, error: 'Tarefas não têm edição por aqui: converse com a pessoa pela conversa da demanda.' };
  const supabase = await createClient();
  const info = await demandaInfo(supabase, kind, id);
  if (!info) return { ok: false, error: 'Demanda não encontrada.' };
  if (!(info.creatorId === u.id || u.reviewer)) return { ok: false, error: 'Só quem subiu a demanda (ou a Kim e o João) edita.' };
  if (!info.open) return { ok: false, error: 'Esta demanda já foi fechada.' };
  if (kind === 'alteracao') {
    const { data } = await supabase.from('alteracoes').select('nome, forward_note, alteracao_etapas(id, ordem, name, profile_id, due_date, status)').eq('id', id).maybeSingle();
    const et = ((data?.alteracao_etapas ?? []) as { id: string; ordem: number; name: string; profile_id: string | null; due_date: string | null; status: string }[]).sort((a, b) => a.ordem - b.ordem);
    let opcoes = await pessoasPara(supabase, kind);
    for (const e of et) if (e.profile_id) opcoes = comAtual(opcoes, { id: e.profile_id, name: e.name, days: [1, 2, 3, 4, 5] });
    return { ok: true, dados: { kind, title: info.title, assignee: null, opcoes, nome: (data?.nome as string | null) ?? '', forward_note: data?.forward_note ?? '', etapas: et.map((e) => ({ id: e.id, name: e.name, profile_id: e.profile_id, due: e.due_date, feita: e.status === 'feita' })) } };
  }
  const { data: r } = await supabase.from(TABLE[kind]).select('*').eq('id', id).maybeSingle();
  if (!r) return { ok: false, error: 'Demanda não encontrada.' };
  let assignee: EditDados['assignee'] = null;
  if (r.profile_id) {
    const { data: pf } = await supabase.from('profiles').select('delivery_days').eq('id', r.profile_id).maybeSingle();
    assignee = { id: r.profile_id as string, name: (r.assignee_name ?? r.designer_name ?? '') as string, days: (pf?.delivery_days as number[] | null) ?? [1, 2, 3, 4, 5] };
  }
  const opcoes = comAtual(await pessoasPara(supabase, kind), assignee);
  const ok = (u: unknown) => typeof u === 'string' && /^https?:\/\//.test(u);
  const anexos = ([
    kind === 'design' ? ['Arte entregue', r.arte_url] : null,
    kind === 'design' ? ['Texto (Google Doc)', r.doc_url] : null,
    kind === 'roteiro' ? ['Google Doc', r.doc_url] : null,
    kind === 'planejamento' ? ['Planejamento', r.doc_url] : null,
    kind === 'planejamento' ? ['PDF', r.pdf_url] : null,
    kind === 'perfil' ? ['Anexo', r.anexo_url] : null,
  ].filter((x): x is [string, string] => !!x && ok(x[1]))).map(([label, url]) => ({ label, url }));
  const base = { kind, title: info.title, assignee, opcoes, anexos, entrega: (r.entrega_note as string | null) ?? '', nome: (r.nome as string | null) ?? '', due: r.due_date as string | null };
  if (kind === 'roteiro') return { ok: true, dados: { ...base, tipo: tipoOf(r.tipo), briefing: r.briefing, material: r.material, quantidade: r.quantidade, objetivo: r.objetivo ?? '', periodo_inicio: r.periodo_inicio, periodo_fim: r.periodo_fim, links: r.links ?? '' } };
  if (kind === 'design') return { ok: true, dados: { ...base, formato: r.formato, formatos: formatosDe(r), publish_date: r.publish_date, referencias: r.referencias, observacoes: r.observacoes } };
  if (kind === 'planejamento') return { ok: true, dados: { ...base, briefing: r.briefing, ref_month: r.ref_month } };
  return { ok: true, dados: { ...base, client_name: r.client_name, sem_cadastro: !r.client_id, redes: r.redes ?? [], itens: r.itens ?? [], observacao: r.observacao } };
}

/** Salva a edição e avisa quem faz o que mudou. Mudar o prazo confere o limite por dia. */
export async function editDemanda(kind: DemandaKind, id: string, v: EditDados, urgente = false): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  if (!isKind(kind)) return { ok: false, error: 'Demanda inválida.' };
  try {
    const supabase = await createClient();
    const info = await demandaInfo(supabase, kind, id);
    if (!info) return { ok: false, error: 'Demanda não encontrada.' };
    if (!(info.creatorId === u.id || u.reviewer)) return { ok: false, error: 'Só quem subiu a demanda (ou a Kim e o João) edita.' };
    if (!info.open) return { ok: false, error: 'Esta demanda já foi fechada.' };
    const cur = await getEditDados(kind, id);
    if (!cur.ok) return cur;
    const old = cur.dados;
    const mudou: string[] = [];
    const s = (x: unknown, max = 4000) => String(x ?? '').trim().slice(0, max);
    const date = (x: unknown) => (typeof x === 'string' && YMD.test(x) ? x : null);
    /** quem passou a fazer (recebe o aviso de demanda nova) */
    const novos: string[] = [];

    if (kind === 'alteracao') {
      const nomeAlt = s(v.nome, 120);
      if (nomeAlt !== (old.nome ?? '')) {
        const { error } = await supabase.from('alteracoes').update({ nome: nomeAlt }).eq('id', id);
        if (error) throw error;
        mudou.push('nome');
      }
      const note = s(v.forward_note, 1500);
      if (note !== (old.forward_note ?? '')) {
        const { error } = await supabase.from('alteracoes').update({ forward_note: note }).eq('id', id);
        if (error) throw error;
        mudou.push('observação');
      }
      for (const e of old.etapas ?? []) {
        if (e.feita) continue;
        const ve = v.etapas?.find((x) => x.id === e.id);
        let nv = date(ve?.due) ?? e.due;
        // passar a etapa para outra pessoa
        const outra = ve?.profile_id && ve.profile_id !== e.profile_id ? (old.opcoes ?? []).find((p) => p.id === ve.profile_id) : undefined;
        if (ve?.profile_id && ve.profile_id !== e.profile_id && !outra) return { ok: false, error: 'Escolha alguém da lista.' };
        // passou atrasada (prazo vencido e não mudado): não chega atrasada para quem recebe
        if (outra && nv && nv === e.due && nv < todayYMD()) nv = proximoDiaDela(outra.days);
        if (nv === e.due && !outra) continue;
        const quem = outra ?? (e.profile_id ? { id: e.profile_id, name: e.name } : null);
        if (quem && nv) {
          const cheio = await checkCarga(supabase, [{ profileId: quem.id, due: nv, name: quem.name }], urgente);
          if (cheio) return { ok: false, error: cheio };
        }
        const upd: Record<string, unknown> = { due_date: nv };
        if (outra) {
          const { data: pf } = await supabase.from('profiles').select('email').eq('id', outra.id).maybeSingle();
          Object.assign(upd, { profile_id: outra.id, name: outra.name, email: (pf?.email as string | null) ?? '' });
          novos.push(outra.id);
          mudou.push(`quem faz (${e.name} → ${outra.name})`);
        }
        if (nv !== e.due) mudou.push(`prazo de ${outra?.name ?? e.name}`);
        const { error } = await supabase.from('alteracao_etapas').update(upd).eq('id', e.id);
        if (error) throw error;
      }
    } else {
      const patch: Record<string, unknown> = {};
      const set = (k: string, val: unknown, label: string, was: unknown) => {
        if (JSON.stringify(val ?? null) !== JSON.stringify(was ?? null)) { patch[k] = val; mudou.push(label); }
      };
      let due = date(v.due);
      if (!due) return { ok: false, error: 'Escolha o prazo.' };
      // passar para outra pessoa
      let novo: Pessoa | null = null;
      /** o prazo foi empurrado sozinho porque a demanda passou atrasada */
      let empurrado = false;
      if (v.assignee?.id && v.assignee.id !== old.assignee?.id) {
        novo = (old.opcoes ?? []).find((p) => p.id === v.assignee!.id) ?? null;
        if (!novo) return { ok: false, error: 'Escolha alguém da lista.' };
        // passou atrasada (prazo vencido e não mudado): não chega atrasada para quem recebe
        if (due === old.due && due < todayYMD()) { due = proximoDiaDela(novo.days); empurrado = true; }
      }
      set('due_date', due, 'prazo', old.due);
      set('nome', s(v.nome, 120), 'nome', old.nome ?? '');
      if (novo) {
        patch.profile_id = novo.id;
        patch[kind === 'design' ? 'designer_name' : 'assignee_name'] = novo.name;
        mudou.push(`quem faz (${old.assignee?.name || 'ninguém'} → ${novo.name})`);
        novos.push(novo.id);
      }
      if (kind === 'roteiro') {
        set('briefing', s(v.briefing), 'briefing', old.briefing);
        if (old.tipo === 'stories') {
          const ini = date(v.periodo_inicio), fim = date(v.periodo_fim);
          if (!s(v.objetivo)) return { ok: false, error: 'Escreva o objetivo da sequência.' };
          if (!ini || !fim || fim < ini) return { ok: false, error: 'Confira o período da sequência.' };
          set('objetivo', s(v.objetivo, 1000), 'objetivo', old.objetivo);
          set('periodo_inicio', ini, 'período', old.periodo_inicio);
          set('periodo_fim', fim, 'período', old.periodo_fim);
          set('links', s(v.links), 'material e links', old.links);
        } else {
          const q = Math.round(Number(v.quantidade));
          if (!(q >= 1 && q <= 60)) return { ok: false, error: 'Quantidade entre 1 e 60.' };
          set('quantidade', q, 'quantidade', old.quantidade);
          set('material', s(v.material, 200), 'material', old.material);
        }
      } else if (kind === 'design') {
        const fs = limparFormatos(v.formatos?.length ? v.formatos : [v.formato]);
        if (!fs.length) return { ok: false, error: 'Escolha o formato.' };
        const pub = date(v.publish_date);
        if (!pub) return { ok: false, error: 'Escolha a data de publicação.' };
        if (due > pub && !empurrado) return { ok: false, error: 'O prazo da arte fica depois da publicação.' };
        set('formatos', fs, 'formato', formatosDe(old));
        if (patch.formatos) patch.formato = fs[0];
        set('publish_date', pub, 'data de publicação', old.publish_date);
        set('referencias', s(v.referencias), 'referências', old.referencias);
        set('observacoes', s(v.observacoes), 'observações', old.observacoes);
      } else if (kind === 'planejamento') {
        if (!v.ref_month || !MONTH.test(v.ref_month)) return { ok: false, error: 'Escolha o mês.' };
        set('briefing', s(v.briefing), 'briefing', old.briefing);
        set('ref_month', v.ref_month, 'mês', old.ref_month);
      } else if (kind === 'perfil') {
        const redes = (v.redes ?? []).filter((r) => (REDES as readonly string[]).includes(r));
        const itens = (v.itens ?? []).filter((i) => i.tipo === TIPO_AGENDAR || TIPOS_PERFIL.some((t) => t.key === i.tipo))
          .map((i) => cleanItem(i, true)).filter((i) => i.tipo !== TIPO_AGENDAR || itemTemConteudo(i)).slice(0, 60);
        if (!redes.length) return { ok: false, error: 'Escolha pelo menos uma rede.' };
        if (!itens.length) return { ok: false, error: 'Escolha o que precisa mudar.' };
        if (old.sem_cadastro) {
          if (!s(v.client_name)) return { ok: false, error: 'Escreva o nome do cliente.' };
          set('client_name', s(v.client_name, 200), 'cliente', old.client_name);
        }
        set('redes', redes, 'redes', old.redes);
        set('itens', itens, 'o que mudar', old.itens);
        set('observacao', s(v.observacao), 'observação', old.observacao);
      }
      if (!Object.keys(patch).length) return { ok: true };
      // legenda × arte do mesmo texto: a legenda fica pronta antes da arte
      if ('due_date' in patch && kind === 'roteiro') {
        const { data: r } = await supabase.from('roteiro_pedidos').select('origem_id').eq('id', id).maybeSingle();
        if (r?.origem_id) {
          const { data: art } = await supabase.from('design_pedidos').select('due_date').eq('pedido_id', r.origem_id).neq('status', 'cancelado').not('due_date', 'is', null).order('due_date').limit(1);
          const antes = art?.[0]?.due_date as string | undefined;
          if (antes && due >= antes) return { ok: false, error: `A legenda precisa ficar pronta antes da arte (prazo da arte: ${dayLabel(antes, true)}).` };
        }
      }
      if ('due_date' in patch && kind === 'design') {
        const { data: d } = await supabase.from('design_pedidos').select('pedido_id').eq('id', id).maybeSingle();
        if (d?.pedido_id) {
          const { data: leg } = await supabase.from('roteiro_pedidos').select('due_date').eq('origem_id', d.pedido_id).neq('status', 'cancelado').not('due_date', 'is', null).order('due_date', { ascending: false }).limit(1);
          const depois = leg?.[0]?.due_date as string | undefined;
          if (depois && due <= depois) return { ok: false, error: `O prazo da arte precisa ser depois do prazo da legenda (${dayLabel(depois, true)}).` };
        }
      }
      const quem = novo ?? old.assignee;
      if (('due_date' in patch || novo) && quem) {
        const cheio = await checkCarga(supabase, [{ profileId: quem.id, due, name: quem.name || 'A pessoa' }], urgente);
        if (cheio) return { ok: false, error: cheio };
      }
      const { error } = await supabase.from(TABLE[kind]).update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id);
      if (error) throw error;
    }
    if (!mudou.length) return { ok: true };
    const lista = [...new Set(mudou)];
    // prazo atual: perto (até o próximo dia útil) o aviso sai na hora; senão vai no resumo do dia
    const tabela = (TABLE as Record<string, string>)[kind];
    const { data: dd } = tabela ? await supabase.from(tabela).select('due_date').eq('id', id).maybeSingle() : { data: null };
    const prazoAtual = ((dd as { due_date?: string | null } | null)?.due_date) ?? null;
    const warns = await Promise.all(info.assigneeIds.filter((x) => x !== u.id).map((pid) => teamMail(supabase, pid, {
      tag: 'DEMANDA EDITADA',
      subject: `${firstName(u.name)} editou: ${info.title}`,
      lead: `${firstName(u.name)} mudou ${lista.join(', ')} da demanda ${info.title}.`,
      button: 'Ver a demanda', path: ASSIGNEE_PATH[kind],
      foot: 'Confira o que mudou antes de continuar.',
      key: `edit-${kind}-${id}`, due: prazoAtual,
    })));
    // quem recebeu a demanda: aviso de demanda nova
    const novas = await Promise.all([...new Set(novos)].filter((x) => x !== u.id).map((pid) => teamMail(supabase, pid, {
      tag: 'DEMANDA PARA VOCÊ',
      subject: `${firstName(u.name)} passou para você: ${info.title}`,
      lead: `${firstName(u.name)} passou a demanda ${info.title} para você.`,
      button: 'Ver a demanda', path: ASSIGNEE_PATH[kind],
      foot: 'Ela já aparece em Demandas · Meu quadro.',
      key: `passou-${kind}-${id}-${pid}`, due: prazoAtual,
    })));
    refresh();
    return { ok: true, warning: [...warns, ...novas].find(Boolean) };
  } catch (e) { return fail(e); }
}

/* ------------------------------------------------------------------ */
/* Pesquisa                                                            */
/* ------------------------------------------------------------------ */

/**
 * Demandas para a barra de pesquisa: as abertas (de todo mundo para Kim e João; para as outras pessoas,
 * só as delas) e as que a pessoa pediu nos últimos 6 meses.
 */
export async function buscarDemandas(): Promise<{ ok: true; rows: DemandaRow[] } | { ok: false; error: string }> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  const supabase = await createClient();
  const today = todayYMD();
  const [abertas, pedi] = await Promise.all([loadEquipeAbertas(supabase, today), loadSubi(supabase, u.id, today)]);
  const minhas = abertas.rows.filter((r) => u.reviewer || (r.paraIds ?? []).includes(u.id));
  const map = new Map<string, DemandaRow>();
  for (const r of [...minhas, ...pedi.rows]) map.set(`${r.kind}:${r.id}`, r);
  return { ok: true, rows: [...map.values()] };
}

/** Kim e João cancelam qualquer demanda aberta (pelo quadro da equipe). */
export async function cancelarDemanda(kind: DemandaKind, id: string): Promise<Result> {
  const u = await me();
  if (!u?.reviewer) return { ok: false, error: 'Só a Kim e o João cancelam demandas.' };
  if (!isKind(kind)) return { ok: false, error: 'Demanda inválida.' };
  if (kind === 'alteracao') return cancelAlteracao(String(id));
  const supabase = await createClient();
  const { data, error } = await supabase.from(TABLE[kind]).update({ status: 'cancelado', updated_at: new Date().toISOString() })
    .eq('id', String(id)).in('status', ABERTO[kind]).select('id');
  if (error) return { ok: false, error: error.message };
  if (!data?.length) return { ok: false, error: 'Essa demanda não está mais aberta.' };
  // tarefa com etapas (ex.: legenda e capa depois do vídeo): as filhas abertas também saem
  if (kind === 'tarefa') await supabase.from('tarefas').update({ status: 'cancelado', updated_at: new Date().toISOString() }).eq('parent_id', String(id)).eq('status', 'fazendo');
  revalidatePath('/dashboard', 'layout');
  return { ok: true };
}
