'use server';

import { assuntoUrgente, vaiParaResumo } from '@/lib/email-politica';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { dispatchNotifications } from '@/lib/notify';
import { enfileirarEmail } from '@/lib/email-fila';
import { MEDIA_BUCKET } from '@/lib/supabase/env';
import { currentViewer } from '@/lib/auth';
import { TYPES } from '@/lib/constants';
import { sendResendEmail } from '@/lib/ideias-email';
import { demandaEmail } from '@/lib/alteracoes-email';
import { doerName, etapasOf, prazoAviso, publishDateOf, type Alteracao, type Doer, type Etapa, type Plan } from '@/lib/alteracoes';
import { loadDoers } from '@/lib/alteracoes-server';
import { checkCarga } from '@/lib/carga-server';
import type { Post, PostFormat, PostMedia } from '@/lib/types';
import { firstName as firstNameOf, todayYMD } from '@/lib/format';
import { desviarDoEmail } from '@/lib/aviso-equipe';

type Result = { ok: true; warning?: string } | { ok: false; error: string };

async function me() {
  const v = await currentViewer();
  if (!v) return null;
  const reviewer = v.real.owner || v.real.sections.includes('alteracoes');
  return { ...v.real, reviewer };
}
async function siteUrl() {
  const env = process.env.NEXT_PUBLIC_SITE_URL;
  if (env) return env.replace(/\/$/, '');
  const h = await headers();
  return `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('host')}`;
}
function refresh() {
  revalidatePath('/dashboard/alteracoes');
  revalidatePath('/dashboard/demandas');
  revalidatePath('/dashboard', 'layout');
}

type AltFull = Alteracao & { posts: Post & { publish_at?: string | null }; clients: { name: string } };
async function loadAlt(supabase: Awaited<ReturnType<typeof createClient>>, id: string) {
  const { data, error } = await supabase.from('alteracoes')
    .select('*, alteracao_etapas(*), alteracao_media(*), posts(*, post_media(*)), clients(name)').eq('id', id).maybeSingle();
  if (error) throw error;
  return data as AltFull | null;
}

/** Avisa a pessoa por e-mail. Falha no e-mail não desfaz nada: volta como aviso. */
async function notify(alt: AltFull, etapa: Etapa, kind: 'nova' | 'vez' | 'volta', by: string, extra: { next?: string | null; prevName?: string; prevNote?: string; backNote?: string } = {}) {
  if (!etapa.email) return `${etapa.name} não tem e-mail cadastrado.`;
  // menos e-mails: alteração nova sem pressa entra no resumo do dia; ajuste pedido (volta) sai sempre na hora
  const gate = { tag: 'ALTERAÇÃO', subject: alt.posts?.title ?? '', due: etapa.due_date };
  if (kind !== 'volta' && vaiParaResumo(gate)) return undefined;
  // ajuste pedido: com WhatsApp, vai por lá (um e-mail por dia, ver aviso-equipe)
  if (kind === 'volta' && await desviarDoEmail(etapa.profile_id, {
    tag: 'AJUSTE NA ALTERAÇÃO', subject: `Ajuste na alteração: ${alt.posts?.title ?? ''}`,
    lead: `${firstNameOf(by)} conferiu a alteração de ${alt.clients?.name ?? 'cliente'} (${alt.posts?.title ?? 'post'}) e pediu um ajuste.`,
    extra: extra.backNote ?? '', path: `/dashboard/demandas?cliente=${alt.client_id}`, key: `alteracao-${etapa.id}-volta-${Date.now()}`,
  }).catch(() => false)) return undefined;
  try {
    const nx = etapasOf(alt).find((e) => e.ordem > etapa.ordem && e.status !== 'feita') ?? null;
    const aviso = prazoAviso({ due: etapa.due_date, today: todayYMD(), next: nx ? { name: nx.name, due: nx.due_date } : null, publish: alt.publish_date });
    const mail = demandaEmail({
      aviso,
      to: etapa.name, kind, clientName: alt.clients?.name ?? 'Cliente', title: alt.posts.title,
      format: TYPES[alt.posts.format as PostFormat]?.label ?? alt.posts.format, version: alt.posts.version,
      ask: alt.request_text, obs: alt.forward_note, obsBy: alt.created_by_name, due: etapa.due_date, publish: alt.publish_date, by, next: extra.next ?? null,
      prevName: extra.prevName, prevNote: extra.prevNote, backNote: extra.backNote,
      internalBy: alt.origem === 'equipe' ? (alt.posts.internal_request_by || alt.created_by_name) : null,
      url: `${await siteUrl()}/dashboard/demandas?cliente=${alt.client_id}`,
    });
    if (kind !== 'volta') mail.subject = assuntoUrgente({ ...gate, subject: mail.subject });
    const admin = createAdminClient();
    const key = `alteracao-${etapa.id}-${kind}-${Date.now()}`;
    // e-mails seguidos para a mesma pessoa viram um só (email-fila)
    if (admin && await enfileirarEmail(admin, { profileId: etapa.profile_id, to: etapa.email, tag: kind === 'volta' ? 'AJUSTE NA ALTERAÇÃO' : 'ALTERAÇÃO', ...mail, key })) return undefined;
    await sendResendEmail({ to: [etapa.email], ...mail }, key);
    return undefined;
  } catch (e) {
    return `A demanda foi registrada, mas o e-mail para ${etapa.name} não saiu: ${e instanceof Error ? e.message : String(e)}`;
  }
}

