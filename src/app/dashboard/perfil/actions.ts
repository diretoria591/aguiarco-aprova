'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';
import { teamMail } from '@/lib/team-mail';
import { checkCarga } from '@/lib/carga-server';
import { dayLabel } from '@/lib/alteracoes';
import { firstName } from '@/lib/format';
import { writerName } from '@/lib/pedidos-roteiro';
import { REDES, TIPOS_PERFIL, TIPO_AGENDAR, cleanItem, itemTemConteudo, perfilKind, perfilTitle, tipoLabel, type PerfilItem, type PerfilPedido } from '@/lib/perfil';

type Result = { ok: true; warning?: string } | { ok: false; error: string };
type Supa = Awaited<ReturnType<typeof createClient>>;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const SELECT = '*, clients(id, name, logo_url)';

async function me() {
  const v = await currentViewer();
  if (!v) return null;
  return { ...v.real, reviewer: v.real.owner || v.real.sections.includes('alteracoes') };
}
type Me = NonNullable<Awaited<ReturnType<typeof me>>>;
/** Confere antes de fechar: Kim, João (ou quem pediu). */
const canConfer = (u: Me, p: Pick<PerfilPedido, 'created_by'>) => u.reviewer || p.created_by === u.id;
const canWork = (u: Me, p: Pick<PerfilPedido, 'profile_id'>) => p.profile_id === u.id || u.reviewer;

function refresh() {
  revalidatePath('/dashboard/perfil');
  revalidatePath('/dashboard/demandas');
  revalidatePath('/dashboard/subi');
  revalidatePath('/dashboard', 'layout');
}
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e) });

async function load(supabase: Supa, id: string) {
  const { data } = await supabase.from('perfil_pedidos').select(SELECT).eq('id', id).maybeSingle();
  return data as PerfilPedido | null;
}
const checklist = (itens: PerfilItem[]) => itens.map((i) => `☐ ${tipoLabel(i.tipo)}${i.detalhe ? `: ${i.detalhe}` : ''}`).join('\n');

/** Pedir uma alteração no perfil (cliente cadastrado ou só o nome). */
export async function createPerfil(input: {
  /** nome da demanda (opcional) */ nome?: string;
  clientId: string | null; clientName: string; redes: string[]; itens: Partial<PerfilItem>[];
  observacao: string; anexoUrl: string; anexoPath: string; profileId: string; due: string; urgente?: boolean;
}): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  const redes = (input.redes ?? []).filter((r) => (REDES as readonly string[]).includes(r));
  const itens = (input.itens ?? []).filter((i) => i.tipo === TIPO_AGENDAR || TIPOS_PERFIL.some((t) => t.key === i.tipo))
    .map((i) => cleanItem(i)).slice(0, 60);
  const nome = (input.clientName ?? '').trim().slice(0, 200);
  if (!input.clientId && !nome) return { ok: false, error: 'Escolha o cliente ou escreva o nome.' };
  if (!redes.length) return { ok: false, error: 'Escolha pelo menos uma rede.' };
  if (!itens.length) return { ok: false, error: 'Escolha o que precisa mudar.' };
  if (itens.some((i) => i.tipo === TIPO_AGENDAR) && itens.some((i) => i.tipo !== TIPO_AGENDAR)) return { ok: false, error: 'Peça o agendamento separado da alteração no perfil.' };
  if (itens.some((i) => i.tipo === TIPO_AGENDAR && !itemTemConteudo(i))) return { ok: false, error: 'Cada conteúdo precisa de arquivo, link ou descrição.' };
  if (!input.profileId) return { ok: false, error: 'Escolha quem faz.' };
  if (!YMD.test(input.due ?? '')) return { ok: false, error: 'Escolha o prazo.' };
  try {
    const supabase = await createClient();
    const { data: prof } = await supabase.from('profiles').select('name, nickname').eq('id', input.profileId).maybeSingle();
    if (!prof) return { ok: false, error: 'Pessoa não encontrada na equipe.' };
    const name = writerName(prof as { name: string; nickname: string | null });
    const cheio = await checkCarga(supabase, [{ profileId: input.profileId, due: input.due, name }], !!input.urgente);
    if (cheio) return { ok: false, error: cheio };
    const { data, error } = await supabase.from('perfil_pedidos').insert({ nome: String(input.nome ?? '').trim().slice(0, 120), 
      client_id: input.clientId || null, client_name: input.clientId ? '' : nome, redes, itens,
      observacao: (input.observacao ?? '').trim().slice(0, 4000),
      anexo_url: /^https?:\/\//i.test(input.anexoUrl ?? '') ? input.anexoUrl : '', anexo_path: (input.anexoPath ?? '').slice(0, 500),
      profile_id: input.profileId, assignee_name: name, due_date: input.due, created_by: u.id, created_by_name: u.name,
    }).select(SELECT).single();
    if (error) throw error;
    const p = data as PerfilPedido;
    const warning = await teamMail(supabase, p.profile_id, {
      tag: 'ALTERAÇÃO NO PERFIL',
      subject: `${perfilKind(p)}: ${perfilTitle(p)} · prazo ${dayLabel(input.due)}`,
      lead: `${firstName(u.name)} pediu ${perfilKind(p) === 'Alteração no perfil' ? 'uma alteração no perfil' : 'um agendamento de conteúdo'}: ${perfilTitle(p)}. Prazo: ${dayLabel(input.due, true)}.`,
      extra: [checklist(itens), p.observacao ? `Observação: ${p.observacao}` : '', p.anexo_url ? `Anexo: ${p.anexo_url}` : ''].filter(Boolean).join('\n\n'),
      button: 'Abrir minhas demandas', path: '/dashboard/demandas',
      foot: 'Marque cada item conforme fizer e clique em Feito. A Kim ou o João conferem antes de fechar.',
      key: `perfil-${p.id}-nova`, due: input.due,
    });
    refresh();
    return { ok: true, warning };
  } catch (e) { return fail(e); }
}

