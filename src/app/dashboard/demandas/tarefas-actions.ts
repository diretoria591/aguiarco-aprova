'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';
import { teamMail } from '@/lib/team-mail';
import { diasUteis } from '@/lib/rotinas';
import { todayYMD } from '@/lib/format';

type Supa = Awaited<ReturnType<typeof createClient>>;
const URL_OK = /^https?:\/\/\S+$/i;

type Result = { ok: true } | { ok: false; error: string };

/**
 * Quem faz (ou Kim e João) marca a tarefa como feita. `nota` registra como terminou (ex.: "Sem vídeos novos").
 * `link`: o que foi entregue (ex.: o documento dos sazonais). Os sazonais entregues seguem para a Renata direcionar a edição.
 */
export async function concluirTarefa(id: string, feita = true, nota = '', link = ''): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  const l = link.trim();
  if (l && !URL_OK.test(l)) return { ok: false, error: 'O link precisa começar com https://.' };
  const supabase = await createClient();
  const { data: t } = await supabase.from('tarefas').select('profile_id, status, rotina_id, rotinas(tipo, client_ids)').eq('id', id).maybeSingle();
  if (!t) return { ok: false, error: 'Tarefa não encontrada.' };
  const reviewer = v.real.owner || v.real.sections.includes('alteracoes');
  if (t.profile_id !== v.real.id && !reviewer) return { ok: false, error: 'Só quem faz a tarefa marca como feita.' };
  const { error } = await supabase.from('tarefas').update(feita
    ? { status: 'concluido', delivered_at: new Date().toISOString(), updated_at: new Date().toISOString(), nota: nota.slice(0, 200), ...(l ? { link: l.slice(0, 1000) } : {}) }
    : { status: 'fazendo', delivered_at: null, updated_at: new Date().toISOString(), nota: '' }).eq('id', id);
  if (error) return { ok: false, error: error.message };
  const rot = (Array.isArray(t.rotinas) ? t.rotinas[0] : t.rotinas) as { tipo: string; client_ids: string[] | null } | null;
  if (feita && !nota && t.status === 'fazendo' && rot?.tipo === 'sazonais') {
    await paraRenata(supabase, { de: v.real, clientIds: rot.client_ids ?? [], link: l }).catch(() => null);
  }
  revalidatePath('/dashboard', 'layout');
  return { ok: true };
}

/** Sazonais entregues pela Duda → demanda para quem confere os vídeos do cliente no Drive (Renata) direcionar a edição. */
async function paraRenata(supabase: Supa, o: { de: { id: string; name: string }; clientIds: string[]; link: string }) {
  if (!o.clientIds.length) return;
  // quem direciona a edição desses clientes: a pessoa da rotina de vídeos do Drive (Renata), mesmo com a rotina dela desligada
  const { data: rs } = await supabase.from('rotinas').select('profile_id, client_ids').eq('tipo', 'drive');
  const drive = ((rs ?? []) as { profile_id: string; client_ids: string[] | null }[]).find((r) => (r.client_ids ?? []).some((c) => o.clientIds.includes(c)));
  if (!drive) return;
  const [{ data: p }, { data: c }] = await Promise.all([
    supabase.from('profiles').select('name, nickname').eq('id', drive.profile_id).maybeSingle(),
    supabase.from('clients').select('id, name').in('id', o.clientIds).order('name'),
  ]);
  const pessoa = (p as { name: string; nickname: string | null } | null);
  const cs = (c ?? []) as { id: string; name: string }[];
  // um só cliente: a demanda fica dele; mais de um (Hi Beleza e Hi Saúde): os nomes juntos
  const cliente = cs.length ? { id: cs.length === 1 ? cs[0].id : (null as unknown as string), name: cs.map((x) => x.name).join(' e ') } : null;
  const hoje = todayYMD();
  const due = diasUteis(hoje, 1);
  const titulo = `Direcionar a edição dos sazonais · ${cliente?.name ?? 'cliente'}`;
  const { data: nova, error } = await supabase.from('tarefas').insert({
    profile_id: drive.profile_id, assignee_name: pessoa?.name ?? '', client_id: cliente?.id || null, due_date: due, status: 'fazendo', origem: 'manual',
    titulo, acao: 'direcionar_edicao', link: o.link,
    created_by: o.de.id, created_by_name: o.de.name,
    descricao: [
      `Oi, ${pessoa?.nickname || pessoa?.name || 'tudo bem'}! ${o.de.name} terminou o levantamento dos conteúdos sazonais de ${cliente?.name ?? 'o cliente'} que ainda não foram publicados, com as legendas.`,
      o.link ? `Documento: ${o.link}` : 'O link do documento não veio: veja na conversa da demanda dos sazonais ou peça para ela.',
      'O que fazer:\n1. Abra o documento e escolha o que vai para edição.\n2. Para cada vídeo, clique em "Pedir vídeo para a Letícia" ou "Pedir edição para a Brenda" (o cliente e o link já vêm preenchidos; ajuste o link para o vídeo bruto).\n3. Quando o vídeo editado chegar, ele volta para você: confira e clique em "Enviar para o cliente aprovar", com a data e a legenda do documento.',
      'Quando terminar de direcionar tudo, clique em Feito.',
    ].join('\n\n'),
  }).select('id').single();
  if (error || !nova) return;
  await teamMail(supabase, drive.profile_id, {
    tag: 'SAZONAIS PARA EDITAR', subject: titulo,
    lead: `${o.de.name} entregou os conteúdos sazonais de ${cliente?.name ?? 'o cliente'}. Escolha quem edita cada vídeo (Letícia ou Brenda).`,
    button: 'Abrir a demanda', path: `/dashboard/demandas?aba=fazer&abrir=tarefa:${nova.id}`,
    foot: 'Quando o vídeo editado chegar, ele volta para você enviar para o cliente aprovar pelo Aprova.', key: `sazonais-renata-${nova.id}`,
  }).catch(() => null);
}

/** Material enviado para o cliente aprovar a partir de uma tarefa: conclui a tarefa e liga o post ao pedido de edição. */
export async function tarefaEnviadaCliente(id: string, postId: string): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  const supabase = await createClient();
  const { data: t } = await supabase.from('tarefas').select('profile_id, editora_pedido_id').eq('id', id).maybeSingle();
  if (!t) return { ok: false, error: 'Tarefa não encontrada.' };
  const reviewer = v.real.owner || v.real.sections.includes('alteracoes');
  if (t.profile_id !== v.real.id && !reviewer) return { ok: false, error: 'Só quem faz a tarefa envia.' };
  const now = new Date().toISOString();
  const { error } = await supabase.from('tarefas').update({ status: 'concluido', delivered_at: now, updated_at: now, nota: 'Enviado para o cliente' }).eq('id', id);
  if (error) return { ok: false, error: error.message };
  if (t.editora_pedido_id) await supabase.from('editora_pedidos').update({ post_id: postId, updated_at: now }).eq('id', t.editora_pedido_id);
  revalidatePath('/dashboard', 'layout');
  return { ok: true };
}