/** Kim ou João escolhem quem faz (1ª pessoa e, se quiser, a 2ª) e o prazo de cada uma. */
export async function forwardAlteracao(input: { postId: string; steps: { profileId: string; due: string }[]; note?: string; urgente?: boolean }): Promise<Result> {
  const u = await me();
  if (!u?.reviewer) return { ok: false, error: 'Só a Kim e o João encaminham alterações.' };
  const steps = input.steps.filter((s) => s.profileId).slice(0, 2);
  if (!steps.length) return { ok: false, error: 'Escolha quem altera primeiro.' };
  if (steps.some((s) => !/^\d{4}-\d{2}-\d{2}$/.test(s.due))) return { ok: false, error: 'Escolha o prazo de cada pessoa.' };
  if (steps.length === 2 && steps[0].profileId === steps[1].profileId) return { ok: false, error: 'A segunda pessoa precisa ser diferente da primeira.' };

  const supabase = await createClient();
  const { data: post } = await supabase.from('posts').select('*, comments(*)').eq('id', input.postId).maybeSingle();
  if (!post) return { ok: false, error: 'Conteúdo não encontrado.' };
  const { count } = await supabase.from('alteracoes').select('id', { count: 'exact', head: true })
    .eq('post_id', input.postId).in('status', ['fazendo', 'revisao']);
  if (count) return { ok: false, error: 'Esse pedido já foi encaminhado.' };
  const internal = post.status === 'interno';
  const ask = internal ? null : [...((post.comments ?? []) as { author_role: string; kind: string; created_at: string; id: string; content: string }[])]
    .filter((c) => c.author_role === 'client' && c.kind === 'adjustment').sort((a, b) => b.created_at.localeCompare(a.created_at))[0];

  const { data: people } = await supabase.from('profiles').select('id, name, nickname, email').in('id', steps.map((s) => s.profileId));
  const person = (id: string) => (people ?? []).find((p) => p.id === id) as { id: string; name: string; nickname: string | null; email: string } | undefined;
  if (steps.some((s) => !person(s.profileId))) return { ok: false, error: 'Pessoa não encontrada na equipe.' };
  // limite de demandas por dia (o "Muito urgente" libera)
  const cheio = await checkCarga(supabase, steps.map((s) => ({ ...s, name: doerName(person(s.profileId)!) })), !!input.urgente, post.client_id);
  if (cheio) return { ok: false, error: cheio };

  const { data: alt, error } = await supabase.from('alteracoes').insert({
    client_id: post.client_id, post_id: post.id, request_comment_id: ask?.id ?? null,
    request_text: internal ? String(post.internal_request ?? '') : ask?.content ?? '', origem: internal ? 'equipe' : 'cliente',
    publish_date: publishDateOf(post), created_by: u.id, created_by_name: u.name,
    forward_note: String(input.note ?? '').trim().slice(0, 1500),
  }).select('id').single();
  if (error) return { ok: false, error: error.message };
  const now = new Date().toISOString();
  const { error: e2 } = await supabase.from('alteracao_etapas').insert(steps.map((s, i) => {
    const p = person(s.profileId)!;
    return { alteracao_id: alt.id, ordem: i + 1, profile_id: p.id, name: doerName(p), email: p.email, due_date: s.due, status: i === 0 ? 'fazendo' : 'aguardando', started_at: i === 0 ? now : null };
  }));
  if (e2) { await supabase.from('alteracoes').delete().eq('id', alt.id); return { ok: false, error: e2.message }; }

  const full = (await loadAlt(supabase, alt.id))!;
  const [first, second] = etapasOf(full);
  await supabase.from('activity_logs').insert({
    client_id: post.client_id, post_id: post.id, type: 'alteracao_encaminhada', actor: u.name,
    action_text: `${u.name} encaminhou a alteração de ${post.title} para ${first.name}${second ? ` → ${second.name}` : ''}`,
  });
  const warning = await notify(full, first, 'nova', u.name, { next: second?.name ?? null });
  refresh();
  return { ok: true, warning };
}

/** A pessoa terminou a parte dela: passa para a próxima ou vai para a revisão. */
export async function finishEtapa(input: { etapaId: string; plan: Plan; note: string; summary: string }): Promise<Result> {
  const u = await me();
  if (!u) return { ok: false, error: 'Entre novamente.' };
  const supabase = await createClient();
  const { data: et } = await supabase.from('alteracao_etapas').select('*').eq('id', input.etapaId).maybeSingle();
  if (!et || et.status !== 'fazendo') return { ok: false, error: 'Essa demanda não está mais com você.' };
  if (et.profile_id !== u.id && !u.reviewer) return { ok: false, error: 'Essa demanda é de outra pessoa.' };

  const { error: e1 } = await supabase.from('alteracoes').update({ plan: input.plan }).eq('id', et.alteracao_id);
  if (e1) return { ok: false, error: e1.message };
  await supabase.from('alteracao_etapas').update({
    status: 'feita', done_at: new Date().toISOString(), note: input.note.trim().slice(0, 1000), summary: input.summary.slice(0, 500), back_note: '',
  }).eq('id', et.id);

  const alt = (await loadAlt(supabase, et.alteracao_id))!;
  const next = etapasOf(alt).find((e) => e.status === 'aguardando' && e.ordem > et.ordem);
  let warning: string | undefined;
  if (next) {
    await supabase.from('alteracao_etapas').update({ status: 'fazendo', started_at: new Date().toISOString() }).eq('id', next.id);
    warning = await notify(alt, next, 'vez', u.name, { prevName: et.name, prevNote: input.note.trim() });
  } else {
    await supabase.from('alteracoes').update({ status: 'revisao' }).eq('id', alt.id);
  }
  await supabase.from('activity_logs').insert({
    client_id: alt.client_id, post_id: alt.post_id, type: 'alteracao_etapa', actor: u.name,
    action_text: next ? `${et.name} terminou a parte dela de ${alt.posts.title} e passou para ${next.name}` : `${et.name} entregou ${alt.posts.title} para revisão`,
  });
  refresh();
  return { ok: true, warning };
}