/** Marca/desmarca um item do checklist. */
export async function togglePerfilItem(id: string, index: number, feito: boolean): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  try {
    const supabase = await createClient();
    const p = await load(supabase, id);
    if (!p || p.status !== 'fazendo') return { ok: false, error: 'Esta demanda não está mais com você.' };
    if (!canWork(u, p)) return { ok: false, error: 'Esta demanda é de outra pessoa.' };
    const itens = (p.itens ?? []).map((i, k) => (k === index ? { ...i, feito } : i));
    const { error } = await supabase.from('perfil_pedidos').update({ itens, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) throw error;
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** "Feito": vai para Kim/João conferirem. */
export async function deliverPerfil(id: string, note: string): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  try {
    const supabase = await createClient();
    const p = await load(supabase, id);
    if (!p || p.status !== 'fazendo') return { ok: false, error: 'Esta demanda não está mais com você.' };
    if (!canWork(u, p)) return { ok: false, error: 'Esta demanda é de outra pessoa.' };
    const falta = (p.itens ?? []).filter((i) => !i.feito);
    if (falta.length) return { ok: false, error: `Falta marcar: ${falta.map((i) => tipoLabel(i.tipo)).join(', ')}.` };
    const n = (note ?? '').trim().slice(0, 2000);
    const { error } = await supabase.from('perfil_pedidos').update({
      status: 'revisao', entrega_note: n, delivered_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }).eq('id', id);
    if (error) throw error;
    const warning = await teamMail(supabase, p.created_by, {
      tag: 'PERFIL PARA CONFERIR',
      subject: `Feito: ${perfilTitle(p)} (${p.assignee_name || 'equipe'})`,
      lead: `${p.assignee_name || 'A equipe'} terminou ${perfilKind(p) === 'Alteração no perfil' ? 'a alteração no perfil' : 'o agendamento'}: ${perfilTitle(p)}.`,
      extra: n ? `Recado: ${n}` : '',
      button: 'Conferir', path: '/dashboard/demandas?aba=conferir',
      foot: 'Confira o perfil e marque como concluído, ou peça ajuste.',
      key: `perfil-${p.id}-feito`,
    });
    refresh();
    return { ok: true, warning };
  } catch (e) { return fail(e); }
}

/** Kim/João: conferido → concluído. */
export async function approvePerfil(id: string): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  try {
    const supabase = await createClient();
    const p = await load(supabase, id);
    if (!p || p.status !== 'revisao') return { ok: false, error: 'Esta demanda não está esperando conferência.' };
    if (!canConfer(u, p)) return { ok: false, error: 'Só a Kim e o João conferem.' };
    const now = new Date().toISOString();
    const { error } = await supabase.from('perfil_pedidos').update({ status: 'concluido', done_at: now, done_by: u.name, updated_at: now }).eq('id', id);
    if (error) throw error;
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Kim/João: pedir ajuste (volta para a pessoa, com recado). */
export async function sendBackPerfil(id: string, note: string): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  const back = (note ?? '').trim().slice(0, 2000);
  if (!back) return { ok: false, error: 'Explique o que precisa ajustar.' };
  try {
    const supabase = await createClient();
    const p = await load(supabase, id);
    if (!p || p.status !== 'revisao') return { ok: false, error: 'Esta demanda não está esperando conferência.' };
    if (!canConfer(u, p)) return { ok: false, error: 'Só a Kim e o João conferem.' };
    const { error } = await supabase.from('perfil_pedidos').update({ status: 'fazendo', back_note: back, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) throw error;
    const warning = await teamMail(supabase, p.profile_id, {
      tag: 'AJUSTE NO PERFIL',
      subject: `Ajuste pedido: ${perfilTitle(p)}`,
      lead: `${firstName(u.name)} conferiu ${perfilTitle(p)} e pediu um ajuste.`,
      extra: `Recado: ${back}`,
      button: 'Abrir minhas demandas', path: '/dashboard/demandas',
      foot: 'Ajuste e clique em Feito de novo.',
      key: `perfil-${p.id}-volta`,
    });
    refresh();
    return { ok: true, warning };
  } catch (e) { return fail(e); }
}

export async function cancelPerfil(id: string): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  try {
    const supabase = await createClient();
    const p = await load(supabase, id);
    if (!p) return { ok: false, error: 'Demanda não encontrada.' };
    if (!canConfer(u, p)) return { ok: false, error: 'Só quem pediu (ou a Kim e o João) cancela.' };
    const { error } = await supabase.from('perfil_pedidos').update({ status: 'cancelado', updated_at: new Date().toISOString() }).eq('id', id).in('status', ['fazendo', 'revisao']);
    if (error) throw error;
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}
