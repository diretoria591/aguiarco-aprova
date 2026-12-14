'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { currentViewer } from '@/lib/auth';
import { teamMail } from '@/lib/team-mail';
import { notifyDesigner } from '@/lib/design-mail';
import { dayLabel } from '@/lib/alteracoes';
import { firstName } from '@/lib/format';
import { writerName, type PedidoRoteiro } from '@/lib/pedidos-roteiro';
import { FORMATOS, designTitle, formatoOf, formatosLabel, limparFormatos, type DesignFormato, type DesignPedido } from '@/lib/design';
import convert from 'heic-convert';
import { MEDIA_BUCKET } from '@/lib/supabase/env';
import { MAX_UPLOAD_MB } from '@/lib/constants';
import { downloadDriveFile, listFolder } from '@/lib/drive';
import { DESIGN_SELECT, normDesign } from '@/lib/design-server';
import { checkCarga } from '@/lib/carga-server';
import type { Client } from '@/lib/types';
import { equipeToda } from '@/lib/equipe-server';

type Result = { ok: true; warning?: string } | { ok: false; error: string };
type Supa = Awaited<ReturnType<typeof createClient>>;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const URL_OK = /^https?:\/\/\S+$/i;

async function me() {
  const v = await currentViewer();
  if (!v) return null;
  // Kim e João (quem revisa) acompanham tudo
  return { ...v.real, reviewer: v.real.owner || v.real.sections.includes('alteracoes') };
}
type Me = NonNullable<Awaited<ReturnType<typeof me>>>;
/** Quem confere a arte e envia ao cliente: quem pediu (Renata), a Kim ou o João. */
const canConfer = (u: Me, d: Pick<DesignPedido, 'created_by'>) => d.created_by === u.id || u.reviewer;
/** Quem mexe na arte: a designer da demanda (ou Kim/João). */
const canWork = (u: Me, d: Pick<DesignPedido, 'profile_id'>) => d.profile_id === u.id || u.reviewer;

function refresh() {
  revalidatePath('/dashboard/design');
  revalidatePath('/dashboard/demandas');
  revalidatePath('/dashboard', 'layout');
}
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e) });

async function loadDesign(supabase: Supa, id: string) {
  const { data } = await supabase.from('design_pedidos').select(DESIGN_SELECT).eq('id', id).maybeSingle();
  return data ? normDesign(data as Record<string, unknown>) : null;
}

/**
 * Enviar para design: cria a demanda de arte ligada à demanda de texto entregue.
 * O cliente e o link do Google Doc vêm da demanda de texto.
 */