/** Revisão: Kim ou João mexem no que a equipe entregou (legenda, tirar ou trocar item) antes de enviar. */
export async function editarRevisao(input: { alteracaoId: string; plan: Plan; summary: string }): Promise<Result> {
  const u = await me();
  if (!u?.reviewer) return { ok: false, error: 'Só a Kim e o João editam na revisão.' };
  const supabase = await createClient();
  const { data, error } = await supabase.from('alteracoes').update({ plan: input.plan })
    .eq('id', input.alteracaoId).eq('status', 'revisao').select('client_id, post_id, posts(title)').maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: 'Essa alteração não está mais em revisão.' };
  const title = (Array.isArray(data.posts) ? data.posts[0] : data.posts as { title: string } | null)?.title ?? 'o conteúdo';
  await supabase.from('activity_logs').insert({
    client_id: data.client_id, post_id: data.post_id, type: 'alteracao_editada', actor: u.name,
    action_text: `${u.name} editou na revisão ${title}${input.summary ? ` (${input.summary.replace(/^O que mudou: /, '').replace(/\.$/, '')})` : ''}`,
  });
  refresh();
  return { ok: true };
}

/** Revisão: volta para uma das pessoas com recado. */
export async function sendBack(input: { alteracaoId: string; etapaId: string; note: string }): Promise<Result> {
  const u = await me();
  if (!u?.reviewer) return { ok: false, error: 'Só a Kim e o João revisam.' };
  const note = input.note.trim();
  if (!note) return { ok: false, error: 'Escreva o que falta ajustar.' };
  const supabase = await createClient();
  const alt = await loadAlt(supabase, input.alteracaoId);
  if (!alt || alt.status !== 'revisao') return { ok: false, error: 'Essa alteração não está mais em revisão.' };
  const et = etapasOf(alt).find((e) => e.id === input.etapaId);
  if (!et) return { ok: false, error: 'Pessoa não encontrada.' };
  await supabase.from('alteracao_etapas').update({ status: 'fazendo', back_note: note.slice(0, 1000), done_at: null, started_at: new Date().toISOString() }).eq('id', et.id);
  await supabase.from('alteracoes').update({ status: 'fazendo', review_note: note.slice(0, 1000) }).eq('id', alt.id);
  await supabase.from('activity_logs').insert({
    client_id: alt.client_id, post_id: alt.post_id, type: 'alteracao_volta', actor: u.name,
    action_text: `${u.name} devolveu ${alt.posts.title} para ${et.name}: ${note.slice(0, 200)}`,
  });
  const warning = await notify(alt, { ...et, status: 'fazendo' }, 'volta', u.name, { backNote: note });
  refresh();
  return { ok: true, warning };
}

const summaryPart = (s: string) => s.replace(/^O que mudou:\s*/i, '').replace(/\.$/, '').trim();

/**
 * "Tudo certo": aplica a versão montada no conteúdo e ela vai para o cliente.
 * semEnviar: já foi resolvido com o cliente fora do Aprova (WhatsApp): aplica a versão, marca como feita e o conteúdo fica aprovado
 * (vai para a fila de agendamento), sem mandar nada para o cliente.
 */
