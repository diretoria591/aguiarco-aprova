'use server';

import { todayYMD } from '@/lib/format';
import { revalidatePath } from 'next/cache';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';
import { syncReunioes } from '@/lib/reunioes-server';
import { chaveNome } from '@/lib/reunioes';
import { teamMail } from '@/lib/team-mail';
import { checkCarga } from '@/lib/carga-server';

type Result = { ok: true; info?: string } | { ok: false; error: string };
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e) });

/** Kim e João revisam tudo; quem teve a reunião lida no próprio Gmail revisa as sugestões dela. */
async function revisor(rascunhoId: string) {
  const v = await currentViewer();
  if (!v) return null;
  if (v.real.owner || v.real.sections.includes('alteracoes')) return v.real;
  const supabase = await createClient();
  const { data } = await supabase.from('reuniao_rascunhos').select('reuniao_notas(lido_por)').eq('id', rascunhoId).maybeSingle();
  const n = data?.reuniao_notas as { lido_por: string | null } | { lido_por: string | null }[] | null | undefined;
  const nota = Array.isArray(n) ? n[0] : n;
  return nota?.lido_por === v.real.id ? v.real : null;
}
const NAO = 'Só a Kim, o João ou quem teve a reunião revisam estas sugestões.';
const refresh = () => { revalidatePath('/dashboard/reunioes'); revalidatePath('/dashboard', 'layout'); };

/** Aprova o rascunho: vira uma Tarefa para a pessoa escolhida. "lembrar" guarda o nome do Google → pessoa. */
export async function aprovarRascunho(input: { id: string; titulo: string; descricao: string; profileId: string; clientId: string; due: string; lembrar: boolean; urgente?: boolean }): Promise<Result> {
  const u = await revisor(input.id);
  if (!u) return { ok: false, error: NAO };
  if (!input.titulo.trim()) return { ok: false, error: 'Escreva o título.' };
  if (!input.profileId) return { ok: false, error: 'Escolha quem faz.' };
  if (input.due && !YMD.test(input.due)) return { ok: false, error: 'Confira o prazo.' };
  try {
    const supabase = await createClient();
    const { data: r } = await supabase.from('reuniao_rascunhos').select('id, status, nome_google, reuniao_notas(titulo)').eq('id', input.id).maybeSingle();
    if (!r) return { ok: false, error: 'Rascunho não encontrado.' };
    if (r.status !== 'pendente') return { ok: false, error: 'Este rascunho já foi revisado.' };
    const { data: p } = await supabase.from('profiles').select('id, name').eq('id', input.profileId).maybeSingle();
    if (!p) return { ok: false, error: 'Pessoa não encontrada.' };
    if (input.due) {
      const cheio = await checkCarga(supabase, [{ profileId: p.id, due: input.due, name: p.name.split(' ')[0] }], !!input.urgente);
      if (cheio) return { ok: false, error: cheio };
    }
    const reuniao = (Array.isArray(r.reuniao_notas) ? r.reuniao_notas[0] : r.reuniao_notas) as { titulo: string } | null;
    const { data: t, error } = await supabase.from('tarefas').insert({
      titulo: input.titulo.trim().slice(0, 200),
      descricao: [input.descricao.trim().slice(0, 3500), reuniao?.titulo ? `Da reunião “${reuniao.titulo}”.` : ''].filter(Boolean).join('\n\n'),
      client_id: input.clientId || null, profile_id: p.id, assignee_name: p.name, due_date: input.due || null,
      origem: 'reuniao', created_by: u.id, created_by_name: u.name,
    }).select('id').single();
    if (error) throw error;
    await supabase.from('reuniao_rascunhos').update({ status: 'aprovado', tarefa_id: t.id, profile_id: p.id, revisado_por: u.name, revisado_em: new Date().toISOString() }).eq('id', input.id);
    if (input.lembrar && r.nome_google) await supabase.from('reuniao_apelidos').upsert({ nome: chaveNome(r.nome_google), profile_id: p.id });
    // aviso por e-mail para quem vai fazer
    const prazo = input.due ? ` Prazo: ${input.due.split('-').reverse().join('/')}.` : '';
    const warn = p.id !== u.id ? await teamMail(supabase, p.id, {
      tag: 'TAREFA NOVA', subject: `Tarefa: ${input.titulo.trim().slice(0, 120)}`,
      lead: `${u.name} te passou uma tarefa${reuniao?.titulo ? ` da reunião “${reuniao.titulo}”` : ''}: ${input.titulo.trim()}.${prazo}`,
      extra: input.descricao.trim().slice(0, 800), button: 'Abrir a tarefa', path: `/dashboard/demandas?aba=fazer&abrir=tarefa:${t.id}`,
      foot: 'Quando terminar, marque como Feito na própria tarefa.', key: `tarefa:${t.id}`, due: input.due || null,
    }).catch(() => null) : null;
    refresh();
    return { ok: true, info: typeof warn === 'string' ? warn : undefined };
  } catch (e) { return fail(e); }
}

export async function descartarRascunho(id: string, concluido = false, quando = ''): Promise<Result> {
  const u = await revisor(id);
  if (!u) return { ok: false, error: NAO };
  const supabase = await createClient();
  // concluído: já foi feito, sai da lista sem virar tarefa
  const { error } = await supabase.from('reuniao_rascunhos').update({ status: concluido ? 'concluido' : 'descartado', revisado_por: u.name, revisado_em: new Date().toISOString(),
    ...(concluido ? { concluido_em: /^\d{4}-\d{2}-\d{2}$/.test(quando) ? quando : todayYMD() } : {}) }).eq('id', id).eq('status', 'pendente');
  if (error) return fail(error);
  refresh();
  return { ok: true };
}

/** Desfaz o descarte (volta para revisar). */
export async function voltarRascunho(id: string): Promise<Result> {
  const u = await revisor(id);
  if (!u) return { ok: false, error: NAO };
  const supabase = await createClient();
  const { error } = await supabase.from('reuniao_rascunhos').update({ status: 'pendente', revisado_por: '', revisado_em: null, concluido_em: null }).eq('id', id).in('status', ['descartado', 'concluido']);
  if (error) return fail(error);
  refresh();
  return { ok: true };
}

/** Lê o Gmail da pessoa agora (sem esperar os 10 minutos). */
export async function lerAgora(): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  const admin = createAdminClient();
  if (!admin) return { ok: false, error: 'Servidor sem a chave do Supabase.' };
  const out = await syncReunioes(admin, v.real.id).catch((e) => [{ error: String(e) }]);
  const r = out[0] as { novas?: number; error?: string } | undefined;
  refresh();
  if (!r) return { ok: false, error: 'Conecte o seu Gmail primeiro.' };
  if (r.error) return { ok: false, error: `Não deu para ler o Gmail: ${r.error}` };
  return { ok: true, info: r.novas ? `${r.novas} reunião(ões) nova(s).` : 'Nenhuma reunião nova.' };
}

export async function desconectar(): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('reuniao_gmail_desconectar');
  if (error) return fail(error);
  refresh();
  return { ok: true };
}
