'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';
import { teamMail } from '@/lib/team-mail';
import { checkCarga } from '@/lib/carga-server';
import { dayLabel } from '@/lib/alteracoes';
import { firstName, todayYMD } from '@/lib/format';
import { writerName } from '@/lib/pedidos-roteiro';
import { planTitle, type Planejamento } from '@/lib/planejamento';
import { PLAN_SELECT } from '@/lib/planejamento-server';

type Result = { ok: true; warning?: string } | { ok: false; error: string };
type Supa = Awaited<ReturnType<typeof createClient>>;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const URL_OK = /^https?:\/\/\S+$/i;
/** O planejamento é uma apresentação no Canva (não Google Docs). */
const CANVA = /^https?:\/\/([\w-]+\.)*canva\.(com|link)\//i;

async function me() {
  const v = await currentViewer();
  if (!v) return null;
  // Kim e João abrem, cancelam e acompanham tudo
  return { ...v.real, reviewer: v.real.owner || v.real.sections.includes('alteracoes') };
}
type Me = NonNullable<Awaited<ReturnType<typeof me>>>;
/** A estrategista do planejamento, a Kim ou o João. */
const canMove = (u: Me, p: Pick<Planejamento, 'profile_id'>) => p.profile_id === u.id || u.reviewer;

function refresh() {
  revalidatePath('/dashboard/planejamento');
  revalidatePath('/dashboard', 'layout');
}
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e) });