export async function approveAlteracao(input: { alteracaoId: string; message: string; semEnviar?: boolean }): Promise<Result> {
  const u = await me();
  if (!u?.reviewer) return { ok: false, error: 'Só a Kim e o João revisam.' };
  const supabase = await createClient();
  const alt = await loadAlt(supabase, input.alteracaoId);
  if (!alt || alt.status !== 'revisao') return { ok: false, error: 'Essa alteração não está mais em revisão.' };
  const plan = alt.plan;
  if (!plan) return { ok: false, error: 'Ninguém entregou a nova versão ainda.' };

  const post = alt.posts;
  const live = new Map((post.post_media ?? []).map((m) => [m.id, m]));
  const staged = new Map((alt.alteracao_media ?? []).map((m) => [m.id, m]));
  const refs = [...plan.items, ...(plan.cover ? [plan.cover] : [])];
  const usedLive = new Set(refs.filter((r) => r.src === 'live' && live.has(r.id)).map((r) => r.id));
  const usedStaged = new Set(refs.filter((r) => r.src === 'staged' && staged.has(r.id)).map((r) => r.id));

  // arquivos novos entram no conteúdo, na ordem montada
  const inserts: Omit<PostMedia, 'id'>[] = [];
  const updates: { id: string; order_index: number }[] = [];
  plan.items.forEach((r, i) => {
    if (r.src === 'live') { const m = live.get(r.id); if (m && m.order_index !== i) updates.push({ id: m.id, order_index: i }); }
    else { const m = staged.get(r.id); if (m) inserts.push({ post_id: post.id, file_url: m.file_url, storage_path: m.storage_path, file_type: m.file_type, file_name: m.file_name, order_index: i }); }
  });
  if (plan.cover?.src === 'staged') {
    const m = staged.get(plan.cover.id);
    if (m) inserts.push({ post_id: post.id, file_url: m.file_url, storage_path: m.storage_path, file_type: m.file_type, file_name: m.file_name, order_index: -1 });
  }
  if (inserts.length) {
    const { error } = await supabase.from('post_media').insert(inserts);
    if (error) return { ok: false, error: error.message };
  }
  await Promise.all(updates.map((x) => supabase.from('post_media').update({ order_index: x.order_index }).eq('id', x.id)));
  const goneLive = [...live.values()].filter((m) => !usedLive.has(m.id));
  if (goneLive.length) await supabase.from('post_media').delete().in('id', goneLive.map((m) => m.id));
  const unusedStaged = [...staged.values()].filter((m) => !usedStaged.has(m.id));
  // o que saiu do post continua no armazenamento: o cliente vê a versão anterior (histórico de versões)
  const removePaths = unusedStaged.map((m) => m.storage_path).filter((p): p is string => !!p);
  if (removePaths.length) await supabase.storage.from(MEDIA_BUCKET).remove(removePaths);
  await supabase.from('alteracao_media').delete().eq('alteracao_id', alt.id);

  if (input.semEnviar) {
    const interno = (alt.origem === 'equipe' || post.status === 'interno') && !(post as { retirado_do_cliente_em?: string | null }).retirado_do_cliente_em;
    const v = interno ? post.version : post.version + 1;
    const nota = input.message.trim().slice(0, 1500);
    const { data: done, error: e5 } = await supabase.from('posts').update({
      version: v, caption: plan.caption, status: 'approved', decided_at: new Date().toISOString(),
      decided_by: `${u.name} (resolvido com o cliente fora do Aprova)`, retirado_do_cliente_em: null,
      schedule_note: [`Alteração feita e combinada com o cliente fora do Aprova (WhatsApp). Marcado como feito por ${u.name} (v${v}).`, nota ? `Recado de ${u.name}: ${nota}` : ''].filter(Boolean).join('\n\n'),
    }).eq('id', post.id).select('approved_at').maybeSingle();
    if (e5) return { ok: false, error: e5.message };
    if (!interno) {
      await supabase.from('comments').insert({ post_id: post.id, author_name: u.name, author_role: 'agency', kind: 'version', content: `Nova versão (v${v}), combinada com o cliente pelo WhatsApp.`, version: v });
    }
    await supabase.from('alteracoes').update({ status: 'enviada', sent_at: new Date().toISOString(), sent_by: `${u.name} (sem enviar)` }).eq('id', alt.id);
    await supabase.from('activity_logs').insert({
      client_id: alt.client_id, post_id: post.id, type: 'alteracao_validada', actor: u.name,
      action_text: `${u.name} marcou a alteração de ${post.title} como feita (combinada com o cliente fora do Aprova, feita por ${etapasOf(alt).map((e) => e.name).join(' e ')}): foi para a fila de agendamento`,
    });
    const warning = done ? await avisarQuemAgenda(post.id, alt.client_id, done.approved_at) : undefined;
    refresh();
    revalidatePath('/dashboard/agendamento');
    revalidatePath(`/dashboard/clientes/${alt.client_id}`);
    return { ok: true, warning };
  }

  // pedido da equipe antes de enviar: o cliente recebe a primeira versão (sem "nova versão").
  // Se o post foi tirado do cliente (retirado_do_cliente_em), ele já viu: volta como nova versão.
  const retirado = !!(post as { retirado_do_cliente_em?: string | null }).retirado_do_cliente_em;
  if ((alt.origem === 'equipe' || post.status === 'interno') && !retirado) {
    const { error: e4 } = await supabase.from('posts').update({
      caption: plan.caption, status: 'pending', sent_at: new Date().toISOString(),
      first_viewed_at: null, decided_at: null, decided_by: null,
    }).eq('id', post.id);
    if (e4) return { ok: false, error: e4.message };
    if (input.message.trim()) {
      await supabase.from('comments').insert({ post_id: post.id, author_name: u.name, author_role: 'agency', kind: 'comment', content: input.message.trim().slice(0, 5000), version: post.version });
    }
    await supabase.from('alteracoes').update({ status: 'enviada', sent_at: new Date().toISOString(), sent_by: u.name }).eq('id', alt.id);
    await supabase.from('activity_logs').insert({
      client_id: alt.client_id, post_id: post.id, type: 'enviado', actor: u.name,
      action_text: `${u.name} revisou e enviou ${post.title} para aprovação (alterado antes por ${etapasOf(alt).map((e) => e.name).join(' e ')})`,
    });
    refresh();
    revalidatePath(`/dashboard/clientes/${alt.client_id}`);
    return { ok: true };
  }

  const v = post.version + 1;
  const { error: e3 } = await supabase.from('posts').update({
    version: v, caption: plan.caption, status: 'pending', sent_at: new Date().toISOString(),
    first_viewed_at: null, decided_at: null, decided_by: null, retirado_do_cliente_em: null,
  }).eq('id', post.id);
  if (e3) return { ok: false, error: e3.message };
  const parts = [...new Set(etapasOf(alt).map((e) => summaryPart(e.summary)).filter(Boolean))];
  const summary = parts.length ? `O que mudou: ${parts.join('; ')}.` : '';
  await supabase.from('comments').insert({
    post_id: post.id, author_name: u.name, author_role: 'agency', kind: 'version',
    content: [input.message.trim() || `Nova versão enviada (v${v}).`, summary].filter(Boolean).join('\n'), version: v,
  });
  await supabase.from('alteracoes').update({ status: 'enviada', sent_at: new Date().toISOString(), sent_by: u.name }).eq('id', alt.id);
  const quem = etapasOf(alt).map((e) => e.name).join(' e ');
  await supabase.from('activity_logs').insert({
    client_id: alt.client_id, post_id: post.id, type: 'nova_versao', actor: u.name, meta: `v${v}`,
    action_text: `${u.name} revisou e enviou a nova versão de ${post.title} (v${v}), feita por ${quem}`,
  });
  refresh();
  revalidatePath(`/dashboard/clientes/${alt.client_id}`);
  return { ok: true };
}