export async function createDesign(input: {
  /** demanda de texto de origem; sem ela é um pedido de arte direto (cliente + link do texto opcional) */
  pedidoId: string | null; clientId?: string | null; docUrl?: string;
  /** nome da demanda (opcional) */ nome?: string;
  profileId: string; formatos: DesignFormato[]; publishDate: string | null; due: string;
  referencias: string; observacoes: string;
  /** "Muito urgente": libera o dia em que a designer já está no limite */
  urgente?: boolean;
}): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  if (!input.profileId) return { ok: false, error: 'Escolha a designer.' };
  const formatos = limparFormatos(input.formatos);
  if (!formatos.length) return { ok: false, error: 'Escolha o formato da arte.' };
  if (!input.due || !YMD.test(input.due)) return { ok: false, error: 'Escolha o prazo.' };
  const publish = input.publishDate && YMD.test(input.publishDate) ? input.publishDate : null;
  if (!publish) return { ok: false, error: 'Escolha a data de publicação.' };
  if (input.due > publish) return { ok: false, error: 'O prazo da arte fica depois da publicação.' };
  try {
    const supabase = await createClient();
    // origem: texto entregue (cliente e link do Doc vêm dele) ou pedido direto
    let origem: { pedido_id: string | null; client_id: string; doc_url: string };
    if (input.pedidoId) {
      const { data: ped } = await supabase.from('roteiro_pedidos').select('*, clients(id, name, logo_url)').eq('id', input.pedidoId).maybeSingle();
      const p = ped as PedidoRoteiro | null;
      if (!p) return { ok: false, error: 'Demanda não encontrada.' };
      if (!(p.profile_id === u.id || p.created_by === u.id || u.reviewer)) return { ok: false, error: 'Só quem fez o texto (ou a Kim e o João) envia para design.' };
      if (!['revisao', 'enviado', 'concluido'].includes(p.status)) return { ok: false, error: 'Marque a demanda como entregue antes de enviar para design.' };
      if (!p.doc_url) return { ok: false, error: 'Esta demanda não tem o link do Google Doc.' };
      if (!p.client_id) return { ok: false, error: 'Esta demanda não é de um cliente.' };
      origem = { pedido_id: p.id, client_id: p.client_id, doc_url: p.doc_url };
      // a legenda desse texto precisa ficar pronta antes da arte
      const { data: leg } = await supabase.from('roteiro_pedidos').select('due_date, assignee_name').eq('origem_id', p.id)
        .neq('status', 'cancelado').not('due_date', 'is', null).order('due_date', { ascending: false }).limit(1);
      const ultima = leg?.[0] as { due_date: string; assignee_name: string } | undefined;
      if (ultima && input.due <= ultima.due_date) {
        return { ok: false, error: `O prazo da arte precisa ser depois do prazo da legenda (${ultima.assignee_name || 'legenda'}: ${dayLabel(ultima.due_date, true)}).` };
      }
    } else {
      if (!input.clientId) return { ok: false, error: 'Escolha o cliente.' };
      const doc = (input.docUrl ?? '').trim();
      if (doc && !URL_OK.test(doc)) return { ok: false, error: 'O link do texto precisa começar com https://.' };
      origem = { pedido_id: null, client_id: input.clientId, doc_url: doc };
    }
    const { data: prof } = await supabase.from('profiles').select('name, nickname, does_design').eq('id', input.profileId).maybeSingle();
    if (!prof || !(prof as { does_design?: boolean }).does_design) return { ok: false, error: 'Escolha uma designer da lista.' };
    const cheio = await checkCarga(supabase, [{ profileId: input.profileId, due: input.due, name: writerName(prof as { name: string; nickname: string | null }) }], !!input.urgente);
    if (cheio) return { ok: false, error: cheio };
    const { data, error } = await supabase.from('design_pedidos').insert({
      ...origem,
      profile_id: input.profileId, designer_name: writerName(prof as { name: string; nickname: string | null }),
      nome: String(input.nome ?? '').trim().slice(0, 120), formato: formatos[0], formatos, publish_date: publish, due_date: input.due,
      referencias: input.referencias.trim().slice(0, 4000), observacoes: input.observacoes.trim().slice(0, 4000),
      created_by: u.id, created_by_name: u.name,
    }).select(DESIGN_SELECT).single();
    if (error) throw error;
    const warning = await notifyDesigner(supabase, normDesign(data as Record<string, unknown>), 'nova', u.name);
    refresh();
    return { ok: true, warning };
  } catch (e) { return fail(e); }
}