async function load(supabase: Supa, id: string) {
  const { data } = await supabase.from('planejamentos').select(PLAN_SELECT).eq('id', id).maybeSingle();
  return data as Planejamento | null;
}
async function update(supabase: Supa, id: string, values: Record<string, unknown>) {
  const { error } = await supabase.from('planejamentos').update({ ...values, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}

/** Kim ou João: abre o planejamento de um cliente para a estrategista. */
export async function createPlan(input: { nome?: string; clientId: string; profileId: string; refMonth: string; due: string; briefing: string; urgente?: boolean }): Promise<Result> {
  const u = await me();
  if (!u?.reviewer) return { ok: false, error: 'Só a Kim e o João abrem planejamentos.' };
  if (!input.clientId) return { ok: false, error: 'Escolha o cliente.' };
  if (!input.profileId) return { ok: false, error: 'Escolha a estrategista.' };
  if (!MONTH.test(input.refMonth)) return { ok: false, error: 'Escolha o mês do planejamento.' };
  if (!YMD.test(input.due)) return { ok: false, error: 'Escolha o prazo.' };
  try {
    const supabase = await createClient();
    const { data: prof } = await supabase.from('profiles').select('name, nickname').eq('id', input.profileId).maybeSingle();
    if (!prof) return { ok: false, error: 'Pessoa não encontrada na equipe.' };
    const name = writerName(prof as { name: string; nickname: string | null });
    const cheio = await checkCarga(supabase, [{ profileId: input.profileId, due: input.due, name }], !!input.urgente);
    if (cheio) return { ok: false, error: cheio };
    const { data, error } = await supabase.from('planejamentos').insert({ nome: String(input.nome ?? '').trim().slice(0, 120), 
      client_id: input.clientId, profile_id: input.profileId, assignee_name: name, ref_month: input.refMonth,
      due_date: input.due, briefing: input.briefing.trim().slice(0, 4000), created_by: u.id, created_by_name: u.name,
    }).select(PLAN_SELECT).single();
    if (error) throw error;
    const p = data as Planejamento;
    const warning = await teamMail(supabase, p.profile_id, {
      tag: 'PLANEJAMENTO ESTRATÉGICO',
      subject: `Planejamento para fazer: ${p.clients?.name ?? 'cliente'} · prazo ${dayLabel(input.due)}`,
      lead: `${firstName(u.name)} pediu o ${planTitle(p).toLowerCase()} de ${p.clients?.name ?? 'um cliente'} para você. Prazo: ${dayLabel(input.due, true)}.`,
      extra: p.briefing ? `Briefing: ${p.briefing}` : '',
      button: 'Abrir Demandas', path: '/dashboard/demandas',
      foot: 'Quando terminar, cole o link no Aprova e marque a apresentação com o cliente.',
      key: `plan-${p.id}-nova`, due: input.due,
    });
    refresh();
    return { ok: true, warning };
  } catch (e) { return fail(e); }
}

/** Estrategista entrega (link). Depois vem a apresentação ao cliente. */
export async function deliverPlan(id: string, docUrl: string): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  const doc = (docUrl ?? '').trim();
  if (!URL_OK.test(doc)) return { ok: false, error: 'Cole o link do planejamento (começa com https://).' };
  if (!CANVA.test(doc)) return { ok: false, error: 'O planejamento é uma apresentação no Canva. Cole o link do Canva (Google Docs não vale).' };
  try {
    const supabase = await createClient();
    const p = await load(supabase, id);
    if (!p || p.status !== 'fazendo') return { ok: false, error: 'Este planejamento não está mais a fazer.' };
    if (!canMove(u, p)) return { ok: false, error: 'Este planejamento é de outra pessoa.' };
    await update(supabase, id, { status: 'entregue', doc_url: doc, delivered_at: new Date().toISOString() });
    // avisa quem pediu (se não foi a própria pessoa)
    const warning = p.created_by && p.created_by !== u.id ? await teamMail(supabase, p.created_by, {
      tag: 'PLANEJAMENTO ENTREGUE',
      subject: `Planejamento entregue: ${p.clients?.name ?? 'cliente'} (${p.assignee_name || 'equipe'})`,
      lead: `${p.assignee_name || 'A estrategista'} entregou o ${planTitle(p).toLowerCase()} de ${p.clients?.name ?? 'cliente'}. Agora falta apresentar ao cliente.`,
      extra: `Planejamento: ${doc}`,
      button: 'Ver no Aprova', path: '/dashboard/demandas?aba=pedi',
      foot: 'A estrategista marca a reunião ou manda o PDF pelo WhatsApp.',
      key: `plan-${p.id}-entregue`,
    }) : undefined;
    refresh();
    return { ok: true, warning };
  } catch (e) { return fail(e); }
}

/** Reunião marcada com o cliente para apresentar. */
export async function setMeeting(id: string, date: string): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  if (!YMD.test(date)) return { ok: false, error: 'Escolha o dia da reunião.' };
  try {
    const supabase = await createClient();
    const p = await load(supabase, id);
    if (!p || p.status !== 'entregue') return { ok: false, error: 'Este planejamento não está esperando apresentação.' };
    if (!canMove(u, p)) return { ok: false, error: 'Este planejamento é de outra pessoa.' };
    await update(supabase, id, { apresentacao: 'reuniao', meeting_date: date, whatsapp_date: null });
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/**
 * PDF pelo WhatsApp: guarda o PDF e, se `sent`, já conclui; senão, fica agendado para `date`.
 */
export async function setWhatsapp(input: { id: string; pdfUrl: string; pdfPath: string; sent: boolean; date: string | null }): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  if (!URL_OK.test(input.pdfUrl ?? '')) return { ok: false, error: 'Anexe o PDF do planejamento.' };
  if (!input.sent && !(input.date && YMD.test(input.date))) return { ok: false, error: 'Escolha o dia em que vai mandar.' };
  try {
    const supabase = await createClient();
    const p = await load(supabase, input.id);
    if (!p || p.status !== 'entregue') return { ok: false, error: 'Este planejamento não está esperando apresentação.' };
    if (!canMove(u, p)) return { ok: false, error: 'Este planejamento é de outra pessoa.' };
    const now = new Date().toISOString();
    await update(supabase, input.id, {
      apresentacao: 'whatsapp', pdf_url: input.pdfUrl, pdf_path: (input.pdfPath ?? '').slice(0, 500), meeting_date: null,
      ...(input.sent ? { whatsapp_date: todayYMD(), status: 'concluido', done_at: now, done_by: u.name } : { whatsapp_date: input.date }),
    });
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** "Apresentei" / "Mandei": concluído. */
export async function concludePlan(id: string): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  try {
    const supabase = await createClient();
    const p = await load(supabase, id);
    if (!p || p.status !== 'entregue') return { ok: false, error: 'Este planejamento não está esperando apresentação.' };
    if (!canMove(u, p)) return { ok: false, error: 'Este planejamento é de outra pessoa.' };
    if (!p.apresentacao) return { ok: false, error: 'Marque a reunião ou mande o PDF pelo WhatsApp antes.' };
    const now = new Date().toISOString();
    await update(supabase, id, { status: 'concluido', done_at: now, done_by: u.name });
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Mudar a forma de apresentar (volta para escolher reunião ou WhatsApp). */
export async function resetApresentacao(id: string): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  try {
    const supabase = await createClient();
    const p = await load(supabase, id);
    if (!p || p.status !== 'entregue') return { ok: false, error: 'Este planejamento não está esperando apresentação.' };
    if (!canMove(u, p)) return { ok: false, error: 'Este planejamento é de outra pessoa.' };
    await update(supabase, id, { apresentacao: '', meeting_date: null, whatsapp_date: null });
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function cancelPlan(id: string): Promise<Result> {
  const u = await me();
  if (!u?.reviewer) return { ok: false, error: 'Só a Kim e o João cancelam.' };
  try {
    const supabase = await createClient();
    const { error } = await supabase.from('planejamentos').update({ status: 'cancelado', updated_at: new Date().toISOString() }).eq('id', id).in('status', ['fazendo', 'entregue']);
    if (error) throw error;
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/**
 * Devolver para a estrategista refazer (ex.: entregou em Google Docs e não no Canva).
 * Volta para "a fazer" com o novo prazo, o recado entra no briefing e o aviso de marcar a reunião é retirado.
 */
export async function devolverPlan(input: { id: string; motivo: string; due: string }): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  const motivo = (input.motivo ?? '').trim();
  if (!motivo) return { ok: false, error: 'Escreva o que precisa ajustar.' };
  if (!YMD.test(input.due ?? '')) return { ok: false, error: 'Escolha o novo prazo.' };
  try {
    const supabase = await createClient();
    const p = await load(supabase, input.id);
    if (!p || p.status !== 'entregue') return { ok: false, error: 'Este planejamento não está entregue.' };
    if (!(u.reviewer || p.created_by === u.id)) return { ok: false, error: 'Só quem pediu (ou a Kim e o João) devolve.' };
    const [y, m, d] = todayYMD().split('-');
    const recado = `🔁 Voltou para ajuste (${u.name}, ${d}/${m}/${y}): ${motivo}`;
    await update(supabase, input.id, {
      status: 'fazendo', due_date: input.due, delivered_at: null, apresentacao: '', meeting_date: null, whatsapp_date: null,
      briefing: [recado, (p.briefing ?? '').trim()].filter(Boolean).join('\n\n'),
    });
    // o aviso "marque a reunião" (e a cobrança, se já tinha virado demanda) sai: ainda não tem o que apresentar
    await supabase.from('radar').delete().eq('ref', `plan:${p.id}`).eq('status', 'aberto');
    await supabase.from('tarefas').update({ status: 'cancelado', updated_at: new Date().toISOString() })
      .eq('planejamento_id', p.id).eq('acao', 'marcar_reuniao').eq('status', 'fazendo');
    const warning = p.profile_id && p.profile_id !== u.id ? await teamMail(supabase, p.profile_id, {
      tag: 'PLANEJAMENTO VOLTOU',
      subject: `Planejamento de ${p.clients?.name ?? 'cliente'} voltou para ajuste`,
      lead: `${u.name} devolveu o ${planTitle(p).toLowerCase()} de ${p.clients?.name ?? 'cliente'}. O que ajustar: ${motivo}`,
      extra: `Novo prazo: ${dayLabel(input.due)}.`,
      button: 'Abrir no Aprova', path: '/dashboard/demandas',
      foot: 'Quando terminar, entregue de novo com o link do Canva.',
      key: `plan-${p.id}-volta-${Date.now()}`,
    }) : undefined;
    refresh();
    return { ok: true, warning };
  } catch (e) { return fail(e); }
}
