'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';
import { teamMail } from '@/lib/team-mail';
import { diasUteis } from '@/lib/rotinas';
import { todayYMD } from '@/lib/format';
import { envioDireto } from '@/lib/envio-direto';

type Supa = Awaited<ReturnType<typeof createClient>>;
const URL_OK = /^https?:\/\/\S+$/i;

type Result = { ok: true } | { ok: false; error: string };

/**
 * Quem faz (ou Kim e João) marca a tarefa como feita. `nota` registra como terminou (ex.: "Sem vídeos novos").
 * `link`: o que foi entregue (ex.: o documento dos sazonais). Os sazonais entregues seguem para a Renata direcionar a edição.
 */
export async function concluirTarefa(id: string, feita = true, nota = '', link = '', resultado = ''): Promise<Result & { enviarCliente?: string }> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  const l = link.trim();
  if (l && !URL_OK.test(l)) return { ok: false, error: 'O link precisa começar com https://.' };
  const supabase = await createClient();
  const { data: t } = await supabase.from('tarefas').select('profile_id, status, rotina_id, client_id, rotinas(tipo, client_ids)').eq('id', id).maybeSingle();
  if (!t) return { ok: false, error: 'Tarefa não encontrada.' };
  const reviewer = v.real.owner || v.real.sections.includes('alteracoes');
  if (t.profile_id !== v.real.id && !reviewer) return { ok: false, error: 'Só quem faz a tarefa marca como feita.' };
  const { error } = await supabase.from('tarefas').update(feita
    ? { status: 'concluido', delivered_at: new Date().toISOString(), updated_at: new Date().toISOString(), nota: nota.slice(0, 200), resultado: resultado.trim().slice(0, 2000), ...(l ? { link: l.slice(0, 1000) } : {}) }
    : { status: 'fazendo', delivered_at: null, updated_at: new Date().toISOString(), nota: '' }).eq('id', id);
  if (error) return { ok: false, error: error.message };
  const rot = (Array.isArray(t.rotinas) ? t.rotinas[0] : t.rotinas) as { tipo: string; client_ids: string[] | null } | null;
  if (feita && !nota && t.status === 'fazendo' && rot?.tipo === 'sazonais') {
    await paraRenata(supabase, { de: v.real, clientIds: rot.client_ids ?? [], link: l }).catch(() => null);
  }
  revalidatePath('/dashboard', 'layout');
  // cliente em que quem faz envia direto: lembrar de enviar (rotinas têm a mensagem própria)
  return { ok: true, enviarCliente: feita && !nota && !t.rotina_id ? await envioDireto(supabase, t.client_id as string | null) : undefined };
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
    foot: 'Quando o vídeo editado chegar, ele volta para você enviar para o cliente aprovar pelo Aprova.', key: `sazonais-renata-${nova.id}`, due,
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

const TITULO_VIDEO = (t: string) => t.replace(/^Enviar para o cliente aprovar · /, '');

/** Liga (ou troca) o cliente do Aprova de uma tarefa (ex.: vídeo da Letícia que veio sem cliente). */
export async function ligarClienteTarefa(id: string, clientId: string): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  const supabase = await createClient();
  const { data: t } = await supabase.from('tarefas').select('profile_id, editora_pedido_id').eq('id', id).maybeSingle();
  if (!t) return { ok: false, error: 'Tarefa não encontrada.' };
  const reviewer = v.real.owner || v.real.sections.includes('alteracoes');
  if (t.profile_id !== v.real.id && !reviewer) return { ok: false, error: 'Só quem faz a tarefa muda o cliente.' };
  const { error } = await supabase.from('tarefas').update({ client_id: clientId || null, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) return { ok: false, error: error.message };
  if (t.editora_pedido_id && clientId) await supabase.from('editora_pedidos').update({ client_id: clientId }).eq('id', t.editora_pedido_id);
  revalidatePath('/dashboard', 'layout');
  return { ok: true };
}

