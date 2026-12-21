'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';
import { firstName, todayYMD } from '@/lib/format';
import { teamMail } from '@/lib/team-mail';

type Result = { ok: true } | { ok: false; error: string };
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e) });

/** Pedir edição de vídeo para a editora: Kim e João, ou quem tem uma demanda aberta de direcionar a edição (Renata, nos sazonais). */
export async function pedirEdicao(input: { editoraId: string; cliente: string; clientId?: string | null; titulo: string; briefing: string; material: string; prazo: string }): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  if (!(v.real.owner || v.real.sections.includes('alteracoes'))) {
    const sb = await createClient();
    const { count } = await sb.from('tarefas').select('id', { count: 'exact', head: true }).eq('profile_id', v.real.id).eq('acao', 'direcionar_edicao').eq('status', 'fazendo');
    if (!count) return { ok: false, error: 'Só a Kim e o João pedem edição.' };
  }
  const cliente = (input.cliente ?? '').trim().slice(0, 120);
  const material = (input.material ?? '').trim().slice(0, 1000);
  if (!cliente) return { ok: false, error: 'Escolha o cliente.' };
  if (!(input.titulo ?? '').trim()) return { ok: false, error: 'Dê um nome para o vídeo.' };
  if (material && !/^https?:\/\//i.test(material)) return { ok: false, error: 'O link do material começa com https://.' };
  if (!YMD.test(input.prazo ?? '')) return { ok: false, error: 'Escolha o prazo de entrega.' };
  try {
    const supabase = await createClient();
    // só o que a Kim pede vai direto: o resto (João, Renata) espera a Kim validar antes de chegar na editora
    const validar = !v.real.owner;
    const titulo = input.titulo.trim().slice(0, 200);
    const { data: ped, error } = await supabase.from('editora_pedidos').insert({
      editora_id: input.editoraId, cliente, client_id: input.clientId || null, titulo, briefing: (input.briefing ?? '').trim().slice(0, 4000),
      material_link: material, prazo: input.prazo, criado_por: v.real.id, criado_por_nome: v.real.name, ...(validar ? { status: 'validar' } : {}),
    }).select('id').single();
    if (error) throw error;
    if (validar) {
      const { data: dona } = await supabase.from('profiles').select('id, name').eq('owner', true).limit(1).maybeSingle();
      if (dona) await supabase.from('tarefas').insert({
        profile_id: dona.id, assignee_name: dona.name, titulo: `Validar edição · ${cliente} · ${titulo}`.slice(0, 200),
        descricao: `${v.real.name} pediu esta edição. Ela só vai para a editora depois que você validar.\n\nPrazo pedido: ${input.prazo.split('-').reverse().join('/')}${material ? `\nMaterial: ${material}` : ''}${input.briefing?.trim() ? `\n\n${input.briefing.trim().slice(0, 3000)}` : ''}`,
        due_date: todayYMD(), status: 'fazendo', origem: 'manual', client_id: input.clientId || null,
        created_by: v.real.id, created_by_name: v.real.name, acao: 'validar_edicao', link: material || null, editora_pedido_id: ped.id,
      });
    }
    revalidatePath('/dashboard/demandas');
    revalidatePath('/dashboard', 'layout');
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** A Kim validou: o pedido vai para a fila da editora (e a tarefa "Validar edição" conclui). */
export async function validarEdicao(id: string): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  if (!v.real.owner) return { ok: false, error: 'Só a Kim valida os pedidos de edição.' };
  try {
    const supabase = await createClient();
    const now = new Date().toISOString();
    const { data, error } = await supabase.from('editora_pedidos').update({ status: 'pedido', updated_at: now }).eq('id', String(id)).eq('status', 'validar').select('id');
    if (error) throw error;
    if (!data?.length) return { ok: false, error: 'Este pedido já foi validado.' };
    await supabase.from('tarefas').update({ status: 'concluido', delivered_at: now, updated_at: now }).eq('editora_pedido_id', id).eq('acao', 'validar_edicao').eq('status', 'fazendo');
    revalidatePath('/dashboard/demandas');
    revalidatePath('/dashboard', 'layout');
    return { ok: true };
  } catch (e) { return fail(e); }
}

/**
 * A Kim negou o pedido (ou passou para a Brenda fazer): o pedido sai sem ir para a editora,
 * a tarefa "Validar edição" fecha e quem pediu recebe o aviso com o motivo.
 */
export async function negarEdicao(id: string, motivo = '', passadoPara = ''): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  if (!v.real.owner) return { ok: false, error: 'Só a Kim valida os pedidos de edição.' };
  try {
    const supabase = await createClient();
    const { data: p } = await supabase.from('editora_pedidos').select('id, cliente, titulo, criado_por, status').eq('id', String(id)).maybeSingle();
    if (!p || p.status !== 'validar') return { ok: false, error: 'Este pedido não está mais esperando validação.' };
    const { error } = await supabase.from('editora_pedidos').delete().eq('id', p.id).eq('status', 'validar');
    if (error) throw error;
    const m = (motivo ?? '').trim().slice(0, 1000);
    const resultado = passadoPara ? `Passado para ${passadoPara} fazer a edição.` : `Negado${m ? `: ${m}` : '.'}`;
    const now = new Date().toISOString();
    await supabase.from('tarefas').update({ status: 'concluido', delivered_at: now, resultado, updated_at: now }).eq('editora_pedido_id', p.id).eq('acao', 'validar_edicao').eq('status', 'fazendo');
    if (p.criado_por && p.criado_por !== v.real.id) await teamMail(supabase, p.criado_por, {
      tag: 'PEDIDO DE EDIÇÃO', due: todayYMD(),
      subject: passadoPara ? `Edição de ${p.cliente} vai com ${firstName(passadoPara)}` : `Pedido de edição de ${p.cliente} não foi para a editora`,
      lead: passadoPara
        ? `${firstName(v.real.name)} passou o vídeo “${p.titulo}” (${p.cliente}) para ${firstName(passadoPara)} editar, em vez da editora.`
        : `${firstName(v.real.name)} não validou o pedido de edição “${p.titulo}” (${p.cliente}). Ele não foi para a editora.`,
      ...(m ? { extra: m } : {}),
      button: 'Abrir as demandas', path: '/dashboard/demandas?aba=pedi', foot: 'Se tiver dúvida, fale com a Kim.', key: `edicao-negada-${p.id}`,
    }).catch(() => undefined);
    revalidatePath('/dashboard/demandas');
    revalidatePath('/dashboard', 'layout');
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Apagar um pedido que ainda não foi entregue. */
export async function apagarPedidoEdicao(id: string): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  if (!(v.real.owner || v.real.sections.includes('alteracoes'))) return { ok: false, error: 'Só a Kim e o João mexem nos pedidos de edição.' };
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from('editora_pedidos').delete().eq('id', id).neq('status', 'entregue').select('id');
    if (error) throw error;
    if (!data?.length) return { ok: false, error: 'Este pedido já foi entregue e não pode ser apagado.' };
    await supabase.from('tarefas').update({ status: 'cancelado', updated_at: new Date().toISOString() }).eq('editora_pedido_id', id).eq('acao', 'validar_edicao').eq('status', 'fazendo');
    revalidatePath('/dashboard/demandas');
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Pedir alteração num vídeo já entregue: volta para a fila da editora com a tarja "Foi pedida alteração" (não conta como edição nova). */
export async function pedirAlteracaoEdicao(id: string, texto: string, prazo: string): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  const t = (texto ?? '').trim().slice(0, 4000);
  if (!t) return { ok: false, error: 'Escreva o que precisa alterar.' };
  if (!YMD.test(prazo ?? '')) return { ok: false, error: 'Escolha o prazo.' };
  try {
    const supabase = await createClient();
    // Kim, João (aba Alterações) ou quem recebeu este vídeo para conferir e enviar ao cliente
    if (!(v.real.owner || v.real.sections.includes('alteracoes'))) {
      const { data: minha } = await supabase.from('tarefas').select('id').eq('editora_pedido_id', String(id)).in('acao', ['enviar_cliente', 'validar_edicao'])
        .eq('status', 'fazendo').eq('profile_id', v.real.id).limit(1).maybeSingle();
      if (!minha) return { ok: false, error: 'Só a Kim, o João ou quem recebeu o vídeo para conferir pedem alteração.' };
    }
    const { data: p } = await supabase.from('editora_pedidos').select('id, status, alteracao_n').eq('id', String(id)).maybeSingle();
    if (!p) return { ok: false, error: 'Pedido não encontrado.' };
    if (p.status !== 'entregue') return { ok: false, error: 'Este vídeo ainda não foi entregue.' };
    const { error } = await supabase.from('editora_pedidos').update({
      status: 'pedido', entregue_em: null, prazo, alteracao_pedido: t, alteracao_em: new Date().toISOString(),
      alteracao_n: (p.alteracao_n ?? 0) + 1, alteracao_por: v.real.name, updated_at: new Date().toISOString(),
    }).eq('id', p.id);
    if (error) throw error;
    // o "Enviar para o cliente aprovar" deste vídeo sai: vem um novo quando ela reentregar
    await supabase.from('tarefas').update({ status: 'cancelado', updated_at: new Date().toISOString() }).eq('editora_pedido_id', p.id).eq('status', 'fazendo');
    revalidatePath('/dashboard/demandas');
    return { ok: true };
  } catch (e) { return fail(e); }
}

/**
 * Pedir alteração a partir da lista "Vídeos que a editora entregou" (Quadro).
 * Se o vídeo veio de um pedido, usa o pedido; se ela lançou a entrega sozinha, cria o pedido de alteração ligado a essa entrega
 * (ao reentregar, só troca o link da entrega: não conta como edição nova).
 */
export async function pedirAlteracaoVideo(entregaId: string, texto: string, prazo: string): Promise<Result> {
  const v = await currentViewer();
  if (!v) return { ok: false, error: 'Faça login de novo.' };
  if (!(v.real.owner || v.real.sections.includes('alteracoes'))) return { ok: false, error: 'Só a Kim e o João pedem alteração.' };
  const t = (texto ?? '').trim().slice(0, 4000);
  if (!t) return { ok: false, error: 'Escreva o que precisa alterar.' };
  if (!YMD.test(prazo ?? '')) return { ok: false, error: 'Escolha o prazo.' };
  try {
    const supabase = await createClient();
    const { data: ent } = await supabase.from('editora_entregas').select('id, editora_id, cliente, video, link, tipo').eq('id', String(entregaId)).maybeSingle();
    if (!ent) return { ok: false, error: 'Vídeo não encontrado.' };
    if (ent.tipo === 'captacao') return { ok: false, error: 'Captação não tem alteração de edição.' };
    const { data: ped } = await supabase.from('editora_pedidos').select('id, status').eq('entrega_id', ent.id).order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (ped) {
      if (ped.status !== 'entregue') return { ok: false, error: 'Este vídeo já está com ela para alterar.' };
      return await pedirAlteracaoEdicao(ped.id, t, prazo);
    }
    const { data: c } = await supabase.from('clients').select('id').ilike('name', ent.cliente).limit(1).maybeSingle();
    const now = new Date().toISOString();
    const { error } = await supabase.from('editora_pedidos').insert({
      editora_id: ent.editora_id, cliente: ent.cliente, client_id: c?.id ?? null, titulo: (ent.video || 'Vídeo').slice(0, 200), briefing: '',
      material_link: ent.link, prazo, criado_por: v.real.id, criado_por_nome: v.real.name, entrega_id: ent.id, entrega_link: ent.link,
      alteracao_pedido: t, alteracao_em: now, alteracao_n: 1, alteracao_por: v.real.name,
    });
    if (error) throw error;
    revalidatePath('/dashboard/demandas');
    return { ok: true };
  } catch (e) { return fail(e); }
}