/** Kim/João: o post já está com o cliente, mas precisa de alteração da equipe antes. Sai da tela do cliente e vira pedido interno. */
export async function tirarDoCliente(input: { postId: string; pedido: string }): Promise<Result> {
  const u = await me();
  if (!u?.reviewer) return { ok: false, error: 'Só a Kim e o João tiram um conteúdo do cliente.' };
  const pedido = String(input.pedido ?? '').trim().slice(0, 3000);
  if (!pedido) return { ok: false, error: 'Escreva o que a equipe precisa alterar.' };
  const supabase = await createClient();
  const { count } = await supabase.from('alteracoes').select('id', { count: 'exact', head: true })
    .eq('post_id', input.postId).in('status', ['fazendo', 'revisao']);
  if (count) return { ok: false, error: 'Esse conteúdo já tem uma alteração em andamento com a equipe.' };
  const { data: post, error } = await supabase.from('posts')
    .update({ status: 'interno', internal_request: pedido, internal_request_by: u.name, retirado_do_cliente_em: new Date().toISOString(), decided_at: null, decided_by: null })
    .eq('id', input.postId).in('status', ['pending', 'approved']).is('scheduled_at', null).select('client_id, title').maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!post) return { ok: false, error: 'Esse conteúdo não está mais aguardando o cliente (ou já foi agendado).' };
  await supabase.from('activity_logs').insert({
    client_id: post.client_id, post_id: input.postId, type: 'retirado_do_cliente', actor: u.name,
    action_text: `${u.name} tirou ${post.title} da aprovação do cliente e pediu alteração para a equipe: ${pedido.slice(0, 200)}`,
  });
  refresh();
  revalidatePath(`/dashboard/clientes/${post.client_id}`);
  return { ok: true };
}

/** Cancela o encaminhamento (o pedido volta para "Para encaminhar"). */
export async function cancelAlteracao(id: string): Promise<Result> {
  const u = await me();
  if (!u?.reviewer) return { ok: false, error: 'Só a Kim e o João cancelam.' };
  const supabase = await createClient();
  const alt = await loadAlt(supabase, id);
  if (!alt || !['fazendo', 'revisao'].includes(alt.status)) return { ok: false, error: 'Essa alteração não está mais aberta.' };
  const paths = (alt.alteracao_media ?? []).map((m) => m.storage_path).filter((p): p is string => !!p);
  if (paths.length) await supabase.storage.from(MEDIA_BUCKET).remove(paths);
  await supabase.from('alteracao_media').delete().eq('alteracao_id', id);
  await supabase.from('alteracoes').update({ status: 'cancelada' }).eq('id', id);
  await supabase.from('activity_logs').insert({
    client_id: alt.client_id, post_id: alt.post_id, type: 'alteracao_cancelada', actor: u.name,
    action_text: `${u.name} cancelou o encaminhamento da alteração de ${alt.posts.title}`,
  });
  refresh();
  return { ok: true };
}

/**
 * Kim ou João já reeditaram o material (a versão nova já foi salva pelo formulário) e validam
 * na hora: o conteúdo fica aprovado e entra na fila de agendamento, com aviso por e-mail para quem agenda.
 */