/** Kim passa o vídeo para uma social (Duda/Carol) fazer a legenda e escolher a capa; depois volta para ela. */
export async function passarLegendaCapa(id: string, profileId: string, prazo: string, obs: string): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(prazo)) return { ok: false, error: 'Escolha o prazo.' };
  const supabase = await createClient();
  const { data: t } = await supabase.from('tarefas').select('id, profile_id, titulo, client_id, link, acao, editora_pedido_id, clients(name)').eq('id', id).maybeSingle();
  if (!t || t.acao !== 'enviar_cliente') return { ok: false, error: 'Tarefa não encontrada.' };
  const reviewer = v.real.owner || v.real.sections.includes('alteracoes');
  if (t.profile_id !== v.real.id && !reviewer) return { ok: false, error: 'Só quem faz a tarefa passa adiante.' };
  const { data: p } = await supabase.from('profiles').select('id, name, nickname').eq('id', profileId).maybeSingle();
  const pessoa = p as { id: string; name: string; nickname: string | null } | null;
  if (!pessoa) return { ok: false, error: 'Escolha quem faz.' };
  // um pedido aberto por vez
  await supabase.from('tarefas').update({ status: 'cancelado', updated_at: new Date().toISOString() }).eq('parent_id', id).eq('status', 'fazendo');
  const cli = (Array.isArray(t.clients) ? t.clients[0] : t.clients) as { name: string } | null;
  const video = TITULO_VIDEO(t.titulo);
  const titulo = `Legenda e capa · ${video}`.slice(0, 200);
  const o = obs.trim().slice(0, 2000);
  // material bruto que foi para a Letícia: a social usa para escolher a capa, se precisar
  const { data: ped } = t.editora_pedido_id ? await supabase.from('editora_pedidos').select('material_link').eq('id', t.editora_pedido_id).maybeSingle() : { data: null };
  const bruto = ((ped as { material_link: string | null } | null)?.material_link ?? '').trim().slice(0, 2000);
  const { data: nova, error } = await supabase.from('tarefas').insert({
    profile_id: pessoa.id, assignee_name: pessoa.name, client_id: t.client_id, due_date: prazo, status: 'fazendo', origem: 'manual',
    titulo, acao: 'legenda_capa', link: t.link, material_url: bruto || null, parent_id: id, created_by: v.real.id, created_by_name: v.real.name,
    descricao: [
      `Vídeo editado${cli ? ` de ${cli.name}` : ''} pronto: escreva a legenda e escolha a capa.`,
      o ? `Observação: ${o}` : '',
      `Quando terminar, preencha a legenda, suba a capa e clique em "Entregar para ${v.real.name.split(' ')[0]}". Volta para ela enviar ao cliente aprovar.`,
    ].filter(Boolean).join('\n\n'),
  }).select('id').single();
  if (error || !nova) return { ok: false, error: error?.message ?? 'Não deu para criar.' };
  await teamMail(supabase, pessoa.id, {
    tag: 'LEGENDA E CAPA', subject: titulo,
    lead: `${v.real.name.split(' ')[0]} pediu a legenda e a capa do vídeo "${video}"${cli ? ` (${cli.name})` : ''}.`,
    extra: o || undefined,
    button: 'Abrir a demanda', path: `/dashboard/demandas?aba=fazer&abrir=tarefa:${nova.id}`,
    foot: 'Quando você entregar, volta para ela enviar ao cliente aprovar.', key: `legenda-capa-${nova.id}`, due: prazo,
  }).catch(() => null);
  revalidatePath('/dashboard', 'layout');
  return { ok: true };
}

/** A social entrega a legenda e a capa: a tarefa dela fecha e tudo volta para quem vai enviar ao cliente. */
export async function entregarLegendaCapa(id: string, legenda: string, capaUrl: string): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  const l = legenda.trim();
  const c = capaUrl.trim();
  if (!l) return { ok: false, error: 'Escreva a legenda.' };
  if (c && !URL_OK.test(c)) return { ok: false, error: 'O link da capa precisa começar com https://.' };
  const supabase = await createClient();
  const { data: t } = await supabase.from('tarefas').select('id, profile_id, parent_id, titulo, acao, status').eq('id', id).maybeSingle();
  if (!t || t.acao !== 'legenda_capa') return { ok: false, error: 'Tarefa não encontrada.' };
  const reviewer = v.real.owner || v.real.sections.includes('alteracoes');
  if (t.profile_id !== v.real.id && !reviewer) return { ok: false, error: 'Só quem faz a tarefa entrega.' };
  const now = new Date().toISOString();
  const campos = { legenda: l.slice(0, 5000), capa_url: c ? c.slice(0, 1000) : null };
  const { error } = await supabase.from('tarefas').update({ ...campos, status: 'concluido', delivered_at: now, updated_at: now, nota: 'Legenda e capa entregues' }).eq('id', id);
  if (error) return { ok: false, error: error.message };
  if (t.parent_id) {
    // a demanda de enviar ao cliente volta a ficar aberta (se alguém fechou antes, sem ter enviado), com prazo hoje
    const { data: atual } = await supabase.from('tarefas').select('status, nota').eq('id', t.parent_id).maybeSingle();
    const reabrir = !!atual && atual.status !== 'fazendo' && atual.nota !== 'Enviado para o cliente';
    const { data: pai } = await supabase.from('tarefas').update({ ...campos, updated_at: now, ...(reabrir ? { status: 'fazendo', delivered_at: null, due_date: todayYMD() } : {}) })
      .eq('id', t.parent_id).select('id, profile_id, titulo').maybeSingle();
    if (pai) {
      await teamMail(supabase, pai.profile_id, {
        tag: 'LEGENDA E CAPA PRONTAS', subject: `Legenda e capa prontas · ${TITULO_VIDEO(pai.titulo)}`,
        lead: `${v.real.name.split(' ')[0]} entregou a legenda${c ? ' e a capa' : ''} do vídeo "${TITULO_VIDEO(pai.titulo)}". Já dá para enviar ao cliente aprovar: vem tudo preenchido.`,
        button: 'Enviar para o cliente', path: `/dashboard/demandas?aba=fazer&abrir=tarefa:${pai.id}`,
        foot: 'Confira a legenda e a capa antes de enviar.', key: `legenda-capa-pronta-${id}`,
      }).catch(() => null);
    }
  }
  revalidatePath('/dashboard', 'layout');
  return { ok: true };
}