/** Designer: aguardando → fazendo. */
export async function startDesign(id: string): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  try {
    const supabase = await createClient();
    const cur = await loadDesign(supabase, id);
    if (!cur) return { ok: false, error: 'Demanda não encontrada.' };
    if (!canWork(u, cur)) return { ok: false, error: 'Esta arte é de outra designer.' };
    if (cur.status !== 'aguardando') return { ok: false, error: 'Esta arte já começou.' };
    const now = new Date().toISOString();
    const { error } = await supabase.from('design_pedidos').update({ status: 'fazendo', started_at: now, updated_at: now }).eq('id', id).eq('status', 'aguardando');
    if (error) throw error;
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Designer: salva o link da arte e, se `deliver`, entrega para conferência (avisa quem pediu). */
export async function deliverDesign(input: { id: string; arteUrl: string; note: string; deliver: boolean }): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  const arte = (input.arteUrl ?? '').trim();
  if (arte && !URL_OK.test(arte)) return { ok: false, error: 'O link da arte precisa começar com https://.' };
  if (input.deliver && !arte) return { ok: false, error: 'Cole o link da arte (Canva ou Drive) para entregar.' };
  try {
    const supabase = await createClient();
    const cur = await loadDesign(supabase, input.id);
    if (!cur) return { ok: false, error: 'Demanda não encontrada.' };
    if (!canWork(u, cur)) return { ok: false, error: 'Esta arte é de outra designer.' };
    if (!['aguardando', 'fazendo'].includes(cur.status)) return { ok: false, error: 'Esta arte já foi entregue.' };
    const now = new Date().toISOString();
    const values = {
      arte_url: arte, entrega_note: (input.note ?? '').trim().slice(0, 2000), updated_at: now,
      ...(cur.started_at ? {} : { started_at: now }),
      ...(input.deliver ? { status: 'revisao' as const, delivered_at: now } : cur.status === 'aguardando' ? { status: 'fazendo' as const } : {}),
    };
    const { error } = await supabase.from('design_pedidos').update(values).eq('id', input.id);
    if (error) throw error;
    let warning: string | undefined;
    if (input.deliver) {
      const d = { ...cur, ...values };
      const what = designTitle(d);
      warning = await teamMail(supabase, cur.created_by, {
        tag: 'ARTE PARA CONFERIR',
        subject: `Arte pronta: ${what} (${cur.designer_name || 'design'})`,
        lead: `${cur.designer_name || 'A designer'} entregou a arte de ${what}.${cur.due_date ? ` O prazo era ${dayLabel(cur.due_date, true)}.` : ''}`,
        extra: [`Arte: ${arte}`, d.entrega_note ? `Recado: ${d.entrega_note}` : ''].filter(Boolean).join('\n'),
        button: 'Conferir a arte', path: '/dashboard/demandas?aba=pedi',
        foot: 'Confira e marque como entregue, ou peça ajuste. Depois, envie para o cliente aprovar.',
        key: `design-${cur.id}-entregue`,
      });
    }
    refresh();
    return { ok: true, warning };
  } catch (e) { return fail(e); }
}

/** Quem pediu (Renata), Kim ou João: arte conferida → entregue. */
export async function approveDesign(id: string): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  try {
    const supabase = await createClient();
    const cur = await loadDesign(supabase, id);
    if (!cur || cur.status !== 'revisao') return { ok: false, error: 'Esta arte não está esperando conferência.' };
    if (!canConfer(u, cur)) return { ok: false, error: 'Só quem pediu a arte (ou a Kim e o João) confere.' };
    const now = new Date().toISOString();
    const { error } = await supabase.from('design_pedidos').update({ status: 'entregue', done_at: now, updated_at: now }).eq('id', id).eq('status', 'revisao');
    if (error) throw error;
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Quem pode continuar a arte: toda a equipe, menos a Letícia (lista aberta só quando clica em "Passar para outra pessoa"). */
export async function designersParaPassar(): Promise<{ id: string; nome: string }[]> {
  const u = await me();
  if (!u) return [];
  return equipeToda(await createClient());
}

/**
 * Passar a arte para outra designer continuar: a entrega de quem fez fica concluída (conta para ela)
 * e abre uma demanda nova para a outra, com o link da arte para continuar editando.
 */
export async function passarDesign(input: { id: string; profileId: string; due: string; note: string }): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  if (!input.profileId) return { ok: false, error: 'Escolha quem continua.' };
  if (!YMD.test(input.due ?? '')) return { ok: false, error: 'Escolha o prazo.' };
  if (!(input.note ?? '').trim()) return { ok: false, error: 'Explique o que ela precisa fazer.' };
  try {
    const supabase = await createClient();
    const cur = await loadDesign(supabase, input.id);
    if (!cur || cur.status !== 'revisao') return { ok: false, error: 'Esta arte não está esperando conferência.' };
    if (!canConfer(u, cur)) return { ok: false, error: 'Só quem pediu a arte (ou a Kim e o João) confere.' };
    if (input.profileId === cur.profile_id) return { ok: false, error: 'Para a mesma pessoa, use “Pedir ajuste”.' };
    if (cur.publish_date && input.due > cur.publish_date) return { ok: false, error: `O prazo fica depois da publicação (${dayLabel(cur.publish_date, true)}).` };
    const pessoa = (await equipeToda(supabase)).find((w) => w.id === input.profileId);
    if (!pessoa) return { ok: false, error: 'Escolha alguém da lista.' };
    const nome = pessoa.nome;
    const cheio = await checkCarga(supabase, [{ profileId: input.profileId, due: input.due, name: nome }], false);
    if (cheio) return { ok: false, error: cheio };
    const quem = cur.designer_name || 'a designer';
    const { data, error } = await supabase.from('design_pedidos').insert({
      pedido_id: cur.pedido_id, client_id: cur.client_id, doc_url: cur.doc_url, arte_url: cur.arte_url,
      profile_id: input.profileId, designer_name: nome, nome: cur.nome ?? '',
      formato: cur.formato, formatos: cur.formatos?.length ? cur.formatos : [cur.formato], publish_date: cur.publish_date, due_date: input.due,
      referencias: cur.referencias,
      observacoes: [`Continuar a arte que ${quem} entregou: ${input.note.trim()}`, cur.arte_url ? `Arte: ${cur.arte_url}` : '', cur.observacoes].filter(Boolean).join('\n\n').slice(0, 4000),
      created_by: cur.created_by, created_by_name: cur.created_by_name,
    }).select(DESIGN_SELECT).single();
    if (error) throw error;
    const nova = normDesign(data as Record<string, unknown>);
    const now = new Date().toISOString();
    const { error: e2 } = await supabase.from('design_pedidos').update({
      status: 'entregue', done_at: now, updated_at: now, passado_para: nova.id,
      entrega_note: [cur.entrega_note, `Passada para ${nome} continuar.`].filter(Boolean).join(' · ').slice(0, 2000),
    }).eq('id', cur.id).eq('status', 'revisao');
    if (e2) { await supabase.from('design_pedidos').delete().eq('id', nova.id); throw e2; }
    // a esteira do texto passa a apontar para a arte nova
    if (cur.pedido_id) {
      const { data: ped } = await supabase.from('roteiro_pedidos').select('depois').eq('id', cur.pedido_id).maybeSingle();
      const dep = (ped as { depois: { design_id?: string | null } | null } | null)?.depois;
      if (dep?.design_id === cur.id) await supabase.from('roteiro_pedidos').update({ depois: { ...dep, design_id: nova.id } }).eq('id', cur.pedido_id);
    }
    const warning = await notifyDesigner(supabase, nova, 'nova', u.name);
    refresh();
    return { ok: true, warning };
  } catch (e) { return fail(e); }
}