export async function validarReeditado(input: { postId: string; note?: string; semAlterar?: boolean }): Promise<Result> {
  const u = await me();
  if (!u?.reviewer) return { ok: false, error: 'Só a Kim e o João validam alterações.' };
  const supabase = await createClient();
  const { data: post } = await supabase.from('posts').select('*, comments(*)').eq('id', input.postId).maybeSingle();
  if (!post) return { ok: false, error: 'Conteúdo não encontrado.' };
  if (post.status !== 'adjustment_requested') return { ok: false, error: 'Esse conteúdo não está mais esperando alteração.' };
  const { count } = await supabase.from('alteracoes').select('id', { count: 'exact', head: true })
    .eq('post_id', input.postId).in('status', ['fazendo', 'revisao']);
  if (count) return { ok: false, error: 'Essa alteração já está com a equipe. Cancele o encaminhamento antes.' };

  const ask = [...((post.comments ?? []) as { author_role: string; kind: string; created_at: string; content: string }[])]
    .filter((c) => c.author_role === 'client' && c.kind === 'adjustment').sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const note = String(input.note ?? '').trim().slice(0, 1500);
  const scheduleNote = [
    input.semAlterar
      ? `Aprovado por ${u.name} sem mudar o material: o pedido do cliente é para fazer na hora de agendar.`
      : `Alteração feita e validada por ${u.name} (v${post.version}).`,
    ask?.content ? `Pedido do cliente: ${ask.content}` : '',
    note ? `Recado de ${u.name}: ${note}` : '',
  ].filter(Boolean).join('\n\n').slice(0, 5000);

  const { data: done, error } = await supabase.from('posts').update({
    status: 'approved', decided_at: new Date().toISOString(), decided_by: input.semAlterar ? `${u.name} (aprovado para agendar)` : `${u.name} (alteração validada pela equipe)`, schedule_note: scheduleNote,
  }).eq('id', post.id).eq('status', 'adjustment_requested').select('approved_at').maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!done) return { ok: false, error: 'Não foi possível validar: o conteúdo mudou de status.' };
  await supabase.from('activity_logs').insert({
    client_id: post.client_id, post_id: post.id, type: 'alteracao_validada', actor: u.name,
    action_text: input.semAlterar
      ? `${u.name} aprovou ${post.title} sem alterar e mandou para agendar (o pedido do cliente vai junto)`
      : `${u.name} reeditou e validou ${post.title} (v${post.version}): foi para a fila de agendamento`,
  });

  const warning = await avisarQuemAgenda(post.id, post.client_id, done.approved_at);
  refresh();
  revalidatePath('/dashboard/agendamento');
  revalidatePath(`/dashboard/clientes/${post.client_id}`);
  return { ok: true, warning };
}

/** Aprovação da equipe não avisa sozinha (o gatilho só avisa a do cliente): avisa quem agenda aqui. */
async function avisarQuemAgenda(postId: string, clientId: string, approvedAt: string | null): Promise<string | undefined> {
  const admin = createAdminClient();
  if (!admin) return 'Foi para a fila de agendamento, mas o e-mail para quem agenda não saiu (falta SUPABASE_SERVICE_ROLE_KEY).';
  try {
    const { error: e2 } = await admin.from('notification_outbox')
      .insert({ post_id: postId, client_id: clientId, channel: 'email', approved_at: approvedAt });
    if (e2 && e2.code !== '23505') throw e2; // 23505: aviso dessa aprovação já está na fila
    const r = await dispatchNotifications(admin, await siteUrl());
    if (r.failed) return 'Foi para a fila de agendamento, mas o e-mail para quem agenda falhou. O Aprova tenta de novo.';
  } catch (e) {
    return `Foi para a fila de agendamento, mas o e-mail para quem agenda não saiu: ${e instanceof Error ? e.message : String(e)}`;
  }
  return undefined;
}

/** O cliente pediu alteração, mas na verdade não quer o material: fica como reprovado e sai da fila. */
export async function declinarMaterial(input: { postId: string; note?: string }): Promise<Result> {
  const u = await me();
  if (!u?.reviewer) return { ok: false, error: 'Só a Kim e o João declinam materiais.' };
  const supabase = await createClient();
  const { count } = await supabase.from('alteracoes').select('id', { count: 'exact', head: true })
    .eq('post_id', input.postId).in('status', ['fazendo', 'revisao']);
  if (count) return { ok: false, error: 'Essa alteração já está com a equipe. Cancele o encaminhamento antes.' };
  const { data: post, error } = await supabase.from('posts').update({
    status: 'rejected', decided_at: new Date().toISOString(), decided_by: `${u.name} (cliente não quis o material)`,
  }).eq('id', input.postId).eq('status', 'adjustment_requested').select('client_id, title').maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!post) return { ok: false, error: 'Esse conteúdo não está mais esperando alteração.' };
  const note = String(input.note ?? '').trim().slice(0, 500);
  await supabase.from('activity_logs').insert({
    client_id: post.client_id, post_id: input.postId, type: 'material_declinado', actor: u.name,
    action_text: `${u.name} declinou ${post.title}: o cliente reprovou o material${note ? ` (${note})` : ''}`,
  });
  refresh();
  revalidatePath(`/dashboard/clientes/${post.client_id}`);
  return { ok: true };
}

/**
 * Na revisão: o cliente não vai usar este material. Ou reprovou pelo WhatsApp, ou postou outro
 * conteúdo do jeito dele. A alteração é encerrada, o post fica como reprovado e sai das filas.
 */