/**
 * Kim e João: a tarefa concluída volta para quem fez, com o recado do ajuste (vai para o bate-papo da tarefa
 * e por e-mail na hora). `due`: novo prazo (opcional; sem ele, mantém o prazo, ou hoje se já passou).
 */
export async function devolverTarefa(id: string, recado: string, due = ''): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  if (!(v.real.owner || v.real.sections.includes('alteracoes'))) return { ok: false, error: 'Só a Kim e o João devolvem uma tarefa.' };
  const texto = recado.trim().slice(0, 3000);
  if (!texto) return { ok: false, error: 'Escreva o que precisa ajustar.' };
  const supabase = await createClient();
  const { data: t } = await supabase.from('tarefas').select('id, titulo, status, profile_id, due_date, created_by').eq('id', id).maybeSingle();
  if (!t) return { ok: false, error: 'Tarefa não encontrada.' };
  if (!t.profile_id) return { ok: false, error: 'Essa tarefa não tem quem faz.' };
  const hoje = todayYMD();
  const prazo = /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : t.due_date && t.due_date >= hoje ? t.due_date : hoje;
  const { error } = await supabase.from('tarefas').update({ status: 'fazendo', delivered_at: null, nota: '', due_date: prazo, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) return { ok: false, error: error.message };
  await supabase.from('demanda_comentarios').insert({
    kind: 'tarefa', ref_id: id, author_id: v.real.id, author_name: v.real.name, body: `Voltei para ajuste:\n${texto}`,
    creator_id: t.created_by ?? v.real.id, assignee_ids: [t.profile_id], to_creator: false, read_by: [v.real.id],
  });
  const warning = await teamMail(supabase, t.profile_id, {
    tag: 'AJUSTE NA TAREFA', subject: `Ajuste pedido: ${t.titulo}`,
    lead: `${v.real.name.split(' ')[0]} conferiu "${t.titulo}" e pediu um ajuste. Prazo: ${prazo.split('-').reverse().slice(0, 2).join('/')}.`,
    extra: `Recado: ${texto}`, button: 'Abrir a tarefa', path: `/dashboard/demandas?aba=fazer&abrir=tarefa:${id}&conversa=tarefa:${id}`,
    foot: 'Quando ajustar, clique em Feito de novo.', key: `tarefa-volta-${id}`,
  }).catch(() => undefined);
  revalidatePath('/dashboard', 'layout');
  return warning ? { ok: false, error: `Voltou para ajuste, mas ${warning}` } : { ok: true };
}

/** "Mostrar para o cliente": a tarefa aparece no "Em andamento" da área de aprovação (com o prazo + 3 dias úteis). */
export async function mostrarClienteTarefa(id: string, mostrar: boolean): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  const supabase = await createClient();
  const { data: t } = await supabase.from('tarefas').select('profile_id, created_by, client_id').eq('id', id).maybeSingle();
  if (!t) return { ok: false, error: 'Tarefa não encontrada.' };
  if (!t.client_id) return { ok: false, error: 'Ligue a tarefa a um cliente primeiro.' };
  const reviewer = v.real.owner || v.real.sections.includes('alteracoes');
  if (t.profile_id !== v.real.id && t.created_by !== v.real.id && !reviewer) return { ok: false, error: 'Só quem faz ou quem pediu a tarefa muda isso.' };
  const { error } = await supabase.from('tarefas').update({ mostrar_cliente: mostrar, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) return { ok: false, error: error.message };
  revalidatePath('/dashboard', 'layout');
  return { ok: true };
}