/** Devolve a arte para a designer, com recado. */
export async function sendBackDesign(id: string, note: string): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  if (!note.trim()) return { ok: false, error: 'Explique o que precisa ajustar.' };
  try {
    const supabase = await createClient();
    const cur = await loadDesign(supabase, id);
    if (!cur || cur.status !== 'revisao') return { ok: false, error: 'Esta arte não está esperando conferência.' };
    if (!canConfer(u, cur)) return { ok: false, error: 'Só quem pediu a arte (ou a Kim e o João) confere.' };
    const back = note.trim().slice(0, 2000);
    const { error } = await supabase.from('design_pedidos').update({ status: 'fazendo', back_note: back, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) throw error;
    const warning = await notifyDesigner(supabase, { ...cur, back_note: back }, 'volta', u.name);
    refresh();
    return { ok: true, warning };
  } catch (e) { return fail(e); }
}

export async function cancelDesign(id: string): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  try {
    const supabase = await createClient();
    const cur = await loadDesign(supabase, id);
    if (!cur) return { ok: false, error: 'Demanda não encontrada.' };
    if (!canConfer(u, cur)) return { ok: false, error: 'Só quem pediu (ou a Kim e o João) cancela.' };
    const { error } = await supabase.from('design_pedidos').update({ status: 'cancelado', updated_at: new Date().toISOString() })
      .eq('id', id).in('status', ['aguardando', 'fazendo', 'revisao']);
    if (error) throw error;
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Depois que a arte vira material para o cliente aprovar (fluxo atual de posts), guarda o vínculo. */
export async function linkDesignPost(id: string, postId: string): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  try {
    const supabase = await createClient();
    const cur = await loadDesign(supabase, id);
    if (!cur || cur.status !== 'entregue') return { ok: false, error: 'Esta arte ainda não foi conferida.' };
    if (!canConfer(u, cur)) return { ok: false, error: 'Só a Renata, a Kim ou o João enviam para o cliente.' };
    const { data: post } = await supabase.from('posts').select('id, client_id').eq('id', postId).maybeSingle();
    if (!post) return { ok: false, error: 'Material não encontrado.' };
    // o cliente é escolhido no envio: a arte passa a ser do cliente do material
    const { error } = await supabase.from('design_pedidos').update({ post_id: postId, client_id: post.client_id ?? cur.client_id, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) throw error;
    refresh();
    if (cur.client_id) revalidatePath(`/dashboard/clientes/${cur.client_id}`);
    return { ok: true };
  } catch (e) { return fail(e); }
}

/**
 * Legenda que a Carol ou a Eduarda escreveu para o mesmo texto da arte (pedido de legenda ligado ao
 * texto de origem): entra pronta no envio ao cliente. `pendente`: a legenda ainda não chegou.
 */
export async function legendaDaArte(id: string): Promise<{ caption: string; pendente: string | null }> {
  const u = await me();
  if (!u) return { caption: '', pendente: null };
  try {
    const supabase = await createClient();
    const { data: d } = await supabase.from('design_pedidos').select('pedido_id').eq('id', id).maybeSingle();
    if (!d?.pedido_id) return { caption: '', pendente: null };
    const { data } = await supabase.from('roteiro_pedidos').select('status, itens, doc_url, assignee_name')
      .eq('origem_id', d.pedido_id).eq('tipo', 'legenda').neq('status', 'cancelado').order('created_at', { ascending: false });
    const rows = (data ?? []) as { status: string; itens: { title: string; content: string }[] | null; doc_url: string; assignee_name: string }[];
    const pronta = rows.find((r) => r.status !== 'fazendo');
    if (!pronta) return { caption: '', pendente: rows[0] ? rows[0].assignee_name || 'a equipe' : null };
    const texto = (pronta.itens ?? []).map((i) => i.content.trim()).filter(Boolean).join('\n\n');
    return { caption: texto || pronta.doc_url, pendente: null };
  } catch {
    return { caption: '', pendente: null };
  }
}

/** Clientes para escolher no envio da arte ao cliente (Renata, Kim, João). */
export async function clientesParaEnvio(): Promise<{ id: string; name: string }[]> {
  const u = await me();
  if (!u) return [];
  const { data } = await (await createClient()).from('clients').select('id, name').eq('situacao', 'ativo').order('name');
  return (data ?? []) as { id: string; name: string }[];
}

/** Cliente completo para o formulário de envio de material. */
export async function clienteCompleto(id: string): Promise<Client | null> {
  const u = await me();
  if (!u) return null;
  const { data } = await (await createClient()).from('clients').select('*').eq('id', id).maybeSingle();
  return (data as Client | null) ?? null;
}

/** Pasta ou arquivo do Drive no link da arte. */
function driveRefDe(url: string): { pasta: string } | { arquivo: string } | null {
  const pasta = url.match(/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([\w-]{10,})/);
  if (pasta) return { pasta: pasta[1] };
  const arq = url.match(/drive\.google\.com\/file\/d\/([\w-]{10,})/) ?? url.match(/drive\.google\.com\/(?:open|uc)\?(?:.*&)?id=([\w-]{10,})/);
  return arq ? { arquivo: arq[1] } : null;
}

/**
 * Envio em um clique: pega a arte do Drive (pasta ou arquivo), cria o post com a data de publicação
 * e a legenda que já veio pronta, manda para o cliente aprovar e deixa a arte entregue e ligada ao post.
 */
export async function enviarArteDireto(id: string, recado = ''): Promise<Result & { postId?: string }> {
  const u = await me();
  if (!u) return { ok: false, error: 'Faça login de novo.' };
  try {
    const supabase = await createClient();
    const d = await loadDesign(supabase, id);
    if (!d || !['revisao', 'entregue'].includes(d.status)) return { ok: false, error: 'Esta arte ainda não foi entregue pela designer.' };
    if (d.post_id) return { ok: false, error: 'Esta arte já foi enviada para o cliente.' };
    if (!canConfer(u, d)) return { ok: false, error: 'Só a Renata, a Kim ou o João enviam para o cliente.' };
    if (!d.client_id) return { ok: false, error: 'A arte está sem cliente. Use “Enviar manualmente”.' };
    const { data: cli } = await supabase.from('clients').select('id, name, aprovacao_interna').eq('id', d.client_id).maybeSingle();
    if (!cli) return { ok: false, error: 'Cliente não encontrado.' };
    if (cli.aprovacao_interna) return { ok: false, error: `${cli.name} tem aprovação interna. Use “Enviar manualmente”.` };
    const ref = driveRefDe(d.arte_url ?? '');
    if (!ref) return { ok: false, error: 'O link da arte não é do Google Drive (Canva precisa baixar). Use “Enviar manualmente”.' };
    const ids = 'pasta' in ref ? (await listFolder(ref.pasta)).map((f) => f.id) : [ref.arquivo];
    if (!ids.length) return { ok: false, error: 'A pasta da arte está vazia ou não está aberta para quem tem o link.' };
    if (ids.length > 20) return { ok: false, error: 'A pasta tem arquivos demais (mais de 20). Use “Enviar manualmente”.' };

    // baixa tudo antes de criar o post: se algum falhar, nada fica pela metade
    const arquivos: { buf: Uint8Array; name: string; type: string; ext: string }[] = [];
    for (const fid of ids) {
      const f = await downloadDriveFile(fid, MAX_UPLOAD_MB * 1024 * 1024);
      let { buf, name, type } = f;
      let ext = f.ext || type.split('/')[1] || 'bin';
      if (/^image\/hei[cf]$/.test(type) || ext === 'heic' || ext === 'heif') {
        buf = new Uint8Array(await convert({ buffer: buf, format: 'JPEG', quality: 0.9 }));
        type = 'image/jpeg'; ext = 'jpg'; name = name.replace(/\.(heic|heif)$/i, '.jpg');
      }
      if (!/^(image|video)\//.test(type)) return { ok: false, error: `“${name}” não é foto nem vídeo. Use “Enviar manualmente”.` };
      arquivos.push({ buf, name, type, ext: ext.toLowerCase() });
    }

    let format = FORMATOS[formatoOf(d.formato)].post;
    if (arquivos.length > 1 && !['carrossel', 'stories', 'destaque'].includes(format)) format = 'carrossel';
    const leg = await legendaDaArte(id);
    const title = `${formatosLabel(d)}${d.origem ? ` · ${d.origem.split(' · ').slice(1).join(' · ')}` : ''}`.slice(0, 200);
    const recadoLimpo = recado.trim().slice(0, 1000);
    const { data: post, error } = await supabase.from('posts').insert({
      client_id: d.client_id, title, format, caption: leg.caption, scheduled_date: d.publish_date, created_by: u.id,
      ...(recadoLimpo ? { recado_cliente: recadoLimpo } : {}),
    }).select('id').single();
    if (error) throw error;

    const paths: string[] = [];
    try {
      const rows = [];
      for (const [i, f] of arquivos.entries()) {
        const path = `posts/${post.id}/${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}.${f.ext}`;
        const { error: e1 } = await supabase.storage.from(MEDIA_BUCKET).upload(path, f.buf, { contentType: f.type, cacheControl: '31536000', upsert: false });
        if (e1) throw new Error(`Não consegui guardar “${f.name}”: ${e1.message}`);
        paths.push(path);
        rows.push({ post_id: post.id, file_url: supabase.storage.from(MEDIA_BUCKET).getPublicUrl(path).data.publicUrl, storage_path: path, file_type: f.type, file_name: f.name.slice(0, 500), order_index: i });
      }
      const { error: e2 } = await supabase.from('post_media').insert(rows);
      if (e2) throw e2;
    } catch (e) {
      if (paths.length) await supabase.storage.from(MEDIA_BUCKET).remove(paths).catch(() => {});
      await supabase.from('posts').delete().eq('id', post.id);
      throw e;
    }

    await supabase.from('activity_logs').insert({ client_id: d.client_id, post_id: post.id, type: 'enviado', actor: u.name, action_text: `${u.name} enviou ${title}` });
    const now = new Date().toISOString();
    await supabase.from('design_pedidos').update({
      post_id: post.id, updated_at: now, ...(d.status === 'revisao' ? { status: 'entregue', done_at: now } : {}),
    }).eq('id', id);
    refresh();
    revalidatePath(`/dashboard/clientes/${d.client_id}`);
    const avisos = [leg.pendente ? `A legenda ainda está com ${leg.pendente}: foi sem legenda.` : '', !d.publish_date ? 'Foi sem data de publicação.' : ''].filter(Boolean).join(' ');
    return { ok: true, postId: post.id, ...(avisos ? { warning: avisos } : {}) };
  } catch (e) { return fail(e); }
}