export async function encerrarSemUsar(input: { alteracaoId: string; motivo: 'reprovou' | 'postou_outro' }): Promise<Result> {
  const u = await me();
  if (!u?.reviewer) return { ok: false, error: 'Só a Kim e o João revisam.' };
  const supabase = await createClient();
  const alt = await loadAlt(supabase, input.alteracaoId);
  if (!alt || !['fazendo', 'revisao'].includes(alt.status)) return { ok: false, error: 'Essa alteração não está mais aberta.' };
  const motivo = input.motivo === 'postou_outro' ? 'cliente postou outro conteúdo do jeito dele' : 'cliente reprovou pelo WhatsApp';
  const paths = (alt.alteracao_media ?? []).map((m) => m.storage_path).filter((p): p is string => !!p);
  if (paths.length) await supabase.storage.from(MEDIA_BUCKET).remove(paths);
  await supabase.from('alteracao_media').delete().eq('alteracao_id', alt.id);
  const { error } = await supabase.from('posts').update({
    status: 'rejected', decided_at: new Date().toISOString(), decided_by: `${u.name} (${motivo})`,
    schedule_note: `Não vai ser usado: ${motivo}. Marcado por ${u.name}.`,
  }).eq('id', alt.post_id);
  if (error) return { ok: false, error: error.message };
  await supabase.from('alteracoes').update({ status: 'cancelada', sent_at: new Date().toISOString(), sent_by: `${u.name} (${motivo})` }).eq('id', alt.id);
  await supabase.from('activity_logs').insert({
    client_id: alt.client_id, post_id: alt.post_id, type: 'material_declinado', actor: u.name,
    action_text: `${u.name} encerrou a alteração de ${alt.posts.title}: ${motivo}`,
  });
  refresh();
  revalidatePath(`/dashboard/clientes/${alt.client_id}`);
  return { ok: true };
}

/** Material que estava com a equipe (pedido interno) vai para o cliente do jeito que está. */
export async function sendInternalToClient(postId: string): Promise<Result> {
  const u = await me();
  if (!u?.reviewer) return { ok: false, error: 'Só a Kim e o João enviam para o cliente.' };
  const supabase = await createClient();
  const { count } = await supabase.from('alteracoes').select('id', { count: 'exact', head: true })
    .eq('post_id', postId).in('status', ['fazendo', 'revisao']);
  if (count) return { ok: false, error: 'Esse material está com a equipe. Cancele o encaminhamento antes.' };
  const { data: post, error } = await supabase.from('posts')
    .update({ status: 'pending', sent_at: new Date().toISOString() })
    .eq('id', postId).eq('status', 'interno').select('client_id, title').maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!post) return { ok: false, error: 'Esse material não está mais com a equipe.' };
  await supabase.from('activity_logs').insert({
    client_id: post.client_id, post_id: postId, type: 'enviado', actor: u.name, action_text: `${u.name} enviou ${post.title} para aprovação`,
  });
  refresh();
  revalidatePath(`/dashboard/clientes/${post.client_id}`);
  return { ok: true };
}

/** Quem pode receber alterações (para encaminhar direto de onde o material foi cadastrado). */
export async function listDoers(): Promise<Doer[]> {
  const u = await me();
  if (!u?.reviewer) return [];
  return loadDoers(await createClient());
}

/** Pedir a alteração para a editora de vídeos (Letícia): entra no painel de edição dela com a tarja "Foi pedida alteração".
 *  Quando ela entrega, quem pediu recebe "Subir alteração" com o link para subir a versão nova no post. */
export async function pedirAlteracaoEditora(input: { postId: string; editoraId: string; due: string; note?: string; editadoPorEla?: boolean }): Promise<Result> {
  const u = await me();
  if (!u?.reviewer) return { ok: false, error: 'Só a Kim e o João encaminham alterações.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.due ?? '')) return { ok: false, error: 'Escolha o prazo.' };
  const supabase = await createClient();
  const { data: post } = await supabase.from('posts').select('*, comments(*), post_media(*), clients(name)').eq('id', input.postId).maybeSingle();
  if (!post) return { ok: false, error: 'Conteúdo não encontrado.' };
  const { data: ed } = await supabase.from('editoras').select('id, nome').eq('id', input.editoraId).maybeSingle();
  if (!ed) return { ok: false, error: 'Editora não encontrada.' };
  const { count: emAlt } = await supabase.from('alteracoes').select('id', { count: 'exact', head: true })
    .eq('post_id', input.postId).in('status', ['fazendo', 'revisao']);
  if (emAlt) return { ok: false, error: 'Esse pedido já foi encaminhado para a equipe.' };
  const { count: comEla } = await supabase.from('editora_pedidos').select('id', { count: 'exact', head: true })
    .eq('alteracao_post_id', input.postId).neq('status', 'entregue');
  if (comEla) return { ok: false, error: `Essa alteração já está com a ${String(ed.nome).split(' ')[0]}.` };

  const internal = post.status === 'interno';
  const ask = internal ? null : [...((post.comments ?? []) as { author_role: string; kind: string; created_at: string; content: string }[])]
    .filter((c) => c.author_role === 'client' && c.kind === 'adjustment').sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const pedido = internal ? String(post.internal_request ?? '') : ask?.content ?? '';
  const obs = String(input.note ?? '').trim().slice(0, 1500);
  const texto = [pedido && `${internal ? 'Pedido da equipe' : 'O cliente pediu'}: ${pedido}`, obs && `Observação: ${obs}`].filter(Boolean).join('\n\n').slice(0, 4000) || 'Alteração no vídeo.';
  const media = [...((post.post_media ?? []) as PostMedia[])].sort((a, b) => a.order_index - b.order_index);
  const video = media.find((m) => m.file_type?.startsWith('video')) ?? media[0];
  const cliente = (post.clients as { name: string } | null)?.name ?? '';
  const now = new Date().toISOString();

  // vídeo que ela mesma editou: reabre o pedido dela. Alteração nunca conta como edição paga (ver editora_pedido_status)
  const { data: dela } = await supabase.from('editora_pedidos').select('id, alteracao_n').eq('editora_id', ed.id).eq('post_id', input.postId).eq('status', 'entregue').maybeSingle();
  // a editora só faz alteração em vídeo que ela editou: quem pede confirma; se o sistema não sabe, ela confirma no painel
  if (!dela && !input.editadoPorEla) return { ok: false, error: `A ${String(ed.nome).split(' ')[0]} só faz alteração nos vídeos que ela editou. Escolha outra pessoa da equipe.` };
  const campos = {
    status: 'pedido', prazo: input.due, entregue_em: null, alteracao_pedido: texto, alteracao_em: now, alteracao_por: u.name,
    alteracao_post_id: input.postId, criado_por: u.id, criado_por_nome: u.name, updated_at: now,
  };
  const { error } = dela
    ? await supabase.from('editora_pedidos').update({ ...campos, autoria: 'ok', alteracao_n: (dela.alteracao_n ?? 0) + 1 }).eq('id', dela.id)
    : await supabase.from('editora_pedidos').insert({
      ...campos, editora_id: ed.id, cliente, client_id: post.client_id, titulo: `Alteração · ${post.title}`.slice(0, 200),
      autoria: 'pendente', briefing: `Alteração no post "${post.title}"${cliente ? ` de ${cliente}` : ''}. O vídeo atual está no link do material.`, material_link: video?.file_url ?? '', alteracao_n: 1,
    });
  if (error) return { ok: false, error: error.message };
  if (dela) await supabase.from('tarefas').update({ status: 'cancelado', updated_at: now }).eq('editora_pedido_id', dela.id).eq('status', 'fazendo');
  await supabase.from('activity_logs').insert({
    client_id: post.client_id, post_id: post.id, type: 'alteracao_encaminhada', actor: u.name,
    action_text: `${u.name} pediu a alteração de ${post.title} para ${ed.nome} (edição)`,
  });
  refresh();
  return { ok: true };
}

/**
 * A própria pessoa da equipe abre a alteração pedida pelo cliente, sem esperar a Kim ou o João encaminharem.
 * Não duplica: se a alteração já existe, só leva para ela (ou avisa com quem está).
 */
export async function abrirAlteracaoEu(input: { postId: string }): Promise<{ ok: true; clientId: string; jaTinha: boolean } | { ok: false; error: string }> {
  const u = await me();
  if (!u) return { ok: false, error: 'Entre novamente.' };
  const supabase = await createClient();
  const { data: post } = await supabase.from('posts').select('*, comments(*)').eq('id', input.postId).maybeSingle();
  if (!post) return { ok: false, error: 'Conteúdo não encontrado.' };

  const { data: abertas } = await supabase.from('alteracoes').select('id, status, alteracao_etapas(*)')
    .eq('post_id', input.postId).in('status', ['fazendo', 'revisao']);
  const aberta = (abertas ?? [])[0] as { id: string; status: string; alteracao_etapas: Etapa[] } | undefined;
  if (aberta) {
    if (aberta.status === 'revisao') return { ok: false, error: 'Essa alteração já foi feita e está na revisão da Kim ou do João.' };
    const vez = [...aberta.alteracao_etapas].sort((a, b) => a.ordem - b.ordem).find((e) => e.status === 'fazendo');
    const minha = aberta.alteracao_etapas.some((e) => e.profile_id === u.id && e.status !== 'feita');
    if (minha) return { ok: true, clientId: post.client_id, jaTinha: true };
    return { ok: false, error: `Essa alteração já foi encaminhada${vez ? ` e está com ${vez.name}` : ''}.` };
  }

  const internal = post.status === 'interno';
  if (!internal && post.status !== 'adjustment_requested') return { ok: false, error: 'O cliente não pediu alteração neste conteúdo.' };
  const ask = internal ? null : [...((post.comments ?? []) as { author_role: string; kind: string; created_at: string; id: string; content: string }[])]
    .filter((c) => c.author_role === 'client' && c.kind === 'adjustment').sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const { data: p } = await supabase.from('profiles').select('id, name, nickname, email').eq('id', u.id).maybeSingle();
  if (!p) return { ok: false, error: 'Seu perfil não foi encontrado.' };

  const { data: alt, error } = await supabase.from('alteracoes').insert({
    client_id: post.client_id, post_id: post.id, request_comment_id: ask?.id ?? null,
    request_text: internal ? String(post.internal_request ?? '') : ask?.content ?? '', origem: internal ? 'equipe' : 'cliente',
    publish_date: publishDateOf(post), created_by: u.id, created_by_name: u.name,
    forward_note: `${doerName(p)} abriu esta alteração direto na página do cliente.`,
  }).select('id').single();
  if (error) return { ok: false, error: error.message };
  const now = new Date().toISOString();
  const { error: e2 } = await supabase.from('alteracao_etapas').insert({
    alteracao_id: alt.id, ordem: 1, profile_id: p.id, name: doerName(p), email: p.email, due_date: todayYMD(), status: 'fazendo', started_at: now,
  });
  if (e2) { await supabase.from('alteracoes').delete().eq('id', alt.id); return { ok: false, error: e2.message }; }
  await supabase.from('activity_logs').insert({
    client_id: post.client_id, post_id: post.id, type: 'alteracao_encaminhada', actor: u.name,
    action_text: `${u.name} abriu a alteração de ${post.title} para fazer`,
  });
  refresh();
  revalidatePath(`/dashboard/clientes/${post.client_id}`);
  return { ok: true, clientId: post.client_id, jaTinha: false };
}
